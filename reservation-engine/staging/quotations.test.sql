insert into digital_private.memberships(user_id,role,active) values('00000000-0000-0000-0000-000000000001','reservations',true);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
select set_config('test.aal','aal2',false);
insert into reservation_private.requests(id,vehicle_id,period) values
('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',tstzrange(now()+interval '2 days',now()+interval '3 days','[)')),
('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',tstzrange(now()+interval '2 days',now()+interval '3 days','[)'));
select reservation_private.approve_request('10000000-0000-0000-0000-000000000001',0,850000,136000,500000,100000,'test');
do $$ begin
 if (select count(*) from reservation_private.approval_events)<>1 then raise exception 'Missing audit'; end if;
 begin
 perform reservation_private.approve_request('10000000-0000-0000-0000-000000000002',0,850000,136000,500000,100000,'test');
 raise exception 'Overlap allowed';
 exception when exclusion_violation then null; end;
 if (select status from reservation_private.requests where reference=2)<>'requested' then raise exception 'Rollback failed'; end if;
end $$;
select reservation_private.reject_request('10000000-0000-0000-0000-000000000002',0,'Unavailable');
do $$ begin
 if (select count(*) from reservation_private.approval_events)<>2 then raise exception 'Missing rejection audit'; end if;
 if has_function_privilege('authenticated','reservation_private.approve_request(uuid,integer,bigint,bigint,bigint,bigint,text)','execute') then raise exception 'Public approval access'; end if;
end $$;
