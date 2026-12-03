do $$
declare v uuid := '00000000-0000-0000-0000-000000000001'; a timestamptz := now()+interval '2 days'; b timestamptz := now()+interval '3 days'; h uuid;
begin
 h:=reservation_private.create_hold(v,a,b);
 begin
  perform reservation_private.create_hold(v,a,b);
  raise exception 'FAIL overlap accepted';
 exception when exclusion_violation then null; end;
 perform reservation_private.create_hold(v,b,b+interval '1 day');
 begin
  insert into bookings values(gen_random_uuid(),v,a,b,'confirmed');
  raise exception 'FAIL staff overlap accepted';
 exception when exclusion_violation then null; end;
 update reservation_private.allocations set expires_at=now()-interval '1 minute' where id=h;
 insert into bookings values(gen_random_uuid(),v,a,b,'confirmed');
 begin
  perform reservation_private.create_hold(v,a,b);
  raise exception 'FAIL booking overlap accepted';
 exception when exclusion_violation then null; end;
 update bookings set status='cancelled' where vehicle_id=v;
 perform reservation_private.create_hold(v,a,b);
 if has_schema_privilege('anon','reservation_private','USAGE') or has_function_privilege('authenticated','reservation_private.create_hold(uuid,timestamptz,timestamptz)','EXECUTE') then raise exception 'FAIL permissions'; end if;
 raise notice 'PASS sequential allocation checks';
end $$;
