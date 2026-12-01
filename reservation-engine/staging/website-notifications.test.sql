-- Run from a fresh database after the chain through website-booking-confirmation.sql plus website-notifications.sql.
create temp table tk(name text primary key,val text);
create function pg_temp.tok(n text) returns text language sql as 'select val from tk where name=n';
insert into reservation_private.requests(id,vehicle_id,period,status) values
 ('99999999-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','[2097-10-01 08:00+00,2097-10-03 08:00+00)','requested');
insert into reservation_private.contacts(request_id,name,email,phone,whatsapp_consent) values('99999999-0000-0000-0000-000000000001','Neema Test','neema@example.invalid','+254700000001',false);
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','owner',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
select set_config('test.aal','aal2',false) \gset
select public.website_activate_policy(1600,50000,'v1') \gset
select public.website_set_vehicle_rate('00000000-0000-0000-0000-000000000001',800000) \gset
update digital_private.memberships set role='reservations';
select public.website_approve_request('99999999-0000-0000-0000-000000000001',0,100000) \gset
select (public.website_issue_quote_link('99999999-0000-0000-0000-000000000001',1)->>'token') as t1 \gset
insert into tk values('t1',:'t1');
select public.customer_accept_quote(pg_temp.tok('t1')) \gset
-- 1. claim resolves recipients server-side; staff rows with no configured address fail visibly
do $$ declare c record; n int:=0; begin
 for c in select * from reservation_private.notification_claim(10,120) loop
  n:=n+1;
  if c.channel is distinct from 'email' or c.audience is distinct from 'customer' or c.recipient is distinct from 'neema@example.invalid' or c.attempt is distinct from 1 or c.customer_name is distinct from 'Neema Test' then raise exception 'wrong claim: %',c; end if;
 end loop;
 if n is distinct from 1 then raise exception 'expected only the customer email, got %',n; end if;
 if (select count(*) from reservation_private.notification_outbox where status='failed' and last_error='no_recipient' and audience='staff')
    is distinct from 2 then raise exception 'unconfigured staff rows must fail visibly'; end if;
 if (select count(*) from reservation_private.notification_attempts where outcome='failed' and error_code='no_recipient') is distinct from 2 then raise exception 'attempts not logged'; end if;
 if exists(select 1 from reservation_private.notification_claim(10,120)) then raise exception 'leased row claimed twice'; end if;
end $$;
-- 2. owner configures staff recipient; reservations may re-queue failed rows, not set recipients
do $$ declare o uuid; begin
 begin perform public.website_set_staff_recipient('email','ops@example.invalid'); raise exception 'reservations set recipient'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 update digital_private.memberships set role='owner';
 begin perform public.website_set_staff_recipient('email',E'ops@example.invalid\nBcc: x@evil.invalid'); raise exception 'header injection accepted'; exception when others then if sqlerrm is distinct from 'Invalid recipient' then raise; end if; end;
 begin perform public.website_set_staff_recipient('sms','ops@example.invalid'); raise exception 'bad channel accepted'; exception when others then if sqlerrm is distinct from 'Invalid recipient' then raise; end if; end;
 perform public.website_set_staff_recipient('email','ops@example.invalid');
 if (select configured from public.website_staff_recipients() where channel='email') is not true or (select configured from public.website_staff_recipients() where channel='whatsapp') is not false then raise exception 'recipient status wrong'; end if;
 update digital_private.memberships set role='reservations';
 select id into o from reservation_private.notification_outbox where audience='staff' and channel='email';
 if public.website_retry_notification(o) is distinct from 'requeued' then raise exception 'retry failed'; end if;
 if public.website_retry_notification(o) is distinct from 'not_failed' then raise exception 'retry of pending accepted'; end if;
end $$;
-- 3. completion: stale attempts rejected; sent is final
do $$ declare c record; r text; cust uuid; begin
 select id into cust from reservation_private.notification_outbox where audience='customer';
 select * into c from reservation_private.notification_claim(10,120) where audience='staff';
 if c.recipient is distinct from 'ops@example.invalid' or c.attempt is distinct from 1 then raise exception 'staff claim wrong: %',c; end if;
 if reservation_private.notification_complete(c.id,c.attempt+1,true,null,null,'P1') is distinct from 'stale' then raise exception 'wrong attempt accepted'; end if;
 if reservation_private.notification_complete(c.id,c.attempt,true,null,null,'P1') is distinct from 'sent' then raise exception 'complete failed'; end if;
 if reservation_private.notification_complete(c.id,c.attempt,true,null,null,'P1') is distinct from 'stale' then raise exception 'double completion accepted'; end if;
 if reservation_private.notification_complete(c.id,c.attempt,false,'smtp_down',false,null) is distinct from 'stale' then raise exception 'sent row reverted'; end if;
 if (select status||':'||provider_ref from reservation_private.notification_outbox where id=c.id) is distinct from 'sent:P1' then raise exception 'sent state wrong'; end if;
end $$;
-- 4. retry with backoff, lease recovery, permanent failure and the attempt ceiling (customer email row)
do $$ declare cust uuid; c record; r text; i int; begin
 select id into cust from reservation_private.notification_outbox where audience='customer';
 update reservation_private.notification_outbox set locked_until=null,next_attempt_at=clock_timestamp() where id=cust;
 select * into c from reservation_private.notification_claim(10,120) where id=cust;
 if c.attempt is distinct from 2 then raise exception 'attempt count wrong: %',c.attempt; end if;
 if reservation_private.notification_complete(cust,c.attempt,false,'smtp_down',false,null) is distinct from 'retry' then raise exception 'transient not retried'; end if;
 if not exists(select 1 from reservation_private.notification_outbox where id=cust and status='pending' and next_attempt_at>clock_timestamp() and last_error='smtp_down') then raise exception 'backoff not set'; end if;
 if exists(select 1 from reservation_private.notification_claim(10,120) where id=cust) then raise exception 'claimed before backoff elapsed'; end if;
 -- crashed worker: lease expires, row is retried and the old attempt can no longer complete it
 update reservation_private.notification_outbox set next_attempt_at=clock_timestamp() where id=cust;
 select * into c from reservation_private.notification_claim(10,120) where id=cust;
 if c.attempt is distinct from 3 then raise exception 'attempt 3 expected'; end if;
 update reservation_private.notification_outbox set locked_until=clock_timestamp()-interval '1 second' where id=cust;
 select * into c from reservation_private.notification_claim(10,120) where id=cust;
 if c.attempt is distinct from 4 then raise exception 'lease recovery did not reclaim: %',c.attempt; end if;
 if reservation_private.notification_complete(cust,3,true,null,null,'OLD') is distinct from 'stale' then raise exception 'stale worker completed newer attempt'; end if;
 -- 5th failed attempt becomes permanent
 update reservation_private.notification_outbox set attempts=4,locked_until=null,next_attempt_at=clock_timestamp() where id=cust;
 select * into c from reservation_private.notification_claim(10,120) where id=cust;
 if c.attempt is distinct from 5 then raise exception 'attempt 5 expected'; end if;
 if reservation_private.notification_complete(cust,5,false,'smtp_down',false,null) is distinct from 'failed' then raise exception 'ceiling not enforced'; end if;
 -- crash loop: pending with 5 attempts and expired lease is failed by the claimer
 update reservation_private.notification_outbox set status='pending',attempts=5,locked_until=clock_timestamp()-interval '1 second',next_attempt_at=clock_timestamp() where id=cust;
 if exists(select 1 from reservation_private.notification_claim(10,120) where id=cust) then raise exception 'crash loop not stopped'; end if;
 if (select last_error from reservation_private.notification_outbox where id=cust) is distinct from 'max_attempts' or (select status from reservation_private.notification_outbox where id=cust) is distinct from 'failed' then raise exception 'max_attempts not recorded'; end if;
 -- permanent failure skips retries
 perform public.website_retry_notification(cust);
 select * into c from reservation_private.notification_claim(10,120) where id=cust;
 if reservation_private.notification_complete(cust,c.attempt,false,'invalid_address',true,null) is distinct from 'failed' then raise exception 'permanent not final'; end if;
end $$;
-- 6. WhatsApp to the customer only with recorded consent
do $$ declare w uuid; c record; begin
 insert into reservation_private.notification_outbox(request_id,version,event,channel,audience) values('99999999-0000-0000-0000-000000000001',1,'booking_confirmed','whatsapp','customer') returning id into w;
 perform * from reservation_private.notification_claim(10,120);
 if (select last_error from reservation_private.notification_outbox where id=w) is distinct from 'no_consent' or (select status from reservation_private.notification_outbox where id=w) is distinct from 'failed' then raise exception 'sent without consent'; end if;
 update reservation_private.contacts set whatsapp_consent=true where request_id='99999999-0000-0000-0000-000000000001';
 update reservation_private.notification_outbox set status='pending',attempts=0,last_error=null,next_attempt_at=clock_timestamp() where id=w;
 select * into c from reservation_private.notification_claim(10,120) where id=w;
 if c.recipient is distinct from '+254700000001' then raise exception 'consented whatsapp recipient wrong'; end if;
end $$;
-- 7. history exposes no addresses or text; permissions and input validation
do $$ declare h jsonb; begin
 h:=public.website_request_communications('99999999-0000-0000-0000-000000000001');
 if jsonb_array_length(h) is distinct from 4 then raise exception 'history size wrong: %',jsonb_array_length(h); end if;
 if h::text like '%example.invalid%' or h::text like '%254700%' or h::text like '%Neema%' then raise exception 'history leaks recipient data'; end if;
 begin perform reservation_private.notification_claim(0,120); raise exception 'bad limit'; exception when others then if sqlerrm is distinct from 'Invalid claim' then raise; end if; end;
 begin perform reservation_private.notification_claim(10,5); raise exception 'bad lease'; exception when others then if sqlerrm is distinct from 'Invalid claim' then raise; end if; end;
 begin perform reservation_private.notification_complete((select id from reservation_private.notification_outbox limit 1),1,false,'Bad Code!',false,null); raise exception 'free-text error accepted'; exception when others then if sqlerrm is distinct from 'Invalid result' then raise; end if; end;
 if has_function_privilege('anon','public.notification_claim(integer,integer)','execute') or has_function_privilege('authenticated','public.notification_claim(integer,integer)','execute')
  or has_function_privilege('authenticated','public.notification_complete(uuid,integer,boolean,text,boolean,text)','execute') or has_function_privilege('authenticated','reservation_private.notification_claim(integer,integer)','execute') then raise exception 'worker functions exposed'; end if;
 update digital_private.memberships set role='finance';
 begin perform public.website_retry_notification((select id from reservation_private.notification_outbox limit 1)); raise exception 'finance retried'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 update digital_private.memberships set role='technical_admin',expires_at=now()+interval '1 hour';
 begin perform public.website_request_communications('99999999-0000-0000-0000-000000000001'); raise exception 'technical read'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
end $$;
