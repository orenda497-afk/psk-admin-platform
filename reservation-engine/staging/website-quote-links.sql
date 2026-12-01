-- Staging only. Secure, expiring customer quotation links (screen D, part 1).
-- The raw token exists only in the issuing response; the database stores just its SHA-256 digest.
-- Customer-facing functions are callable ONLY by the trusted server (service_role), never by anon or staff browsers.
-- Every customer failure returns the same message so links cannot be probed for state.
-- Link validity is capped by the quote's hold expiry (provisional 15 minutes in allocation.sql: needs PSK agreement).
begin;
create function public.website_issue_quote_link(p_id uuid,p_version integer,p_valid_minutes integer default 1440) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare r reservation_private.requests%rowtype; q reservation_private.quotations%rowtype; tok text; exp timestamptz;
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 if p_valid_minutes is null or p_valid_minutes not between 5 and 10080 then raise exception 'Invalid validity'; end if;
 select * into r from reservation_private.requests where id=p_id for update;
 if not found then raise exception 'Not found'; end if;
 if r.status<>'approved' or r.version<>p_version then raise exception 'Stale request'; end if;
 select * into q from reservation_private.quotations where request_id=p_id;
 if not found or q.expires_at<=clock_timestamp() then raise exception 'Quotation expired'; end if;
 if not exists(select 1 from reservation_private.contacts where request_id=p_id) then raise exception 'Missing contact'; end if;
 if exists(select 1 from reservation_private.payment_orders where request_id=p_id and version=p_version) then raise exception 'Already accepted'; end if;
 -- replacing an unused link invalidates the old one
 delete from reservation_private.acceptance_links where request_id=p_id and version=p_version and used_at is null;
 tok:=rtrim(translate(encode(decode(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'hex'),'base64'),'+/','-_'),'=');
 exp:=least(clock_timestamp()+make_interval(mins=>p_valid_minutes),q.expires_at);
 insert into reservation_private.acceptance_links(digest,request_id,version,expires_at) values(encode(sha256(convert_to(tok,'UTF8')),'hex'),p_id,p_version,exp);
 return jsonb_build_object('token',tok,'expires_at',exp);
end $$;

create function public.customer_quote_view(p_token text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare l reservation_private.acceptance_links%rowtype; r reservation_private.requests%rowtype; q reservation_private.quotations%rowtype; c reservation_private.contacts%rowtype;
begin
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'Invalid or expired link'; end if;
 select * into l from reservation_private.acceptance_links where digest=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 if not found or l.used_at is not null or l.expires_at<=clock_timestamp() then raise exception 'Invalid or expired link'; end if;
 select * into r from reservation_private.requests where id=l.request_id;
 select * into q from reservation_private.quotations where request_id=l.request_id;
 select * into c from reservation_private.contacts where request_id=l.request_id;
 if r.status<>'approved' or r.version<>l.version or q.request_id is null or q.expires_at<=clock_timestamp() then raise exception 'Invalid or expired link'; end if;
 return jsonb_build_object('reference',r.reference,'customer_name',c.name,'pickup',lower(r.period),'return',upper(r.period),
  'subtotal',q.subtotal,'tax',q.tax,'total',q.subtotal+q.tax,'deposit',q.deposit,'security_deposit',q.security_deposit,'due_now',q.deposit+q.security_deposit,
  'currency','KES','conditions_version',q.conditions_version,'valid_until',least(l.expires_at,q.expires_at));
end $$;

create function public.customer_accept_quote(p_token text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare po uuid; o reservation_private.payment_orders%rowtype;
begin
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'Invalid or expired link'; end if;
 begin
  po:=reservation_private.accept_quote(encode(sha256(convert_to(p_token,'UTF8')),'hex'));
 exception when others then raise exception 'Invalid or expired link';
 end;
 select * into o from reservation_private.payment_orders where id=po;
 return jsonb_build_object('payment_order_id',o.id,'amount_minor',o.amount_minor,'currency',o.currency,'expires_at',o.expires_at,'payment_status','not_started');
end $$;

revoke all on function public.website_issue_quote_link(uuid,integer,integer),public.customer_quote_view(text),public.customer_accept_quote(text) from public,anon,authenticated;
grant execute on function public.website_issue_quote_link(uuid,integer,integer) to authenticated;
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant execute on function public.customer_quote_view(text),public.customer_accept_quote(text) to service_role;
 end if;
end $$;
commit;
