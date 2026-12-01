-- Run on a fresh database after: digital-auth, allocation, quotations, customer-lifecycle, website-requests.
insert into public.vehicles values ('00000000-0000-0000-0000-000000000003','available') on conflict do nothing;
insert into reservation_private.requests(id,vehicle_id,period,status,destination,rental_type) values
 ('aaaaaaaa-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','[2099-06-01,2099-06-05)','requested','Maasai Mara','safari'),
 ('aaaaaaaa-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','[2099-06-01,2099-06-05)','requested',null,null);
insert into reservation_private.contacts(request_id,name,email,phone) values ('aaaaaaaa-0000-0000-0000-000000000001','Asha Test','asha@example.invalid','+254700000000');
insert into reservation_private.allocations(vehicle_id,period,expires_at) values ('00000000-0000-0000-0000-000000000003','[2099-06-02,2099-06-03)',now()+interval '10 minutes');
insert into reservation_private.requests(id,vehicle_id,period) values ('aaaaaaaa-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000003','[2099-06-01,2099-06-05)');
delete from digital_private.memberships;
insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','reservations',true,null);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false) \gset
select set_config('test.aal','aal1',false) \gset
-- 1. MFA required for every function
do $$ begin
 begin perform public.website_request_detail('aaaaaaaa-0000-0000-0000-000000000001'); raise exception 'detail aal1'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
 begin perform public.website_check_availability('aaaaaaaa-0000-0000-0000-000000000001'); raise exception 'avail aal1'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
 begin perform public.website_add_request_note('aaaaaaaa-0000-0000-0000-000000000001','x'); raise exception 'note aal1'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
end $$;
do $$ begin begin perform * from public.website_request_list(); raise exception 'list aal1'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
select set_config('test.aal','aal2',false) \gset
-- 2. Detail contents
do $$ declare d jsonb; begin
 d:=public.website_request_detail('aaaaaaaa-0000-0000-0000-000000000001');
 if d->>'destination'<>'Maasai Mara' or d->>'rental_type'<>'safari' or d->'customer'->>'name'<>'Asha Test' or d->>'status'<>'requested' then raise exception 'detail wrong: %',d; end if;
 if (public.website_request_detail('aaaaaaaa-0000-0000-0000-000000000002')->'customer') is distinct from 'null'::jsonb then raise exception 'missing contact must be null'; end if;
 begin perform public.website_request_detail('aaaaaaaa-0000-0000-0000-00000000ffff'); raise exception 'missing accepted'; exception when others then if sqlerrm<>'Not found' then raise; end if; end;
end $$;
do $$ begin
 if (select count(*) from public.website_request_list() where id is not null)<>3 then raise exception 'list should return 3 requests with ids'; end if;
end $$;
-- 3. Availability: ok / vehicle in service / period conflict
do $$ begin
 if (public.website_check_availability('aaaaaaaa-0000-0000-0000-000000000001')->>'available')::boolean is not true then raise exception 'should be available'; end if;
 if public.website_check_availability('aaaaaaaa-0000-0000-0000-000000000002')->>'reason'<>'vehicle_not_available' then raise exception 'service vehicle accepted'; end if;
 if public.website_check_availability('aaaaaaaa-0000-0000-0000-000000000003')->>'reason'<>'period_conflict' then raise exception 'conflict missed'; end if;
end $$;
-- 4. Notes: validation, history
do $$ declare d jsonb; begin
 perform public.website_add_request_note('aaaaaaaa-0000-0000-0000-000000000001','  Called customer, confirmed dates  ');
 begin perform public.website_add_request_note('aaaaaaaa-0000-0000-0000-000000000001','   '); raise exception 'blank accepted'; exception when others then if sqlerrm<>'Invalid note' then raise; end if; end;
 begin perform public.website_add_request_note('aaaaaaaa-0000-0000-0000-000000000001',repeat('x',2001)); raise exception 'long accepted'; exception when others then if sqlerrm<>'Invalid note' then raise; end if; end;
 d:=public.website_request_detail('aaaaaaaa-0000-0000-0000-000000000001');
 if jsonb_array_length(d->'history')<>1 or d->'history'->0->>'detail'<>'Called customer, confirmed dates' then raise exception 'history wrong: %',d->'history'; end if;
end $$;
-- 5. Read-only role may read but not add notes; technical admin denied everything
update digital_private.memberships set role='digital_admin';
do $$ begin
 perform public.website_request_detail('aaaaaaaa-0000-0000-0000-000000000001');
 begin perform public.website_add_request_note('aaaaaaaa-0000-0000-0000-000000000001','x'); raise exception 'read-only wrote'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end;
end $$;
update digital_private.memberships set role='technical_admin',expires_at=now()+interval '1 hour';
do $$ begin begin perform * from public.website_request_list(); raise exception 'tech list'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
do $$ begin begin perform public.website_request_detail('aaaaaaaa-0000-0000-0000-000000000001'); raise exception 'tech read'; exception when others then if sqlerrm<>'Forbidden' then raise; end if; end; end $$;
-- 6. No anonymous access; tables not directly readable
do $$ begin
 if has_function_privilege('anon','public.website_request_list()','EXECUTE') or has_function_privilege('anon','public.website_request_detail(uuid)','EXECUTE') or has_function_privilege('anon','public.website_add_request_note(uuid,text)','EXECUTE') then raise exception 'anon can execute'; end if;
 if has_table_privilege('authenticated','reservation_private.request_notes','SELECT') then raise exception 'notes readable directly'; end if;
end $$;
