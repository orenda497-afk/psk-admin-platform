-- Staging only; run after allocation.sql. Trusted backend only.
create function reservation_private.convert_hold(p_hold uuid,p_booking uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare h reservation_private.allocations%rowtype; b public.bookings%rowtype;
begin
 select * into h from reservation_private.allocations where id=p_hold for update;
 if not found or h.booking_id is not null or h.expires_at<=clock_timestamp() then raise exception 'Invalid or expired hold'; end if;
 -- Existing booking ID must be a non-allocating draft/cancelled staging record.
 select * into b from public.bookings where id=p_booking for update;
 if not found or b.status is distinct from 'cancelled' or b.vehicle_id is distinct from h.vehicle_id or tstzrange(b.pickup_date,b.return_date,'[)') is distinct from h.period then raise exception 'Booking mismatch'; end if;
 delete from reservation_private.allocations where id=p_hold;
 update public.bookings set status='confirmed' where id=p_booking;
 -- Existing trigger creates the confirmed allocation in the same transaction.
 return p_booking;
end $$;
revoke all on function reservation_private.convert_hold(uuid,uuid) from public,anon,authenticated;
