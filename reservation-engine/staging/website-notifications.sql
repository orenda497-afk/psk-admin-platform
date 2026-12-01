-- Staging only. Notification queue worker support and communications history (screen F).
-- Principles: (1) business actions only ENQUEUE; delivery is asynchronous and can never block or roll back a payment or booking.
-- (2) At-least-once delivery with a lease: a crashed worker's rows are retried; the provider idempotency key is the notification id.
-- (3) A stale worker cannot overwrite a newer attempt (completion must present the current attempt number).
-- (4) Failures are visible, never silent: permanent failure shows in the overview metric and on the request.
-- (5) No message bodies or error text are stored: history holds event, channel, audience, status and a short error CODE only.
-- Recipients are resolved server-side at claim time: customers from the request's contact (WhatsApp only with recorded consent); staff from
-- an owner-managed address per channel. No staff address is seeded. Real email/WhatsApp providers need PSK accounts and are not included.
begin;
alter table reservation_private.notification_outbox
 add column next_attempt_at timestamptz not null default clock_timestamp(),
 add column locked_until timestamptz,
 add column sent_at timestamptz,
 add column provider_ref text,
 add column last_error text check(last_error ~ '^[a-z_]{1,40}$');
create table reservation_private.notification_attempts (
 id bigint generated always as identity primary key,
 notification_id uuid not null references reservation_private.notification_outbox(id),
 attempt integer not null,
 outcome text not null check(outcome in ('sent','retry','failed')),
 error_code text check(error_code ~ '^[a-z_]{1,40}$'),
 at timestamptz not null default clock_timestamp()
);
create table reservation_private.staff_recipients (
 channel text primary key check(channel in ('email','whatsapp')),
 address text not null check(length(trim(address)) between 3 and 254),
 set_by uuid not null references auth.users(id),
 set_at timestamptz not null default clock_timestamp()
);
alter table reservation_private.notification_attempts enable row level security;
alter table reservation_private.staff_recipients enable row level security;
revoke all on reservation_private.notification_attempts,reservation_private.staff_recipients from public,anon,authenticated;
create index notification_outbox_due on reservation_private.notification_outbox(next_attempt_at) where status='pending';

-- Worker claims a batch. Rows already past the attempt limit are failed here, so a repeatedly crashing worker cannot loop forever.
create function reservation_private.notification_claim(p_limit integer default 10,p_lease_seconds integer default 120)
returns table(id uuid,event text,channel text,audience text,attempt integer,recipient text,customer_name text,reference bigint,pickup timestamptz,return_at timestamptz)
language plpgsql security definer set search_path=pg_catalog as $$
declare n reservation_private.notification_outbox%rowtype; rcp text; c reservation_private.contacts%rowtype; r reservation_private.requests%rowtype; code text;
begin
 if p_limit is null or p_limit<1 or p_limit>50 or p_lease_seconds is null or p_lease_seconds<30 or p_lease_seconds>900 then raise exception 'Invalid claim'; end if;
 update reservation_private.notification_outbox o set status='failed',last_error='max_attempts',locked_until=null
  where o.status='pending' and o.attempts>=5 and (o.locked_until is null or o.locked_until<=clock_timestamp());
 for n in select * from reservation_private.notification_outbox o where o.status='pending' and o.next_attempt_at<=clock_timestamp() and (o.locked_until is null or o.locked_until<=clock_timestamp())
   order by o.next_attempt_at,o.created_at limit p_limit for update skip locked loop
  select * into r from reservation_private.requests where requests.id=n.request_id;
  select * into c from reservation_private.contacts where contacts.request_id=n.request_id;
  rcp:=null; code:=null;
  if n.audience='customer' then
   if n.channel='email' then rcp:=c.email;
   elsif not coalesce(c.whatsapp_consent,false) then code:='no_consent';
   else rcp:=c.phone; end if;
  else
   select address into rcp from reservation_private.staff_recipients where staff_recipients.channel=n.channel;
  end if;
  if code is null and (rcp is null or length(trim(rcp))=0) then code:='no_recipient'; end if;
  if code is not null then
   update reservation_private.notification_outbox set status='failed',attempts=attempts+1,last_error=code,locked_until=null where notification_outbox.id=n.id;
   insert into reservation_private.notification_attempts(notification_id,attempt,outcome,error_code) values(n.id,n.attempts+1,'failed',code);
  else
   update reservation_private.notification_outbox set attempts=attempts+1,locked_until=clock_timestamp()+make_interval(secs=>p_lease_seconds) where notification_outbox.id=n.id;
   id:=n.id; event:=n.event; channel:=n.channel; audience:=n.audience; attempt:=n.attempts+1; recipient:=rcp; customer_name:=c.name; reference:=r.reference; pickup:=lower(r.period); return_at:=upper(r.period);
   return next;
  end if;
 end loop;
end $$;

-- Worker reports the result. Only the holder of the CURRENT attempt may complete it.
create function reservation_private.notification_complete(p_id uuid,p_attempt integer,p_ok boolean,p_error text,p_permanent boolean,p_provider_ref text)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare n reservation_private.notification_outbox%rowtype; code text;
begin
 if p_ok is null or (not p_ok and (p_error is null or p_error !~ '^[a-z_]{1,40}$')) or (p_provider_ref is not null and length(p_provider_ref)>200) then raise exception 'Invalid result'; end if;
 select * into n from reservation_private.notification_outbox where id=p_id for update;
 if not found then raise exception 'Unknown notification'; end if;
 if n.status<>'pending' or n.attempts<>p_attempt then return 'stale'; end if;
 if p_ok then
  update reservation_private.notification_outbox set status='sent',sent_at=clock_timestamp(),provider_ref=p_provider_ref,last_error=null,locked_until=null where id=p_id;
  insert into reservation_private.notification_attempts(notification_id,attempt,outcome) values(p_id,p_attempt,'sent');
  return 'sent';
 end if;
 if coalesce(p_permanent,false) or n.attempts>=5 then
  update reservation_private.notification_outbox set status='failed',last_error=p_error,locked_until=null where id=p_id;
  insert into reservation_private.notification_attempts(notification_id,attempt,outcome,error_code) values(p_id,p_attempt,'failed',p_error);
  return 'failed';
 end if;
 update reservation_private.notification_outbox set last_error=p_error,locked_until=null,next_attempt_at=clock_timestamp()+make_interval(mins=>least(power(2,n.attempts)::int,60)) where id=p_id;
 insert into reservation_private.notification_attempts(notification_id,attempt,outcome,error_code) values(p_id,p_attempt,'retry',p_error);
 return 'retry';
end $$;
revoke all on function reservation_private.notification_claim(integer,integer),reservation_private.notification_complete(uuid,integer,boolean,text,boolean,text) from public,anon,authenticated;

create function public.notification_claim(p_limit integer default 10,p_lease_seconds integer default 120)
returns table(id uuid,event text,channel text,audience text,attempt integer,recipient text,customer_name text,reference bigint,pickup timestamptz,return_at timestamptz)
language sql security definer set search_path=pg_catalog as $$ select * from reservation_private.notification_claim(p_limit,p_lease_seconds) $$;
create function public.notification_complete(p_id uuid,p_attempt integer,p_ok boolean,p_error text,p_permanent boolean,p_provider_ref text) returns text
language sql security definer set search_path=pg_catalog as $$ select reservation_private.notification_complete(p_id,p_attempt,p_ok,p_error,p_permanent,p_provider_ref) $$;
revoke all on function public.notification_claim(integer,integer),public.notification_complete(uuid,integer,boolean,text,boolean,text) from public,anon,authenticated;
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant execute on function public.notification_claim(integer,integer),public.notification_complete(uuid,integer,boolean,text,boolean,text) to service_role;
 end if;
end $$;

-- Owner (MFA) sets where staff notifications go. Nothing is seeded.
create function public.website_set_staff_recipient(p_channel text,p_address text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 if p_channel not in ('email','whatsapp') or p_address is null or length(trim(p_address)) not between 3 and 254 or p_address ~ '[\r\n]' then raise exception 'Invalid recipient'; end if;
 insert into reservation_private.staff_recipients(channel,address,set_by) values(p_channel,trim(p_address),auth.uid())
  on conflict(channel) do update set address=excluded.address,set_by=excluded.set_by,set_at=clock_timestamp();
end $$;
create function public.website_staff_recipients() returns table(channel text,configured boolean)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 return query select c.ch,exists(select 1 from reservation_private.staff_recipients s where s.channel=c.ch) from (values('email'),('whatsapp')) as c(ch);
end $$;

-- Communications history for one request. No addresses and no message text.
create function public.website_request_communications(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'event',o.event,'channel',o.channel,'audience',o.audience,'status',o.status,'attempts',o.attempts,'created_at',o.created_at,'sent_at',o.sent_at,'error',o.last_error) order by o.created_at,o.id)
  from reservation_private.notification_outbox o where o.request_id=p_id),'[]'::jsonb);
end $$;

-- Staff re-queue a FAILED notification (e.g. after the staff address is configured). Cannot touch sent or pending ones.
create function public.website_retry_notification(p_id uuid) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare n reservation_private.notification_outbox%rowtype;
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 select * into n from reservation_private.notification_outbox where id=p_id for update;
 if not found then raise exception 'Not found'; end if;
 if n.status<>'failed' then return 'not_failed'; end if;
 update reservation_private.notification_outbox set status='pending',attempts=0,last_error=null,locked_until=null,next_attempt_at=clock_timestamp() where id=p_id;
 return 'requeued';
end $$;
revoke all on function public.website_set_staff_recipient(text,text),public.website_staff_recipients(),public.website_request_communications(uuid),public.website_retry_notification(uuid) from public,anon,authenticated;
grant execute on function public.website_set_staff_recipient(text,text),public.website_staff_recipients(),public.website_request_communications(uuid),public.website_retry_notification(uuid) to authenticated;
commit;
