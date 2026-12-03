-- After the chain through website-studio-media.sql on a fresh database: video support, size rules, usage counts, public feed shape.
create function pg_temp.fails(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
delete from digital_private.memberships;
insert into auth.users values ('00000000-0000-0000-0000-0000000000c1'),('00000000-0000-0000-0000-0000000000c2') on conflict do nothing;
insert into digital_private.memberships values ('00000000-0000-0000-0000-0000000000c1','social_media',true,null),('00000000-0000-0000-0000-0000000000c2','finance',true,null);
select set_config('test.uid','00000000-0000-0000-0000-0000000000c1',false), set_config('test.aal','aal1',false);
do $$ declare p uuid; v uuid; w uuid; u record; f jsonb; begin
 p:=public.studio_register('20000000-0000-0000-0000-000000000001.jpg','Lion','Lion',1000);
 v:=public.studio_register('20000000-0000-0000-0000-000000000002.mp4','Drive','',41943040);
 w:=public.studio_register('20000000-0000-0000-0000-000000000003.webm','Clip','',2000);
 if (select media_type from studio_private.items where id=p)<>'image' or (select media_type from studio_private.items where id=v)<>'video' or (select media_type from studio_private.items where id=w)<>'video' then raise exception 'media type'; end if;
 if pg_temp.fails($q$select public.studio_register('20000000-0000-0000-0000-000000000004.mp4','x','',41943041)$q$) is not true then raise exception 'oversize video accepted'; end if;
 if pg_temp.fails($q$select public.studio_register('20000000-0000-0000-0000-000000000005.jpg','x','',8388609)$q$) is not true then raise exception 'oversize photo accepted'; end if;
 if pg_temp.fails($q$select public.studio_register('20000000-0000-0000-0000-000000000006.jpg','x','',0)$q$) is not true then raise exception 'zero size accepted'; end if;
 if pg_temp.fails($q$select public.studio_register('20000000-0000-0000-0000-000000000007.exe','x','',10)$q$) is not true then raise exception 'bad extension accepted'; end if;
 if pg_temp.fails($q$select public.studio_register('../x.mp4','x','',10)$q$) is not true then raise exception 'path name accepted'; end if;
 select * into u from public.studio_usage(); if u.photos<>1 or u.videos<>2 or u.drafts<>3 or u.published_photos<>0 or u.total_bytes<>41946040 then raise exception 'usage %',u; end if;
 -- nothing public while drafts
 if exists(select 1 from public.studio_published()) then raise exception 'draft visible'; end if;
 update studio_private.items set status='published',published_at=now() where id in (p,v);
 select jsonb_agg(to_jsonb(x)) into f from public.studio_published() x;
 if jsonb_array_length(f)<>2 then raise exception 'published rows %',f; end if;
 if (select string_agg(k,',' order by k) from (select distinct jsonb_object_keys(e) k from jsonb_array_elements(f) e) q)<>'alt_text,caption,file_name,media_type,sort_order' then raise exception 'public feed leaks columns'; end if;
 if (f->1->>'media_type') is distinct from 'video' and (f->0->>'media_type') is distinct from 'video' then raise exception 'video missing from feed'; end if;
end $$;
-- permissions: finance cannot use Studio; anonymous cannot register or list
select set_config('test.uid','00000000-0000-0000-0000-0000000000c2',false);
do $$ begin
 if pg_temp.fails($q$select public.studio_register('20000000-0000-0000-0000-000000000008.jpg','x','',10)$q$) is not true then raise exception 'finance registered'; end if;
 if pg_temp.fails($q$select * from public.studio_usage()$q$) is not true then raise exception 'finance saw usage'; end if;
 if has_function_privilege('anon','public.studio_register(text,text,text,bigint)','execute') or has_function_privilege('anon','public.studio_list()','execute') or has_function_privilege('anon','public.studio_usage()','execute') then raise exception 'anon can execute staff function'; end if;
 if not has_function_privilege('anon','public.studio_published()','execute') then raise exception 'anon cannot read published feed'; end if;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'studio\_%' and p.proname<>'studio_published' and has_function_privilege('anon',p.oid,'execute')) then raise exception 'anon executes another studio function'; end if;
end $$;
select 'studio media tests passed' as result;
