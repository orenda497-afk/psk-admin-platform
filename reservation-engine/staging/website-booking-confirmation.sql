-- Staging only. Booking confirmation (screen E, part 2).
-- Rule: a website request becomes a confirmed booking only when VERIFIED payments counted against its order cover the full amount due.
-- No staff, browser or customer action can confirm an unpaid request: staff may only RE-RUN the same check (e.g. after a vehicle is freed).
-- Confirmation never fails silently: if the vehicle can no longer be allocated, the paid request is flagged for staff, never dropped.
-- Runs after the payment is recorded (trigger, same transaction, under the same per-order row lock), so a payment and its confirmation commit together.
-- IMPORTANT: public.bookings in this repo is a minimal fixture (id, vehicle, pickup, return, status). The real production table has more columns.
-- reservation_private.insert_legacy_booking is the ONE place that maps a web request onto it and must be adapted after a production schema review.
begin;
create table reservation_private.booking_confirmations (
 request_id uuid primary key references reservation_private.requests(id),
 order_id uuid not null unique references reservation_private.payment_orders(id),
 booking_id uuid unique references public.bookings(id),
 state text not null check(state in ('confirmed','needs_staff')),
 reason text check(reason in ('vehicle_unavailable','late_payment','error')),
 review_reason text check(review_reason in ('payment_reversed')),
 confirmed_at timestamptz,
 updated_at timestamptz not null default clock_timestamp(),
 check((state='confirmed')=(booking_id is not null)),
 check((state='needs_staff')=(reason is not null))
);
alter table reservation_private.booking_confirmations enable row level security;
revoke all on reservation_private.booking_confirmations from public,anon,authenticated;

-- Single mapping point onto the legacy bookings table. The existing trigger creates the confirmed allocation in the same transaction.
create function reservation_private.insert_legacy_booking(p_vehicle uuid,p_start timestamptz,p_end timestamptz) returns uuid
language plpgsql security definer set search_path=pg_catalog as $$
declare k uuid:=gen_random_uuid();
begin
 insert into public.bookings(id,vehicle_id,pickup_date,return_date,status) values(k,p_vehicle,p_start,p_end,'confirmed');
 return k;
end $$;
revoke all on function reservation_private.insert_legacy_booking(uuid,timestamptz,timestamptz) from public,anon,authenticated;

-- Returns: confirmed | already_confirmed | not_paid | needs_staff | no_order. Never raises for business conditions.
-- A payment that arrived after the order expired is real money but the vehicle may be gone: it needs a staff decision (p_honor_late) and is never auto-confirmed.
create function reservation_private.confirm_booking(p_request uuid,p_honor_late boolean default false) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare r reservation_private.requests%rowtype; o reservation_private.payment_orders%rowtype; q reservation_private.quotations%rowtype; paid bigint; k uuid; ex reservation_private.booking_confirmations%rowtype; why text;
begin
 select * into r from reservation_private.requests where id=p_request;
 if not found or r.status<>'approved' then return 'no_order'; end if;
 select * into o from reservation_private.payment_orders where request_id=r.id and version=r.version for update;
 if not found then return 'no_order'; end if;
 select * into ex from reservation_private.booking_confirmations where request_id=r.id;
 if found and ex.state='confirmed' then return 'already_confirmed'; end if;
 select coalesce(sum(counted_minor),0) into paid from reservation_private.payments where order_id=o.id and status='succeeded';
 if paid<o.amount_minor then return 'not_paid'; end if;
 select * into q from reservation_private.quotations where request_id=r.id;
 if not p_honor_late and exists(select 1 from reservation_private.payments where order_id=o.id and status='succeeded' and counted_minor>0 and review_reason='late_payment') then why:='late_payment';
 elsif not exists(select 1 from public.vehicles where id=r.vehicle_id and status='available') then why:='vehicle_unavailable'; end if;
 if why is null then
  begin
   -- release our own hold; the booking trigger then takes the permanent allocation. A conflict rolls both back.
   delete from reservation_private.allocations where id=q.allocation_id and booking_id is null;
   k:=reservation_private.insert_legacy_booking(r.vehicle_id,lower(r.period),upper(r.period));
  exception
   when exclusion_violation then why:='vehicle_unavailable';
   when others then why:='error';
  end;
 end if;
 if why is not null then
  insert into reservation_private.booking_confirmations(request_id,order_id,state,reason) values(r.id,o.id,'needs_staff',why)
   on conflict(request_id) do update set reason=excluded.reason,updated_at=clock_timestamp();
  return 'needs_staff';
 end if;
 insert into reservation_private.booking_confirmations(request_id,order_id,booking_id,state,confirmed_at) values(r.id,o.id,k,'confirmed',clock_timestamp())
  on conflict(request_id) do update set booking_id=excluded.booking_id,state='confirmed',reason=null,confirmed_at=excluded.confirmed_at,updated_at=clock_timestamp();
 insert into reservation_private.notification_outbox(request_id,version,event,channel,audience) values
  (r.id,r.version,'booking_confirmed','email','customer'),(r.id,r.version,'booking_confirmed','email','staff'),(r.id,r.version,'booking_confirmed','whatsapp','staff')
  on conflict do nothing;
 return 'confirmed';
end $$;
revoke all on function reservation_private.confirm_booking(uuid,boolean) from public,anon,authenticated;

-- Runs inside the payment transaction. It must never make recording real money fail.
create function reservation_private.after_payment_change() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare rid uuid; res text; o reservation_private.payment_orders%rowtype; paid bigint;
begin
 select * into o from reservation_private.payment_orders where id=new.order_id;
 rid:=o.request_id;
 begin
  if new.status='succeeded' and new.counted_minor>0 then
   res:=reservation_private.confirm_booking(rid);
  elsif new.status in ('refunded','disputed') then
   select coalesce(sum(counted_minor),0) into paid from reservation_private.payments where order_id=o.id and status='succeeded';
   if paid<o.amount_minor then
    update reservation_private.booking_confirmations set review_reason='payment_reversed',updated_at=clock_timestamp() where request_id=rid and state='confirmed';
   end if;
  end if;
 exception when others then
  begin
   insert into reservation_private.booking_confirmations(request_id,order_id,state,reason) values(rid,o.id,'needs_staff','error')
    on conflict(request_id) do nothing;
  exception when others then null; end;
 end;
 return null;
end $$;
revoke all on function reservation_private.after_payment_change() from public,anon,authenticated;
create trigger payments_after_change after insert or update of status,counted_minor on reservation_private.payments
 for each row execute function reservation_private.after_payment_change();

-- Staff: re-run the paid-in-full check. Cannot override payment; p_honor_late is the explicit decision to accept a verified late payment.
create function public.website_confirm_booking(p_id uuid,p_honor_late boolean default false) returns text
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 return reservation_private.confirm_booking(p_id,coalesce(p_honor_late,false));
end $$;

create function public.website_request_booking(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare c reservation_private.booking_confirmations%rowtype;
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 select * into c from reservation_private.booking_confirmations where request_id=p_id;
 if not found then return null; end if;
 return jsonb_build_object('state',c.state,'booking_id',c.booking_id,'reason',c.reason,'review',c.review_reason,'confirmed_at',c.confirmed_at);
end $$;
revoke all on function public.website_confirm_booking(uuid,boolean),public.website_request_booking(uuid) from public,anon,authenticated;
grant execute on function public.website_confirm_booking(uuid,boolean),public.website_request_booking(uuid) to authenticated;

-- Overview: real confirmed reservations count (all other metrics unchanged from website-payments.sql).
create or replace function public.website_overview_metrics() returns table(metric text, value bigint, available boolean)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('dashboard.read') then raise exception 'Forbidden'; end if;
 return query select * from (values
  ('new_enquiries'::text, null::bigint, false),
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
