-- Run from the repository root on a fresh database after: allocation, digital-auth, quotations, customer-lifecycle, website-requests, website-pricing.
\set vectors `cat reservation-engine/staging/pricing-vectors.json`
-- 0. SQL arithmetic must equal the pricing.mjs vectors
create temp table pricing_vectors as select :'vectors'::jsonb as j;
do $$ declare v jsonb; q record; begin
 for v in select * from jsonb_array_elements((select j from pricing_vectors)) loop
  select * into q from reservation_private.compute_quote((v->>'start')::timestamptz,(v->>'end')::timestamptz,(v->>'daily')::bigint,(v->>'bps')::integer,
     coalesce((select sum(e::bigint) from jsonb_array_elements_text(v->'extras') e),0)::bigint);
  if q.days<>(v->'expect'->>'days')::int or q.base<>(v->'expect'->>'subtotal')::bigint or q.tax<>(v->'expect'->>'tax')::bigint or q.total<>(v->'expect'->>'total')::bigint then
   raise exception 'vector mismatch: % got % % % %',v->>'name',q.days,q.base,q.tax,q.total; end if;
 end loop;
end $$;
insert into reservation_private.requests(id,vehicle_id,period,status) values
 ('bbbbbbbb-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','[2099-07-01 08:00+00,2099-07-04 07:00+00)','requested'),
 ('bbbbbbbb-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','[2099-08-01 08:00+00,2099-08-03 08:00+00)','requested'),
 ('bbbbbbbb-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','[2099-09-01 08:00+00,2099-09-02 08:00+00)','requested');
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','reservations',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
select set_config('test.aal','aal2',false) \gset
-- 1. Reservations staff cannot set pricing; nothing is configured, so approval refuses (no invented defaults)
do $$ begin
 begin perform public.website_set_vehicle_rate('00000000-0000-0000-0000-000000000001',800000); raise exception 'staff set rate'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
 begin perform public.website_set_extra('airport_delivery','Airport delivery',120000); raise exception 'staff set extra'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
 begin perform public.website_activate_policy(1600,0,'v1'); raise exception 'staff set policy'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
 begin perform public.website_approve_request('bbbbbbbb-0000-0000-0000-000000000001',0,0); raise exception 'approved without policy'; exception when others then if sqlerrm<>'No approved pricing policy' then raise; end if; end;
end $$;
-- 2. Owner without MFA is denied; owner with MFA configures (synthetic test figures only)
update digital_private.memberships set role='owner';
select set_config('test.aal','aal1',false) \gset
do $$ begin begin perform public.website_activate_policy(1600,50000,'v1'); raise exception 'owner aal1 accepted'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
select set_config('test.aal','aal2',false) \gset
select public.website_activate_policy(1600,50000,'v1') \gset
select public.website_set_extra('airport_delivery','Airport delivery',120000) \gset
do $$ begin
 begin perform public.website_approve_request('bbbbbbbb-0000-0000-0000-000000000001',0,0); raise exception 'approved without rate'; exception when others then if sqlerrm<>'No approved rate' then raise; end if; end;
end $$;
select public.website_set_vehicle_rate('00000000-0000-0000-0000-000000000001',800000) \gset
-- 3. Reservations staff approve; amounts come from configuration, not from the caller
update digital_private.memberships set role='reservations';
do $$ declare a jsonb; begin
 begin perform public.website_approve_request('bbbbbbbb-0000-0000-0000-000000000001',0,9999999,array['airport_delivery']); raise exception 'deposit above total accepted'; exception when others then if sqlerrm<>'Invalid agreed deposit' then raise; end if; end;
 begin perform public.website_approve_request('bbbbbbbb-0000-0000-0000-000000000001',0,100,array['made_up']); raise exception 'unknown extra accepted'; exception when others then if sqlerrm<>'Unknown extra' then raise; end if; end;
 begin perform public.website_approve_request('bbbbbbbb-0000-0000-0000-000000000001',7,100,array['airport_delivery']); raise exception 'stale accepted'; exception when others then if sqlerrm<>'Stale request' then raise; end if; end;
 a:=public.website_approve_request('bbbbbbbb-0000-0000-0000-000000000001',0,500000,array['airport_delivery','airport_delivery']);
 if (a->>'subtotal')::bigint<>2520000 or (a->>'tax')::bigint<>403200 or (a->>'total')::bigint<>2923200 or (a->>'security_deposit')::bigint<>50000 or (a->>'due_now')::bigint<>550000 then raise exception 'wrong amounts: %',a; end if;
 if (select status from reservation_private.requests where id='bbbbbbbb-0000-0000-0000-000000000001')<>'approved' then raise exception 'status not approved'; end if;
 if (select subtotal||'/'||tax||'/'||deposit||'/'||security_deposit from reservation_private.quotations where request_id='bbbbbbbb-0000-0000-0000-000000000001')<>'2520000/403200/500000/50000' then raise exception 'stored quote wrong'; end if;
 if (select count(*) from reservation_private.approval_events where request_id='bbbbbbbb-0000-0000-0000-000000000001' and event='approved' and actor='00000000-0000-0000-0000-000000000001')<>1 then raise exception 'approval event missing'; end if;
 begin perform public.website_approve_request('bbbbbbbb-0000-0000-0000-000000000001',1,0); raise exception 'double approval accepted'; exception when others then if sqlerrm<>'Stale request' then raise; end if; end;
end $$;
-- 4. Reject: reason required, once only
do $$ begin
 begin perform public.website_reject_request('bbbbbbbb-0000-0000-0000-000000000002',0,'  '); raise exception 'blank reason accepted'; exception when others then if sqlerrm<>'Reason required' then raise; end if; end;
 perform public.website_reject_request('bbbbbbbb-0000-0000-0000-000000000002',0,'Vehicle reserved for maintenance');
 if (select status from reservation_private.requests where id='bbbbbbbb-0000-0000-0000-000000000002')<>'rejected' then raise exception 'not rejected'; end if;
 begin perform public.website_reject_request('bbbbbbbb-0000-0000-0000-000000000002',1,'again'); raise exception 'double reject accepted'; exception when others then if sqlerrm<>'Stale request' then raise; end if; end;
end $$;
-- 5. Read-only and technical roles cannot approve or reject
update digital_private.memberships set role='digital_admin';
do $$ begin
 begin perform public.website_approve_request('bbbbbbbb-0000-0000-0000-000000000003',0,0); raise exception 'digital_admin approved'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
 begin perform public.website_reject_request('bbbbbbbb-0000-0000-0000-000000000003',0,'x'); raise exception 'digital_admin rejected'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
end $$;
update digital_private.memberships set role='technical_admin',expires_at=now()+interval '1 hour';
do $$ begin
 begin perform public.website_approve_request('bbbbbbbb-0000-0000-0000-000000000003',0,0); raise exception 'technical approved'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
 begin perform public.website_activate_policy(1,1,'x'); raise exception 'technical set policy'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
end $$;
-- 5b. Read endpoints: extras visible to booking readers, config owner-only, quote shown on approved request
update digital_private.memberships set role='reservations',expires_at=null;
do $$ declare d jsonb; begin
 if (select count(*) from public.website_list_extras())<>1 then raise exception 'extras list wrong'; end if;
 perform public.website_request_detail('bbbbbbbb-0000-0000-0000-000000000003');
 d:=public.website_request_detail('bbbbbbbb-0000-0000-0000-000000000001');
 if (d->'quote'->>'subtotal')::bigint<>2520000 or (d->'quote'->>'total')::bigint<>2923200 or (d->'quote'->>'deposit')::bigint<>500000 or d->>'status'<>'approved' then raise exception 'detail quote wrong: %',d->'quote'; end if;
 if (public.website_request_detail('bbbbbbbb-0000-0000-0000-000000000003')->'quote') is distinct from 'null'::jsonb then raise exception 'unapproved request must have no quote'; end if;
 begin perform public.website_pricing_config(); raise exception 'staff read config'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
end $$;
update digital_private.memberships set role='owner';
do $$ declare c jsonb; begin
 c:=public.website_pricing_config();
 if (c->'policy'->>'tax_bps')::int<>1600 or (c->'policy'->>'security_minor')::bigint<>50000 or jsonb_array_length(c->'extras')<>1 then raise exception 'config wrong: %',c; end if;
 if (select (x->>'daily_minor')::bigint from jsonb_array_elements(c->'vehicles') x where x->>'id'='00000000-0000-0000-0000-000000000001')<>800000 then raise exception 'vehicle rate missing'; end if;
 if (select x->>'label' from jsonb_array_elements(c->'vehicles') x where x->>'id'='00000000-0000-0000-0000-000000000001')<>'00000000-0000-0000-0000-000000000001' then raise exception 'label fallback wrong'; end if;
end $$;
select set_config('test.aal','aal1',false) \gset
do $$ begin begin perform public.website_pricing_config(); raise exception 'owner aal1 read config'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
select set_config('test.aal','aal2',false) \gset
-- 6. No anonymous access; config tables and internal functions not directly reachable
do $$ begin
 if has_function_privilege('anon','public.website_approve_request(uuid,integer,bigint,text[])','EXECUTE') or has_function_privilege('anon','public.website_reject_request(uuid,integer,text)','EXECUTE') or has_function_privilege('anon','public.website_activate_policy(integer,bigint,text)','EXECUTE') or has_function_privilege('anon','public.website_pricing_config()','EXECUTE') or has_function_privilege('anon','public.website_list_extras()','EXECUTE') then raise exception 'anon can execute'; end if;
 if has_table_privilege('authenticated','reservation_private.pricing_policies','SELECT') or has_table_privilege('authenticated','reservation_private.vehicle_rates','SELECT') or has_function_privilege('authenticated','reservation_private.compute_quote(timestamptz,timestamptz,bigint,integer,bigint)','EXECUTE') then raise exception 'internals reachable'; end if;
end $$;
