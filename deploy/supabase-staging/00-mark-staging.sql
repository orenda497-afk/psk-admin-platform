-- PSK website: STEP 0. Marks THIS database as the PSK STAGING project. Every later staging file refuses to run unless this marker exists, so a file
-- pasted into the wrong project (for example production) does nothing. No secret is involved: the project reference is the 20-letter code in the
-- project address (https://<code>.supabase.co) and is not a secret.
-- Replace <STAGING_PROJECT_REF> below with the 20-letter code of PSK-Staging, then run the whole file.
-- The marker can only be created when: the code is well-formed, it is NOT the live dashboard project, and the legacy tables (if present) hold no rows.
-- (A production database always holds bookings and vehicles, so it can never be marked.) The edge functions later cross-check this marker against
-- the project address the platform itself supplies to them, so a wrong code is caught at runtime too.
do $mark$ declare ref text:='<STAGING_PROJECT_REF>'; n bigint; m record; begin
 if ref like '<%' then raise exception 'Replace <STAGING_PROJECT_REF> with the 20-letter code of the staging project first'; end if;
 if ref !~ '^[a-z]{20}$' then raise exception 'That is not a well-formed project reference (20 lower-case letters)'; end if;
 if ref = 'svijjousbophivmgsftm' then raise exception 'Refusing: that is the LIVE dashboard project'; end if;
 if to_regclass('public.bookings') is not null then execute 'select count(*) from public.bookings' into n; if n>0 then raise exception 'Refusing: this database already holds % bookings, so it does not look like an empty staging project',n; end if; end if;
 if to_regclass('public.vehicles') is not null then execute 'select count(*) from public.vehicles' into n; if n>0 then raise exception 'Refusing: this database already holds vehicles, so it does not look like an empty staging project'; end if; end if;
 if to_regclass('public.psk_environment') is not null then
  select * into m from public.psk_environment;
  if m.name is distinct from 'staging' or m.project_ref is distinct from ref then raise exception 'Refusing: this database is already marked differently (%, %)',m.name,m.project_ref; end if;
  return;
 end if;
 create table public.psk_environment (singleton boolean primary key default true check(singleton), name text not null check(name in ('staging','production')), project_ref text not null check(project_ref ~ '^[a-z]{20}$'), marked_at timestamptz not null default now());
 insert into public.psk_environment(name,project_ref) values ('staging',ref);
 alter table public.psk_environment enable row level security;
 revoke all on public.psk_environment from public,anon,authenticated;
 grant select on public.psk_environment to service_role;
end $mark$;
notify pgrst, 'reload schema';
select name,project_ref from public.psk_environment;
