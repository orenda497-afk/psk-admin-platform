#!/bin/bash
# Parallel workers must never claim the same notification. Needs PG* env vars and a fresh database with the chain applied through website-notifications.sql.
set -u
REQ=ffffffff-2222-0000-0000-000000000001
psql -q -v ON_ERROR_STOP=1 <<SQL >/dev/null
insert into reservation_private.requests(id,vehicle_id,period,status) values('$REQ','00000000-0000-0000-0000-000000000001','[2096-05-01 08:00+00,2096-05-03 08:00+00)','requested');
insert into reservation_private.contacts(request_id,name,email) values('$REQ','Claim','c@example.invalid');
insert into reservation_private.staff_recipients(channel,address,set_by) select 'email','ops@example.invalid',id from auth.users limit 1 on conflict (channel) do update set address=excluded.address;
insert into reservation_private.notification_outbox(request_id,version,event,channel,audience) select '$REQ',1,'e'||g,'email','staff' from generate_series(1,30) g;
SQL
rm -rf /tmp/claims; mkdir /tmp/claims
for i in $(seq 1 8); do
  psql -tA -c "select id from public.notification_claim(10,120)" > /tmp/claims/$i.txt 2>/dev/null &
done
wait
total=$(cat /tmp/claims/*.txt | grep -c .)
distinct=$(cat /tmp/claims/*.txt | grep . | sort -u | wc -l)
echo "claimed=$total distinct=$distinct"
test "$total" -eq 30 && test "$distinct" -eq 30 || { echo "FAIL: each notification must be claimed exactly once"; exit 1; }
echo "CLAIM CONCURRENCY PASS"
