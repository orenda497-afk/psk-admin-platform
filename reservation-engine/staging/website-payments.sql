-- Staging only. Provider-independent verified payment recording (screen E, part 1).
-- Principles: (1) only a verified provider event can create or change a payment; no staff, browser or redirect path can mark anything paid.
-- (2) Real money is always recorded; anomalies (late, over-payment, non-KES) are FLAGGED for staff, never silently dropped.
-- (3) Idempotent: each provider event id and each provider payment reference is processed once.
-- (4) Per-order row lock serializes concurrent events, so the counted total can never exceed the amount due.
-- No receipts, booking confirmation or refunds are issued here: they need the production finance schema and approval.
begin;
create table reservation_private.payment_events (
 id bigint generated always as identity primary key,
 provider text not null check(provider ~ '^[a-z0-9_]{1,30}$'),
 event_id text not null check(length(event_id) between 1 and 200),
 order_id uuid references reservation_private.payment_orders(id),
 outcome text not null,
 received_at timestamptz not null default clock_timestamp(),
 unique(provider,event_id)
);
create table reservation_private.payments (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references reservation_private.payment_orders(id),
 provider text not null check(provider ~ '^[a-z0-9_]{1,30}$'),
 provider_ref text not null check(length(provider_ref) between 1 and 200),
 status text not null check(status in ('succeeded','failed','expired','refunded','disputed')),
 amount_minor bigint not null check(amount_minor>0),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 counted_minor bigint not null default 0 check(counted_minor>=0 and counted_minor<=amount_minor),
 review_reason text check(review_reason in ('late_payment','overpayment','currency_mismatch')),
 occurred_at timestamptz not null,
 created_at timestamptz not null default clock_timestamp(),
 unique(provider,provider_ref)
);
alter table reservation_private.payment_events enable row level security;
alter table reservation_private.payments enable row level security;
revoke all on reservation_private.payment_events,reservation_private.payments from public,anon,authenticated;

-- Trusted server only. Returns the outcome so the caller can answer the provider.
create function reservation_private.record_payment_event(p_provider text,p_event_id text,p_order uuid,p_ref text,p_amount bigint,p_currency text,p_status text,p_occurred timestamptz)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare o reservation_private.payment_orders%rowtype; ex reservation_private.payments%rowtype; paid bigint; remaining bigint; counted bigint; reason text; v_outcome text; ins int;
begin
 if p_status not in ('succeeded','failed','expired','refunded','disputed') or p_amount is null or p_amount<=0 or p_currency !~ '^[A-Z]{3}$' or p_ref is null or p_event_id is null then raise exception 'Invalid event'; end if;
 -- serialize everything for this order
 select * into o from reservation_private.payment_orders where id=p_order for update;
 if not found then raise exception 'Unknown order'; end if;
 insert into reservation_private.payment_events(provider,event_id,order_id,outcome) values(p_provider,p_event_id,p_order,'processing') on conflict(provider,event_id) do nothing;
 get diagnostics ins=row_count;
 if ins=0 then return 'duplicate_event'; end if;
 select * into ex from reservation_private.payments where provider=p_provider and provider_ref=p_ref;
 if found then
  if ex.order_id<>p_order or ex.amount_minor<>p_amount or ex.currency<>p_currency then v_outcome:='ignored_mismatch';
  elsif p_status in ('refunded','disputed') and ex.status in ('succeeded','disputed') then
   update reservation_private.payments set status=p_status where id=ex.id; v_outcome:='status_updated';
  elsif p_status=ex.status then v_outcome:='duplicate_payment';
  else v_outcome:='ignored_transition'; end if;
 elsif p_status in ('refunded','disputed') then
  v_outcome:='unknown_payment';
 elsif p_status in ('failed','expired') then
  insert into reservation_private.payments(order_id,provider,provider_ref,status,amount_minor,currency,occurred_at) values(p_order,p_provider,p_ref,p_status,p_amount,p_currency,p_occurred);
  v_outcome:='recorded_'||p_status;
 else
  select coalesce(sum(counted_minor),0) into paid from reservation_private.payments where order_id=p_order and status='succeeded';
  remaining:=greatest(o.amount_minor-paid,0);
  if p_currency<>'KES' then counted:=0; reason:='currency_mismatch';
  else counted:=least(p_amount,remaining);
   if p_amount>remaining then reason:='overpayment';
   elsif o.expires_at<=clock_timestamp() then reason:='late_payment'; end if;
  end if;
  insert into reservation_private.payments(order_id,provider,provider_ref,status,amount_minor,currency,counted_minor,review_reason,occurred_at) values(p_order,p_provider,p_ref,'succeeded',p_amount,p_currency,counted,reason,p_occurred);
  v_outcome:=case when reason is null then 'recorded_succeeded' else 'recorded_review' end;
 end if;
 update reservation_private.payment_events set outcome=v_outcome where provider=p_provider and event_id=p_event_id;
 return v_outcome;
end $$;
revoke all on function reservation_private.record_payment_event(text,text,uuid,text,bigint,text,text,timestamptz) from public,anon,authenticated;

create function public.payment_record_event(p_provider text,p_event_id text,p_order uuid,p_ref text,p_amount bigint,p_currency text,p_status text,p_occurred timestamptz) returns text
language sql security definer set search_path=pg_catalog as $$ select reservation_private.record_payment_event(p_provider,p_event_id,p_order,p_ref,p_amount,p_currency,p_status,p_occurred) $$;
revoke all on function public.payment_record_event(text,text,uuid,text,bigint,text,text,timestamptz) from public,anon,authenticated;
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant execute on function public.payment_record_event(text,text,uuid,text,bigint,text,text,timestamptz) to service_role;
 end if;
end $$;

-- Staff view for one request: balance and payment history (no gateway references).
create function public.website_request_payments(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare o reservation_private.payment_orders%rowtype; paid bigint;
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 select po.* into o from reservation_private.payment_orders po join reservation_private.requests r on r.id=po.request_id and r.version=po.version where po.request_id=p_id;
 if not found then return null; end if;
 select coalesce(sum(counted_minor),0) into paid from reservation_private.payments where order_id=o.id and status='succeeded';
 return jsonb_build_object('amount_due_minor',o.amount_minor,'paid_minor',paid,'outstanding_minor',greatest(o.amount_minor-paid,0),'order_expires_at',o.expires_at,
  'payments',coalesce((select jsonb_agg(jsonb_build_object('at',p.occurred_at,'provider',p.provider,'status',p.status,'amount_minor',p.amount_minor,'currency',p.currency,'counted_minor',p.counted_minor,'review',p.review_reason) order by p.occurred_at) from reservation_private.payments p where p.order_id=o.id),'[]'::jsonb));
end $$;

-- Finance view across all online payments (owner/finance only).
create function public.website_payments_list() returns table(payment_id uuid,reference bigint,provider text,gateway_ref text,status text,amount_minor bigint,currency text,counted_minor bigint,review text,occurred_at timestamptz,order_amount_minor bigint,outstanding_minor bigint)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('finance.read') then raise exception 'Forbidden'; end if;
 return query select p.id,r.reference,p.provider,p.provider_ref,p.status,p.amount_minor,p.currency,p.counted_minor,p.review_reason,p.occurred_at,o.amount_minor,
   greatest(o.amount_minor-(select coalesce(sum(x.counted_minor),0) from reservation_private.payments x where x.order_id=o.id and x.status='succeeded'),0)::bigint
  from reservation_private.payments p join reservation_private.payment_orders o on o.id=p.order_id join reservation_private.requests r on r.id=o.request_id order by p.occurred_at desc limit 200;
end $$;
revoke all on function public.website_request_payments(uuid),public.website_payments_list() from public,anon,authenticated;
grant execute on function public.website_request_payments(uuid),public.website_payments_list() to authenticated;

-- Overview metrics now include real payment counts (same shape as before).
create or replace function public.website_overview_metrics() returns table(metric text, value bigint, available boolean)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('dashboard.read') then raise exception 'Forbidden'; end if;
 return query select * from (values
  ('new_enquiries'::text, null::bigint, false),
  ('pending_booking_requests', (select count(*) from reservation_private.requests where status='requested'), true),
  ('quotations_awaiting_approval', null, false),
  ('approved_quotations', (select count(*) from reservation_private.requests where status='approved'), true),
  ('confirmed_online_reservations', null, false),
  ('verified_online_payments', (select count(*) from reservation_private.payments where status='succeeded'), true),
  ('outstanding_payments', (select count(*) from reservation_private.payment_orders o where o.expires_at>clock_timestamp() and o.amount_minor>(select coalesce(sum(p.counted_minor),0) from reservation_private.payments p where p.order_id=o.id and p.status='succeeded')), true),
  ('failed_payments', (select count(*) from reservation_private.payments where status in ('failed','expired')), true),
  ('notification_failures', (select count(*) from reservation_private.notification_outbox where status='failed'), true)
 ) as t(metric, value, available);
end $$;
commit;
