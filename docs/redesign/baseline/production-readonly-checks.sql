-- READ-ONLY CHECKS for the production Supabase project. NOT executed by Claude. Run in the Supabase SQL editor.
-- These return structure and counts only: no customer, staff or financial records. Paste the results back (each as CSV) when done.

-- 1. Which row-level-security policies actually exist? (Answers SF-1, SF-4: are the old "open" / "Allow all" policies still there?)
select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public' order by tablename, policyname;

-- 2. Is row-level security switched on for every table?
select c.relname as table_name, c.relrowsecurity as rls_on, c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' order by 1;

-- 3. What can the browser key (anon) and a signed-in user (authenticated) do at table level?
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated') order by grantee, table_name, privilege_type;

-- 4. Columns of the tables not yet exported (needed to validate the badge definitions: reminders.category, profiles, etc.)
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in ('reminders','profiles','vehicles','vehicle_owners','drivers','clients','owner_payouts','expenses','audit_log','rental_agreements','handover_checklists','maintenance_logs','fuel_logs')
order by table_name, ordinal_position;

-- 5. Allowed values for booking and reminder status columns (check constraints)
select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid) as definition
from pg_constraint where contype = 'c' and conrelid::regclass::text in ('bookings','reminders','profiles','vehicles') order by 1, 2;

-- 6. Which roles and branches exist? (counts only)
select role, branch, count(*) as users from public.profiles group by role, branch order by role, branch;

-- 7. Do these functions exist? (names only)
select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and proname in ('my_role','my_branch','is_finance','is_owner','can_write','log_action','verify_finance_pin','set_finance_pin') order by 1;
