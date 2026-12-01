-- STAGING ONLY. Apply to a disposable copy after schema and RLS review.
begin;
create extension if not exists btree_gist;
create schema if not exists reservation_private;
revoke all on schema reservation_private from public, anon, authenticated;
create table reservation_private.allocations (
 id uuid primary key default gen_random_uuid(),
 vehicle_id uuid not null references public.vehicles(id),
 booking_id uuid unique references public.bookings(id) on delete cascade,
 period tstzrange not null,
 expires_at timestamptz,
 check (not isempty(period) and not lower_inf(period) and lower_inc(period) and not upper_inc(period)),
 check ((booking_id is null) = (expires_at is not null)),
 exclude using gist (vehicle_id with =, period with &&)
);
alter table reservation_private.allocations enable row level security;
revoke all on reservation_private.allocations from public, anon, authenticated;
-- Backfill fails closed if legacy bookings overlap. Overdue bookings block indefinitely.
insert into reservation_private.allocations(vehicle_id,booking_id,period)
select vehicle_id,id,tstzrange(pickup_date,case when status='overdue' then null else return_date end,'[)')
from public.bookings where vehicle_id is not null and status in ('confirmed','active','overdue');
create function reservation_private.sync_booking() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if tg_op='DELETE' then return old; end if;
 delete from reservation_private.allocations where booking_id=new.id;
 if new.vehicle_id is not null and new.status in ('confirmed','active','overdue') then
   if new.return_date <= new.pickup_date then raise exception 'Invalid booking interval'; end if;
   delete from reservation_private.allocations where vehicle_id=new.vehicle_id and booking_id is null and expires_at<=clock_timestamp();
   insert into reservation_private.allocations(vehicle_id,booking_id,period)
   values(new.vehicle_id,new.id,tstzrange(new.pickup_date,case when new.status='overdue' then null else new.return_date end,'[)'));
 end if;
 return new;
end $$;
revoke all on function reservation_private.sync_booking() from public,anon,authenticated;
create trigger reservation_sync_booking after insert or update of vehicle_id,pickup_date,return_date,status on public.bookings
for each row execute function reservation_private.sync_booking();
-- Only a trusted server may call this function; no public RPC grant.
create function reservation_private.create_hold(p_vehicle uuid,p_start timestamptz,p_end timestamptz)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare result uuid;
begin
 if p_start is null or p_end is null or p_start<clock_timestamp() or p_end<=p_start then raise exception 'Invalid interval'; end if;
 if not exists(select 1 from public.vehicles where id=p_vehicle and status='available') then raise exception 'Unavailable'; end if;
 delete from reservation_private.allocations where vehicle_id=p_vehicle and booking_id is null and expires_at<=clock_timestamp();
 insert into reservation_private.allocations(vehicle_id,period,expires_at)
 values(p_vehicle,tstzrange(p_start,p_end,'[)'),clock_timestamp()+interval '15 minutes') returning id into result;
 return result;
end $$;
revoke all on function reservation_private.create_hold(uuid,timestamptz,timestamptz) from public,anon,authenticated;
commit;
