-- Run from a fresh database after: allocation, digital-auth, quotations, customer-lifecycle, website-overview-metrics, website-requests, website-pricing, website-quote-links, website-payments.
create temp table tk(name text primary key,val text);
create function pg_temp.tok(n text) returns text language sql as 'select val from tk where name=n';
create function pg_temp.ordr(n text) returns uuid language sql as 'select po.id from reservation_private.payment_orders po where po.request_id=n::uuid';
insert into reservation_private.requests(id,vehicle_id,period,status) values
 ('dddddddd-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','[2099-10-01 08:00+00,2099-10-03 08:00+00)','requested'),
 ('dddddddd-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','[2099-11-01 08:00+00,2099-11-03 08:00+00)','requested');
insert into reservation_private.contacts(request_id,name,email) values
 ('dddddddd-0000-0000-0000-000000000001','Asha Test','asha@example.invalid'),('dddddddd-0000-0000-0000-000000000002','Baraka Test','b@example.invalid');
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','owner',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
select set_config('test.aal','aal2',false) \gset
select public.website_activate_policy(1600,50000,'v1') \gset
select public.website_set_vehicle_rate('00000000-0000-0000-0000-000000000001',800000) \gset
update digital_private.memberships set role='reservations';
select public.website_approve_request('dddddddd-0000-0000-0000-000000000001',0,100000) \gset
select public.website_approve_request('dddddddd-0000-0000-0000-000000000002',0,100000) \gset
select (public.website_issue_quote_link('dddddddd-0000-0000-0000-000000000001',1)->>'token') as ta \gset
insert into tk values('ta',:'ta');
select (public.website_issue_quote_link('dddddddd-0000-0000-0000-000000000002',1)->>'token') as tb \gset
insert into tk values('tb',:'tb');
select public.customer_accept_quote(pg_temp.tok('ta')) \gset
select public.customer_accept_quote(pg_temp.tok('tb')) \gset
-- order 1 is due 150000 (deposit 100000 + security 50000)
-- 1. partial payment, duplicate event, duplicate reference
do $$ declare o uuid:=pg_temp.ordr('dddddddd-0000-0000-0000-000000000001'); r text; begin
 r:=public.payment_record_event('sandbox','e1',o,'REF-A',60000,'KES','succeeded',now());
 if r<>'recorded_succeeded' then raise exception 'first payment: %',r; end if;
 if public.payment_record_event('sandbox','e1',o,'REF-A',60000,'KES','succeeded',now())<>'duplicate_event' then raise exception 'duplicate event not detected'; end if;
 if public.payment_record_event('sandbox','e2',o,'REF-A',60000,'KES','succeeded',now())<>'duplicate_payment' then raise exception 'duplicate payment ref not detected'; end if;
 if (select count(*) from reservation_private.payments where order_id=o)<>1 then raise exception 'duplicates created rows'; end if;
 if (select sum(counted_minor) from reservation_private.payments where order_id=o)<>60000 then raise exception 'partial counted wrong'; end if;
end $$;
-- 2. completing the balance, then over-payment is flagged and not counted
do $$ declare o uuid:=pg_temp.ordr('dddddddd-0000-0000-0000-000000000001'); b jsonb; begin
 if public.payment_record_event('sandbox','e3',o,'REF-B',90000,'KES','succeeded',now())<>'recorded_succeeded' then raise exception 'balance payment'; end if;
 if public.payment_record_event('sandbox','e4',o,'REF-C',10000,'KES','succeeded',now())<>'recorded_review' then raise exception 'overpayment not flagged'; end if;
 if (select review_reason from reservation_private.payments where provider_ref='REF-C')<>'overpayment' or (select counted_minor from reservation_private.payments where provider_ref='REF-C')<>0 then raise exception 'overpayment row wrong'; end if;
 if (select sum(counted_minor) from reservation_private.payments where order_id=o and status='succeeded')<>150000 then raise exception 'counted exceeds due'; end if;
end $$;
-- 3. staff balance view (reservations role may read; amounts only, no gateway refs)
do $$ declare b jsonb; begin
 b:=public.website_request_payments('dddddddd-0000-0000-0000-000000000001');
 if (b->>'paid_minor')::bigint<>150000 or (b->>'outstanding_minor')::bigint<>0 or jsonb_array_length(b->'payments')<>3 then raise exception 'balance wrong: %',b; end if;
 if b::text like '%REF-%' then raise exception 'gateway refs leaked to booking staff'; end if;
 if public.website_request_payments('dddddddd-0000-0000-0000-000000000099') is not null then raise exception 'unknown request should be null'; end if;
end $$;
-- 4. mismatched replay, refund, dispute, unknown, failed-then-success, currency
do $$ declare o uuid:=pg_temp.ordr('dddddddd-0000-0000-0000-000000000001'); begin
 if public.payment_record_event('sandbox','e5',o,'REF-A',99999,'KES','succeeded',now())<>'ignored_mismatch' then raise exception 'mismatch accepted'; end if;
 if public.payment_record_event('sandbox','e6',o,'REF-B',90000,'KES','refunded',now())<>'status_updated' then raise exception 'refund not applied'; end if;
 if (public.website_request_payments('dddddddd-0000-0000-0000-000000000001')->>'outstanding_minor')::bigint<>90000 then raise exception 'refund must reopen balance'; end if;
 if public.payment_record_event('sandbox','e7',o,'REF-NOPE',500,'KES','disputed',now())<>'unknown_payment' then raise exception 'unknown dispute'; end if;
 if public.payment_record_event('sandbox','e8',o,'REF-F',1000,'KES','failed',now())<>'recorded_failed' then raise exception 'failed not recorded'; end if;
 if public.payment_record_event('sandbox','e9',o,'REF-F',1000,'KES','succeeded',now())<>'ignored_transition' then raise exception 'failed->succeeded allowed'; end if;
 if (select counted_minor from reservation_private.payments where provider_ref='REF-F')<>0 then raise exception 'failed counted'; end if;
 if public.payment_record_event('sandbox','e10',o,'REF-USD',100,'USD','succeeded',now())<>'recorded_review' or (select review_reason||counted_minor from reservation_private.payments where provider_ref='REF-USD')<>'currency_mismatch0' then raise exception 'currency not flagged'; end if;
end $$;
-- 5. invalid input and unknown order leave no trace
do $$ declare o uuid:=pg_temp.ordr('dddddddd-0000-0000-0000-000000000001'); before bigint; begin
 select count(*) into before from reservation_private.payment_events;
 begin perform public.payment_record_event('sandbox','x1',o,'R',0,'KES','succeeded',now()); raise exception 'zero amount accepted'; exception when others then if sqlerrm<>'Invalid event' then raise; end if; end;
 begin perform public.payment_record_event('sandbox','x2',o,'R',5,'kes','succeeded',now()); raise exception 'bad currency accepted'; exception when others then if sqlerrm<>'Invalid event' then raise; end if; end;
 begin perform public.payment_record_event('sandbox','x3',o,'R',5,'KES','paid',now()); raise exception 'bad status accepted'; exception when others then if sqlerrm<>'Invalid event' then raise; end if; end;
 begin perform public.payment_record_event('sandbox','x4','eeeeeeee-0000-0000-0000-000000000000','R',5,'KES','succeeded',now()); raise exception 'unknown order accepted'; exception when others then if sqlerrm<>'Unknown order' then raise; end if; end;
 begin perform public.payment_record_event('Bad Provider','x5',o,'R',5,'KES','succeeded',now()); raise exception 'bad provider accepted'; exception when others then if sqlerrm not like '%payment_events_provider_check%' then raise; end if; end;
 if (select count(*) from reservation_private.payment_events)<>before then raise exception 'failed calls left events'; end if;
end $$;
-- 6. late payment on an expired order is still recorded, counted and flagged
update reservation_private.payment_orders set expires_at=clock_timestamp()-interval '1 minute' where request_id='dddddddd-0000-0000-0000-000000000002';
do $$ declare o uuid:=pg_temp.ordr('dddddddd-0000-0000-0000-000000000002'); begin
 if public.payment_record_event('sandbox','L1',o,'REF-LATE',150000,'KES','succeeded',now())<>'recorded_review' then raise exception 'late not flagged'; end if;
 if (select review_reason||counted_minor from reservation_private.payments where provider_ref='REF-LATE')<>'late_payment150000' then raise exception 'late payment row wrong'; end if;
end $$;
-- 7. finance list: owner/finance + MFA only; shows gateway refs
update digital_private.memberships set role='reservations';
do $$ begin begin perform * from public.website_payments_list(); raise exception 'reservations read finance list'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
update digital_private.memberships set role='finance';
select set_config('test.aal','aal1',false) \gset
do $$ begin begin perform * from public.website_payments_list(); raise exception 'finance aal1 read'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
select set_config('test.aal','aal2',false) \gset
do $$ begin
 if (select count(*) from public.website_payments_list())<>(select count(*) from reservation_private.payments) then raise exception 'finance list incomplete'; end if;
 if not exists(select 1 from public.website_payments_list() where gateway_ref='REF-LATE' and review='late_payment' and reference is not null) then raise exception 'finance list content wrong'; end if;
end $$;
update digital_private.memberships set role='technical_admin',expires_at=now()+interval '1 hour';
do $$ begin
 begin perform * from public.website_payments_list(); raise exception 'technical read payments'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
 begin perform public.website_request_payments('dddddddd-0000-0000-0000-000000000001'); raise exception 'technical read balance'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
end $$;
-- 8. overview metrics are real counts
update digital_private.memberships set role='reservations',expires_at=null;
do $$ declare v bigint; begin
 select value into v from public.website_overview_metrics() where metric='verified_online_payments';
 if v<>(select count(*) from reservation_private.payments where status='succeeded') or v is null then raise exception 'verified metric wrong'; end if;
 select value into v from public.website_overview_metrics() where metric='failed_payments';
 if v<>1 then raise exception 'failed metric wrong: %',v; end if;
 select value into v from public.website_overview_metrics() where metric='outstanding_payments';
 if v<>1 then raise exception 'outstanding metric wrong: %',v; end if;
end $$;
-- 9. privileges: only service_role may record; nobody else can touch payments
do $$ begin
 if has_function_privilege('anon','public.payment_record_event(text,text,uuid,text,bigint,text,text,timestamptz)','EXECUTE') or has_function_privilege('authenticated','public.payment_record_event(text,text,uuid,text,bigint,text,text,timestamptz)','EXECUTE') then raise exception 'record exposed'; end if;
 if not has_function_privilege('service_role','public.payment_record_event(text,text,uuid,text,bigint,text,text,timestamptz)','EXECUTE') then raise exception 'service_role cannot record'; end if;
 if has_table_privilege('authenticated','reservation_private.payments','INSERT') or has_table_privilege('authenticated','reservation_private.payments','UPDATE') or has_table_privilege('authenticated','reservation_private.payments','SELECT') or has_table_privilege('anon','reservation_private.payment_events','SELECT') then raise exception 'payment tables reachable'; end if;
end $$;
