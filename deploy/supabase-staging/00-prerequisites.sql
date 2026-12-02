-- PSK website enquiries: STAGING prerequisites. Run FIRST, on a STAGING Supabase project only.
-- The migration references two legacy tables, public.vehicles and public.bookings. If your staging project already holds a copy of the
-- production schema (recommended), SKIP this file. Otherwise this creates empty stand-ins with the production column names and types
-- (from the production column listing). It never alters an existing table.
do $$ begin
 if current_setting('psk.staging_confirm',true) is distinct from 'yes' then
  raise exception 'Refusing to run: this file is for a STAGING project. If you are certain, run:  select set_config(''psk.staging_confirm'',''yes'',false);  in the same session first.';
 end if;
end $$;
create table if not exists public.vehicles (id uuid primary key default gen_random_uuid(), status text not null default 'available');
create table if not exists public.bookings (
 id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), booking_ref text, branch text not null,
 client_id uuid, vehicle_id uuid references public.vehicles(id), driver_id uuid, trip_type text, pickup_date timestamptz, return_date timestamptz,
 pickup_location text, status text, amount numeric, amount_paid numeric, notes text, distance_band text, overnight_driver boolean,
 dropoff_location text, overnight boolean, overnight_nights integer);
