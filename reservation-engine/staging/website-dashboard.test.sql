-- After the chain through website-dashboard.sql on a fresh database. Real rows only; checks counts, search/filter, status moves, permissions, audit.
create function pg_temp.fails(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
delete from digital_private.memberships;
insert into auth.users values ('00000000-0000-0000-0000-0000000000b1'),('00000000-0000-0000-0000-0000000000b2'),('00000000-0000-0000-0000-0000000000b3'),('00000000-0000-0000-0000-0000000000b4'),('00000000-0000-0000-0000-0000000000b5') on conflict do nothing;
insert into digital_private.memberships values
 ('00000000-0000-0000-0000-000000000001','owner',true,null),('00000000-0000-0000-0000-0000000000b1','reservations',true,null),
 ('00000000-0000-0000-0000-0000000000b2','social_media',true,null),('00000000-0000-0000-0000-0000000000b3','finance',true,null),('00000000-0000-0000-0000-0000000000b4','technical_admin',true,now()+interval '1 day');
-- enquiries: 5 countable (3 new, 1 in progress, 1 closed) + 1 spam
insert into reservation_private.enquiries(reference,kind,status,idempotency_key,name,email,contact_consent,consent_version,created_at) values
 ('ENQ-2026-000001','safari','new','key-000000000001a','Amina Test','a@example.invalid',true,'v1',now()-interval '5 hours'),
 ('ENQ-2026-000002','car_rental','new','key-000000000002a','Brian Test','b@example.invalid',true,'v1',now()-interval '4 hours'),
 ('ENQ-2026-000003','movers','new','key-000000000003a','Chao Test','c@example.invalid',true,'v1',now()-interval '3 hours'),
 ('ENQ-2026-000004','contact','in_progress','key-000000000004a','Dina Test','d@example.invalid',true,'v1',now()-interval '2 hours'),
 ('ENQ-2026-000005','service','closed','key-000000000005a','Eli Test','e@example.invalid',true,'v1',now()-interval '1 hours'),
 ('ENQ-2026-000006','contact','spam','key-000000000006a','Spam Bot','s@example.invalid',true,'v1',now());
-- requests A..I
create temp table rq(k text primary key,id uuid);
grant all on rq to public;
do $$ declare spec text[][]:=array[['A','requested','2027-01-01'],['B','approved','2027-02-01'],['C','rejected','2027-03-01'],['D','expired','2027-04-01'],['E','approved','2027-05-01'],['F','approved','2027-06-01'],['G','approved','2027-07-01'],['H','approved','2027-08-01'],['I','approved','2027-09-01']]; i int; rid uuid; oid uuid; bid uuid; st text;
begin
 for i in 1..array_length(spec,1) loop
  insert into reservation_private.requests(vehicle_id,period,status) values('00000000-0000-0000-0000-000000000001',tstzrange(spec[i][3]::timestamptz,spec[i][3]::timestamptz+interval '3 days'),spec[i][2]) returning id into rid;
  insert into rq values(spec[i][1],rid);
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
 insert into reservation_private.quotations(request_id,allocation_id,subtotal,tax,deposit,security_deposit,conditions_version,approved_by,expires_at) values((select id from rq where k='E'),gen_random_uuid(),400000,64000,100000,0,'v1','00000000-0000-0000-0000-000000000001',now()+interval '1 day');
 insert into reservation_private.payments(order_id,provider,provider_ref,status,amount_minor,currency,counted_minor,occurred_at) select id,'sandbox','ref-E','succeeded',464000,'KES',464000,now() from reservation_private.payment_orders where request_id=(select id from rq where k='E');
end $$;
-- studio rows
insert into studio_private.items(file_name,created_by,status,media_type,size_bytes) values
 ('10000000-0000-0000-0000-000000000001.jpg','00000000-0000-0000-0000-000000000001','published','image',1000),('10000000-0000-0000-0000-000000000002.jpg','00000000-0000-0000-0000-000000000001','published','image',1000),
 ('10000000-0000-0000-0000-000000000003.mp4','00000000-0000-0000-0000-000000000001','published','video',1000),('10000000-0000-0000-0000-000000000004.jpg','00000000-0000-0000-0000-000000000001','draft','image',1000);

-- 1. real counts, enquiries kept apart from reservations (routine access: no second factor)
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false), set_config('test.aal','aal1',false);
do $$ declare d jsonb:=public.website_dashboard(); begin
 if (d->'enquiries'->>'total')::int<>5 or (d->'enquiries'->>'new')::int<>3 or (d->'enquiries'->>'spam')::int<>1 or (d->'enquiries'->>'in_progress')::int<>1 or (d->'enquiries'->>'closed')::int<>1 then raise exception 'enquiry counts %',d->'enquiries'; end if;
 if jsonb_array_length(d->'enquiries'->'recent')<>5 or (d->'enquiries'->'recent'->0->>'reference')<>'ENQ-2026-000005' then raise exception 'recent enquiries order/spam %',d->'enquiries'->'recent'; end if;
 if (d->'requests'->>'awaiting_review')::int<>1 or (d->'requests'->>'rejected')::int<>1 or (d->'requests'->>'expired')::int<>1 then raise exception 'request counts %',d->'requests'; end if;
 if (d->'requests'->>'awaiting_customer_payment')::int<>1 then raise exception 'awaiting payment (B only) %',d->'requests'; end if;
 if (d->'reservations'->>'confirmed')::int<>1 or (d->'reservations'->>'active')::int<>1 or (d->'reservations'->>'completed')::int<>1 or (d->'reservations'->>'cancelled')::int<>1 or (d->'reservations'->>'needs_staff')::int<>1 then raise exception 'reservation counts %',d->'reservations'; end if;
 if (d->'studio'->>'published_photos')::int<>2 or (d->'studio'->>'published_videos')::int<>1 or (d->'studio'->>'drafts')::int<>1 then raise exception 'studio counts %',d->'studio'; end if;
end $$;
-- an empty system reports zeros, not invented numbers (checked by emptying a copy of the data inside a rolled-back block)
begin;
 delete from reservation_private.booking_confirmations; delete from reservation_private.enquiries; delete from studio_private.items;
 do $$ declare d jsonb:=public.website_dashboard(); begin if (d->'enquiries'->>'total')::int<>0 or (d->'reservations'->>'confirmed')::int<>0 or jsonb_array_length(d->'enquiries'->'recent')<>0 then raise exception 'empty dashboard not zero %',d; end if; end $$;
rollback;

-- 2. booking list: statuses, search, filter, paging, payments
do $$ declare n int; begin
 select count(*) into n from public.website_bookings(); if n<>9 then raise exception 'list size %',n; end if;
 if (select total_count from public.website_bookings(null,null,3,0) limit 1)<>9 or (select count(*) from public.website_bookings(null,null,3,0))<>3 then raise exception 'paging'; end if;
 if (select count(*) from public.website_bookings(null,null,3,3))<>3 then raise exception 'paging offset'; end if;
 if (select string_agg(display_status,',' order by customer_name) from public.website_bookings())<>'pending,awaiting_payment,rejected,expired,confirmed,completed,cancelled,needs_staff,active' then raise exception 'display statuses %',(select string_agg(display_status,',' order by customer_name) from public.website_bookings()); end if;
 if (select count(*) from public.website_bookings(null,'confirmed'))<>1 or (select count(*) from public.website_bookings(null,'pending'))<>1 or (select count(*) from public.website_bookings(null,'awaiting_payment'))<>1 then raise exception 'status filter'; end if;
 if (select count(*) from public.website_bookings('customer e'))<>1 or (select customer_name from public.website_bookings('e@example.invalid'))<>'Customer E' then raise exception 'search by name/email'; end if;
 if (select count(*) from public.website_bookings('%'))<>0 or (select count(*) from public.website_bookings('_'))<>0 then raise exception 'wildcards must be literal'; end if;
 if (select count(*) from public.website_bookings('#'||(select reference from reservation_private.requests where id=(select id from rq where k='C'))::text))<>1 then raise exception 'search by reference'; end if;
 if (select quote_total from public.website_bookings('Customer E'))<>464000 or (select paid_minor from public.website_bookings('Customer E'))<>464000 or (select paid_minor from public.website_bookings('Customer B'))<>0 then raise exception 'money columns'; end if;
 if pg_temp.fails($q$select * from public.website_bookings(null,'bogus')$q$) is not true then raise exception 'bad filter accepted'; end if;
 if pg_temp.fails($q$select * from public.website_bookings(repeat('x',101))$q$) is not true then raise exception 'long search accepted'; end if;
 if exists(select 1 from public.website_bookings() where vehicle is null or vehicle='') then raise exception 'vehicle label'; end if;
end $$;

-- 3. status moves
do $$ declare e uuid:=(select id from rq where k='E'); f uuid:=(select id from rq where k='F'); a uuid:=(select id from rq where k='A'); i uuid:=(select id from rq where k='I'); begin
 if pg_temp.fails(format('select public.website_booking_set_status(%L,%L)',e,'completed')) is not true then raise exception 'confirmed->completed allowed'; end if;
 if pg_temp.fails(format('select public.website_booking_set_status(%L,%L)',f,'active')) is not true then raise exception 'completed->active allowed'; end if;
 if pg_temp.fails(format('select public.website_booking_set_status(%L,%L)',a,'cancelled')) is not true then raise exception 'unconfirmed request changed'; end if;
 if pg_temp.fails(format('select public.website_booking_set_status(%L,%L)',e,'overdue')) is not true then raise exception 'overdue written'; end if;
 perform public.website_booking_set_status(e,'active');
 if (select booking_status from public.website_bookings('Customer E'))<>'active' then raise exception 'start failed'; end if;
 perform public.website_booking_set_status(e,'completed');
 if (select display_status from public.website_bookings('Customer E'))<>'completed' then raise exception 'complete failed'; end if;
 perform public.website_booking_set_status(i,'cancelled');
 if exists(select 1 from reservation_private.allocations al join reservation_private.booking_confirmations bc on bc.booking_id=al.booking_id where bc.request_id=i) then raise exception 'allocation not released on cancel'; end if;
 if (select count(*) from digital_private.audit_log where action='booking.status_changed')<>3 then raise exception 'status changes not audited'; end if;
 if exists(select 1 from digital_private.audit_log where action='booking.status_changed' and detail::text ~* 'example.invalid|Customer') then raise exception 'audit holds personal data'; end if;
end $$;

-- 4. who may do what
do $$ declare u text; e uuid:=(select id from rq where k='E'); begin
 -- reservations staff: read and manage, routine
 perform set_config('test.uid','00000000-0000-0000-0000-0000000000b1',false); perform set_config('test.aal','aal1',false);
 perform * from public.website_dashboard(); perform * from public.website_bookings();
 -- social media, finance, technical admin: no booking data
 foreach u in array array['00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000b4'] loop
  perform set_config('test.uid',u,false);
  if pg_temp.fails('select * from public.website_bookings()') is not true then raise exception '% read bookings',u; end if;
  if pg_temp.fails(format('select public.website_booking_set_status(%L,%L)',e,'cancelled')) is not true then raise exception '% changed status',u; end if;
 end loop;
 perform set_config('test.uid','00000000-0000-0000-0000-0000000000b2',false);
 if pg_temp.fails('select public.website_dashboard()') is not true then raise exception 'social media saw the dashboard'; end if;
 perform set_config('test.uid','00000000-0000-0000-0000-0000000000b4',false);
 if pg_temp.fails('select public.website_dashboard()') is not true then raise exception 'technical admin saw the dashboard'; end if;
 perform set_config('test.uid','',false);
 if pg_temp.fails('select public.website_dashboard()') is not true then raise exception 'anonymous dashboard'; end if;
 if has_function_privilege('anon','public.website_dashboard()','execute') or has_function_privilege('anon','public.website_bookings(text,text,integer,integer)','execute') or has_function_privilege('anon','public.website_booking_set_status(uuid,text)','execute') then raise exception 'anon can execute'; end if;
end $$;
select 'dashboard tests passed' as result;
