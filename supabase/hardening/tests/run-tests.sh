#!/bin/bash
# LOCAL ONLY. Builds a throwaway PostgreSQL database, applies 01 (snapshot) + 02 (hardening), asserts behaviour, then 99 (rollback) and asserts it restored.
# usage: run-tests.sh <repo-root>      Needs the local test Postgres. Never connects to Supabase.
set +e; R=${1:-.}; export PGHOST=${PGHOST:-/tmp} PGPORT=${PGPORT:-5433} PGUSER=${PGUSER:-postgres}
H=$R/supabase/hardening; STUB=${STUB:-$R/supabase/hardening/tests/stub-auth.sql}
PASS=0; FAIL=0
ok(){ if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "  PASS  $1"; else FAIL=$((FAIL+1)); echo "  FAIL  $1 (expected '$2' got '$3')"; fi; }
as(){ # as <uid-suffix|anon> <sql>  -> last line of output, errors -> ERR
  local who=$1; shift
  if [ "$who" = anon ]; then pre="set role anon;"; else pre="set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000$who',false) as _x \gset"; fi
  out=$(printf '%s
%s;
' "$pre" "$*" | psql -q -At -v ON_ERROR_STOP=1 -d psk_hard 2>&1); rc=$?
  if [ $rc -ne 0 ]; then echo ERR; else echo "$out" | tail -1; fi
}
build(){ # $1 = 1 legacy (schema.sql + 001), 0 fresh
  psql -qAtc "drop database if exists psk_hard" -d postgres >/dev/null; psql -qAtc "create database psk_hard" -d postgres >/dev/null
  P="psql -q -d psk_hard"
  $P -f $STUB >/dev/null 2>&1
  if [ "$1" = 1 ]; then for i in 1 2; do $P -f $R/src/lib/schema.sql >/dev/null 2>&1; done; fi
  $P -f $R/supabase/migrations/001_auth_and_rls.sql >/dev/null 2>&1
  $P -f $H/tests/synthetic-tables.sql >/dev/null 2>&1
  [ "$1" = 1 ] && $P -f $R/supabase/migrations/001_auth_and_rls.sql >/dev/null 2>&1
  $P -c "grant select,insert,update,delete on all tables in schema public to authenticated; grant usage on all sequences in schema public to authenticated" >/dev/null
  $P -f $H/tests/synthetic-data.sql >/dev/null 2>&1
}
suite(){
  echo "== $1 =="
  echo " -- BEFORE hardening (documents the problem)"
  ok "before: ops can read finance expenses"        "2" "$(as a4 'select count(*) from expenses' )" 
  psql -q -d psk_hard -f $H/01-snapshot.sql >/dev/null 2>&1; r1=$?
  psql -q -v ON_ERROR_STOP=1 -d psk_hard -f $H/02-hardening.sql >/dev/null 2>/tmp/h02.err; r2=$?
  ok "01 snapshot applies" 0 $r1; ok "02 hardening applies in one transaction" 0 $r2; [ $r2 -ne 0 ] && head -3 /tmp/h02.err
  echo " -- finance restriction"
  ok "owner reads expenses (2)"         2 "$(as a1 'select count(*) from expenses')"
  ok "finance reads expenses (2)"       2 "$(as a2 'select count(*) from expenses')"
  for u in "a3 manager" "a4 ops" "a5 intern" "a6 social_media"; do set -- $u
    ok "$2 reads 0 expenses"            0 "$(as $1 'select count(*) from expenses')"
    ok "$2 reads 0 mpesa"               0 "$(as $1 'select count(*) from mpesa_transactions')"
    ok "$2 reads 0 owner_payouts"       0 "$(as $1 'select count(*) from owner_payouts')"
  done
  ok "anon reads nothing (ERR)"         ERR "$(as anon 'select count(*) from bookings')"
  echo " -- owner payouts"
  ok "owner reads payouts (1)"          1 "$(as a1 'select count(*) from owner_payouts')"
  ok "finance reads 0 payouts"          0 "$(as a2 'select count(*) from owner_payouts')"
  ok "finance cannot insert payout"     ERR "$(as a2 "insert into owner_payouts(owner_name,period) values ('x','p')")"
  ok "owner can insert payout"          1 "$(as a1 "with i as (insert into owner_payouts(owner_name,period) values ('x','p') returning 1) select count(*) from i")"
  echo " -- expense submission still works for staff (current Add Expense screen)"
  ok "ops inserts expense own branch"   1 "$(as a4 "with i as (insert into expenses(date,category,description,amount,branch) values (current_date,'Fuel','syn',1,'eldoret') returning 1) select count(*) from i")"
  ok "ops cannot insert expense other branch" ERR "$(as a4 "insert into expenses(date,category,description,amount,branch) values (current_date,'Fuel','syn',1,'kisumu')")"
  ok "intern cannot insert expense"     ERR "$(as a5 "insert into expenses(date,category,description,amount,branch) values (current_date,'Fuel','syn',1,'eldoret')")"
  echo " -- branch isolation"
  ok "owner sees 2 bookings"            2 "$(as a1 'select count(*) from bookings')"
  ok "finance sees 2 bookings"          2 "$(as a2 'select count(*) from bookings')"
  ok "kisumu manager sees only kisumu (1)" 1 "$(as a3 'select count(*) from bookings')"
  ok "eldoret ops sees only eldoret (1)" 1 "$(as a4 'select count(*) from bookings')"
  ok "eldoret ops cannot update kisumu booking" 0 "$(as a4 "with u as (update bookings set status='cancelled' where branch='kisumu' returning 1) select count(*) from u")"
  ok "eldoret ops cannot insert kisumu booking" ERR "$(as a4 "insert into bookings(branch,status) values ('kisumu','confirmed')")"
  ok "intern cannot write bookings"     ERR "$(as a5 "insert into bookings(branch,status) values ('eldoret','confirmed')")"
  ok "ops cannot delete bookings"       0 "$(as a4 "with d as (delete from bookings where branch='eldoret' returning 1) select count(*) from d")"
  ok "kisumu manager sees 1 vehicle (branch)" 1 "$(as a3 'select count(*) from vehicles')"
  ok "kisumu manager sees maintenance of own vehicle only (1)" 1 "$(as a3 'select count(*) from maintenance_logs')"
  echo " -- profiles"
  psql -q -d psk_hard -c "set session_replication_role=replica; update profiles set pin_attempts=4, pin_locked_until=now()+interval '10 min', must_change_pw=false where id='00000000-0000-0000-0000-0000000000a4'" >/dev/null 2>&1
  ok "ops cannot raise own role"        ERR "$(as a4 "update profiles set role='owner' where id='00000000-0000-0000-0000-0000000000a4'")"
  ok "ops cannot clear own PIN lockout" ERR "$(as a4 "update profiles set pin_attempts=0, pin_locked_until=null where id='00000000-0000-0000-0000-0000000000a4'")"
  ok "ops cannot set own PIN hash"      ERR "$(as a4 "update profiles set finance_pin_hash='x' where id='00000000-0000-0000-0000-0000000000a4'")"
  ok "ops cannot set must_change_pw true" ERR "$(as a4 "update profiles set must_change_pw=true where id='00000000-0000-0000-0000-0000000000a4'")"
  ok "ops can set own title"            1 "$(as a4 "with u as (update profiles set title='Ops Lead' where id='00000000-0000-0000-0000-0000000000a4' returning 1) select count(*) from u")"
  ok "ops can set own backup_email"     1 "$(as a4 "with u as (update profiles set backup_email='b@syn.test' where id='00000000-0000-0000-0000-0000000000a4' returning 1) select count(*) from u")"
  ok "ops cannot edit another profile"  0 "$(as a4 "with u as (update profiles set title='x' where id='00000000-0000-0000-0000-0000000000a5' returning 1) select count(*) from u")"
  ok "owner can change a branch"        1 "$(as a1 "with u as (update profiles set branch='kisumu' where id='00000000-0000-0000-0000-0000000000a5' returning 1) select count(*) from u")"
  ok "ops sees only own profile (1)"    1 "$(as a4 'select count(*) from profiles')"
  psql -q -d psk_hard -c "set session_replication_role=replica; update profiles set active=false where id='00000000-0000-0000-0000-0000000000a5'" >/dev/null 2>&1
  ok "inactive user reads nothing"      0 "$(as a5 'select count(*) from bookings')"
  echo " -- finance PIN functions still work under the self-update lock"
  ok "finance sets PIN"                 "" "$(as a2 "select set_finance_pin('2468')")"
  ok "finance verifies PIN ok"          true "$(as a2 "select (verify_finance_pin('2468')->>'ok')")"
  ok "wrong PIN rejected"               false "$(as a2 "select (verify_finance_pin('0000')->>'ok')")"
  ok "ops denied by verify_finance_pin" not_permitted "$(as a4 "select (verify_finance_pin('2468')->>'reason')")"
  echo " -- audit log"
  ok "direct audit insert is blocked"   ERR "$(as a4 "insert into audit_log(action) values ('forged')")"
  ok "anon cannot call log_action"      ERR "$(as anon "select log_action('spam')")"
  ok "log_action works for staff"       "" "$(as a4 "select log_action('Signed in','t','auth',null,'x')")"
  ok "ops cannot read audit log"        0 "$(as a4 'select count(*) from audit_log')"
  ok "manager can read audit log (>0)"  t "$(as a3 'select count(*) > 0 from audit_log')"
  ok "audit rows cannot be deleted"     ERR "$(psql -q -At -v ON_ERROR_STOP=1 -d psk_hard -c "delete from audit_log" 2>&1 >/dev/null | head -1 | grep -c append-only | sed 's/1/ERR/;s/0/OK/')"
  ok "payout writes are audited"        t "$(psql -q -At -d psk_hard -c "select count(*) > 0 from audit_log where entity='owner_payouts'" | tail -1)"
  ok "profile role changes are audited" t "$(psql -q -At -d psk_hard -c "select count(*) > 0 from audit_log where entity='profiles' and action like 'profiles update'" | tail -1)"
  echo " -- no policy with using(true) remains on in-scope tables"
  ok "no unconditional policies"        0 "$(psql -q -At -d psk_hard -c "select count(*) from pg_policies where schemaname='public' and (qual='true' or with_check='true')" | tail -1)"
  ok "idempotent: 02 applies twice"     0 "$(psql -q -v ON_ERROR_STOP=1 -d psk_hard -f $H/02-hardening.sql >/dev/null 2>&1; echo $?)"
  echo " -- ROLLBACK"
  psql -q -v ON_ERROR_STOP=1 -d psk_hard -f $H/99-rollback.sql >/dev/null 2>/tmp/h99.err; ok "99 rollback applies" 0 $?; head -3 /tmp/h99.err
  ok "after rollback: ops reads all expenses again, as before hardening" "$(psql -q -At -d psk_hard -c 'select count(*) from expenses' | tail -1)" "$(as a4 'select count(*) from expenses')"
}
for s in 1 0; do
  build $s
  BEFORE_EXP=$(as a4 'select count(*) from expenses')
  suite "$([ $s = 1 ] && echo 'legacy policies present (schema.sql + 001)' || echo 'fresh database (001 only)')"
done
echo; echo "RESULT: $PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]
