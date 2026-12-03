-- Run from a fresh database after the chain through website-reports.sql.
create temp table tk(name text primary key,val text);
create function pg_temp.tok(n text) returns text language sql as 'select val from tk where name=n';
create function pg_temp.ordr(n text) returns uuid language sql as 'select po.id from reservation_private.payment_orders po where po.request_id=n::uuid';
update public.vehicles set status='available';
insert into reservation_private.requests(id,vehicle_id,period,status) values
 ('88888888-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','[2095-01-01 08:00+00,2095-01-03 08:00+00)','requested'),
 ('88888888-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','[2095-02-01 08:00+00,2095-02-03 08:00+00)','requested'),
 ('88888888-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','[2095-03-01 08:00+00,2095-03-03 08:00+00)','requested'),
 ('88888888-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000002','[2095-04-01 08:00+00,2095-04-03 08:00+00)','requested'),
 ('88888888-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000001','[2095-05-01 08:00+00,2095-05-03 08:00+00)','requested'),
 ('88888888-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000001','[2095-06-01 08:00+00,2095-06-03 08:00+00)','requested');
insert into reservation_private.contacts(request_id,name,email) select id,'T','t@example.invalid' from reservation_private.requests;
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','owner',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
select set_config('test.aal','aal2',false) \gset
select public.website_activate_policy(1600,50000,'v1') \gset
select public.website_set_vehicle_rate('00000000-0000-0000-0000-000000000001',800000) \gset
select public.website_set_vehicle_rate('00000000-0000-0000-0000-000000000002',800000) \gset
update digital_private.memberships set role='reservations';
select public.website_approve_request('88888888-0000-0000-0000-000000000001',0,100000),public.website_approve_request('88888888-0000-0000-0000-000000000002',0,100000),public.website_approve_request('88888888-0000-0000-0000-000000000003',0,100000),public.website_approve_request('88888888-0000-0000-0000-000000000004',0,100000),public.website_approve_request('88888888-0000-0000-0000-000000000005',0,100000) \gset
select (public.website_issue_quote_link('88888888-0000-0000-0000-000000000001',1)->>'token') as t1 \gset
insert into tk values('t1',:'t1');
select (public.website_issue_quote_link('88888888-0000-0000-0000-000000000002',1)->>'token') as t2 \gset
insert into tk values('t2',:'t2');
select (public.website_issue_quote_link('88888888-0000-0000-0000-000000000003',1)->>'token') as t3 \gset
insert into tk values('t3',:'t3');
select (public.website_issue_quote_link('88888888-0000-0000-0000-000000000004',1)->>'token') as t4 \gset
insert into tk values('t4',:'t4');
select (public.website_issue_quote_link('88888888-0000-0000-0000-000000000005',1)->>'token') as t5 \gset
insert into tk values('t5',:'t5');
select public.customer_accept_quote(pg_temp.tok('t1')),public.customer_accept_quote(pg_temp.tok('t2')),public.customer_accept_quote(pg_temp.tok('t3')),public.customer_accept_quote(pg_temp.tok('t4')),public.customer_accept_quote(pg_temp.tok('t5')) \gset
-- order due 150000 each (deposit 100000 + security 50000); quote tax = 256000 (1600 bps of 1600000)
select public.payment_record_event('sandbox','r1',pg_temp.ordr('88888888-0000-0000-0000-000000000001'),'RP1',150000,'KES','succeeded',now()),
       public.payment_record_event('sandbox','r2',pg_temp.ordr('88888888-0000-0000-0000-000000000002'),'RP2',150000,'KES','succeeded',now()),
       public.payment_record_event('sandbox','r3',pg_temp.ordr('88888888-0000-0000-0000-000000000003'),'RP3',100000,'KES','succeeded',now()),
       public.payment_record_event('sandbox','r4',pg_temp.ordr('88888888-0000-0000-0000-000000000004'),'RP4',150000,'KES','succeeded',now()),
       public.payment_record_event('sandbox','r5',pg_temp.ordr('88888888-0000-0000-0000-000000000004'),'RP5',20000,'KES','succeeded',now()),
       public.payment_record_event('sandbox','r6',pg_temp.ordr('88888888-0000-0000-0000-000000000002'),'RP2',150000,'KES','refunded',now()) \gset
update digital_private.memberships set role='owner';
-- 1. funnel for a range covering today (cohort of requests received in range)
do $$ declare f jsonb:=public.website_funnel_report((now() at time zone 'Africa/Nairobi')::date-1,(now() at time zone 'Africa/Nairobi')::date+1); begin
 if f is distinct from jsonb_build_object('received',6,'approved',5,'rejected',0,'expired',0,'accepted_by_customer',5,'confirmed',3,'needs_staff',0,'conversion_bps',5000) then raise exception 'funnel wrong: %',f; end if;
end $$;
-- 2. money report (outstanding = unexpired orders with an unpaid balance, same definition as the overview metric: R2's refund re-opens its balance)
do $$ declare m jsonb:=public.website_money_report((now() at time zone 'Africa/Nairobi')::date-1,(now() at time zone 'Africa/Nairobi')::date+1); v jsonb; begin
 if (m->>'received_minor')::bigint is distinct from 400000 then raise exception 'received wrong: %',m->>'received_minor'; end if;
 if (m->>'refunded_minor')::bigint is distinct from 150000 then raise exception 'refunded wrong: %',m->>'refunded_minor'; end if;
 if (m->>'unreconciled_minor')::bigint is distinct from 20000 or (m->>'flagged_payments')::int is distinct from 1 then raise exception 'unreconciled wrong: %',m; end if;
 if (m->>'outstanding_count')::int is distinct from 3 or (m->>'outstanding_minor')::bigint is distinct from 350000 then raise exception 'outstanding wrong: %',m; end if;
 if (m->>'confirmed_quoted_tax_minor')::bigint is distinct from 768000 then raise exception 'quoted tax wrong: %',m->>'confirmed_quoted_tax_minor'; end if;
 if jsonb_array_length(m->'daily') is distinct from 1 or (m->'daily'->0->>'received_minor')::bigint is distinct from 400000 then raise exception 'daily wrong: %',m->'daily'; end if;
 select jsonb_object_agg(e->>'vehicle_id',e) into v from jsonb_array_elements(m->'by_vehicle') e;
 if (v->'00000000-0000-0000-0000-000000000001'->>'confirmed')::int is distinct from 2 or (v->'00000000-0000-0000-0000-000000000002'->>'confirmed')::int is distinct from 1 then raise exception 'by vehicle counts wrong: %',m->'by_vehicle'; end if;
 if (v->'00000000-0000-0000-0000-000000000001'->>'quoted_total_minor')::bigint is distinct from 3712000 or (v->'00000000-0000-0000-0000-000000000002'->>'quoted_total_minor')::bigint is distinct from 1856000 then raise exception 'quoted totals wrong: %',m->'by_vehicle'; end if;
 if (v->'00000000-0000-0000-0000-000000000001'->>'received_minor')::bigint is distinct from 150000 or (v->'00000000-0000-0000-0000-000000000002'->>'received_minor')::bigint is distinct from 150000 then raise exception 'by vehicle received wrong (refunded must not count): %',m->'by_vehicle'; end if;
end $$;
-- 3. a range with no activity is all zeros, not an error
do $$ declare m jsonb:=public.website_money_report('2001-01-01','2001-01-31'); f jsonb:=public.website_funnel_report('2001-01-01','2001-01-31'); begin
 if (m->>'received_minor')::bigint is distinct from 0 or m->'daily' is distinct from '[]'::jsonb or m->'by_vehicle' is distinct from '[]'::jsonb then raise exception 'empty money wrong: %',m; end if;
 if (f->>'received')::int is distinct from 0 or f->'conversion_bps' is distinct from 'null'::jsonb then raise exception 'empty funnel wrong: %',f; end if;
end $$;
-- 4. day boundaries use Nairobi time: a payment at 22:30 UTC belongs to the NEXT Nairobi day
do $$ declare o uuid:=pg_temp.ordr('88888888-0000-0000-0000-000000000003'); m jsonb; begin
 perform public.payment_record_event('sandbox','r7',o,'RP7',50000,'KES','succeeded','2094-12-31 22:30+00');
 m:=public.website_money_report('2095-01-01','2095-01-01');
 if (m->>'received_minor')::bigint is distinct from 50000 then raise exception 'Nairobi day boundary wrong: %',m->>'received_minor'; end if;
 if (m->'daily'->0->>'day') is distinct from '2095-01-01' then raise exception 'daily bucket must be the Nairobi day: %',m->'daily'; end if;
 m:=public.website_money_report('2094-12-31','2094-12-31');
 if (m->>'received_minor')::bigint is distinct from 0 then raise exception 'UTC day leaked: %',m->>'received_minor'; end if;
end $$;
-- 4b. a refund is reported on the day it happened, not the day of the original payment
do $$ declare o uuid:=pg_temp.ordr('88888888-0000-0000-0000-000000000003'); m jsonb; begin
 perform public.payment_record_event('sandbox','r8',o,'RP7',50000,'KES','refunded',now());
 m:=public.website_money_report('2095-01-01','2095-01-01');
 if (m->>'refunded_minor')::bigint is distinct from 0 or (m->>'received_minor')::bigint is distinct from 0 then raise exception 'refund attributed to the original payment day: %',m; end if;
 m:=public.website_money_report((now() at time zone 'Africa/Nairobi')::date-1,(now() at time zone 'Africa/Nairobi')::date+1);
 if (m->>'refunded_minor')::bigint is distinct from 200000 then raise exception 'refund missing on its own day: %',m->>'refunded_minor'; end if;
end $$;
-- 5. input validation
do $$ begin
 begin perform public.website_money_report('2026-02-01','2026-01-01'); raise exception 'reversed range accepted'; exception when others then if sqlerrm is distinct from 'Invalid range' then raise; end if; end;
 begin perform public.website_money_report('2020-01-01','2026-01-01'); raise exception 'huge range accepted'; exception when others then if sqlerrm is distinct from 'Invalid range' then raise; end if; end;
 begin perform public.website_funnel_report(null,'2026-01-01'); raise exception 'null accepted'; exception when others then if sqlerrm is distinct from 'Invalid range' then raise; end if; end;
end $$;
-- 6. permissions: money needs finance.read; counts need dashboard.read only
do $$ declare d1 date:=(now() at time zone 'Africa/Nairobi')::date-1; d2 date:=(now() at time zone 'Africa/Nairobi')::date+1; begin
 update digital_private.memberships set role='reservations';
 begin perform public.website_money_report(d1,d2); raise exception 'reservations read money'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 perform public.website_funnel_report(d1,d2);
 update digital_private.memberships set role='digital_admin';
 begin perform public.website_money_report(d1,d2); raise exception 'digital_admin read money'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 update digital_private.memberships set role='finance';
 perform public.website_money_report(d1,d2);
 update digital_private.memberships set role='technical_admin',expires_at=now()+interval '1 hour';
 begin perform public.website_funnel_report(d1,d2); raise exception 'technical read funnel'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 if has_function_privilege('anon','public.website_money_report(date,date)','execute') then raise exception 'anon can run report'; end if;
end $$;
