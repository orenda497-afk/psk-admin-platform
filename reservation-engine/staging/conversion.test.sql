do $$
declare v uuid:='00000000-0000-0000-0000-000000000001'; a timestamptz:=now()+interval '20 days'; b timestamptz:=now()+interval '21 days'; h uuid; k uuid:=gen_random_uuid();
begin
 h:=reservation_private.create_hold(v,a,b);
 insert into bookings values(k,v,a,b,'cancelled');
 perform reservation_private.convert_hold(h,k);
 if not exists(select 1 from bookings where id=k and status='confirmed') or not exists(select 1 from reservation_private.allocations where booking_id=k) then raise exception 'Conversion failed'; end if;
 begin perform reservation_private.convert_hold(h,k); raise exception 'Replay accepted'; exception when raise_exception then if sqlerrm <> 'Invalid or expired hold' then raise; end if; end;
end $$;
