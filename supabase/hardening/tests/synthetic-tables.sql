-- Tables for the FRESH scenario (RLS on, no legacy policies). IF NOT EXISTS so the legacy scenario keeps schema.sql's definitions.
create table if not exists public.vehicles(id uuid primary key default gen_random_uuid(), reg text unique not null, make text not null, model text not null, year int not null, branch text not null);
create table if not exists public.vehicle_owners(id uuid primary key default gen_random_uuid(), branch text, name text);
create table if not exists public.clients(id uuid primary key default gen_random_uuid(), branch text, name text);
create table if not exists public.drivers(id uuid primary key default gen_random_uuid(), branch text, name text);
create table if not exists public.bookings(id uuid primary key default gen_random_uuid(), branch text not null, pickup_date timestamptz not null, return_date timestamptz not null, status text, amount numeric);
create table if not exists public.reminders(id uuid primary key default gen_random_uuid(), branch text);
create table if not exists public.maintenance_logs(id uuid primary key default gen_random_uuid(), vehicle_id uuid);
create table if not exists public.fuel_logs(id uuid primary key default gen_random_uuid(), vehicle_id uuid);
create table if not exists public.expenses(id uuid primary key default gen_random_uuid(), date date, category text, description text, amount numeric, branch text, created_at timestamptz default now());
create table if not exists public.mpesa_transactions(id uuid primary key default gen_random_uuid(), date date, mpesa_ref text, amount numeric, name text, created_at timestamptz default now());
create table if not exists public.owner_payouts(id uuid primary key default gen_random_uuid(), owner_name text, period text, created_at timestamptz default now());
