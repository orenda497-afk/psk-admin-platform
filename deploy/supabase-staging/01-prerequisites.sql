-- PSK website enquiries: STAGING prerequisites. Run SECOND (after 00-mark-staging.sql), on the STAGING Supabase project only.
-- The migration references two legacy tables, public.vehicles and public.bookings. If your staging project already holds a copy of the
-- production schema (recommended), SKIP this file. Otherwise this creates empty stand-ins with the production column names and types
-- (from the production column listing). It never alters an existing table.
do $guard$ declare m record; begin
 if to_regclass('public.psk_environment') is null then raise exception 'Refusing to run: this database has no staging marker. Run 00-mark-staging.sql first (STAGING projects only).'; end if;
 select * into m from public.psk_environment;
 if m.name is distinct from 'staging' or m.project_ref = 'svijjousbophivmgsftm' then raise exception 'Refusing to run: this database is not marked as the staging project.'; end if;
end $guard$;
create table if not exists public.vehicles (id uuid primary key default gen_random_uuid(), status text not null default 'available');
create table if not exists public.bookings (
 id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), booking_ref text, branch text not null,
 client_id uuid, vehicle_id uuid references public.vehicles(id), driver_id uuid, trip_type text, pickup_date timestamptz, return_date timestamptz,
 pickup_location text, status text, amount numeric, amount_paid numeric, notes text, distance_band text, overnight_driver boolean,
 dropoff_location text, overnight boolean, overnight_nights integer);
