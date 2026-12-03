-- Run from a fresh database after the chain through website-technical.sql.
insert into auth.users values ('00000000-0000-0000-0000-0000000000a2'),('00000000-0000-0000-0000-0000000000a3');
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','owner',true,null),('00000000-0000-0000-0000-0000000000a3','finance',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
select set_config('test.aal','aal2',false) \gset
-- 1. owner grants, lists, extends and revokes; guards hold
do $$ declare e timestamptz; begin
 begin perform public.website_grant_technical_access('00000000-0000-0000-0000-0000000000a2',0); raise exception 'zero hours'; exception when others then if sqlerrm is distinct from 'Invalid grant' then raise; end if; end;
 begin perform public.website_grant_technical_access('00000000-0000-0000-0000-0000000000a2',169); raise exception 'over 7 days'; exception when others then if sqlerrm is distinct from 'Invalid grant' then raise; end if; end;
 begin perform public.website_grant_technical_access('00000000-0000-0000-0000-000000000001',24); raise exception 'self grant'; exception when others then if sqlerrm is distinct from 'Invalid grant' then raise; end if; end;
 begin perform public.website_grant_technical_access('00000000-0000-0000-0000-0000000000ff',24); raise exception 'unknown user'; exception when others then if sqlerrm is distinct from 'Unknown user' then raise; end if; end;
 begin perform public.website_grant_technical_access('00000000-0000-0000-0000-0000000000a3',24); raise exception 'overwrote finance role'; exception when others then if sqlerrm is distinct from 'User already has a role' then raise; end if; end;
 if (select role from digital_private.memberships where user_id='00000000-0000-0000-0000-0000000000a3') is distinct from 'finance' then raise exception 'finance role changed'; end if;
 e:=public.website_grant_technical_access('00000000-0000-0000-0000-0000000000a2',2);
 if e<=now()+interval '119 minutes' or e>now()+interval '121 minutes' then raise exception 'expiry wrong: %',e; end if;
 if (select count(*) from public.website_technical_members() where active)<>1 then raise exception 'member not listed'; end if;
end $$;
-- 2. technical admin: health only; sees no business data; cannot maintain beyond the two actions; cannot read the audit
select set_config('test.uid','00000000-0000-0000-0000-0000000000a2',false) \gset
do $$ declare h jsonb; f text; begin
 h:=public.system_health();
 if (select array_agg(k order by k) from jsonb_object_keys(h) k) is distinct from array['active_holds','checked_at','confirmations_needing_staff','expired_holds_unpurged','last_payment_event_at','notifications_failed','notifications_oldest_pending_seconds','notifications_pending','payment_events_last_hour','technical_access_expires_at'] then raise exception 'health must expose exactly the approved operational fields: %',h; end if;
 for i in 1..2 loop perform public.system_health(); end loop;
 if (select count(*) from digital_private.audit_log where action='system.health.viewed')<>1 then raise exception 'health views must be audited once per minute'; end if;
 foreach f in array array['public.website_audit_log(100)','public.website_technical_members()','public.website_request_list()','public.website_payments_list()','public.website_pricing_config()',
     'public.website_overview_metrics()','public.website_funnel_report(current_date-1,current_date)','public.website_money_report(current_date-1,current_date)',
     'public.website_request_detail(gen_random_uuid())','public.website_request_payments(gen_random_uuid())','public.website_request_booking(gen_random_uuid())',
     'public.website_request_communications(gen_random_uuid())','public.website_staff_recipients()','public.website_list_extras()'] loop
   begin execute 'select * from '||f; raise exception 'technical admin reached %',f;
   exception when others then if sqlerrm is distinct from 'Forbidden' then raise exception 'unexpected for %: %',f,sqlerrm; end if; end;
 end loop;
 foreach f in array array['public.website_confirm_booking(gen_random_uuid(),false)','public.website_retry_notification(gen_random_uuid())','public.website_set_staff_recipient(''email'',''x@example.invalid'')',
     'public.website_grant_technical_access(gen_random_uuid(),1)','public.website_revoke_technical_access(gen_random_uuid())','public.website_add_request_note(gen_random_uuid(),''x'')','public.website_reject_request(gen_random_uuid(),0,''x'')','public.website_approve_request(gen_random_uuid(),0,1000,array[]::text[])','public.website_issue_quote_link(gen_random_uuid(),1)','public.website_set_vehicle_rate(gen_random_uuid(),1000)','public.website_activate_policy(1600,0,''v'')'] loop
   begin execute 'select '||f; raise exception 'technical admin reached %',f;
   exception when others then if sqlerrm is distinct from 'Forbidden' then raise exception 'unexpected for %: %',f,sqlerrm; end if; end;
  end loop;
end $$;
-- 3. maintenance is audited and narrow
do $$ declare n integer; id1 uuid; begin
 insert into reservation_private.requests(id,vehicle_id,period,status) values('77777777-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','[2093-01-01 08:00+00,2093-01-02 08:00+00)','requested');
 insert into reservation_private.allocations(vehicle_id,period,expires_at) values('00000000-0000-0000-0000-000000000001','[2093-02-01 08:00+00,2093-02-02 08:00+00)',clock_timestamp()-interval '1 minute');
 insert into public.bookings values(gen_random_uuid(),'00000000-0000-0000-0000-000000000002','2093-03-01 08:00+00','2093-03-02 08:00+00','confirmed');
 if public.system_release_expired_holds()<>1 then raise exception 'expired hold not released'; end if;
 if not exists(select 1 from reservation_private.allocations where booking_id is not null and period && '[2093-03-01,2093-03-02)'::tstzrange) then raise exception 'booked allocation was released'; end if;
 if public.system_release_expired_holds()<>0 then raise exception 'second run should release nothing'; end if;
 insert into reservation_private.notification_outbox(request_id,version,event,channel,audience,status,last_error) values
  ('77777777-0000-0000-0000-000000000001',1,'a','email','customer','failed','no_sender'),
  ('77777777-0000-0000-0000-000000000001',1,'b','email','customer','failed','no_consent'),
  ('77777777-0000-0000-0000-000000000001',1,'c','email','customer','failed','invalid_address'),
  ('77777777-0000-0000-0000-000000000001',1,'d','email','customer','failed','max_attempts'),
  ('77777777-0000-0000-0000-000000000001',1,'e','email','customer','sent',null);
 if public.system_requeue_infrastructure_failures()<>2 then raise exception 'wrong rows requeued'; end if;
 if (select count(*) from reservation_private.notification_outbox where status='failed' and last_error in ('no_consent','invalid_address'))<>2 then raise exception 'consent/address failures must stay failed'; end if;
 if (select count(*) from reservation_private.notification_outbox where status='sent')<>1 then raise exception 'sent row touched'; end if;
 if (select (detail->>'count')::int from digital_private.audit_log where action='system.notifications_requeued')<>2 then raise exception 'maintenance not audited'; end if;
end $$;
-- 4. owner: audit is complete, append-only, and contains no personal data
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
do $$ declare a text; begin
 if (select count(*) from public.website_audit_log(100) where action in ('technical_access.granted','system.health.viewed','system.holds_released','system.notifications_requeued'))<5 then raise exception 'audit incomplete'; end if;
 select string_agg(detail::text,' ') into a from digital_private.audit_log;
 if a ~* '(@|example\.invalid)' then raise exception 'audit holds personal data'; end if;
 begin update digital_private.audit_log set action='x.y' where true; raise exception 'audit updated'; exception when others then if sqlerrm is distinct from 'Audit log is append-only' then raise; end if; end;
 begin delete from digital_private.audit_log; raise exception 'audit deleted'; exception when others then if sqlerrm is distinct from 'Audit log is append-only' then raise; end if; end;
 begin truncate digital_private.audit_log; raise exception 'audit truncated'; exception when others then if sqlerrm is distinct from 'Audit log is append-only' then raise; end if; end;
 begin perform public.website_audit_log(0); raise exception 'bad limit'; exception when others then if sqlerrm is distinct from 'Invalid limit' then raise; end if; end;
end $$;
-- 5. revoke ends access immediately; expiry also ends it
do $$ begin
 if public.website_revoke_technical_access('00000000-0000-0000-0000-0000000000a2') is not true then raise exception 'revoke failed'; end if;
 if public.website_revoke_technical_access('00000000-0000-0000-0000-0000000000a3') is not false then raise exception 'revoke touched a non-technical member'; end if;
 if (select role from digital_private.memberships where user_id='00000000-0000-0000-0000-0000000000a3')<>'finance' or (select active from digital_private.memberships where user_id='00000000-0000-0000-0000-0000000000a3') is not true then raise exception 'finance member changed by revoke'; end if;
end $$;
select set_config('test.uid','00000000-0000-0000-0000-0000000000a2',false) \gset
do $$ begin
 begin perform public.system_health(); raise exception 'revoked user still has access'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 update digital_private.memberships set active=true,expires_at=clock_timestamp()-interval '1 second' where user_id='00000000-0000-0000-0000-0000000000a2';
 begin perform public.system_release_expired_holds(); raise exception 'expired user still has access'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 update digital_private.memberships set expires_at=now()+interval '1 hour' where user_id='00000000-0000-0000-0000-0000000000a2';
 perform set_config('test.aal','aal1',false);
 begin perform public.system_health(); raise exception 'aal1 session has access'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
end $$;
-- 6. structural guards: every staff function checks permission; every customer/payment/worker function is service-role only
select set_config('test.aal','aal2',false) \gset
do $$ declare r record; begin
 for r in select p.proname,p.oid,pg_get_functiondef(p.oid) def from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'website\_%' or p.proname like 'system\_%') loop
  -- a thin wrapper is acceptable only if the reservation_private function it delegates to performs the check
  if r.def not like '%digital_can(%' and not exists(select 1 from pg_proc q join pg_namespace qn on qn.oid=q.pronamespace where qn.nspname='reservation_private' and r.def like '%reservation_private.'||q.proname||'(%' and case when q.prokind='f' then pg_get_functiondef(q.oid) end like '%digital_can(%') then raise exception 'staff function % has no permission check',r.proname; end if;
  if has_function_privilege('anon',r.oid,'execute') then raise exception 'anon can execute %',r.proname; end if;
 end loop;
 for r in select p.proname,p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'customer\_%' or p.proname like 'payment\_%' or p.proname like 'notification\_%') loop
  if has_function_privilege('anon',r.oid,'execute') or has_function_privilege('authenticated',r.oid,'execute') then raise exception 'service-only function % is exposed',r.proname; end if;
 end loop;
 for r in select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'system\_%' and pg_get_functiondef(p.oid) not like '%digital_can(''system.%' loop
  raise exception 'system function % must require a system.* permission',r.proname;
 end loop;
end $$;
