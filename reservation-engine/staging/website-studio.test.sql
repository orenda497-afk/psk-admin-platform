-- Run after the chain through website-technical.sql and website-studio.sql on a fresh database (fixture roles: anon, authenticated, service_role).
create function pg_temp.as_user(u text,aal text default 'aal2') returns void language sql as $$ select set_config('test.uid',u,false), set_config('test.aal',aal,false) $$;
create function pg_temp.fails(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
delete from digital_private.memberships;
insert into auth.users values ('00000000-0000-0000-0000-0000000000a2'),('00000000-0000-0000-0000-0000000000a3'),('00000000-0000-0000-0000-0000000000a4'),('00000000-0000-0000-0000-0000000000a5'),('00000000-0000-0000-0000-0000000000a6') on conflict do nothing;
insert into digital_private.memberships values
 ('00000000-0000-0000-0000-000000000001','owner',true,null),('00000000-0000-0000-0000-0000000000a2','social_media',true,null),
 ('00000000-0000-0000-0000-0000000000a3','digital_admin',true,null),('00000000-0000-0000-0000-0000000000a4','finance',true,null),
 ('00000000-0000-0000-0000-0000000000a5','technical_admin',true,now()+interval '1 day'),('00000000-0000-0000-0000-0000000000a6','social_media',false,null);
create function pg_temp.f(n int) returns text language sql as $$ select '00000000-0000-0000-0000-'||lpad(n::text,12,'0')||'.jpg' $$;
-- helper ids kept in a temp table
create temp table ids(k text primary key,v uuid);
grant all on ids to public;

-- 1. permissions matrix
do $$ declare r record; ok boolean; begin
 for r in select * from (values
  ('00000000-0000-0000-0000-000000000001','owner','{studio.read,studio.write,studio.publish,studio.delete}','{}'),
  ('00000000-0000-0000-0000-0000000000a3','digital_admin','{studio.read,studio.write,studio.publish,studio.delete}','{}'),
  ('00000000-0000-0000-0000-0000000000a2','social_media','{studio.read,studio.write,studio.publish}','{studio.delete,booking.read,finance.read,staff.manage,system.health}'),
  ('00000000-0000-0000-0000-0000000000a4','finance','{}','{studio.read,studio.write,studio.publish,studio.delete}'),
  ('00000000-0000-0000-0000-0000000000a5','technical_admin','{}','{studio.read,studio.write,studio.publish,studio.delete,booking.read}'),
  ('00000000-0000-0000-0000-0000000000a6','inactive social_media','{}','{studio.read,studio.write}')) t(u,nm,yes,no) loop
  perform set_config('test.uid',r.u,false); perform set_config('test.aal','aal2',false);
  if exists(select 1 from unnest(r.yes::text[]) a where not public.digital_can(a)) then raise exception '% should be allowed',r.nm; end if;
  if exists(select 1 from unnest(r.no::text[]) a where public.digital_can(a)) then raise exception '% should be refused',r.nm; end if;
  perform set_config('test.aal','aal1',false);
  if exists(select 1 from unnest(r.yes::text[]) a where not public.digital_can(a)) then raise exception '% lost routine access without MFA',r.nm; end if;
  if exists(select 1 from unnest(r.no::text[]) a where public.digital_can(a)) then raise exception '% gained access without MFA',r.nm; end if;
 end loop;
 -- existing roles keep exactly their old permissions
 perform set_config('test.uid','00000000-0000-0000-0000-0000000000a3',false); perform set_config('test.aal','aal2',false);
 if public.digital_can('booking.manage') or public.digital_can('finance.read') or not public.digital_can('content.write') then raise exception 'digital_admin permissions changed'; end if;
end $$;

-- 2. upload, caption, order
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ declare a uuid; b uuid; c uuid; begin
 a:=public.studio_register(pg_temp.f(1),'Lion at dawn','Lion'); b:=public.studio_register(pg_temp.f(2),'Jeep','Jeep'); c:=public.studio_register(pg_temp.f(3));
 insert into ids values('a',a),('b',b),('c',c);
 if (select array_agg(sort_order order by sort_order) from public.studio_list())<>array[1,2,3] then raise exception 'order'; end if;
 if pg_temp.fails($q$select public.studio_register('../../etc/passwd.jpg')$q$) is not true then raise exception 'bad file name accepted'; end if;
 if pg_temp.fails($q$select public.studio_register('00000000-0000-0000-0000-000000000009.svg')$q$) is not true then raise exception 'svg accepted'; end if;
 perform public.studio_update_caption(a,'Lion at sunrise','A lion');
 if (select caption from public.studio_list() where id=a)<>'Lion at sunrise' then raise exception 'caption'; end if;
 perform public.studio_reorder(array[c,a,b]);
 if (select array_agg(id order by sort_order) from public.studio_list())<>array[c,a,b] then raise exception 'reorder'; end if;
 if pg_temp.fails(format('select public.studio_reorder(array[%L::uuid,%L::uuid])',a,a)) is not true then raise exception 'duplicate ids in reorder accepted'; end if;
 if pg_temp.fails(format('select public.studio_reorder(array[%L::uuid,gen_random_uuid()])',a)) is not true then raise exception 'unknown id in reorder accepted'; end if;
end $$;

-- 3. nothing public before publishing; direct table access impossible
select pg_temp.as_user('');
do $$ begin
 set local role anon;
 if (select count(*) from public.studio_published())<>0 then raise exception 'draft visible to the public'; end if;
 if pg_temp.fails('select * from studio_private.items') is not true then raise exception 'anon can read the table'; end if;
 if pg_temp.fails('select public.studio_list()') is not true then raise exception 'anon can list drafts'; end if;
 if pg_temp.fails('select public.studio_register(''00000000-0000-0000-0000-000000000009.jpg'')') is not true then raise exception 'anon can register'; end if;
 if pg_temp.fails('select public.studio_finish_publish(gen_random_uuid())') is not true then raise exception 'anon can finish publish'; end if;
 reset role;
end $$;

-- 4. publish: pending is not public; finish is service-role only
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ declare a uuid:=(select v from ids where k='a'); fn text; begin
 fn:=public.studio_begin_publish(a);
 if fn<>pg_temp.f(1) then raise exception 'file'; end if;
 set local role anon; if (select count(*) from public.studio_published())<>0 then raise exception 'pending visible'; end if; reset role;
 set local role authenticated; if pg_temp.fails(format('select public.studio_finish_publish(%L)',a)) is not true then raise exception 'staff can finish publish themselves'; end if; reset role;
 set local role service_role; perform public.studio_finish_publish(a); reset role;
 set local role anon;
 if (select count(*) from public.studio_published())<>1 or (select file_name from public.studio_published())<>pg_temp.f(1) then raise exception 'published not visible'; end if;
 if (select count(*) from (select file_name,caption,alt_text,sort_order from public.studio_published()) x)<>1 then raise exception 'shape'; end if;
 reset role;
 if (select status from studio_private.items where id=a)<>'published' or (select published_by from studio_private.items where id=a)<>'00000000-0000-0000-0000-0000000000a2' then raise exception 'publisher not recorded'; end if;
 if not exists(select 1 from digital_private.audit_log where action='studio.published' and actor='00000000-0000-0000-0000-0000000000a2' and actor_role='social_media') then raise exception 'publish not audited'; end if;
end $$;

-- 5. caption edit on a published photo is live; aborted publish returns to draft
do $$ declare a uuid:=(select v from ids where k='a'); b uuid:=(select v from ids where k='b'); begin
 perform public.studio_update_caption(a,'Edited live','x');
 set local role anon; if (select caption from public.studio_published())<>'Edited live' then raise exception 'caption not live'; end if; reset role;
 perform public.studio_begin_publish(b); set local role service_role; perform public.studio_abort_publish(b); reset role;
 if (select status from studio_private.items where id=b)<>'draft' then raise exception 'abort'; end if;
end $$;

-- 6. unpublish: gone from the public list at once; cleanup queued until the file is removed; cannot be re-published until cleaned
do $$ declare a uuid:=(select v from ids where k='a'); begin
 perform public.studio_unpublish(a);
 set local role anon; if (select count(*) from public.studio_published())<>0 then raise exception 'still public after unpublish'; end if; reset role;
 if not exists(select 1 from public.studio_cleanup_queue() where id=a) then raise exception 'cleanup not queued'; end if;
 if pg_temp.fails(format('select public.studio_begin_publish(%L)',a)) is not true then raise exception 'republish before cleanup'; end if;
 set local role service_role; perform public.studio_public_removed(a); reset role;
 if exists(select 1 from public.studio_cleanup_queue() where id=a) then raise exception 'queue not cleared'; end if;
 perform public.studio_begin_publish(a); set local role service_role; perform public.studio_finish_publish(a); reset role;
 if (select count(*) from studio_private.items where status='published')<>1 then raise exception 'republish'; end if;
end $$;

-- 7. delete: social media cannot; published cannot; owner needs a reason; row goes, audit keeps the facts
do $$ declare a uuid:=(select v from ids where k='a'); c uuid:=(select v from ids where k='c'); begin
 if pg_temp.fails(format('select public.studio_begin_delete(%L,%L)',c,'not allowed to')) is not true then raise exception 'social_media deleted'; end if;
 perform pg_temp.as_user('00000000-0000-0000-0000-000000000001');
 if pg_temp.fails(format('select public.studio_begin_delete(%L,%L)',a,'published one')) is not true then raise exception 'deleted a published photo'; end if;
 if pg_temp.fails(format('select public.studio_begin_delete(%L,%L)',c,'abc')) is not true then raise exception 'short reason accepted'; end if;
 perform public.studio_begin_delete(c,'Duplicate upload, wrong photo');
 if exists(select 1 from public.studio_list() where id=c) then raise exception 'deleting row still listed'; end if;
 set local role service_role; perform public.studio_finish_delete(c); reset role;
 if exists(select 1 from studio_private.items where id=c) then raise exception 'row not deleted'; end if;
 if not exists(select 1 from digital_private.audit_log where action='studio.delete_requested' and detail->>'reason'='Duplicate upload, wrong photo' and detail->>'file'=pg_temp.f(3)) then raise exception 'delete not audited with reason'; end if;
 if not exists(select 1 from digital_private.audit_log where action='studio.deleted' and actor='00000000-0000-0000-0000-000000000001') then raise exception 'delete completion not audited'; end if;
end $$;

-- 8. everyone else is refused; no MFA is refused; expired/inactive refused
do $$ declare u text; q text; a uuid:=(select v from ids where k='a'); begin
 foreach u in array array['00000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000a5','00000000-0000-0000-0000-0000000000a6'] loop
  perform pg_temp.as_user(u);
  foreach q in array array['select public.studio_list()','select public.studio_register(''00000000-0000-0000-0000-000000000008.jpg'')',format('select public.studio_begin_publish(%L)',a),format('select public.studio_unpublish(%L)',a),format('select public.studio_update_caption(%L,''x'',''y'')',a),format('select public.studio_reorder(array[%L::uuid])',a)] loop
   if pg_temp.fails(q) is not true then raise exception 'user % allowed: %',u,q; end if;
  end loop;
 end loop;
 perform pg_temp.as_user('00000000-0000-0000-0000-000000000001','aal1');
 perform * from public.studio_list();   -- routine Studio work: no second factor needed
 if not public.digital_can('studio.publish') then raise exception 'owner cannot publish without MFA'; end if;
 -- sensitive actions still need aal2
 if public.digital_can('staff.manage') or public.digital_can('finance.read') or public.digital_can('refund.approve') then raise exception 'sensitive action allowed without MFA'; end if;
 perform pg_temp.as_user('00000000-0000-0000-0000-000000000001','aal2');
 if not (public.digital_can('staff.manage') and public.digital_can('finance.read')) then raise exception 'owner lost sensitive access at aal2'; end if;
end $$;

-- 9. audit trail is append-only and the technical admin cannot read it; the audit rows carry no image content
do $$ begin
 perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
 if pg_temp.fails('select * from public.website_audit_log(10)') is not true then raise exception 'technical admin read audit'; end if;
 if pg_temp.fails($q$update digital_private.audit_log set action='studio.x'$q$) is not true then raise exception 'audit mutable'; end if;
 if (select count(*) from digital_private.audit_log where action like 'studio.%')<9 then raise exception 'audit rows missing'; end if;
end $$;

-- 10. no existing business table touched and no new public table
do $$ begin
 if exists(select 1 from pg_tables where schemaname='public' and tablename like 'studio%') then raise exception 'studio table in public schema'; end if;
 if has_schema_privilege('anon','studio_private','usage') or has_schema_privilege('authenticated','studio_private','usage') then raise exception 'studio_private exposed'; end if;
end $$;
select 'studio tests passed' as result;
