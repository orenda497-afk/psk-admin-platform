-- Run from a fresh database after: allocation, digital-auth, quotations, customer-lifecycle, website-overview-metrics, website-requests, website-pricing, website-quote-links, website-payments, website-booking-confirmation.
create temp table tk(name text primary key,val text);
create function pg_temp.tok(n text) returns text language sql as 'select val from tk where name=n';
create function pg_temp.ordr(n text) returns uuid language sql as 'select po.id from reservation_private.payment_orders po where po.request_id=n::uuid';
insert into reservation_private.requests(id,vehicle_id,period,status) values
 ('eeeeeeee-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','[2099-10-01 08:00+00,2099-10-03 08:00+00)','requested'),
 ('eeeeeeee-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','[2099-11-01 08:00+00,2099-11-03 08:00+00)','requested'),
 ('eeeeeeee-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','[2099-12-01 08:00+00,2099-12-03 08:00+00)','requested'),
 ('eeeeeeee-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000001','[2099-09-01 08:00+00,2099-09-03 08:00+00)','requested'),
 ('eeeeeeee-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000001','[2099-08-01 08:00+00,2099-08-03 08:00+00)','requested');
insert into reservation_private.contacts(request_id,name,email) select id,'Test','t@example.invalid' from reservation_private.requests;
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','owner',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
select set_config('test.aal','aal2',false) \gset
select public.website_activate_policy(1600,50000,'v1') \gset
select public.website_set_vehicle_rate('00000000-0000-0000-0000-000000000001',800000) \gset
update digital_private.memberships set role='reservations';
select public.website_approve_request('eeeeeeee-0000-0000-0000-000000000001',0,100000),public.website_approve_request('eeeeeeee-0000-0000-0000-000000000002',0,100000),public.website_approve_request('eeeeeeee-0000-0000-0000-000000000003',0,100000),public.website_approve_request('eeeeeeee-0000-0000-0000-000000000004',0,100000),public.website_approve_request('eeeeeeee-0000-0000-0000-000000000005',0,100000) \gset
select (public.website_issue_quote_link('eeeeeeee-0000-0000-0000-000000000001',1)->>'token') as t1 \gset
insert into tk values('t1',:'t1');
select (public.website_issue_quote_link('eeeeeeee-0000-0000-0000-000000000002',1)->>'token') as t2 \gset
insert into tk values('t2',:'t2');
select (public.website_issue_quote_link('eeeeeeee-0000-0000-0000-000000000003',1)->>'token') as t3 \gset
insert into tk values('t3',:'t3');
select (public.website_issue_quote_link('eeeeeeee-0000-0000-0000-000000000004',1)->>'token') as t4 \gset
insert into tk values('t4',:'t4');
select (public.website_issue_quote_link('eeeeeeee-0000-0000-0000-000000000005',1)->>'token') as t5 \gset
insert into tk values('t5',:'t5');
select public.customer_accept_quote(pg_temp.tok('t1')),public.customer_accept_quote(pg_temp.tok('t2')),public.customer_accept_quote(pg_temp.tok('t3')),public.customer_accept_quote(pg_temp.tok('t4')),public.customer_accept_quote(pg_temp.tok('t5')) \gset
create temp table base as select count(*) n from public.bookings;
-- 1. partial payment never confirms; staff re-run cannot override
do $$ declare o uuid:=pg_temp.ordr('eeeeeeee-0000-0000-0000-000000000001'); begin
 perform public.payment_record_event('sandbox','b1',o,'BR-A',60000,'KES','succeeded',now());
 if exists(select 1 from reservation_private.booking_confirmations where request_id='eeeeeeee-0000-0000-0000-000000000001') then raise exception 'confirmed on partial payment'; end if;
 if public.website_confirm_booking('eeeeeeee-0000-0000-0000-000000000001') is distinct from 'not_paid' then raise exception 'staff override accepted'; end if;
 if (select count(*) from public.bookings) is distinct from (select n from base) then raise exception 'booking created while unpaid'; end if;
 if public.website_request_booking('eeeeeeee-0000-0000-0000-000000000001') is not null then raise exception 'phantom confirmation'; end if;
end $$;
-- 2. full payment confirms exactly once, takes over the hold, queues notifications
do $$ declare o uuid:=pg_temp.ordr('eeeeeeee-0000-0000-0000-000000000001'); r uuid:='eeeeeeee-0000-0000-0000-000000000001'; b uuid; c jsonb; begin
 perform public.payment_record_event('sandbox','b2',o,'BR-B',90000,'KES','succeeded',now());
 c:=public.website_request_booking(r);
 if c->>'state' is distinct from 'confirmed' then raise exception 'not confirmed: %',c; end if;
 b:=(c->>'booking_id')::uuid;
 if not exists(select 1 from public.bookings where id=b and status='confirmed' and vehicle_id='00000000-0000-0000-0000-000000000001' and pickup_date='2099-10-01 08:00+00' and return_date='2099-10-03 08:00+00') then raise exception 'booking row wrong'; end if;
 if not exists(select 1 from reservation_private.allocations where booking_id=b) then raise exception 'no permanent allocation'; end if;
 if exists(select 1 from reservation_private.allocations a join reservation_private.quotations q on q.allocation_id=a.id where q.request_id=r) then raise exception 'hold still present'; end if;
 if (select count(*) from reservation_private.notification_outbox where request_id=r and event='booking_confirmed') is distinct from 3 then raise exception 'notifications not queued once'; end if;
 -- replays and later events change nothing
 if public.payment_record_event('sandbox','b2',o,'BR-B',90000,'KES','succeeded',now()) is distinct from 'duplicate_event' then raise exception 'dup'; end if;
 perform public.payment_record_event('sandbox','b3',o,'BR-C',5000,'KES','succeeded',now());
 if public.website_confirm_booking(r) is distinct from 'already_confirmed' then raise exception 'rerun not idempotent'; end if;
 if (select count(*) from public.bookings) is distinct from (select n from base)+1 then raise exception 'duplicate booking'; end if;
 if (select count(*) from reservation_private.notification_outbox where request_id=r and event='booking_confirmed') is distinct from 3 then raise exception 'duplicate notifications'; end if;
end $$;
-- 3. refund after confirmation is flagged for staff, booking is NOT cancelled automatically
do $$ declare o uuid:=pg_temp.ordr('eeeeeeee-0000-0000-0000-000000000001'); r uuid:='eeeeeeee-0000-0000-0000-000000000001'; begin
 perform public.payment_record_event('sandbox','b4',o,'BR-B',90000,'KES','refunded',now());
 if public.website_request_booking(r)->>'review' is distinct from 'payment_reversed' then raise exception 'reversal not flagged'; end if;
 if not exists(select 1 from public.bookings where id=(public.website_request_booking(r)->>'booking_id')::uuid and status='confirmed') then raise exception 'booking auto-cancelled'; end if;
end $$;
-- 4. paid in full but the vehicle was taken meanwhile: money is kept and recorded, request flagged, staff can retry after it is freed
do $$ declare o uuid:=pg_temp.ordr('eeeeeeee-0000-0000-0000-000000000002'); r uuid:='eeeeeeee-0000-0000-0000-000000000002'; k uuid:=gen_random_uuid(); begin
 delete from reservation_private.allocations a using reservation_private.quotations q where q.allocation_id=a.id and q.request_id=r;
 insert into public.bookings values(k,'00000000-0000-0000-0000-000000000001','2099-11-01 08:00+00','2099-11-03 08:00+00','confirmed');
 create temp table if not exists blocker(id uuid); insert into blocker values(k);
 if public.payment_record_event('sandbox','b5',o,'BR-D',150000,'KES','succeeded',now()) is distinct from 'recorded_succeeded' then raise exception 'payment must still be recorded'; end if;
 if (select sum(counted_minor) from reservation_private.payments where order_id=o) is distinct from 150000 then raise exception 'payment not counted'; end if;
 if public.website_request_booking(r)->>'state' is distinct from 'needs_staff' or public.website_request_booking(r)->>'reason' is distinct from 'vehicle_unavailable' then raise exception 'not flagged: %',public.website_request_booking(r); end if;
 if public.website_confirm_booking(r) is distinct from 'needs_staff' then raise exception 'retry should still need staff'; end if;
end $$;
do $$ declare r uuid:='eeeeeeee-0000-0000-0000-000000000002'; begin
 delete from public.bookings where id=(select id from blocker);
 if public.website_confirm_booking(r) is distinct from 'confirmed' then raise exception 'retry after freeing failed'; end if;
 if public.website_request_booking(r)->>'state' is distinct from 'confirmed' or public.website_request_booking(r)->>'reason' is not null then raise exception 'state not cleared'; end if;
end $$;
-- 5. wrong currency never confirms; a late payment is verified money but needs an explicit staff decision
do $$ declare o uuid:=pg_temp.ordr('eeeeeeee-0000-0000-0000-000000000003'); r uuid:='eeeeeeee-0000-0000-0000-000000000003'; begin
 perform public.payment_record_event('sandbox','b7',o,'BR-F',150000,'USD','succeeded',now());
 if exists(select 1 from reservation_private.booking_confirmations where request_id=r) then raise exception 'foreign-currency payment confirmed a booking'; end if;
 if public.website_confirm_booking(r,true) is distinct from 'not_paid' then raise exception 'honor flag must not override missing payment'; end if;
 update reservation_private.payment_orders set expires_at=clock_timestamp()-interval '1 minute' where id=o;
 perform public.payment_record_event('sandbox','b6',o,'BR-E',150000,'KES','succeeded',now());
 if public.website_request_booking(r)->>'state' is distinct from 'needs_staff' or public.website_request_booking(r)->>'reason' is distinct from 'late_payment' then raise exception 'late payment not flagged: %',public.website_request_booking(r); end if;
 if public.website_confirm_booking(r) is distinct from 'needs_staff' then raise exception 'late payment confirmed without a decision'; end if;
 if exists(select 1 from public.bookings where pickup_date='2099-12-01 08:00+00') then raise exception 'booking created for late payment'; end if;
 if public.website_confirm_booking(r,true) is distinct from 'confirmed' then raise exception 'staff could not honour late payment'; end if;
 if (select count(*) from public.bookings where pickup_date='2099-12-01 08:00+00') is distinct from 1 then raise exception 'honoured booking missing'; end if;
end $$;
-- 5b. a refunded payment does not count towards 'paid in full'
do $$ declare o uuid:=pg_temp.ordr('eeeeeeee-0000-0000-0000-000000000005'); r uuid:='eeeeeeee-0000-0000-0000-000000000005'; begin
 perform public.payment_record_event('sandbox','c1',o,'BR-H',100000,'KES','succeeded',now());
 perform public.payment_record_event('sandbox','c2',o,'BR-H',100000,'KES','refunded',now());
 perform public.payment_record_event('sandbox','c3',o,'BR-I',60000,'KES','succeeded',now());
 if exists(select 1 from reservation_private.booking_confirmations where request_id=r) then raise exception 'refunded money counted as paid'; end if;
 if public.website_confirm_booking(r) is distinct from 'not_paid' then raise exception 'refunded money counted on staff re-run'; end if;
end $$;
-- 6. an internal failure while creating the booking never loses the payment
-- The real function is saved first and restored after this section, so later steps (and the concurrency test that runs in the same database) never see the stub.
select pg_get_functiondef('reservation_private.insert_legacy_booking(uuid,timestamptz,timestamptz)'::regprocedure) as legacy_def \gset
create or replace function reservation_private.insert_legacy_booking(p_vehicle uuid,p_start timestamptz,p_end timestamptz) returns uuid language plpgsql as $$ begin raise exception 'simulated legacy schema failure'; end $$;
do $$ declare o uuid:=pg_temp.ordr('eeeeeeee-0000-0000-0000-000000000004'); r uuid:='eeeeeeee-0000-0000-0000-000000000004'; begin
 if public.payment_record_event('sandbox','b8',o,'BR-G',150000,'KES','succeeded',now()) is distinct from 'recorded_succeeded' then raise exception 'payment lost on internal failure'; end if;
 if (select sum(counted_minor) from reservation_private.payments where order_id=o) is distinct from 150000 then raise exception 'payment not stored'; end if;
 if public.website_request_booking(r)->>'reason' is distinct from 'error' then raise exception 'failure not flagged'; end if;
 if exists(select 1 from reservation_private.allocations a join reservation_private.quotations q on q.allocation_id=a.id where q.request_id=r)=false then raise exception 'hold was lost on failed confirmation'; end if;
end $$;
:legacy_def
;
select 1/(case when pg_get_functiondef('reservation_private.insert_legacy_booking(uuid,timestamptz,timestamptz)'::regprocedure)=:'legacy_def' then 1 else 0 end) as legacy_function_restored;
-- 7. permissions
do $$ begin
 perform set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
 update digital_private.memberships set role='digital_admin';
 begin perform public.website_confirm_booking('eeeeeeee-0000-0000-0000-000000000001'); raise exception 'digital_admin confirmed'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 update digital_private.memberships set role='finance';
 begin perform public.website_confirm_booking('eeeeeeee-0000-0000-0000-000000000001'); raise exception 'finance confirmed'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 update digital_private.memberships set role='technical_admin',expires_at=now()+interval '1 hour';
 begin perform public.website_request_booking('eeeeeeee-0000-0000-0000-000000000001'); raise exception 'technical read'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 if has_function_privilege('anon','public.website_confirm_booking(uuid,boolean)','execute') or has_function_privilege('anon','reservation_private.confirm_booking(uuid,boolean)','execute') or has_function_privilege('authenticated','reservation_private.confirm_booking(uuid,boolean)','execute') then raise exception 'too many grants'; end if;
end $$;
-- 8. metrics show the real count
update digital_private.memberships set role='owner',expires_at=null;
do $$ begin
 if (select value from public.website_overview_metrics() where metric='confirmed_online_reservations') is distinct from 3 then raise exception 'confirmed metric wrong'; end if;
end $$;
