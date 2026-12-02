-- STAGING ONLY. The dashboard checks a row in public.profiles after sign-in. A brand-new staging project has no such table, so this creates a minimal one
-- (only if it does not exist) and a profile for the staff user. Skip this file if the staging project already holds a copy of the legacy schema with profiles.
-- Replace <STAFF_USER_ID> (Authentication > Users) and <STAFF_NAME> / <STAFF_EMAIL>, then run. Contains no secrets. Website Operations access itself comes
-- from digital_private.memberships (03-owner-setup.sql), not from this table.
do $$ begin
 if current_setting('psk.staging_confirm',true) is distinct from 'yes' then raise exception 'Refusing to run: STAGING only. Run select set_config(''psk.staging_confirm'',''yes'',false); in the same session first.'; end if;
end $$;
create table if not exists public.profiles (id uuid primary key references auth.users(id) on delete cascade, name text, role text, title text, email text, branch text, active boolean default true);
alter table public.profiles enable row level security;
do $$ begin if not exists(select 1 from pg_policies where schemaname='public' and tablename='profiles' and policyname='own profile (staging)') then
 create policy "own profile (staging)" on public.profiles for select to authenticated using (id=auth.uid()); end if; end $$;
do $$ declare uid text:='<STAFF_USER_ID>'; nm text:='<STAFF_NAME>'; em text:='<STAFF_EMAIL>'; begin
 if uid like '<%' or nm like '<%' or em like '<%' then raise exception 'Replace the placeholders first'; end if;
 insert into public.profiles(id,name,role,title,email,branch,active) values (uid::uuid,nm,'admin','Staging user',em,'eldoret',true)
  on conflict (id) do update set name=excluded.name,email=excluded.email,active=true;
end $$;
select id,name,email,active from public.profiles;
