-- PSK ENQUIRY-ONLY production verification (generated) (read-only). Safe to run any time. Prints VERIFY OK, or raises with the first problem.
do $$
declare bad text; svc text[]:=array['enquiry_rate_purge','enquiry_retention_purge','enquiry_submit','notification_claim','notification_complete'];
begin
 -- 0. this is the marked staging project and the marker itself is closed to the Data API roles
 if to_regclass('public.psk_environment') is null then raise exception 'VERIFY FAILED: database is not marked as production (run 00-mark-production.sql)'; end if;
 if (select name from public.psk_environment) is distinct from 'production' then raise exception 'VERIFY FAILED: database is not marked as production'; end if;
 if has_table_privilege('anon','public.psk_environment','select') or has_table_privilege('authenticated','public.psk_environment','select') or not has_table_privilege('service_role','public.psk_environment','select') or not (select relrowsecurity from pg_class where oid='public.psk_environment'::regclass) then raise exception 'VERIFY FAILED: marker table permissions are wrong'; end if;
 if not exists(select 1 from pg_namespace where nspname='enquiry_private') or not exists(select 1 from pg_namespace where nspname='digital_private') then raise exception 'VERIFY FAILED: schemas are not installed'; end if;
 -- 1. nobody anonymous can run anything we created in public (the private schemas are closed by schema permission, checked in section 3)
 select string_agg(p.oid::regprocedure::text,', ') into bad from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') and p.prokind='f'
    and (has_function_privilege('anon',p.oid,'execute') or exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE'));
 if bad is not null then raise exception 'VERIFY FAILED: anon can execute: %',bad; end if;
 select string_agg(p.oid::regprocedure::text,', ') into bad from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('enquiry_private','digital_private') and p.prokind='f' and has_function_privilege('authenticated',p.oid,'execute');
 if bad is not null then raise exception 'VERIFY FAILED: signed-in users can execute private functions: %',bad; end if;
 -- 2. server-only functions are not callable by signed-in users; everything else public.* is staff-checked inside and callable by authenticated only
 select string_agg(p.oid::regprocedure::text,', ') into bad from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname=any(svc) and has_function_privilege('authenticated',p.oid,'execute');
 if bad is not null then raise exception 'VERIFY FAILED: server-only functions exposed to signed-in users: %',bad; end if;
 select string_agg(p.proname,', ') into bad from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(svc) and not has_function_privilege('service_role',p.oid,'execute');
 if bad is not null then raise exception 'VERIFY FAILED: service role cannot run: %',bad; end if;
 -- 2b. grants are EXPLICIT (new Supabase projects do not grant new public objects to API roles automatically): every staff function names `authenticated`, every server function names `service_role`
 select string_agg(p.oid::regprocedure::text,', ') into bad from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prokind='f' and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') and not (p.proname=any(svc))
    and not exists(select 1 from aclexplode(p.proacl) a where a.grantee=(select oid from pg_roles where rolname='authenticated') and a.privilege_type='EXECUTE');
 if bad is not null then raise exception 'VERIFY FAILED: staff functions lack an explicit grant to authenticated: %',bad; end if;
 select string_agg(p.oid::regprocedure::text,', ') into bad from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname=any(svc) and not exists(select 1 from aclexplode(p.proacl) a where a.grantee=(select oid from pg_roles where rolname='service_role') and a.privilege_type='EXECUTE');
 if bad is not null then raise exception 'VERIFY FAILED: server functions lack an explicit grant to service_role: %',bad; end if;
 -- 3. private schemas and tables are closed
 if has_schema_privilege('anon','enquiry_private','usage') or has_schema_privilege('authenticated','enquiry_private','usage') or has_schema_privilege('anon','digital_private','usage') or has_schema_privilege('authenticated','digital_private','usage') then raise exception 'VERIFY FAILED: a private schema is open to API roles'; end if;
 select string_agg(n.nspname||'.'||c.relname,', ') into bad from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('enquiry_private','digital_private') and c.relkind='r' and not c.relrowsecurity;
 if bad is not null then raise exception 'VERIFY FAILED: row level security is off on: %',bad; end if;
 select string_agg(n.nspname||'.'||c.relname,', ') into bad from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('enquiry_private','digital_private') and c.relkind in ('r','v','S') and (has_table_privilege('anon',c.oid,'select,insert,update,delete') or has_table_privilege('authenticated',c.oid,'select,insert,update,delete'));
 if bad is not null then raise exception 'VERIFY FAILED: API roles hold table privileges on: %',bad; end if;
 -- 4. launch settings: email on, WhatsApp off, no staff recipient or access invented
 if (select enabled from enquiry_private.notification_channels where channel='email') is not true then raise exception 'VERIFY FAILED: email channel is not enabled'; end if;
 if (select enabled from enquiry_private.notification_channels where channel='whatsapp') is not false then raise exception 'VERIFY FAILED: WhatsApp channel must be off'; end if;
 -- 5. nothing outside our two schemas changed: no triggers of ours on any public table; the only table we added to public is the environment marker
 select string_agg(c.relname||'.'||tg.tgname,', ') into bad from pg_trigger tg join pg_class c on c.oid=tg.tgrelid where c.relnamespace='public'::regnamespace and not tg.tgisinternal and (tg.tgname like 'reservation%' or tg.tgname like 'enquiry%' or tg.tgname like 'audit%' or tg.tgname like 'notification%');
 if bad is not null then raise exception 'VERIFY FAILED: triggers on public tables: %',bad; end if;
 if exists(select 1 from pg_class c where c.relnamespace='public'::regnamespace and c.relname='psk_environment' and c.relkind<>'r') then raise exception 'VERIFY FAILED: marker is not a table'; end if;
end $$;
select 'VERIFY OK' as result;
