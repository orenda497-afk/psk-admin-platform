#!/bin/bash
# Local-only probe of the repository's RLS migration. Needs the local test Postgres (see /home/claude/pgstart.sh). Never touches Supabase.
# usage: run.sh <repo-root>   Output: a table of who can read what, for two scenarios.
set +e; R=${1:-.}; export PGHOST=${PGHOST:-/tmp} PGPORT=${PGPORT:-5433} PGUSER=${PGUSER:-postgres}
H=$(dirname "$0")
scenario(){ # $1 name  $2 = with-legacy-schema (1/0)
  psql -qAtc "drop database if exists psk_probe" -d postgres; psql -qAtc "create database psk_probe" -d postgres
  P="psql -q -v ON_ERROR_STOP=1 -d psk_probe"
  $P -f $H/stub-auth.sql >/dev/null 2>&1
  if [ "$2" = 1 ]; then
    # schema.sql has a table-order problem (vehicles references vehicle_owners before it exists), so it is applied twice with errors ignored,
    # as it would have been run piece by piece in practice. Tables and the "Allow all"/"open" policies are what matter here.
    for pass in 1 2; do psql -q -d psk_probe -f $R/src/lib/schema.sql >/dev/null 2>&1 || true; done
  fi
  $P -f $R/supabase/migrations/001_auth_and_rls.sql >/dev/null 2>&1
  if [ "$2" = 0 ]; then
    # fresh database: create the business tables with RLS enabled and NO legacy policies
    $P -c "create table if not exists vehicles(id uuid primary key default gen_random_uuid()); create table if not exists clients(id uuid primary key default gen_random_uuid(), name text);
      create table if not exists bookings(id uuid primary key default gen_random_uuid(), branch text, pickup_date timestamptz, return_date timestamptz, amount numeric, status text);
      create table if not exists expenses(id uuid primary key default gen_random_uuid(), date date, category text, description text, amount numeric, branch text);
      create table if not exists mpesa_transactions(id uuid primary key default gen_random_uuid(), date date, mpesa_ref text, amount numeric, name text);
      create table if not exists owner_payouts(id uuid primary key default gen_random_uuid(), owner_name text, period text);" >/dev/null
    $P -f $R/supabase/migrations/001_auth_and_rls.sql >/dev/null 2>&1
  fi
  $P -c "grant select,insert,update,delete on all tables in schema public to authenticated;" >/dev/null
  grep -v "owner_payouts select" $H/probe.sql | $P >/dev/null 2>&1
  echo "## Scenario: $1"
  echo "role | bookings(both branches) | expenses | mpesa | owner_payouts | can read other branch's booking | can INSERT expense"
  for u in a1:owner a2:finance a3:manager-kisumu a4:ops a5:intern; do
    id="00000000-0000-0000-0000-0000000000${u%%:*}"
    q="set role authenticated; select set_config('request.jwt.claim.sub','$id',false);
       select (select count(*) from bookings)||' | '||(select count(*) from expenses)||' | '||(select count(*) from mpesa_transactions)||' | '||(select count(*) from owner_payouts)||' | '||(select count(*) from bookings where branch='kisumu' and '$u' not like '%kisumu')"
    r=$($P -Atc "$q" | tail -1)
    ins=$($P -Atc "set role authenticated; select set_config('request.jwt.claim.sub','$id',false); insert into expenses(date,category,description,amount,branch) values (current_date,'probe','x',1,'eldoret')" 2>&1 | grep -q "row-level security" && echo no || echo YES)
    echo "${u#*:} | $r | $ins"
  done
}
scenario "legacy schema.sql applied first, then 001 (how the repo files say production was built)" 1
echo
scenario "001 on its own, no legacy policies (the migration's intended result)" 0
