-- Run from a fresh database after the chain through website-booking-confirmation.sql, website-notifications.sql and website-enquiries.sql.
create function pg_temp.k(n int) returns text language sql as $$ select 'key-'||lpad(n::text,12,'0') $$;
create function pg_temp.ip(n int) returns text language sql as $$ select lpad(n::text,64,'0') $$;
create function pg_temp.sub(key text,kind text,nm text,em text,ph text,msg text,pay jsonb,cc boolean,wc boolean,ipn int) returns jsonb language sql as $$
 select reservation_private.enquiry_submit(key,kind,nm,em,ph,msg,pay,cc,wc,'v1',lpad(ipn::text,64,'0'),'https://example.invalid') $$;
create function pg_temp.yr() returns text language sql as $$ select extract(year from clock_timestamp() at time zone 'Africa/Nairobi')::integer::text $$;
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','owner',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
select set_config('test.aal','aal2',false) \gset
update reservation_private.notification_channels set enabled=true where channel='whatsapp'; -- sections 1-9 exercise the WhatsApp path; section 10 covers the deferred (default) state

-- 1. each kind is stored; references are sequential ENQ-YYYY-NNNNNN with no gaps; outbox rows match consent and contact details
do $$ declare r jsonb; n int; begin
 r:=pg_temp.sub(pg_temp.k(1),'safari','Neema Test','neema@example.invalid','+254 700 000001','Anything special',
   '{"destinations":["Maasai Mara","Amboseli"],"adults":"2","children":"1","start_date":"2099-03-01","flexible":"yes","days":"5 days"}',true,true,1);
 if r->>'ok' is distinct from 'true' or r->>'reference' is distinct from 'ENQ-'||pg_temp.yr()||'-000001' or r->>'duplicate' is distinct from 'false' then raise exception 'first submit wrong: %',r; end if;
 select count(*) into n from reservation_private.notification_outbox o join reservation_private.enquiries e on e.id=o.enquiry_id where e.reference=r->>'reference';
 if n is distinct from 4 then raise exception 'email+whatsapp consent should queue 4 notifications, got %',n; end if;
 r:=pg_temp.sub(pg_temp.k(2),'movers','Juma Test','juma@example.invalid',null,null,'{"from":"Eldoret","to":"Kisumu","moving_date":"2099-04-01","move_type":"Residential relocation"}',true,false,2);
 if r->>'reference' is distinct from 'ENQ-'||pg_temp.yr()||'-000002' then raise exception 'second reference wrong: %',r; end if;
 select count(*) into n from reservation_private.notification_outbox o join reservation_private.enquiries e on e.id=o.enquiry_id where e.reference=r->>'reference';
 if n is distinct from 3 then raise exception 'email only should queue customer email + 2 staff rows, got %',n; end if;
 r:=pg_temp.sub(pg_temp.k(3),'car_rental','Phone Only',null,'0700000003',null,'{"vehicle":"Prado","pickup":"Eldoret","drop":"Kisumu","start":"2099-05-01","start_time":"08:00","end":"2099-05-03","end_time":"18:30","passengers":"4","hire_type":"Driver, no fuel","payment_choice":"request"}',true,false,3);
 if r->>'ok' is distinct from 'true' then raise exception 'phone only rejected: %',r; end if;
 if exists(select 1 from reservation_private.notification_outbox o join reservation_private.enquiries e on e.id=o.enquiry_id where e.reference=r->>'reference' and o.audience='customer') then raise exception 'no customer notification without email or consent'; end if;
 r:=pg_temp.sub(pg_temp.k(4),'cross_border','Cross Test','x@example.invalid',null,null,'{"destination":"Kampala","departure":"2099-06-01","return":"2099-06-05","vehicle":"Noah","travellers":"3"}',true,false,4);
 if r->>'ok' is distinct from 'true' then raise exception 'cross border: %',r; end if;
 r:=pg_temp.sub(pg_temp.k(5),'service','Svc Test','s@example.invalid',null,'Need a transfer','{"service":"Airport Transfers","preferred_date":"2099-07-01","details":"Flight number: KQ100; Travellers: 2"}',true,false,5);
 if r->>'ok' is distinct from 'true' then raise exception 'service: %',r; end if;
 r:=pg_temp.sub(pg_temp.k(6),'contact','Contact Test','c@example.invalid',null,'Hello PSK','{"topic":"General"}',true,false,6);
 if r->>'ok' is distinct from 'true' or r->>'reference' is distinct from 'ENQ-'||pg_temp.yr()||'-000006' then raise exception 'contact / sequence: %',r; end if;
 if (select last_value from reservation_private.enquiry_counters)<>6 then raise exception 'counter drifted'; end if;
 if (select payload->'destinations'->>1 from reservation_private.enquiries where idempotency_key=pg_temp.k(1)) is distinct from 'Amboseli' then raise exception 'array payload lost'; end if;
 if exists(select 1 from reservation_private.enquiry_events where action='received' group by enquiry_id having count(*)<>1) or (select count(*) from reservation_private.enquiry_events)<>6 then raise exception 'received events wrong'; end if;
end $$;

-- 2. idempotency: a retry (even with different content) returns the same reference and creates nothing, not even a counter step or a rate hit
do $$ declare r jsonb; e0 int; o0 int; h0 bigint; begin
 select count(*) into e0 from reservation_private.enquiries; select count(*) into o0 from reservation_private.notification_outbox; select coalesce(sum(hits),0) into h0 from reservation_private.enquiry_rate;
 r:=pg_temp.sub(pg_temp.k(1),'safari','Different Name','other@example.invalid',null,null,'{}',true,false,99);
 if r->>'duplicate' is distinct from 'true' or r->>'reference' is distinct from 'ENQ-'||pg_temp.yr()||'-000001' then raise exception 'retry not recognised: %',r; end if;
 if (select count(*) from reservation_private.enquiries)<>e0 or (select count(*) from reservation_private.notification_outbox)<>o0 or (select coalesce(sum(hits),0) from reservation_private.enquiry_rate)<>h0 or (select last_value from reservation_private.enquiry_counters)<>6 then raise exception 'retry changed state'; end if;
 if (select name from reservation_private.enquiries where idempotency_key=pg_temp.k(1)) is distinct from 'Neema Test' then raise exception 'retry overwrote the stored enquiry'; end if;
end $$;

-- 3. validation: every bad input is rejected as data, creates nothing and consumes no reference number
do $$ declare c jsonb; i int:=100; r jsonb; e0 int; begin
 select count(*) into e0 from reservation_private.enquiries;
 for c in select * from jsonb_array_elements('[
  {"kind":"nope","name":"A","email":"a@example.invalid"},
  {"kind":"safari","name":"A"},
  {"kind":"safari","name":"","email":"a@example.invalid"},
  {"kind":"safari","name":"A","email":"not-an-email"},
  {"kind":"safari","name":"A","email":"a@example.invalid\nBcc: x@evil.invalid"},
  {"kind":"safari","name":"A","phone":"abc"},
  {"kind":"safari","name":"A","phone":"12345"},
  {"kind":"safari","name":"A\u0001B","email":"a@example.invalid"},
  {"kind":"safari","name":"A","email":"a@example.invalid","wa":true},
  {"kind":"safari","name":"A","email":"a@example.invalid","payload":{"evil":"x"}},
  {"kind":"safari","name":"A","email":"a@example.invalid","payload":{"adults":{"nested":"x"}}},
  {"kind":"safari","name":"A","email":"a@example.invalid","payload":{"adults":["1"]}},
  {"kind":"safari","name":"A","email":"a@example.invalid","payload":{"start_date":"2026-02-30"}},
  {"kind":"safari","name":"A","email":"a@example.invalid","payload":{"start_time":"25:00"}},
  {"kind":"safari","name":"A","email":"a@example.invalid","payload":{"destinations":["a","b","c","d","e","f","g","h","i","j","k","l","m"]}},
  {"kind":"safari","name":"A","email":"a@example.invalid","payload":{"days":"x\u0007y"}},
  {"kind":"movers","name":"A","email":"a@example.invalid","payload":{"from":"Eldoret"}},
  {"kind":"car_rental","name":"A","email":"a@example.invalid","payload":{}},
  {"kind":"contact","name":"A","email":"a@example.invalid","payload":{"topic":"x","extra":"y"}}
 ]'::jsonb) loop
  i:=i+1;
  r:=pg_temp.sub(pg_temp.k(i),c->>'kind',c->>'name',c->>'email',c->>'phone',null,coalesce(c->'payload','{}'::jsonb),true,coalesce((c->>'wa')::boolean,false),i);
  if r->>'ok' is distinct from 'false' or r->>'error' is distinct from 'invalid' then raise exception 'accepted or wrong error for %: %',c,r; end if;
 end loop;
 if (select count(*) from reservation_private.enquiries)<>e0 or (select last_value from reservation_private.enquiry_counters)<>6 then raise exception 'rejected input left state behind'; end if;
 -- oversize free text
 r:=pg_temp.sub(pg_temp.k(200),'safari','A','a@example.invalid',null,repeat('x',4001),'{}',true,false,200);
 if r->>'error' is distinct from 'invalid' then raise exception 'oversize message accepted'; end if;
 r:=pg_temp.sub(pg_temp.k(201),'safari',repeat('n',121),'a@example.invalid',null,null,'{}',true,false,201);
 if r->>'error' is distinct from 'invalid' then raise exception 'oversize name accepted'; end if;
 -- consent is mandatory
 r:=pg_temp.sub(pg_temp.k(202),'safari','A','a@example.invalid',null,null,'{}',false,false,202);
 if r->>'error' is distinct from 'consent_required' then raise exception 'missing consent accepted: %',r; end if;
 r:=pg_temp.sub(pg_temp.k(203),'safari','A','a@example.invalid',null,null,'{}',null,false,203);
 if r->>'error' is distinct from 'consent_required' then raise exception 'null consent accepted: %',r; end if;
 -- malformed idempotency key / ip hash
 if reservation_private.enquiry_submit('short','safari','A','a@example.invalid',null,null,'{}',true,false,'v1',pg_temp.ip(1),null)->>'error' is distinct from 'invalid' then raise exception 'short key accepted'; end if;
 if reservation_private.enquiry_submit(pg_temp.k(204),'safari','A','a@example.invalid',null,null,'{}',true,false,'v1','not-hex',null)->>'error' is distinct from 'invalid' then raise exception 'bad ip hash accepted'; end if;
 if (select count(*) from reservation_private.enquiries)<>e0 then raise exception 'rejected input stored'; end if;
 -- next good submit continues the sequence without a gap
 r:=pg_temp.sub(pg_temp.k(205),'contact','Good','g@example.invalid',null,null,'{}',true,false,205);
 if r->>'reference' is distinct from 'ENQ-'||pg_temp.yr()||'-000007' then raise exception 'sequence gap after rejections: %',r; end if;
end $$;

-- 4. payload is trimmed and empty values dropped; whitespace-only optional fields are treated as absent
do $$ declare r jsonb; p jsonb; begin
 r:=pg_temp.sub(pg_temp.k(210),'safari','  Trim Me  ','  t@example.invalid  ','   ','   ','{"adults":"  2  ","budget":"   ","destinations":[]}',true,false,210);
 if r->>'ok' is distinct from 'true' then raise exception 'trim case rejected: %',r; end if;
 select payload into p from reservation_private.enquiries where idempotency_key=pg_temp.k(210);
 if p is distinct from '{"adults":"2"}'::jsonb then raise exception 'payload not normalised: %',p; end if;
 if (select name||'|'||email||'|'||coalesce(phone,'null')||'|'||coalesce(message,'null') from reservation_private.enquiries where idempotency_key=pg_temp.k(210)) is distinct from 'Trim Me|t@example.invalid|null|null' then raise exception 'contact fields not normalised'; end if;
end $$;

-- 5. rate limits: per source (hourly), per contact (hourly); limits return data and commit; retries of stored submissions are never limited
do $$ declare r jsonb; i int; begin
 for i in 1..10 loop
  r:=pg_temp.sub(pg_temp.k(300+i),'contact','Rate '||i,'rate'||i||'@example.invalid',null,null,'{}',true,false,300);
  if r->>'ok' is distinct from 'true' then raise exception 'submit % from one source should pass: %',i,r; end if;
 end loop;
 r:=pg_temp.sub(pg_temp.k(311),'contact','Rate 11','rate11@example.invalid',null,null,'{}',true,false,300);
 if r->>'error' is distinct from 'rate_limited' then raise exception 'eleventh from one source not limited: %',r; end if;
 if exists(select 1 from reservation_private.enquiries where idempotency_key=pg_temp.k(311)) then raise exception 'limited submit stored'; end if;
 if (select hits from reservation_private.enquiry_rate where bucket='ip:'||pg_temp.ip(300))<11 then raise exception 'limiter counter did not persist'; end if;
 r:=pg_temp.sub(pg_temp.k(301),'contact','Rate 1','rate1@example.invalid',null,null,'{}',true,false,300);
 if r->>'duplicate' is distinct from 'true' then raise exception 'retry of stored submission was limited: %',r; end if;
 r:=pg_temp.sub(pg_temp.k(312),'contact','Other source','other-source@example.invalid',null,null,'{}',true,false,301);
 if r->>'ok' is distinct from 'true' then raise exception 'another source must be unaffected: %',r; end if;
 for i in 1..5 loop
  r:=pg_temp.sub(pg_temp.k(320+i),'contact','Same Contact','same@example.invalid',null,null,'{}',true,false,320+i);
  if r->>'ok' is distinct from 'true' then raise exception 'contact submit % should pass: %',i,r; end if;
 end loop;
 r:=pg_temp.sub(pg_temp.k(326),'contact','Same Contact','SAME@example.invalid',null,null,'{}',true,false,326);
 if r->>'error' is distinct from 'rate_limited' then raise exception 'sixth for one contact (case-insensitive) not limited: %',r; end if;
 -- no IP address or raw contact is stored in the limiter
 if exists(select 1 from reservation_private.enquiry_rate where bucket like '%example.invalid%' or bucket ~ '[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+') then raise exception 'limiter stores raw identifiers'; end if;
 -- purge removes only old windows
 insert into reservation_private.enquiry_rate values('old:1',clock_timestamp()-interval '4 days',1),('new:1',clock_timestamp(),1);
 if public.enquiry_rate_purge()<1 then raise exception 'purge removed nothing'; end if;
 if exists(select 1 from reservation_private.enquiry_rate where bucket='old:1') or not exists(select 1 from reservation_private.enquiry_rate where bucket='new:1') then raise exception 'purge wrong'; end if;
end $$;

-- 6. the worker claim resolves recipients server-side for enquiries; unconfigured staff rows fail visibly; the enquiry itself is never lost
do $$ declare c record; n int:=0; r jsonb; begin
 update reservation_private.notification_outbox set status='sent' where status='pending'; -- clear earlier test rows
 r:=pg_temp.sub(pg_temp.k(400),'safari','Claim Test','claim@example.invalid','+254711000400',null,'{"destinations":["Amboseli"]}',true,true,400);
 for c in select * from reservation_private.notification_claim(20,120) loop
  n:=n+1;
  if c.enquiry_reference is distinct from r->>'reference' or c.enquiry_kind is distinct from 'safari' or c.customer_name is distinct from 'Claim Test' or c.reference is not null or c.pickup is not null then raise exception 'claim columns wrong: %',c; end if;
  if c.audience='customer' and c.channel='email' and c.recipient is distinct from 'claim@example.invalid' then raise exception 'customer email recipient wrong'; end if;
  if c.audience='customer' and c.channel='whatsapp' and c.recipient is distinct from '+254711000400' then raise exception 'customer whatsapp recipient wrong'; end if;
  if c.audience='staff' then raise exception 'staff row claimed with no recipient configured'; end if;
 end loop;
 if n is distinct from 2 then raise exception 'expected customer email + whatsapp only, got %',n; end if;
 if (select count(*) from reservation_private.notification_outbox o join reservation_private.enquiries e on e.id=o.enquiry_id where e.reference=r->>'reference' and o.status='failed' and o.last_error='no_recipient' and o.audience='staff')<>2 then raise exception 'unconfigured staff rows must fail visibly'; end if;
 if not exists(select 1 from reservation_private.enquiries where reference=r->>'reference') then raise exception 'enquiry lost'; end if;
 if (select failed_notifications from public.website_enquiries() where reference=r->>'reference')<>2 then raise exception 'inbox must show the failed notifications'; end if;
end $$;
-- the owner configures the staff address, re-queues the failures, and the same enquiry is notified
do $$ declare c record; n int:=0; id_ uuid; begin
 perform public.website_set_staff_recipient('email','ops@example.invalid');
 for id_ in select o.id from reservation_private.notification_outbox o join reservation_private.enquiries e on e.id=o.enquiry_id where e.idempotency_key=pg_temp.k(400) and o.status='failed' loop
  perform public.website_retry_notification(id_);
 end loop;
 for c in select * from reservation_private.notification_claim(20,120) loop n:=n+1; if c.audience is distinct from 'staff' or c.channel is distinct from 'email' or c.recipient is distinct from 'ops@example.invalid' then raise exception 'unexpected claim %',c; end if; end loop;
 if n is distinct from 1 then raise exception 'expected the staff email only, got %',n; end if;
end $$;

-- 7. staff permissions: read = booking.read, change = booking.manage, MFA required; finance and technical have no access
do $$ declare ref uuid; r text; role_ text; can_read boolean; can_manage boolean; begin
 select id into ref from reservation_private.enquiries where idempotency_key=pg_temp.k(2);
 foreach role_ in array array['owner','reservations','digital_admin','finance','technical_admin'] loop
  delete from digital_private.memberships;
  insert into digital_private.memberships values('00000000-0000-0000-0000-000000000001',role_,true,case when role_='technical_admin' then now()+interval '1 hour' end);
  can_read:=role_ in ('owner','reservations','digital_admin'); can_manage:=role_ in ('owner','reservations');
  begin perform * from public.website_enquiries(); if not can_read then raise exception 'LEAK read %',role_; end if;
  exception when others then if sqlerrm is distinct from 'Forbidden' or can_read then raise; end if; end;
  begin perform public.website_enquiry_detail(ref); if not can_read then raise exception 'LEAK detail %',role_; end if;
  exception when others then if sqlerrm is distinct from 'Forbidden' or can_read then raise; end if; end;
  begin perform public.website_enquiry_set_status(ref,'in_progress'); if not can_manage then raise exception 'LEAK status %',role_; end if;
  exception when others then if sqlerrm is distinct from 'Forbidden' or can_manage then raise; end if; end;
  begin perform public.website_enquiry_add_note(ref,'note by '||role_); if not can_manage then raise exception 'LEAK note %',role_; end if;
  exception when others then if sqlerrm is distinct from 'Forbidden' or can_manage then raise; end if; end;
 end loop;
 -- no MFA: no access even for the owner; no session: no access
 delete from digital_private.memberships; insert into digital_private.memberships values('00000000-0000-0000-0000-000000000001','owner',true,null);
 perform set_config('test.aal','aal1',false);
 begin perform * from public.website_enquiries(); raise exception 'LEAK without MFA'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 perform set_config('test.aal','aal2',false); perform set_config('test.uid','',false);
 begin perform public.website_enquiry_detail(ref); raise exception 'LEAK without session'; exception when others then if sqlerrm is distinct from 'Forbidden' then raise; end if; end;
 perform set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
end $$;

-- 8. inbox behaviour
do $$ declare d jsonb; ref uuid; n int; begin
 select id into ref from reservation_private.enquiries where idempotency_key=pg_temp.k(2);
 d:=public.website_enquiry_detail(ref);
 if d->>'reference' is distinct from 'ENQ-'||pg_temp.yr()||'-000002' or d->>'email' is distinct from 'juma@example.invalid' or d->'payload'->>'from' is distinct from 'Eldoret' then raise exception 'detail wrong: %',d; end if;
 if d::text like '%idempotency%' or d::text like '%ip%hash%' then raise exception 'detail exposes internals'; end if;
 if public.website_enquiry_set_status(ref,'in_progress') is distinct from 'unchanged' then raise exception 'earlier set in test 7 should make this unchanged'; end if;
 if public.website_enquiry_set_status(ref,'answered') is distinct from 'updated' then raise exception 'status not updated'; end if;
 perform public.website_enquiry_add_note(ref,'  Called the customer  ');
 d:=public.website_enquiry_detail(ref);
 if d->>'status' is distinct from 'answered' or (d->'events'->-1->>'detail') is distinct from 'Called the customer' or (d->'events'->-1->>'by_staff') is distinct from 'true' or (d->'events'->0->>'action') is distinct from 'received' then raise exception 'events wrong: %',d->'events'; end if;
 begin perform public.website_enquiry_set_status(ref,'bogus'); raise exception 'bad status accepted'; exception when others then if sqlerrm is distinct from 'Invalid status' then raise; end if; end;
 begin perform public.website_enquiry_add_note(ref,''); raise exception 'empty note accepted'; exception when others then if sqlerrm is distinct from 'Invalid note' then raise; end if; end;
 begin perform public.website_enquiry_add_note(ref,repeat('n',2001)); raise exception 'long note accepted'; exception when others then if sqlerrm is distinct from 'Invalid note' then raise; end if; end;
 begin perform public.website_enquiry_add_note(ref,E'a\x01b'); raise exception 'control note accepted'; exception when others then if sqlerrm is distinct from 'Invalid note' then raise; end if; end;
 begin perform public.website_enquiry_set_status('00000000-0000-0000-0000-00000000dead','closed'); raise exception 'unknown id accepted'; exception when others then if sqlerrm is distinct from 'Not found' then raise; end if; end;
 begin perform * from public.website_enquiries('bogus'); raise exception 'bad filter accepted'; exception when others then if sqlerrm is distinct from 'Invalid filter' then raise; end if; end;
 begin perform * from public.website_enquiries(null,'bogus'); raise exception 'bad kind filter accepted'; exception when others then if sqlerrm is distinct from 'Invalid filter' then raise; end if; end;
 select count(*) into n from public.website_enquiries(null,'movers'); if n is distinct from 1 then raise exception 'kind filter wrong: %',n; end if;
 select count(*) into n from public.website_enquiries('answered'); if n is distinct from 1 then raise exception 'status filter wrong: %',n; end if;
 select count(*) into n from public.website_enquiries(null,null,2,0); if n is distinct from 2 then raise exception 'limit wrong'; end if;
 select count(*) into n from public.website_enquiries(null,null,100000,0); if n>100 then raise exception 'limit not clamped'; end if;
 if (select reference from public.website_enquiries(null,null,1,0))<(select reference from public.website_enquiries(null,null,1,1)) then raise exception 'inbox must be newest first'; end if;
end $$;

-- 8b. the inbox page size is capped at 100 even when more rows exist; the reference year follows Nairobi, not UTC
do $$ declare n int; begin
 insert into reservation_private.enquiries(reference,kind,idempotency_key,name,email,contact_consent,consent_version)
  select 'ENQ-2098-'||lpad(g::text,6,'0'),'contact','bulk-key-'||lpad(g::text,10,'0'),'Bulk','b@example.invalid',true,'v1' from generate_series(1,110) g;
 select count(*) into n from public.website_enquiries(null,null,100000,0); if n is distinct from 100 then raise exception 'page not clamped to 100: %',n; end if;
 select count(*) into n from public.website_enquiries(null,null,-5,-5); if n is distinct from 1 then raise exception 'negative limit not clamped to 1: %',n; end if;
 delete from reservation_private.enquiries where reference like 'ENQ-2098-%';
 if reservation_private.enquiry_year('2026-12-31 22:00:00+00')<>2027 or reservation_private.enquiry_year('2026-12-31 20:59:59+00')<>2026 then raise exception 'reference year must follow Africa/Nairobi'; end if;
end $$;

-- 9. metrics, grants and structure
do $$ declare v bigint; a boolean; r record; v2 bigint; ref uuid; begin
 select value,available into v,a from public.website_overview_metrics() where metric='new_enquiries';
 if a is not true or v is distinct from (select count(*) from reservation_private.enquiries where status='new') then raise exception 'metric wrong: %',v; end if;
 select id into ref from reservation_private.enquiries where status='new' limit 1;
 perform public.website_enquiry_set_status(ref,'closed');
 select value into v2 from public.website_overview_metrics() where metric='new_enquiries';
 if v2 is distinct from v-1 then raise exception 'metric did not fall after closing'; end if;
 if has_function_privilege('anon','public.enquiry_submit(text,text,text,text,text,text,jsonb,boolean,boolean,text,text,text)','execute') or has_function_privilege('authenticated','public.enquiry_submit(text,text,text,text,text,text,jsonb,boolean,boolean,text,text,text)','execute') then raise exception 'intake is callable by browsers'; end if;
 if not has_function_privilege('service_role','public.enquiry_submit(text,text,text,text,text,text,jsonb,boolean,boolean,text,text,text)','execute') then raise exception 'edge role cannot submit'; end if;
 if has_function_privilege('anon','public.enquiry_rate_purge()','execute') or has_function_privilege('authenticated','public.enquiry_rate_purge()','execute') then raise exception 'purge exposed'; end if;
 if has_function_privilege('anon','public.notification_claim(integer,integer)','execute') or has_function_privilege('authenticated','public.notification_claim(integer,integer)','execute') then raise exception 'claim exposed'; end if;
 for r in select p.oid,p.proname from pg_proc p where p.pronamespace='public'::regnamespace and (p.proname like 'website\_enquir%') loop
  if has_function_privilege('anon',r.oid,'execute') then raise exception 'anon can execute %',r.proname; end if;
  if pg_get_functiondef(r.oid) not like '%digital_can(%' then raise exception '% has no permission check',r.proname; end if;
 end loop;
 for r in select unnest(array['enquiries','enquiry_events','enquiry_rate','enquiry_counters']) t loop
  if has_table_privilege('anon','reservation_private.'||r.t,'select') or has_table_privilege('authenticated','reservation_private.'||r.t,'select') or has_table_privilege('authenticated','reservation_private.'||r.t,'insert') then raise exception 'table % exposed',r.t; end if;
  if not (select relrowsecurity from pg_class where oid=('reservation_private.'||r.t)::regclass) then raise exception 'RLS off on %',r.t; end if;
 end loop;
 if has_schema_privilege('authenticated','reservation_private','usage') then raise exception 'private schema exposed'; end if;
 -- an outbox row must belong to exactly one of request or enquiry
 begin insert into reservation_private.notification_outbox(event,channel,audience) values('x','email','staff'); raise exception 'ownerless outbox row accepted'; exception when check_violation then null; end;
 insert into reservation_private.requests(id,vehicle_id,period,status) values('99999999-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-000000000001','[2097-12-01 08:00+00,2097-12-03 08:00+00)','requested');
 begin insert into reservation_private.notification_outbox(request_id,enquiry_id,event,channel,audience) values('99999999-0000-0000-0000-0000000000e1',(select id from reservation_private.enquiries limit 1),'x','email','staff'); raise exception 'double-owner outbox row accepted'; exception when check_violation then null; end;
 -- the database itself rejects what the function would have rejected (defence in depth)
 begin insert into reservation_private.enquiries(reference,kind,idempotency_key,name,email,contact_consent,consent_version) values('ENQ-2099-000001','safari','key-direct-0000001','A','a@example.invalid',false,'v1'); raise exception 'no-consent row accepted'; exception when check_violation then null; end;
 begin insert into reservation_private.enquiries(reference,kind,idempotency_key,name,contact_consent,consent_version) values('ENQ-2099-000002','safari','key-direct-0000002','A',true,'v1'); raise exception 'contactless row accepted'; exception when check_violation then null; end;
 -- no row stores IP addresses or the raw idempotency key outside its own column
 if exists(select 1 from information_schema.columns where table_schema='reservation_private' and table_name='enquiries' and column_name ~ 'ip|address|agent') then raise exception 'enquiries table must not store IP or user agent'; end if;
end $$;

-- 10. WhatsApp is deferred: off by default, nothing queued for it, consent still recorded; only an MFA owner can switch it
update reservation_private.notification_channels set enabled=false where channel='whatsapp';
do $$ declare r jsonb; n int; w int; begin
 if (select enabled from reservation_private.notification_channels where channel='email') is not true then raise exception 'email must stay on'; end if;
 r:=reservation_private.enquiry_submit('key-deferred-0000001','safari','Deferred Test','deferred@example.invalid','+254700000777',null,'{}'::jsonb,true,true,'v1',lpad('777',64,'0'),null);
 if r->>'ok' is distinct from 'true' then raise exception 'rejected: %',r; end if;
 select count(*) filter (where channel='email'),count(*) filter (where channel='whatsapp') into n,w from reservation_private.notification_outbox o join reservation_private.enquiries e on e.id=o.enquiry_id where e.reference=r->>'reference';
 if n is distinct from 2 or w is distinct from 0 then raise exception 'expected customer+staff email and no whatsapp, got % email % whatsapp',n,w; end if;
 if (select whatsapp_consent from reservation_private.enquiries where reference=r->>'reference') is not true then raise exception 'consent must still be recorded'; end if;
end $$;
do $$ begin
 perform set_config('test.aal','aal1',false);
 begin perform public.website_set_channel_enabled('whatsapp',true); raise exception 'switch allowed without MFA'; exception when others then if sqlerrm not like 'Forbidden' then raise; end if; end;
 perform set_config('test.aal','aal2',false);
 begin perform public.website_set_channel_enabled('sms',true); raise exception 'bad channel accepted'; exception when others then if sqlerrm not like 'Invalid channel' then raise; end if; end;
 perform public.website_set_channel_enabled('whatsapp',true);
 if (select enabled from reservation_private.notification_channels where channel='whatsapp') is not true then raise exception 'owner could not enable'; end if;
 perform public.website_set_channel_enabled('whatsapp',false);
 if has_table_privilege('authenticated','reservation_private.notification_channels','select') then raise exception 'channels table exposed'; end if;
end $$;
