#!/bin/bash
# Concurrency test for verified payment recording. Needs PG* env vars and a database with the staging schema applied.
set -u
REQ=ffffffff-0000-0000-0000-000000000001
psql -q -v ON_ERROR_STOP=1 <<SQL
insert into reservation_private.requests(id,vehicle_id,period,status,version) values('$REQ','00000000-0000-0000-0000-000000000001','[2099-01-01,2099-01-02)','approved',1);
insert into reservation_private.payment_orders(request_id,version,amount_minor,expires_at) values('$REQ',1,100000,now()+interval '1 hour');
SQL
ORDER=$(psql -tA -c "select id from reservation_private.payment_orders where request_id='$REQ'")
# 1. twelve different payments of 20000 racing for a 100000 order
for i in $(seq 1 12); do
  psql -q -c "select public.payment_record_event('sandbox','c$i','$ORDER','CREF-$i',20000,'KES','succeeded',now())" >/dev/null 2>&1 &
done
wait
counted=$(psql -tA -c "select coalesce(sum(counted_minor),0) from reservation_private.payments where order_id='$ORDER' and status='succeeded'")
rows=$(psql -tA -c "select count(*) from reservation_private.payments where order_id='$ORDER'")
flagged=$(psql -tA -c "select count(*) from reservation_private.payments where order_id='$ORDER' and review_reason='overpayment'")
echo "counted=$counted rows=$rows flagged=$flagged"
test "$counted" -eq 100000 || { echo "FAIL: counted total must equal the amount due"; exit 1; }
test "$rows" -eq 12 || { echo "FAIL: every real payment must be recorded"; exit 1; }
test "$flagged" -eq 7 || { echo "FAIL: the 7 payments beyond the amount due must be flagged"; exit 1; }
# 2. the same event delivered 15 times at once records exactly once
for i in $(seq 1 15); do
  psql -q -c "select public.payment_record_event('sandbox','dup-1','$ORDER','CREF-DUP',5000,'KES','succeeded',now())" >/dev/null 2>&1 &
done
wait
dups=$(psql -tA -c "select count(*) from reservation_private.payments where provider_ref='CREF-DUP'")
evs=$(psql -tA -c "select count(*) from reservation_private.payment_events where event_id='dup-1'")
echo "dup payment rows=$dups event rows=$evs"
test "$dups" -eq 1 && test "$evs" -eq 1 || { echo "FAIL: duplicate delivery must be processed once"; exit 1; }
# 3. deterministic overlap: a slow transaction holds the order while a second payment arrives.
#    With the per-order lock the second waits and is capped; without it both would be counted in full.
REQ2=ffffffff-0000-0000-0000-000000000002
psql -q -v ON_ERROR_STOP=1 <<SQL
insert into reservation_private.requests(id,vehicle_id,period,status,version) values('$REQ2','00000000-0000-0000-0000-000000000001','[2099-02-01,2099-02-02)','approved',1);
insert into reservation_private.payment_orders(request_id,version,amount_minor,expires_at) values('$REQ2',1,100000,now()+interval '1 hour');
SQL
ORDER2=$(psql -tA -c "select id from reservation_private.payment_orders where request_id='$REQ2'")
psql -q -c "begin; select public.payment_record_event('sandbox','slow1','$ORDER2','SLOW-1',80000,'KES','succeeded',now()); select pg_sleep(2); commit;" >/dev/null 2>&1 &
sleep 0.7
psql -q -c "select public.payment_record_event('sandbox','slow2','$ORDER2','SLOW-2',80000,'KES','succeeded',now())" >/dev/null 2>&1
wait
counted2=$(psql -tA -c "select coalesce(sum(counted_minor),0) from reservation_private.payments where order_id='$ORDER2' and status='succeeded'")
echo "overlap counted=$counted2"
test "$counted2" -eq 100000 || { echo "FAIL: overlapping payments must not count more than the amount due"; exit 1; }
echo "CONCURRENCY PASS"
