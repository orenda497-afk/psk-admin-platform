create role anon;
create role authenticated;
create table public.vehicles(id uuid primary key,status text not null);
create table public.bookings(id uuid primary key,vehicle_id uuid references vehicles(id),pickup_date timestamptz not null,return_date timestamptz not null,status text);
insert into vehicles values ('00000000-0000-0000-0000-000000000001','available'),('00000000-0000-0000-0000-000000000002','service');
