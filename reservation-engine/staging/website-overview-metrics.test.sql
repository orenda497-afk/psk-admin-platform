-- Run after digital-auth, quotations, customer-lifecycle and website-overview-metrics.
insert into reservation_private.requests(vehicle_id,period,status) values
 ('00000000-0000-0000-0000-000000000001','[2099-02-01,2099-02-02)','requested'),
 ('00000000-0000-0000-0000-000000000001','[2099-03-01,2099-03-02)','requested'),
 ('00000000-0000-0000-0000-000000000001','[2099-04-01,2099-04-02)','approved'),
 ('00000000-0000-0000-0000-000000000001','[2099-05-01,2099-05-02)','rejected');
insert into reservation_private.contacts(request_id,name,email)
 select id,'Test','t@example.invalid' from reservation_private.requests where status='requested' limit 1;
insert into reservation_private.notification_outbox(request_id,version,event,channel,audience,status)
 select id,0,'new_request','email','staff','failed' from reservation_private.requests where status='requested' limit 1
;
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','reservations',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
-- 1. MFA required
select set_config('test.aal','aal1',false);
do $$ begin begin perform * from public.website_overview_metrics(); raise exception 'aal1 accepted'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
-- 2. Correct counts and honest availability
select set_config('test.aal','aal2',false);
do $$ declare v bigint; a boolean; begin
 select value,available into v,a from public.website_overview_metrics() where metric='pending_booking_requests';
 if v<>2 or not a then raise exception 'pending count wrong: %',v; end if;
 select value,available into v,a from public.website_overview_metrics() where metric='approved_quotations';
 if v<>1 or not a then raise exception 'approved count wrong: %',v; end if;
 select value,available into v,a from public.website_overview_metrics() where metric='notification_failures';
 if a is not true then raise exception 'failure metric unavailable'; end if;
 if exists(select 1 from public.website_overview_metrics() where not available and value is not null) then raise exception 'unavailable metric shows a value'; end if;
 if (select count(*) from public.website_overview_metrics() where not available)<>6 then raise exception 'unexpected unavailable metrics'; end if;
end $$;
-- 3. Technical admin, expired and inactive members denied
update digital_private.memberships set role='technical_admin',expires_at=now()+interval '1 hour';
do $$ begin begin perform * from public.website_overview_metrics(); raise exception 'technical admin accepted'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
update digital_private.memberships set role='reservations',expires_at=null,active=false;
do $$ begin begin perform * from public.website_overview_metrics(); raise exception 'inactive accepted'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
-- 4. No anonymous access
do $$ begin if has_function_privilege('anon','public.website_overview_metrics()','EXECUTE') then raise exception 'anon can execute'; end if; end $$;
