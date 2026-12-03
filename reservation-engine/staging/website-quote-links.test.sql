-- Run from a fresh database after: allocation, digital-auth, quotations, customer-lifecycle, website-requests, website-pricing, website-quote-links.
-- Requires roles anon, authenticated and service_role to exist before website-quote-links.sql is applied.
create temp table tk(name text primary key,val text);
create function pg_temp.tok(n text) returns text language sql as 'select val from tk where name=n';
insert into reservation_private.requests(id,vehicle_id,period,status) values
 ('cccccccc-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','[2099-10-01 08:00+00,2099-10-03 08:00+00)','requested'),
 ('cccccccc-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','[2099-11-01 08:00+00,2099-11-03 08:00+00)','requested'),
 ('cccccccc-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','[2099-12-01 08:00+00,2099-12-03 08:00+00)','requested');
insert into reservation_private.contacts(request_id,name,email,phone) values
 ('cccccccc-0000-0000-0000-000000000001','Asha Test','asha@example.invalid','+254700000000'),
 ('cccccccc-0000-0000-0000-000000000003','No Approval','na@example.invalid',null);
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','owner',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
select set_config('test.aal','aal2',false) \gset
select public.website_activate_policy(1600,50000,'v1') \gset
select public.website_set_vehicle_rate('00000000-0000-0000-0000-000000000001',800000) \gset
update digital_private.memberships set role='reservations';
select public.website_approve_request('cccccccc-0000-0000-0000-000000000001',0,100000) \gset
select public.website_approve_request('cccccccc-0000-0000-0000-000000000002',0,100000) \gset
-- 1. Issuing: permissions, MFA, state checks
select current_setting('test.uid') as saved_uid \gset
select set_config('test.uid','',false) \gset
do $$ begin begin perform public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000001',1); raise exception 'no-session issued'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
select set_config('test.uid',:'saved_uid',false) \gset
select set_config('test.aal','aal2',false) \gset
do $$ begin
 begin perform public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000003',0); raise exception 'unapproved issued'; exception when others then if sqlerrm<>'Stale request' then raise; end if; end;
 begin perform public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000001',0); raise exception 'stale version issued'; exception when others then if sqlerrm<>'Stale request' then raise; end if; end;
 begin perform public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000001',1,1); raise exception 'short validity accepted'; exception when others then if sqlerrm<>'Invalid validity' then raise; end if; end;
 begin perform public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000002',1); raise exception 'missing contact issued'; exception when others then if sqlerrm<>'Missing contact' then raise; end if; end;
end $$;
-- 2. Token shape, hash-only storage, replacement invalidates old link
select (public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000001',1)->>'token') as tok1 \gset
insert into tk values('tok1',:'tok1');
select (public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000001',1)->>'token') as tok2 \gset
insert into tk values('tok2',:'tok2');
do $$ begin
 if pg_temp.tok('tok1') !~ '^[A-Za-z0-9_-]{43}$' or pg_temp.tok('tok2') !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'bad token shape'; end if;
end $$;
do $$ begin if pg_temp.tok('tok1')=pg_temp.tok('tok2') then raise exception 'reissued token identical'; end if; end $$;
do $$ begin
 if (select count(*) from reservation_private.acceptance_links where request_id='cccccccc-0000-0000-0000-000000000001')<>1 then raise exception 'replacement should leave one link'; end if;
 if exists(select 1 from reservation_private.acceptance_links where digest in (pg_temp.tok('tok1'),pg_temp.tok('tok2'))) then raise exception 'raw token stored'; end if;
 if not exists(select 1 from reservation_private.acceptance_links where digest=encode(sha256(convert_to(pg_temp.tok('tok2'),'UTF8')),'hex')) then raise exception 'digest of new token missing'; end if;
end $$;
-- 3. Customer view: valid token works, old/garbage tokens give one uniform error
do $$ declare v jsonb; msgs text[]:='{}'; m text; begin
 v:=public.customer_quote_view(pg_temp.tok('tok2'));
 if (v->>'total')::bigint<>(1600000+256000) or (v->>'due_now')::bigint<>150000 or v->>'customer_name'<>'Asha Test' or v->>'currency'<>'KES' then raise exception 'view wrong: %',v; end if;
 if v ? 'email' or v ? 'phone' or v ? 'id' then raise exception 'view leaks fields'; end if;
 foreach m in array array[pg_temp.tok('tok1'),repeat('a',43),'short',null,repeat('!',43)] loop
  begin perform public.customer_quote_view(m); raise exception 'bad token accepted'; exception when others then msgs:=msgs||sqlerrm; end;
 end loop;
 if (select count(distinct x) from unnest(msgs) x)<>1 or msgs[1]<>'Invalid or expired link' then raise exception 'non-uniform errors: %',msgs; end if;
end $$;
-- 4. Expired link and expired quote
update reservation_private.acceptance_links set expires_at=clock_timestamp()-interval '1 minute' where request_id='cccccccc-0000-0000-0000-000000000001';
do $$ begin
 begin perform public.customer_quote_view(pg_temp.tok('tok2')); raise exception 'expired link viewed'; exception when others then if sqlerrm<>'Invalid or expired link' then raise; end if; end;
 begin perform public.customer_accept_quote(pg_temp.tok('tok2')); raise exception 'expired link accepted'; exception when others then if sqlerrm<>'Invalid or expired link' then raise; end if; end;
end $$;
select (public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000001',1)->>'token') as tok3 \gset
insert into tk values('tok3',:'tok3');
-- 5. Accept: one payment order, outbox rows, single use
do $$ declare a jsonb; begin
 a:=public.customer_accept_quote(pg_temp.tok('tok3'));
 if (a->>'amount_minor')::bigint<>150000 or a->>'currency'<>'KES' or a->>'payment_status'<>'not_started' then raise exception 'accept wrong: %',a; end if;
 if (select count(*) from reservation_private.payment_orders where request_id='cccccccc-0000-0000-0000-000000000001')<>1 then raise exception 'payment order count'; end if;
 if (select count(*) from reservation_private.notification_outbox where request_id='cccccccc-0000-0000-0000-000000000001' and event='accepted')<>3 then raise exception 'outbox rows'; end if;
 begin perform public.customer_accept_quote(pg_temp.tok('tok3')); raise exception 'replay accepted'; exception when others then if sqlerrm<>'Invalid or expired link' then raise; end if; end;
 begin perform public.customer_quote_view(pg_temp.tok('tok3')); raise exception 'used link viewed'; exception when others then if sqlerrm<>'Invalid or expired link' then raise; end if; end;
 begin perform public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000001',1); raise exception 'reissue after acceptance'; exception when others then if sqlerrm<>'Already accepted' then raise; end if; end;
 if (select count(*) from reservation_private.payment_orders where request_id='cccccccc-0000-0000-0000-000000000001')<>1 then raise exception 'replay created second order'; end if;
end $$;
-- 6. Staff detail shows link and payment order state, never the digest or token
do $$ declare d jsonb; begin
 d:=public.website_request_detail('cccccccc-0000-0000-0000-000000000001');
 if d->'link'->>'used_at' is null or (d->'payment_order'->>'amount_minor')::bigint<>150000 or d::text ~ '[0-9a-f]{64}' or d::text like '%'||pg_temp.tok('tok3')||'%' then raise exception 'detail link state wrong: %',d; end if;
end $$;
-- 7. Quote expired before issuing
update reservation_private.quotations set expires_at=clock_timestamp()-interval '1 second' where request_id='cccccccc-0000-0000-0000-000000000002';
insert into reservation_private.contacts(request_id,name,email) values ('cccccccc-0000-0000-0000-000000000002','Late','l@example.invalid');
do $$ begin begin perform public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000002',1); raise exception 'expired quote issued'; exception when others then if sqlerrm<>'Quotation expired' then raise; end if; end; end $$;
-- 8. Roles
update digital_private.memberships set role='digital_admin';
do $$ begin begin perform public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000001',1); raise exception 'read-only issued'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
update digital_private.memberships set role='technical_admin',expires_at=now()+interval '1 hour';
do $$ begin begin perform public.website_issue_quote_link('cccccccc-0000-0000-0000-000000000001',1); raise exception 'technical issued'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
-- 9. Privileges: customer functions only for service_role; staff function not for anon
do $$ begin
 if has_function_privilege('anon','public.customer_quote_view(text)','EXECUTE') or has_function_privilege('authenticated','public.customer_quote_view(text)','EXECUTE')
  or has_function_privilege('anon','public.customer_accept_quote(text)','EXECUTE') or has_function_privilege('authenticated','public.customer_accept_quote(text)','EXECUTE')
  or has_function_privilege('anon','public.website_issue_quote_link(uuid,integer,integer)','EXECUTE') then raise exception 'wrong customer-function grants'; end if;
 if not has_function_privilege('service_role','public.customer_quote_view(text)','EXECUTE') or not has_function_privilege('service_role','public.customer_accept_quote(text)','EXECUTE') then raise exception 'service_role cannot execute'; end if;
end $$;
