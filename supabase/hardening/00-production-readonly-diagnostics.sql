-- 00 PRODUCTION READ-ONLY DIAGNOSTICS - FOR INDEPENDENT APPROVAL. NOT EXECUTED BY CLAUDE.
-- Run in the Supabase SQL editor. Every statement is a SELECT against system catalogues or returns counts only.
-- No customer, staff or financial record contents are returned; no PIN hashes, emails or amounts.
-- The whole script is wrapped in a READ ONLY transaction, so even a mistaken edit cannot write.
begin read only;

-- D1 Policies that actually exist (are the old "Allow all"/"open" policies still present?)
select tablename, policyname, permissive, roles, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2;
-- D2 Is RLS on for every table?
select c.relname as table_name, c.relrowsecurity as rls_on, c.relforcerowsecurity as rls_forced from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1;
-- D3 Table-level grants for anon / authenticated
select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon','authenticated') order by 1, 2, 3;
-- D4 Function definitions and who may execute them (anon/PUBLIC execute on SECURITY DEFINER functions)
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as security_definer, p.proacl::text as acl from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1;
-- D5 Triggers on public tables
select c.relname as table_name, t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal order by 1, 2;
-- D6 Columns (names and types only) of tables the migration touches
select table_name, column_name, data_type, is_nullable from information_schema.columns where table_schema = 'public'
 and table_name in ('profiles','bookings','vehicles','vehicle_owners','drivers','clients','reminders','expenses','mpesa_transactions','owner_payouts','audit_log','rental_agreements','psk_documents','handover_checklists','maintenance_logs','fuel_logs') order by 1, ordinal_position;
-- D7 Check constraints (allowed values of role, branch, status)
select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid) as definition from pg_constraint where contype = 'c' and connamespace = 'public'::regnamespace order by 1, 2;
-- D8 Staff accounts: counts by role / branch / active (no names, no emails)
select role, branch, active, count(*) as users from public.profiles group by 1, 2, 3 order by 1, 2, 3;
-- D9 Anyone with a Finance PIN set, and whether any account is locked (counts only)
select count(*) filter (where finance_pin_hash is not null) as pins_set, count(*) filter (where pin_locked_until > now()) as locked_now from public.profiles;
-- D10 Auth users with no profile, and profiles with must_change_pw still true (counts only)
select (select count(*) from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id)) as auth_users_without_profile,
       (select count(*) from public.profiles where must_change_pw) as must_change_pw_pending;
-- D11 Branch values present on branch-scoped tables (distinct values and counts only; reveals whether NULL / odd values exist before branch isolation is enabled)
select 'bookings' as t, branch, count(*) from public.bookings group by 2
union all select 'vehicles', branch, count(*) from public.vehicles group by 2
union all select 'clients', branch, count(*) from public.clients group by 2
union all select 'expenses', branch, count(*) from public.expenses group by 2 order by 1, 2;
-- D12 Row counts of audit_log and of rows with a user_id (is the audit trail being written at all?)
select count(*) as audit_rows, count(user_id) as audit_rows_with_user, min(created_at) as first, max(created_at) as last from public.audit_log;
-- D13 Does the schema match the repository? Tables that exist in production but are not in the hardening scope
select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
 and c.relname not in ('profiles','bookings','vehicles','vehicle_owners','drivers','clients','reminders','expenses','mpesa_transactions','owner_payouts','audit_log','rental_agreements','psk_documents','handover_checklists','maintenance_logs','fuel_logs') order by 1;
-- D14 Booking status distribution (counts only). Shows which statuses actually occur ('overdue' is never written by the app).
select status, count(*) from public.bookings group by 1 order by 1;
-- D15 Open bookings by timing bucket, in Nairobi wall-clock terms (counts only; stored digits are what staff typed, so they are read as local time).
select status,
  count(*) filter (where (pickup_date at time zone 'UTC')::date = (now() at time zone 'Africa/Nairobi')::date) as pickup_today,
  count(*) filter (where (return_date at time zone 'UTC')::date = (now() at time zone 'Africa/Nairobi')::date) as return_today,
  count(*) filter (where (return_date at time zone 'UTC') < (now() at time zone 'Africa/Nairobi')) as return_in_past,
  count(*) filter (where (pickup_date at time zone 'UTC') < (now() at time zone 'Africa/Nairobi')) as pickup_in_past
from public.bookings where status in ('confirmed','active','overdue') group by 1 order by 1;
-- D16 Confirmed bookings that were never started although the pickup time has passed by more than a day (how often staff skip the Start button)
select count(*) as confirmed_pickup_over_1_day_ago from public.bookings where status = 'confirmed' and (pickup_date at time zone 'UTC') < (now() at time zone 'Africa/Nairobi') - interval '1 day';
rollback;
