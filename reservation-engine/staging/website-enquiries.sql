-- Staging only. Website enquiry intake (car rental, safari, movers, cross-border, service, contact) and the staff enquiries inbox.
-- Principles: (1) an enquiry is stored FIRST; notifications only enqueue, so a delivery failure can never lose or block an enquiry.
-- (2) Submission is idempotent on a client key: a retry or double click returns the same reference and creates nothing new.
-- (3) References are sequential per year (ENQ-YYYY-NNNNNN, Africa/Nairobi year), allocated under a row lock with no gaps and no randomness.
-- (4) Only the trusted edge function (service_role) may submit. Anonymous and signed-in users cannot call the intake function.
-- (5) Everything is validated again here: the database never trusts the edge function or the browser.
-- (6) Personal data minimisation: no IP address is stored (only a keyed hash used for rate limiting), no free-form JSON, bounded sizes.
-- (7) Failures are returned as data ({ok:false,error}), never raised, so rate-limit counters commit and nothing sensitive is echoed.
-- NOT decided by this file (PSK decisions): how long enquiry personal data is kept; staff response-time promises; consent wording.
-- Rate-limit rows are purged by public.enquiry_rate_purge() (service_role; schedule it daily).
begin;

create table reservation_private.enquiry_counters (
 year integer primary key,
 last_value integer not null check(last_value>=1)
);
create table reservation_private.enquiries (
 id uuid primary key default gen_random_uuid(),
 reference text not null unique check(reference ~ '^ENQ-[0-9]{4}-[0-9]{6}$'),
 kind text not null check(kind in ('car_rental','safari','movers','cross_border','service','contact')),
 status text not null default 'new' check(status in ('new','in_progress','answered','closed','spam')),
 idempotency_key text not null unique check(idempotency_key ~ '^[A-Za-z0-9_-]{16,64}$'),
 name text not null check(length(name) between 1 and 120 and name !~ '[[:cntrl:]]'),
 email text check(email is null or (length(email)<=254 and email ~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:]]+\.[^@[:space:][:cntrl:]]+$')),
 phone text check(phone is null or (phone ~ '^\+?[0-9 ()-]{7,20}$' and length(regexp_replace(phone,'[^0-9]','','g'))>=7)),
 message text check(message is null or length(message)<=4000),
 payload jsonb not null default '{}'::jsonb check(jsonb_typeof(payload)='object' and pg_column_size(payload)<=8192),
 contact_consent boolean not null check(contact_consent),
 whatsapp_consent boolean not null default false,
 consent_version text not null check(length(consent_version) between 1 and 40),
 source_origin text check(source_origin is null or length(source_origin)<=200),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 check(email is not null or phone is not null),
 check(not whatsapp_consent or phone is not null)
);
create index enquiries_inbox on reservation_private.enquiries(status,created_at desc);
create table reservation_private.enquiry_events (
 id bigint generated always as identity primary key,
 enquiry_id uuid not null references reservation_private.enquiries(id),
 actor uuid,
 action text not null check(action in ('received','status','note')),
 detail text check(detail is null or length(detail)<=2000),
 at timestamptz not null default clock_timestamp()
);
create index enquiry_events_by_enquiry on reservation_private.enquiry_events(enquiry_id,id);
create table reservation_private.enquiry_rate (
 bucket text not null check(length(bucket)<=80),
 window_start timestamptz not null,
 hits integer not null check(hits>=1),
 primary key(bucket,window_start)
);
alter table reservation_private.enquiry_counters enable row level security;
alter table reservation_private.enquiries enable row level security;
alter table reservation_private.enquiry_events enable row level security;
alter table reservation_private.enquiry_rate enable row level security;
revoke all on reservation_private.enquiry_counters,reservation_private.enquiries,reservation_private.enquiry_events,reservation_private.enquiry_rate from public,anon,authenticated;

-- The notification outbox serves enquiries as well as booking requests: exactly one of the two owners.
alter table reservation_private.notification_outbox
 add column enquiry_id uuid references reservation_private.enquiries(id),
 alter column request_id drop not null,
 alter column version set default 1,
 add constraint notification_outbox_one_owner check((request_id is null)<>(enquiry_id is null));
create unique index notification_outbox_enquiry_unique on reservation_private.notification_outbox(enquiry_id,event,channel,audience) where enquiry_id is not null;

-- Delivery channels the platform may use. WhatsApp is deferred: it is off until the owner switches it on, so no WhatsApp rows are queued
-- (and no permanently-failing alerts pile up). Consent is still recorded on the enquiry either way.
create table reservation_private.notification_channels (channel text primary key check(channel in ('email','whatsapp')), enabled boolean not null);
insert into reservation_private.notification_channels values ('email',true),('whatsapp',false);
alter table reservation_private.notification_channels enable row level security;
revoke all on reservation_private.notification_channels from public,anon,authenticated;

-- Payload whitelist per kind. Unknown keys are rejected (not silently dropped): a changed website form must be a deliberate change here.
create function reservation_private.enquiry_clean_payload(p_kind text,p_payload jsonb) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare k text; v jsonb; allowed text[]; req text[]; out jsonb:='{}'::jsonb; s text; el jsonb; n int; dates text[]:=array['start','end','start_date','departure','return','moving_date','preferred_date']; times text[]:=array['start_time','end_time'];
begin
 if p_payload is null then p_payload:='{}'::jsonb; end if;
 if jsonb_typeof(p_payload)<>'object' then raise exception 'invalid'; end if;
 if p_kind='car_rental' then allowed:=array['vehicle','trip','pickup','drop','start','start_time','end','end_time','passengers','hire_type','payment_choice','estimated_total']; req:=array['vehicle'];
 elsif p_kind='safari' then allowed:=array['destinations','accommodation','experiences','start_date','start_time','flexible','days','adults','children','children_ages','pickup','residency','budget']; req:=array[]::text[];
 elsif p_kind='movers' then allowed:=array['from','to','moving_date','move_type','property_size','extra_services']; req:=array['from','to'];
 elsif p_kind='cross_border' then allowed:=array['destination','departure','return','vehicle','travellers']; req:=array['destination'];
 elsif p_kind='service' then allowed:=array['service','preferred_date','details']; req:=array['service'];
 elsif p_kind='contact' then allowed:=array['topic']; req:=array[]::text[];
 else raise exception 'invalid'; end if;
 for k,v in select * from jsonb_each(p_payload) loop
  if not (k=any(allowed)) then raise exception 'invalid'; end if;
  if jsonb_typeof(v)='string' then
   s:=btrim(v #>> '{}');
   if length(s)>(case when k in ('details','trip') then 1000 else 500 end) or s ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then raise exception 'invalid'; end if;
   if s='' then continue; end if;
   if k=any(dates) and (s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or to_char(to_date(s,'YYYY-MM-DD'),'YYYY-MM-DD')<>s) then raise exception 'invalid'; end if;
   if k=any(times) and s !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'invalid'; end if;
   out:=out||jsonb_build_object(k,s);
  elsif jsonb_typeof(v)='array' and k in ('destinations','experiences') then
   n:=jsonb_array_length(v);
   if n>12 then raise exception 'invalid'; end if;
   for el in select * from jsonb_array_elements(v) loop
    if jsonb_typeof(el)<>'string' or length(el #>> '{}')>80 or (el #>> '{}') ~ '[\x00-\x1f\x7f]' then raise exception 'invalid'; end if;
   end loop;
   if n>0 then out:=out||jsonb_build_object(k,v); end if;
  else raise exception 'invalid';
  end if;
 end loop;
 foreach k in array req loop if not (out ? k) then raise exception 'invalid'; end if; end loop;
 return out;
end $$;

-- The reference year is the Africa/Nairobi calendar year, so a submission at 23:30 UTC on 31 December is already next year's number.
create function reservation_private.enquiry_year(p_at timestamptz) returns integer language sql immutable set search_path=pg_catalog as $$ select extract(year from p_at at time zone 'Africa/Nairobi')::integer $$;

-- Atomic limiter: the increment is a single upsert; the caller commits it (failures are returned, not raised).
create function reservation_private.enquiry_hit(p_bucket text,p_window timestamptz,p_limit integer) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare h integer;
begin
 insert into reservation_private.enquiry_rate(bucket,window_start,hits) values(p_bucket,p_window,1)
  on conflict(bucket,window_start) do update set hits=reservation_private.enquiry_rate.hits+1 returning hits into h;
 return h<=p_limit;
end $$;

create function reservation_private.enquiry_submit(p_key text,p_kind text,p_name text,p_email text,p_phone text,p_message text,p_payload jsonb,
 p_contact_consent boolean,p_whatsapp_consent boolean,p_consent_version text,p_ip_hash text,p_origin text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare e reservation_private.enquiries%rowtype; pay jsonb; nm text; em text; ph text; msg text; yr integer; seq integer; ref text; cbucket text; en uuid;
begin
 if p_key is null or p_key !~ '^[A-Za-z0-9_-]{16,64}$' or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok',false,'error','invalid'); end if;
 -- A retry of an already stored submission is answered from the record and never counted against the limits.
 select * into e from reservation_private.enquiries where idempotency_key=p_key;
 if found then return jsonb_build_object('ok',true,'reference',e.reference,'duplicate',true); end if;
 if not reservation_private.enquiry_hit('ip:'||p_ip_hash,date_trunc('hour',clock_timestamp()),10)
  or not reservation_private.enquiry_hit('ipd:'||p_ip_hash,date_trunc('day',clock_timestamp()),30) then return jsonb_build_object('ok',false,'error','rate_limited'); end if;
 if p_contact_consent is distinct from true then return jsonb_build_object('ok',false,'error','consent_required'); end if;
 nm:=btrim(p_name); em:=nullif(btrim(coalesce(p_email,'')),''); ph:=nullif(btrim(coalesce(p_phone,'')),''); msg:=nullif(btrim(coalesce(p_message,'')),'');
 if nm is null or length(nm) not between 1 and 120 or nm ~ '[[:cntrl:]]' or (em is null and ph is null) or (msg is not null and (length(msg)>4000 or msg ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'))
  or (em is not null and (length(em)>254 or em !~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:]]+\.[^@[:space:][:cntrl:]]+$'))
  or (ph is not null and (ph !~ '^\+?[0-9 ()-]{7,20}$' or length(regexp_replace(ph,'[^0-9]','','g'))<7))
  or (coalesce(p_whatsapp_consent,false) and ph is null)
  or p_consent_version is null or length(p_consent_version) not between 1 and 40
  or p_kind is null or p_kind not in ('car_rental','safari','movers','cross_border','service','contact') then
  return jsonb_build_object('ok',false,'error','invalid');
 end if;
 begin pay:=reservation_private.enquiry_clean_payload(p_kind,p_payload);
 exception when others then return jsonb_build_object('ok',false,'error','invalid'); end;
 cbucket:='c:'||encode(sha256(convert_to(lower(coalesce(em,ph)),'UTF8')),'hex');
 if not reservation_private.enquiry_hit(cbucket,date_trunc('hour',clock_timestamp()),5) then return jsonb_build_object('ok',false,'error','rate_limited'); end if;
 -- Counter and row are written in one subtransaction: if a concurrent twin wins the key, our counter increment is rolled back (no gaps).
 begin
  yr:=reservation_private.enquiry_year(clock_timestamp());
  insert into reservation_private.enquiry_counters(year,last_value) values(yr,1)
   on conflict(year) do update set last_value=reservation_private.enquiry_counters.last_value+1 returning last_value into seq;
  ref:='ENQ-'||yr||'-'||lpad(seq::text,6,'0');
  insert into reservation_private.enquiries(reference,kind,idempotency_key,name,email,phone,message,payload,contact_consent,whatsapp_consent,consent_version,source_origin)
   values(ref,p_kind,p_key,nm,em,ph,msg,pay,true,coalesce(p_whatsapp_consent,false),p_consent_version,left(p_origin,200)) returning id into en;
 exception when unique_violation then
  select * into e from reservation_private.enquiries where idempotency_key=p_key;
  if found then return jsonb_build_object('ok',true,'reference',e.reference,'duplicate',true); end if;
  return jsonb_build_object('ok',false,'error','invalid');
 end;
 insert into reservation_private.enquiry_events(enquiry_id,action) values(en,'received');
 -- Notifications are queued, never sent here. Staff rows are always queued so an unconfigured address shows up as a visible failure.
 if em is not null then insert into reservation_private.notification_outbox(enquiry_id,event,channel,audience) values(en,'enquiry_received','email','customer'); end if;
 if coalesce(p_whatsapp_consent,false) and (select enabled from reservation_private.notification_channels where channel='whatsapp') then insert into reservation_private.notification_outbox(enquiry_id,event,channel,audience) values(en,'enquiry_received','whatsapp','customer'); end if;
 insert into reservation_private.notification_outbox(enquiry_id,event,channel,audience) values(en,'enquiry_received','email','staff');
 if (select enabled from reservation_private.notification_channels where channel='whatsapp') then insert into reservation_private.notification_outbox(enquiry_id,event,channel,audience) values(en,'enquiry_received','whatsapp','staff'); end if;
 return jsonb_build_object('ok',true,'reference',ref,'duplicate',false);
end $$;
revoke all on function reservation_private.enquiry_year(timestamptz),reservation_private.enquiry_clean_payload(text,jsonb),reservation_private.enquiry_hit(text,timestamptz,integer),
 reservation_private.enquiry_submit(text,text,text,text,text,text,jsonb,boolean,boolean,text,text,text) from public,anon,authenticated;

create function public.enquiry_submit(p_key text,p_kind text,p_name text,p_email text,p_phone text,p_message text,p_payload jsonb,
 p_contact_consent boolean,p_whatsapp_consent boolean,p_consent_version text,p_ip_hash text,p_origin text) returns jsonb
language sql security definer set search_path=pg_catalog as $$
 select reservation_private.enquiry_submit(p_key,p_kind,p_name,p_email,p_phone,p_message,p_payload,p_contact_consent,p_whatsapp_consent,p_consent_version,p_ip_hash,p_origin) $$;
create function public.enquiry_rate_purge() returns integer
language sql security definer set search_path=pg_catalog as $$
 with d as (delete from reservation_private.enquiry_rate where window_start<clock_timestamp()-interval '3 days' returning 1) select count(*)::integer from d $$;
revoke all on function public.enquiry_submit(text,text,text,text,text,text,jsonb,boolean,boolean,text,text,text),public.enquiry_rate_purge() from public,anon,authenticated;
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant execute on function public.enquiry_submit(text,text,text,text,text,text,jsonb,boolean,boolean,text,text,text),public.enquiry_rate_purge() to service_role;
 end if;
end $$;

-- The worker claim now also serves enquiries (extra output columns are appended; booking-request rows are unchanged).
drop function public.notification_claim(integer,integer);
drop function reservation_private.notification_claim(integer,integer);
create function reservation_private.notification_claim(p_limit integer default 10,p_lease_seconds integer default 120)
returns table(id uuid,event text,channel text,audience text,attempt integer,recipient text,customer_name text,reference bigint,pickup timestamptz,return_at timestamptz,enquiry_reference text,enquiry_kind text)
language plpgsql security definer set search_path=pg_catalog as $$
declare n reservation_private.notification_outbox%rowtype; rcp text; c reservation_private.contacts%rowtype; r reservation_private.requests%rowtype; q reservation_private.enquiries%rowtype; code text;
begin
 if p_limit is null or p_limit<1 or p_limit>50 or p_lease_seconds is null or p_lease_seconds<30 or p_lease_seconds>900 then raise exception 'Invalid claim'; end if;
 update reservation_private.notification_outbox o set status='failed',last_error='max_attempts',locked_until=null
  where o.status='pending' and o.attempts>=5 and (o.locked_until is null or o.locked_until<=clock_timestamp());
 for n in select * from reservation_private.notification_outbox o where o.status='pending' and o.next_attempt_at<=clock_timestamp() and (o.locked_until is null or o.locked_until<=clock_timestamp())
   order by o.next_attempt_at,o.created_at limit p_limit for update skip locked loop
  rcp:=null; code:=null; r:=null; c:=null; q:=null;
  if n.enquiry_id is not null then
   select * into q from reservation_private.enquiries where enquiries.id=n.enquiry_id;
   if n.audience='customer' then
    if n.channel='email' then rcp:=q.email;
    elsif not coalesce(q.whatsapp_consent,false) then code:='no_consent';
    else rcp:=q.phone; end if;
   else
    select address into rcp from reservation_private.staff_recipients where staff_recipients.channel=n.channel;
   end if;
  else
   select * into r from reservation_private.requests where requests.id=n.request_id;
   select * into c from reservation_private.contacts where contacts.request_id=n.request_id;
   if n.audience='customer' then
    if n.channel='email' then rcp:=c.email;
    elsif not coalesce(c.whatsapp_consent,false) then code:='no_consent';
    else rcp:=c.phone; end if;
   else
    select address into rcp from reservation_private.staff_recipients where staff_recipients.channel=n.channel;
   end if;
  end if;
  if code is null and (rcp is null or length(trim(rcp))=0) then code:='no_recipient'; end if;
  if code is not null then
   update reservation_private.notification_outbox set status='failed',attempts=attempts+1,last_error=code,locked_until=null where notification_outbox.id=n.id;
   insert into reservation_private.notification_attempts(notification_id,attempt,outcome,error_code) values(n.id,n.attempts+1,'failed',code);
  else
   update reservation_private.notification_outbox set attempts=attempts+1,locked_until=clock_timestamp()+make_interval(secs=>p_lease_seconds) where notification_outbox.id=n.id;
   id:=n.id; event:=n.event; channel:=n.channel; audience:=n.audience; attempt:=n.attempts+1; recipient:=rcp;
   customer_name:=coalesce(q.name,c.name); reference:=r.reference; pickup:=lower(r.period); return_at:=upper(r.period); enquiry_reference:=q.reference; enquiry_kind:=q.kind;
   return next;
  end if;
 end loop;
end $$;
create function public.notification_claim(p_limit integer default 10,p_lease_seconds integer default 120)
returns table(id uuid,event text,channel text,audience text,attempt integer,recipient text,customer_name text,reference bigint,pickup timestamptz,return_at timestamptz,enquiry_reference text,enquiry_kind text)
language sql security definer set search_path=pg_catalog as $$ select * from reservation_private.notification_claim(p_limit,p_lease_seconds) $$;
revoke all on function reservation_private.notification_claim(integer,integer),public.notification_claim(integer,integer) from public,anon,authenticated;
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant execute on function public.notification_claim(integer,integer) to service_role;
 end if;
end $$;

-- Staff inbox (read: booking.read; change: booking.manage; MFA required through digital_can).
create function public.website_enquiries(p_status text default null,p_kind text default null,p_limit integer default 50,p_offset integer default 0)
returns table(id uuid,reference text,kind text,status text,name text,created_at timestamptz,failed_notifications bigint)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 if p_status is not null and p_status not in ('new','in_progress','answered','closed','spam') then raise exception 'Invalid filter'; end if;
 if p_kind is not null and p_kind not in ('car_rental','safari','movers','cross_border','service','contact') then raise exception 'Invalid filter'; end if;
 return query select e.id,e.reference,e.kind,e.status,e.name,e.created_at,
   (select count(*) from reservation_private.notification_outbox o where o.enquiry_id=e.id and o.status='failed')
  from reservation_private.enquiries e
  where (p_status is null or e.status=p_status) and (p_kind is null or e.kind=p_kind)
  order by e.created_at desc,e.id limit least(greatest(coalesce(p_limit,50),1),100) offset greatest(coalesce(p_offset,0),0);
end $$;
create function public.website_enquiry_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare e reservation_private.enquiries%rowtype;
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 select * into e from reservation_private.enquiries where id=p_id;
 if not found then raise exception 'Not found'; end if;
 return jsonb_build_object('id',e.id,'reference',e.reference,'kind',e.kind,'status',e.status,'name',e.name,'email',e.email,'phone',e.phone,'message',e.message,
  'payload',e.payload,'whatsapp_consent',e.whatsapp_consent,'consent_version',e.consent_version,'created_at',e.created_at,
  'events',coalesce((select jsonb_agg(jsonb_build_object('action',v.action,'detail',v.detail,'at',v.at,'by_staff',v.actor is not null) order by v.id) from reservation_private.enquiry_events v where v.enquiry_id=e.id),'[]'::jsonb),
  'communications',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'event',o.event,'channel',o.channel,'audience',o.audience,'status',o.status,'attempts',o.attempts,'created_at',o.created_at,'sent_at',o.sent_at,'error',o.last_error) order by o.created_at,o.id)
   from reservation_private.notification_outbox o where o.enquiry_id=e.id),'[]'::jsonb));
end $$;
create function public.website_enquiry_set_status(p_id uuid,p_status text) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare e reservation_private.enquiries%rowtype;
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 if p_status is null or p_status not in ('new','in_progress','answered','closed','spam') then raise exception 'Invalid status'; end if;
 select * into e from reservation_private.enquiries where id=p_id for update;
 if not found then raise exception 'Not found'; end if;
 if e.status=p_status then return 'unchanged'; end if;
 update reservation_private.enquiries set status=p_status,updated_at=clock_timestamp() where id=p_id;
 insert into reservation_private.enquiry_events(enquiry_id,actor,action,detail) values(p_id,auth.uid(),'status',p_status);
 return 'updated';
end $$;
create function public.website_enquiry_add_note(p_id uuid,p_note text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare t text:=btrim(coalesce(p_note,''));
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 if length(t) not between 1 and 2000 or t ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then raise exception 'Invalid note'; end if;
 perform 1 from reservation_private.enquiries where id=p_id for update;
 if not found then raise exception 'Not found'; end if;
 insert into reservation_private.enquiry_events(enquiry_id,actor,action,detail) values(p_id,auth.uid(),'note',t);
end $$;
revoke all on function public.website_enquiries(text,text,integer,integer),public.website_enquiry_detail(uuid),public.website_enquiry_set_status(uuid,text),public.website_enquiry_add_note(uuid,text) from public,anon;
grant execute on function public.website_enquiries(text,text,integer,integer),public.website_enquiry_detail(uuid),public.website_enquiry_set_status(uuid,text),public.website_enquiry_add_note(uuid,text) to authenticated;

-- Overview: new enquiries is now a real count (everything else unchanged from website-booking-confirmation.sql).
create or replace function public.website_overview_metrics() returns table(metric text, value bigint, available boolean)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('dashboard.read') then raise exception 'Forbidden'; end if;
 return query select * from (values
  ('new_enquiries'::text, (select count(*) from reservation_private.enquiries where status='new'), true),
  ('pending_booking_requests', (select count(*) from reservation_private.requests where status='requested'), true),
  ('quotations_awaiting_approval', null, false),
  ('approved_quotations', (select count(*) from reservation_private.requests where status='approved'), true),
  ('confirmed_online_reservations', (select count(*) from reservation_private.booking_confirmations where state='confirmed'), true),
  ('verified_online_payments', (select count(*) from reservation_private.payments where status='succeeded'), true),
  ('outstanding_payments', (select count(*) from reservation_private.payment_orders o where o.expires_at>clock_timestamp() and o.amount_minor>(select coalesce(sum(p.counted_minor),0) from reservation_private.payments p where p.order_id=o.id and p.status='succeeded')), true),
  ('failed_payments', (select count(*) from reservation_private.payments where status in ('failed','expired')), true),
  ('notification_failures', (select count(*) from reservation_private.notification_outbox where status='failed'), true)
 ) as t(metric, value, available);
end $$;
commit;

-- Owner (MFA) switches a delivery channel for NEW enquiries. Already-queued messages are not changed.
create function public.website_set_channel_enabled(p_channel text,p_enabled boolean) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 if p_channel not in ('email','whatsapp') or p_enabled is null then raise exception 'Invalid channel'; end if;
 update reservation_private.notification_channels set enabled=p_enabled where channel=p_channel;
end $$;
revoke all on function public.website_set_channel_enabled(text,boolean) from public,anon;
grant execute on function public.website_set_channel_enabled(text,boolean) to authenticated;
