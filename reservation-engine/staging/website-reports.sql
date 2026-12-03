-- Staging only. Online sales reports (screen G). Read-only.
-- Money is reported as RECEIVED (verified, counted payments), never as quoted. Quoted tax is shown separately and labelled as quoted:
-- no VAT is derived from payments because deposits are not tax invoices and the VAT rule is not yet approved by PSK.
-- Days are Africa/Nairobi calendar days. Vehicles are shown by id until the production vehicle table is reviewed.
begin;
alter table reservation_private.payments add column status_changed_at timestamptz not null default clock_timestamp();
create function reservation_private.payments_touch_status() returns trigger language plpgsql set search_path=pg_catalog as $$
begin if new.status is distinct from old.status then new.status_changed_at:=clock_timestamp(); end if; return new; end $$;
revoke all on function reservation_private.payments_touch_status() from public,anon,authenticated;
create trigger payments_status_changed before update of status on reservation_private.payments for each row execute function reservation_private.payments_touch_status();

-- Request funnel for requests RECEIVED in the range (a cohort), so every step uses the same denominator.
create function public.website_funnel_report(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare lo timestamptz; hi timestamptz; rec bigint; conf bigint;
begin
 if not public.digital_can('dashboard.read') then raise exception 'Forbidden'; end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'Invalid range'; end if;
 lo:=p_from::timestamp at time zone 'Africa/Nairobi'; hi:=(p_to+1)::timestamp at time zone 'Africa/Nairobi';
 select count(*) into rec from reservation_private.requests where created_at>=lo and created_at<hi;
 select count(*) into conf from reservation_private.requests r join reservation_private.booking_confirmations c on c.request_id=r.id and c.state='confirmed' where r.created_at>=lo and r.created_at<hi;
 return jsonb_build_object('received',rec,
  'approved',(select count(*) from reservation_private.requests where created_at>=lo and created_at<hi and status='approved'),
  'rejected',(select count(*) from reservation_private.requests where created_at>=lo and created_at<hi and status='rejected'),
  'expired',(select count(*) from reservation_private.requests where created_at>=lo and created_at<hi and status='expired'),
  'accepted_by_customer',(select count(*) from reservation_private.requests r where r.created_at>=lo and r.created_at<hi and exists(select 1 from reservation_private.payment_orders o where o.request_id=r.id)),
  'confirmed',conf,
  'needs_staff',(select count(*) from reservation_private.requests r join reservation_private.booking_confirmations c on c.request_id=r.id and c.state='needs_staff' where r.created_at>=lo and r.created_at<hi),
  'conversion_bps',case when rec>0 then (conf*10000/rec) else null end);
end $$;

-- Money report (owner/finance). Received money is by payment date; confirmed bookings by confirmation date.
create function public.website_money_report(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare lo timestamptz; hi timestamptz;
begin
 if not public.digital_can('finance.read') then raise exception 'Forbidden'; end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'Invalid range'; end if;
 lo:=p_from::timestamp at time zone 'Africa/Nairobi'; hi:=(p_to+1)::timestamp at time zone 'Africa/Nairobi';
 return jsonb_build_object(
  'received_minor',(select coalesce(sum(counted_minor),0) from reservation_private.payments where status='succeeded' and occurred_at>=lo and occurred_at<hi),
  'refunded_minor',(select coalesce(sum(counted_minor),0) from reservation_private.payments where status='refunded' and status_changed_at>=lo and status_changed_at<hi),
  'disputed_count',(select count(*) from reservation_private.payments where status='disputed' and status_changed_at>=lo and status_changed_at<hi),
  'unreconciled_minor',(select coalesce(sum(amount_minor-counted_minor),0) from reservation_private.payments where status='succeeded' and review_reason is not null and occurred_at>=lo and occurred_at<hi),
  'flagged_payments',(select count(*) from reservation_private.payments where review_reason is not null and occurred_at>=lo and occurred_at<hi),
  'outstanding_count',(select count(*) from reservation_private.payment_orders o where o.expires_at>clock_timestamp() and o.amount_minor>(select coalesce(sum(p.counted_minor),0) from reservation_private.payments p where p.order_id=o.id and p.status='succeeded')),
  'outstanding_minor',(select coalesce(sum(o.amount_minor-(select coalesce(sum(p.counted_minor),0) from reservation_private.payments p where p.order_id=o.id and p.status='succeeded')),0) from reservation_private.payment_orders o where o.expires_at>clock_timestamp() and o.amount_minor>(select coalesce(sum(p.counted_minor),0) from reservation_private.payments p where p.order_id=o.id and p.status='succeeded')),
  'confirmed_quoted_tax_minor',(select coalesce(sum(q.tax),0) from reservation_private.booking_confirmations c join reservation_private.quotations q on q.request_id=c.request_id where c.state='confirmed' and c.confirmed_at>=lo and c.confirmed_at<hi),
  'daily',coalesce((select jsonb_agg(jsonb_build_object('day',d.day,'received_minor',d.amt) order by d.day) from (select (occurred_at at time zone 'Africa/Nairobi')::date as day,sum(counted_minor) as amt from reservation_private.payments where status='succeeded' and counted_minor>0 and occurred_at>=lo and occurred_at<hi group by 1) d),'[]'::jsonb),
  'by_vehicle',coalesce((select jsonb_agg(jsonb_build_object('vehicle_id',v.vehicle_id,'confirmed',v.n,'quoted_total_minor',v.quoted,'received_minor',v.rec) order by v.n desc,v.vehicle_id) from (
     select r.vehicle_id,count(*) as n,sum(q.subtotal+q.tax) as quoted,
       sum((select coalesce(sum(p.counted_minor),0) from reservation_private.payments p join reservation_private.payment_orders o on o.id=p.order_id where o.request_id=r.id and p.status='succeeded')) as rec
     from reservation_private.booking_confirmations c join reservation_private.requests r on r.id=c.request_id join reservation_private.quotations q on q.request_id=r.id
     where c.state='confirmed' and c.confirmed_at>=lo and c.confirmed_at<hi group by r.vehicle_id) v),'[]'::jsonb));
end $$;
revoke all on function public.website_funnel_report(date,date),public.website_money_report(date,date) from public,anon,authenticated;
grant execute on function public.website_funnel_report(date,date),public.website_money_report(date,date) to authenticated;
commit;
