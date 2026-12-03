select 'func '||p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
union all select 'rel '||c.relkind::text||' '||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','v','m','S','f','p') and not exists(select 1 from pg_depend d where d.objid=c.oid and d.deptype='e')
union all select 'type '||t.typname from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typtype in ('e','d','c') and not exists(select 1 from pg_class c where c.reltype=t.oid) and not exists(select 1 from pg_depend d where d.objid=t.oid and d.deptype='e')
union all select 'trigger '||c.relname||'.'||tg.tgname from pg_trigger tg join pg_class c on c.oid=tg.tgrelid join pg_namespace n on n.oid=c.relnamespace where not tg.tgisinternal and n.nspname in ('public')
union all select 'schema '||nspname from pg_namespace where nspname in ('reservation_private','digital_private','studio_private')
union all select 'policy '||schemaname||'.'||tablename||'.'||policyname from pg_policies where schemaname='public'
union all select 'ext '||extname from pg_extension
order by 1;
