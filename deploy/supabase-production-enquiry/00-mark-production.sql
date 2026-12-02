-- PSK website enquiries (ENQUIRY-ONLY edition): STEP 0 for the LIVE project. NOT AUTHORISED TO RUN: prepared for technical review only.
-- Marks this database as the live production project so that the later files (and the edge functions) can tell production from staging.
-- It refuses unless the legacy tables exist and hold real rows (a staging or empty project cannot be marked production), and it only accepts the
-- live project reference. It creates one small table, public.psk_environment, closed to every API role except service_role (read).
do $mark$ declare n bigint; v bigint; m record; begin
 if to_regclass('public.bookings') is null or to_regclass('public.vehicles') is null then raise exception 'Refusing: the legacy bookings/vehicles tables are not here, so this is not the live project'; end if;
 execute 'select count(*) from public.bookings' into n; execute 'select count(*) from public.vehicles' into v;
 if n<1 or v<1 then raise exception 'Refusing: no bookings/vehicles found, so this does not look like the live project'; end if;
 if to_regclass('public.psk_environment') is not null then
  select * into m from public.psk_environment;
  if m.name is distinct from 'production' or m.project_ref is distinct from 'svijjousbophivmgsftm' then raise exception 'Refusing: this database is already marked differently'; end if;
  return;
 end if;
 create table public.psk_environment (singleton boolean primary key default true check(singleton), name text not null check(name in ('staging','production')), project_ref text not null check(project_ref ~ '^[a-z]{20}$'), marked_at timestamptz not null default now());
 insert into public.psk_environment(name,project_ref) values ('production','svijjousbophivmgsftm');
 alter table public.psk_environment enable row level security;
 revoke all on public.psk_environment from public,anon,authenticated;
 grant select on public.psk_environment to service_role;
end $mark$;
notify pgrst, 'reload schema';
select name,project_ref from public.psk_environment;
