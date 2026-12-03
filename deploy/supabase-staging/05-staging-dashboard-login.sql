-- STAGING ONLY. The dashboard checks a row in public.profiles after sign-in. A brand-new staging project has no such table, so this creates a minimal one
-- (only if it does not exist) and an OWNER profile for the staff user (the dashboard's own role names: owner, finance, manager, ops, intern, social_media; 'admin' is not one of them). Skip this file if the staging project already holds a copy of the legacy schema with profiles.
-- Replace <STAFF_USER_ID> (Authentication > Users) and <STAFF_NAME> / <STAFF_EMAIL>, then run. Contains no secrets. Website Operations access itself comes
-- from digital_private.memberships (04-owner-setup.sql), not from this table.
do $guard$ declare m record; begin
 if to_regclass('public.psk_environment') is null then raise exception 'Refusing to run: this database has no staging marker. Run 00-mark-staging.sql first (STAGING projects only).'; end if;
 select * into m from public.psk_environment;
 if m.name is distinct from 'staging' or m.project_ref = 'svijjousbophivmgsftm' then raise exception 'Refusing to run: this database is not marked as the staging project.'; end if;
end $guard$;
-- Columns match what the existing dashboard reads and writes on public.profiles (login, Super Admin, Finance PIN). A missing column makes the sign-in query fail,
-- the dashboard reports "no role assigned", signs the user out and the page loops back to login. Re-running this file repairs an older staging copy.
create table if not exists public.profiles (id uuid primary key references auth.users(id) on delete cascade, name text, role text, title text, email text, branch text, active boolean default true);
alter table public.profiles add column if not exists must_change_pw boolean not null default false;
alter table public.profiles add column if not exists backup_email text;
alter table public.profiles add column if not exists finance_pin_hash text;
alter table public.profiles add column if not exists pin_attempts integer not null default 0;
alter table public.profiles add column if not exists pin_locked_until timestamptz;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles enable row level security;
-- Explicit grants (Supabase no longer exposes new public tables to the Data API automatically): signed-in users may READ rows, nothing else; anon gets nothing.
revoke all on public.profiles from public,anon,authenticated;
grant select on public.profiles to authenticated;
do $$ begin if not exists(select 1 from pg_policies where schemaname='public' and tablename='profiles' and policyname='own profile (staging)') then
 create policy "own profile (staging)" on public.profiles for select to authenticated using (id=auth.uid()); end if; end $$;
do $$ declare uid text:='<STAFF_USER_ID>'; nm text:='<STAFF_NAME>'; em text:='<STAFF_EMAIL>'; begin
 if uid like '<%' or nm like '<%' or em like '<%' then raise exception 'Replace the placeholders first'; end if;
 insert into public.profiles(id,name,role,title,email,branch,active) values (uid::uuid,nm,'owner','Staging owner (synthetic)',em,'eldoret',true)
  on conflict (id) do update set name=excluded.name,email=excluded.email,role='owner',active=true,must_change_pw=false;
end $$;
do $chk$ declare miss text; begin
 select string_agg(c,', ') into miss from unnest(array['id','name','role','title','email','branch','active','must_change_pw','backup_email','finance_pin_hash','pin_attempts','pin_locked_until','created_at']) c
  where not exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name=c);
 if miss is not null then raise exception 'CHECK FAILED: profiles is missing columns the dashboard needs: %',miss; end if;
 if exists(select 1 from public.profiles where role not in ('owner','finance','manager','ops','intern','social_media')) then raise exception 'CHECK FAILED: a profile has a role the dashboard does not know'; end if;
 if not has_table_privilege('authenticated','public.profiles','select') then raise exception 'CHECK FAILED: authenticated cannot read profiles'; end if;
 if has_table_privilege('authenticated','public.profiles','insert') or has_table_privilege('authenticated','public.profiles','update') or has_table_privilege('authenticated','public.profiles','delete') then raise exception 'CHECK FAILED: authenticated can write profiles'; end if;
 if has_table_privilege('anon','public.profiles','select') then raise exception 'CHECK FAILED: anon can read profiles'; end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='profiles' and policyname='own profile (staging)') then raise exception 'CHECK FAILED: profile policy missing'; end if;
end $chk$;
select id,name,email,active,'grants OK' as grants from public.profiles;
