-- 01 SNAPSHOT (read the README first). Run BEFORE 02-hardening.sql. Writes only to four new tables named security_snapshot_*.
-- It records today's policies, table grants, function definitions and triggers so 99-rollback.sql can put them back exactly.
-- Safe to run twice: the earlier snapshot is kept (a new run adds a new snapshot_id).
begin;
create table if not exists public.security_snapshot_meta (snapshot_id bigserial primary key, captured_at timestamptz not null default now(), captured_by text default current_user);
create table if not exists public.security_snapshot_policies (snapshot_id bigint, schemaname text, tablename text, policyname text, permissive text, roles text[], cmd text, qual text, with_check text, rls_enabled boolean);
create table if not exists public.security_snapshot_grants (snapshot_id bigint, grantee text, table_name text, privilege_type text);
create table if not exists public.security_snapshot_functions (snapshot_id bigint, proname text, identity_args text, definition text, acl text);
create table if not exists public.security_snapshot_triggers (snapshot_id bigint, tablename text, tgname text, definition text);
alter table public.security_snapshot_meta enable row level security;
alter table public.security_snapshot_policies enable row level security;
alter table public.security_snapshot_grants enable row level security;
alter table public.security_snapshot_functions enable row level security;
alter table public.security_snapshot_triggers enable row level security;
revoke all on public.security_snapshot_meta, public.security_snapshot_policies, public.security_snapshot_grants, public.security_snapshot_functions, public.security_snapshot_triggers from anon, authenticated;

with s as (insert into public.security_snapshot_meta default values returning snapshot_id)
insert into public.security_snapshot_policies
select s.snapshot_id, p.schemaname, p.tablename, p.policyname, p.permissive, p.roles::text[], p.cmd, p.qual, p.with_check, c.relrowsecurity
from s, pg_policies p join pg_class c on c.relname = p.tablename and c.relnamespace = 'public'::regnamespace
where p.schemaname = 'public' and p.tablename not like 'security_snapshot_%';

insert into public.security_snapshot_policies
select (select max(snapshot_id) from public.security_snapshot_meta), 'public', c.relname, null, null, null, null, null, null, c.relrowsecurity
from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname not like 'security_snapshot_%'
  and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname);

insert into public.security_snapshot_grants
select (select max(snapshot_id) from public.security_snapshot_meta), grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated') and table_name not like 'security_snapshot_%';

insert into public.security_snapshot_functions
select (select max(snapshot_id) from public.security_snapshot_meta), p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid), p.proacl::text
from pg_proc p where p.pronamespace = 'public'::regnamespace
  and p.proname in ('my_role','my_branch','is_finance','is_owner','can_write','log_action','set_finance_pin','verify_finance_pin','guard_profile_changes');

insert into public.security_snapshot_triggers
select (select max(snapshot_id) from public.security_snapshot_meta), c.relname, t.tgname, pg_get_triggerdef(t.oid)
from pg_trigger t join pg_class c on c.oid = t.tgrelid
where c.relnamespace = 'public'::regnamespace and not t.tgisinternal and c.relname not like 'security_snapshot_%';

select 'snapshot ' || max(snapshot_id) || ' taken: ' || (select count(*) from public.security_snapshot_policies where snapshot_id = (select max(snapshot_id) from public.security_snapshot_meta)) || ' policy rows, '
  || (select count(*) from public.security_snapshot_functions where snapshot_id = (select max(snapshot_id) from public.security_snapshot_meta)) || ' functions' as result from public.security_snapshot_meta;
commit;
