-- SYNTHETIC demo data for the browser regression test and screenshots (never real people). Applied to a scratch database only.
delete from digital_private.memberships;
insert into auth.users values ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000a2') on conflict do nothing;
insert into digital_private.memberships values ('00000000-0000-0000-0000-0000000000a1','owner',true,null),('00000000-0000-0000-0000-0000000000a2','social_media',true,null);
-- enquiries: 5 countable (3 new, 1 in progress, 1 closed) + 1 spam
insert into reservation_private.enquiries(reference,kind,status,idempotency_key,name,email,contact_consent,consent_version,created_at) values
 ('ENQ-2026-000001','safari','new','key-000000000001a','Amina Test','a@example.invalid',true,'v1',now()-interval '5 hours'),
 ('ENQ-2026-000002','car_rental','new','key-000000000002a','Brian Test','b@example.invalid',true,'v1',now()-interval '4 hours'),
 ('ENQ-2026-000003','movers','new','key-000000000003a','Chao Test','c@example.invalid',true,'v1',now()-interval '3 hours'),
 ('ENQ-2026-000004','contact','in_progress','key-000000000004a','Dina Test','d@example.invalid',true,'v1',now()-interval '2 hours'),
 ('ENQ-2026-000005','service','closed','key-000000000005a','Eli Test','e@example.invalid',true,'v1',now()-interval '1 hours'),
 ('ENQ-2026-000006','contact','spam','key-000000000006a','Spam Bot','s@example.invalid',true,'v1',now());
-- requests A..I
do $$ declare spec text[][]:=array[['A','requested','2027-01-01'],['B','approved','2027-02-01'],['C','rejected','2027-03-01'],['D','expired','2027-04-01'],['E','approved','2027-05-01'],['F','approved','2027-06-01'],['G','approved','2027-07-01'],['H','approved','2027-08-01'],['I','approved','2027-09-01']]; i int; rid uuid; oid uuid; bid uuid; st text;
begin
 for i in 1..array_length(spec,1) loop
  insert into reservation_private.requests(vehicle_id,period,status) values('00000000-0000-0000-0000-000000000001',tstzrange(spec[i][3]::timestamptz,spec[i][3]::timestamptz+interval '3 days'),spec[i][2]) returning id into rid;
  
  insert into reservation_private.contacts(request_id,name,email,phone) values(rid,'Customer '||spec[i][1],lower(spec[i][1])||'@example.invalid','+254700000'||lpad(i::text,3,'0'));
  if spec[i][1] in ('E','F','G','H','I') then
   insert into reservation_private.payment_orders(request_id,version,amount_minor,expires_at) values(rid,1,500000,now()+interval '1 day') returning id into oid;
   if spec[i][1]='H' then insert into reservation_private.booking_confirmations(request_id,order_id,state,reason) values(rid,oid,'needs_staff','late_payment');
   else
    st:=case spec[i][1] when 'E' then 'confirmed' when 'F' then 'completed' when 'G' then 'cancelled' else 'active' end;
    insert into public.bookings(id,vehicle_id,pickup_date,return_date,status) values(gen_random_uuid(),'00000000-0000-0000-0000-000000000001',spec[i][3]::timestamptz,spec[i][3]::timestamptz+interval '3 days',st) returning id into bid;
    insert into reservation_private.booking_confirmations(request_id,order_id,booking_id,state,confirmed_at) values(rid,oid,bid,'confirmed',now());
   end if;
  end if;
 end loop;
 insert into reservation_private.quotations(request_id,allocation_id,subtotal,tax,deposit,security_deposit,conditions_version,approved_by,expires_at) values((select r.id from reservation_private.requests r join reservation_private.contacts c on c.request_id=r.id where c.name='Customer E'),gen_random_uuid(),400000,64000,100000,0,'v1','00000000-0000-0000-0000-000000000001',now()+interval '1 day');
 insert into reservation_private.payments(order_id,provider,provider_ref,status,amount_minor,currency,counted_minor,occurred_at) select id,'sandbox','ref-E','succeeded',464000,'KES',464000,now() from reservation_private.payment_orders where request_id=(select r.id from reservation_private.requests r join reservation_private.contacts c on c.request_id=r.id where c.name='Customer E');
end $$;
