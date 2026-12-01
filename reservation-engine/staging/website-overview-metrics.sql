-- Staging only. Read-only Website Operations overview metrics (screen A).
-- Every metric is counted from real rows. A metric whose source table does not
-- exist yet is returned with available=false and value=NULL, never as a fake 0.
begin;
create function public.website_overview_metrics() returns table(metric text, value bigint, available boolean)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('dashboard.read') then raise exception 'Forbidden'; end if;
 return query select * from (values
  ('new_enquiries'::text, null::bigint, false),
  ('pending_booking_requests', (select count(*) from reservation_private.requests where status='requested'), true),
  ('quotations_awaiting_approval', null, false),
  ('approved_quotations', (select count(*) from reservation_private.requests where status='approved'), true),
  ('confirmed_online_reservations', null, false),
  ('verified_online_payments', null, false),
  ('outstanding_payments', null, false),
  ('failed_payments', null, false),
  ('notification_failures', (select count(*) from reservation_private.notification_outbox where status='failed'), true)
 ) as t(metric, value, available);
end $$;
revoke all on function public.website_overview_metrics() from public,anon,authenticated;
grant execute on function public.website_overview_metrics() to authenticated;
commit;
