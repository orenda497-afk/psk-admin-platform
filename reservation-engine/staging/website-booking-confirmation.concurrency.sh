#!/bin/bash
# Racing payments for one order must produce exactly ONE booking, one confirmation and one set of notifications.
# Needs PG* env vars and a fresh database with the chain applied through website-booking-confirmation.sql.
set -u
REQ=ffffffff-1111-0000-0000-000000000001
psql -q -v ON_ERROR_STOP=1 <<SQL >/dev/null
insert into reservation_private.requests(id,vehicle_id,period,status) values('$REQ','00000000-0000-0000-0000-000000000001','[2098-05-01 08:00+00,2098-05-03 08:00+00)','requested');
insert into reservation_private.contacts(request_id,name,email) values('$REQ','Race','r@example.invalid');
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','owner',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
select set_config('test.aal','aal2',false);
select public.website_activate_policy(1600,50000,'v1');
select public.website_set_vehicle_rate('00000000-0000-0000-0000-000000000001',800000);
update digital_private.memberships set role='reservations';
select public.website_approve_request('$REQ',0,100000);
create temp table t as select (public.website_issue_quote_link('$REQ',1)->>'token') tok;
select public.customer_accept_quote((select tok from t));
SQL
ORDER=$(psql -tA -c "select id from reservation_private.payment_orders where request_id='$REQ'")
for i in $(seq 1 12); do
  psql -q -c "select public.payment_record_event('sandbox','k$i','$ORDER','KREF-$i',20000,'KES','succeeded',now())" >/dev/null 2>&1 &
done
wait
bookings=$(psql -tA -c "select count(*) from public.bookings where pickup_date='2098-05-01 08:00+00'")
conf=$(psql -tA -c "select count(*) from reservation_private.booking_confirmations where request_id='$REQ' and state='confirmed'")
notes=$(psql -tA -c "select count(*) from reservation_private.notification_outbox where request_id='$REQ' and event='booking_confirmed'")
allocs=$(psql -tA -c "select count(*) from reservation_private.allocations where vehicle_id='00000000-0000-0000-0000-000000000001' and period && '[2098-05-01 08:00+00,2098-05-03 08:00+00)'::tstzrange")
echo "bookings=$bookings confirmations=$conf notifications=$notes allocations=$allocs"
test "$bookings" -eq 1 && test "$conf" -eq 1 && test "$notes" -eq 3 && test "$allocs" -eq 1 || { echo "FAIL: racing payments must confirm exactly once"; exit 1; }
echo "CONFIRMATION CONCURRENCY PASS"
