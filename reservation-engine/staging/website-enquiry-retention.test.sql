-- Run on a fresh database with the FULL chain (through website-technical.sql) plus website-enquiry-retention.sql.
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','owner',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
select set_config('test.aal','aal2',false) \gset
do $$ declare r jsonb; i int; begin
 for i in 1..5 loop
  r:=reservation_private.enquiry_submit('ret-key-'||lpad(i::text,10,'0'),'contact','Ret '||i,'ret'||i||'@example.invalid',null,'hello','{}'::jsonb,true,false,'v1',lpad((900+i)::text,64,'0'),null);
  if r->>'ok' is distinct from 'true' then raise exception 'setup: %',r; end if;
 end loop;
 -- 1 new(old), 2 answered(old), 3 closed(old), 4 spam(recent), 5 in_progress(old)
 update reservation_private.enquiries set status='answered' where idempotency_key='ret-key-0000000002';
 update reservation_private.enquiries set status='closed' where idempotency_key='ret-key-0000000003';
 update reservation_private.enquiries set status='spam' where idempotency_key='ret-key-0000000004';
 update reservation_private.enquiries set status='in_progress' where idempotency_key='ret-key-0000000005';
 update reservation_private.enquiries set created_at=clock_timestamp()-interval '800 days',updated_at=clock_timestamp()-interval '800 days' where idempotency_key<>'ret-key-0000000004';
 update reservation_private.enquiry_events set at=clock_timestamp()-interval '800 days' where enquiry_id in (select id from reservation_private.enquiries where idempotency_key<>'ret-key-0000000004');
end $$;
-- 1b. age is measured from LAST ACTIVITY, not creation: two more finished enquiries created 800 days ago, one updated recently, one with a recent staff note
do $$ declare r jsonb; id2 uuid; id3 uuid; begin
 r:=reservation_private.enquiry_submit('ret-key-0000000006','contact','Ret 6','ret6@example.invalid',null,'hello','{}'::jsonb,true,false,'v1',lpad('906',64,'0'),null);
 r:=reservation_private.enquiry_submit('ret-key-0000000007','contact','Ret 7','ret7@example.invalid',null,'hello','{}'::jsonb,true,false,'v1',lpad('907',64,'0'),null);
 update reservation_private.enquiries set status='answered',created_at=clock_timestamp()-interval '800 days',updated_at=clock_timestamp()-interval '10 days' where idempotency_key='ret-key-0000000006';
 update reservation_private.enquiries set status='closed',created_at=clock_timestamp()-interval '800 days',updated_at=clock_timestamp()-interval '800 days' where idempotency_key='ret-key-0000000007';
 update reservation_private.enquiry_events set at=clock_timestamp()-interval '800 days' where enquiry_id in (select id from reservation_private.enquiries where idempotency_key in ('ret-key-0000000006','ret-key-0000000007'));
 insert into reservation_private.enquiry_events(enquiry_id,actor,action,detail) select id,null,'note','recent follow-up' from reservation_private.enquiries where idempotency_key='ret-key-0000000007';
end $$;
-- 1. refuses a dangerous or malformed request
do $$ begin
 begin perform reservation_private.enquiry_retention_purge(interval '1 day'); raise exception 'accepted 1 day'; exception when others then if sqlerrm<>'Invalid period' then raise; end if; end;
 begin perform reservation_private.enquiry_retention_purge(null); raise exception 'accepted null'; exception when others then if sqlerrm<>'Invalid period' then raise; end if; end;
 begin perform reservation_private.enquiry_retention_purge(interval '100 days',array['new']); raise exception 'accepted new'; exception when others then if sqlerrm<>'Invalid status' then raise; end if; end;
 begin perform reservation_private.enquiry_retention_purge(interval '100 days','{}'); raise exception 'accepted empty'; exception when others then if sqlerrm<>'Invalid status' then raise; end if; end;
 if (select count(*) from reservation_private.enquiries)<>7 then raise exception 'a refused call deleted data'; end if;
end $$;
-- 2. deletes only finished AND old enquiries, with everything attached; new/in-progress/recent survive
do $$ declare n int; begin
 n:=reservation_private.enquiry_retention_purge(interval '730 days');
 if n<>2 then raise exception 'expected 2 deleted (answered,closed), got %',n; end if;
 if (select string_agg(idempotency_key,',' order by idempotency_key) from reservation_private.enquiries)<>'ret-key-0000000001,ret-key-0000000004,ret-key-0000000005,ret-key-0000000006,ret-key-0000000007' then raise exception 'wrong survivors'; end if;
 if exists(select 1 from reservation_private.notification_outbox o where o.enquiry_id is not null and not exists(select 1 from reservation_private.enquiries e where e.id=o.enquiry_id)) then raise exception 'orphan outbox rows'; end if;
 if exists(select 1 from reservation_private.enquiry_events v where not exists(select 1 from reservation_private.enquiries e where e.id=v.enquiry_id)) then raise exception 'orphan events'; end if;
 -- running it again finds nothing
 if reservation_private.enquiry_retention_purge(interval '730 days')<>0 then raise exception 'not idempotent'; end if;
 -- the audit entry holds counts only
 if not exists(select 1 from digital_private.audit_log where action='enquiry_retention_purge' and detail->>'deleted'='2') then raise exception 'purge not audited'; end if;
 if exists(select 1 from digital_private.audit_log where action='enquiry_retention_purge' and detail::text ~* 'example\.invalid') then raise exception 'audit leaked personal data'; end if;
end $$;
-- 3. the spam row can be purged when asked, only that status
do $$ begin
 update reservation_private.enquiries set created_at=clock_timestamp()-interval '400 days',updated_at=clock_timestamp()-interval '400 days' where idempotency_key='ret-key-0000000004';
 update reservation_private.enquiry_events set at=clock_timestamp()-interval '400 days' where enquiry_id=(select id from reservation_private.enquiries where idempotency_key='ret-key-0000000004');
 if reservation_private.enquiry_retention_purge(interval '365 days',array['spam'])<>1 then raise exception 'spam purge'; end if;
 if (select count(*) from reservation_private.enquiries)<>4 then raise exception 'wrong count after spam purge'; end if;
end $$;
-- 4. erasure on request: owner with MFA only; removes everything for that enquiry; audit keeps the reference only
do $$ declare id1 uuid; ref text; begin
 select id,reference into id1,ref from reservation_private.enquiries where idempotency_key='ret-key-0000000001';
 perform set_config('test.aal','aal1',false);
 begin perform public.website_enquiry_erase(id1); raise exception 'erased without MFA'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
 perform set_config('test.uid','00000000-0000-0000-0000-000000000002',false); perform set_config('test.aal','aal2',false);
 begin perform public.website_enquiry_erase(id1); raise exception 'erased by a non-member'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
 perform set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
 if public.website_enquiry_erase('00000000-0000-0000-0000-00000000dead')<>'not_found' then raise exception 'unknown id'; end if;
 if public.website_enquiry_erase(id1)<>'erased' then raise exception 'not erased'; end if;
 if exists(select 1 from reservation_private.enquiries where id=id1) or exists(select 1 from reservation_private.notification_outbox where enquiry_id=id1) or exists(select 1 from reservation_private.enquiry_events where enquiry_id=id1) then raise exception 'residue after erase'; end if;
 if not exists(select 1 from digital_private.audit_log where action='enquiry_erased' and detail->>'reference'=ref) then raise exception 'erase not audited'; end if;
 if exists(select 1 from digital_private.audit_log where action='enquiry_erased' and detail::text ~* 'example\.invalid|Ret 1') then raise exception 'audit leaked personal data'; end if;
 if public.website_enquiry_erase(id1)<>'not_found' then raise exception 'second erase'; end if;
end $$;
-- 5. exposure
do $$ begin
 if has_function_privilege('authenticated','public.enquiry_retention_purge(interval,text[])','execute') or has_function_privilege('anon','public.enquiry_retention_purge(interval,text[])','execute') then raise exception 'purge exposed'; end if;
 if has_function_privilege('anon','public.website_enquiry_erase(uuid)','execute') then raise exception 'erase exposed to anon'; end if;
end $$;
