-- 99 ROLLBACK. Restores policies, functions, triggers and grants from the LATEST snapshot taken by 01-snapshot.sql.
-- Does not delete data. Audit rows written while hardening was active are kept (append-only by design).
begin;
do $$
declare sid bigint; r record;
begin
  select max(snapshot_id) into sid from public.security_snapshot_meta;
  if sid is null then raise exception 'No snapshot found - nothing to roll back to'; end if;

  -- new triggers introduced by 02
  for r in select c.relname, t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid
           where c.relnamespace = 'public'::regnamespace and t.tgname in ('audit_sensitive','audit_log_no_update','prevent_financial_delete','lock_reversed_record','a_set_pw_marker') and not t.tgisinternal
  loop execute format('drop trigger %I on public.%I', r.tgname, r.relname); end loop;

  -- policies: drop everything on snapshotted tables, recreate the recorded ones
  for r in select tablename, policyname from pg_policies where schemaname = 'public'
           and tablename in (select distinct tablename from public.security_snapshot_policies where snapshot_id = sid)
  loop execute format('drop policy %I on public.%I', r.policyname, r.tablename); end loop;
  for r in select * from public.security_snapshot_policies where snapshot_id = sid and policyname is not null loop
    execute format('create policy %I on public.%I as %s for %s to %s %s %s', r.policyname, r.tablename, r.permissive, r.cmd,
      (select string_agg(case when x = 'public' then 'public' else quote_ident(x) end, ', ') from unnest(r.roles) x),
      case when r.qual is not null then 'using ('||r.qual||')' else '' end,
      case when r.with_check is not null then 'with check ('||r.with_check||')' else '' end);
  end loop;
  for r in select * from public.security_snapshot_policies where snapshot_id = sid loop
    execute format('alter table public.%I %s row level security', r.tablename, case when r.rls_enabled then 'enable' else 'disable' end);
  end loop;

  -- functions: recreate recorded definitions; functions added by 02 are dropped
  for r in select * from public.security_snapshot_functions where snapshot_id = sid loop execute r.definition; end loop;
  drop function if exists public.is_staff(), public.can_see_branch(text), public.can_see_vehicle(uuid), public.audit_sensitive(), public.audit_block_mutation(), public.can_publish(), public.intern_can_see(text,uuid), public.complete_password_change(), public.my_expense_submissions(), public.reverse_financial_record(text,uuid,text), public.prevent_financial_delete(), public.lock_reversed_record(), public.set_pw_marker();

  -- recorded triggers (guard_profile_changes etc.) are recreated if missing
  for r in select * from public.security_snapshot_triggers where snapshot_id = sid loop
    if not exists (select 1 from pg_trigger where tgname = r.tgname and not tgisinternal) then execute r.definition; end if;
  end loop;

  -- function grants back to the recorded ACLs (null ACL = default PUBLIC execute)
  for r in select * from public.security_snapshot_functions where snapshot_id = sid loop
    execute format('grant execute on function public.%I(%s) to public', r.proname, r.identity_args);
  end loop;
  -- table grants: re-grant exactly what was recorded
  for r in select * from public.security_snapshot_grants where snapshot_id = sid loop
    execute format('grant %s on public.%I to %I', r.privilege_type, r.table_name, r.grantee);
  end loop;
  -- profiles_role_check is intentionally left broadened (adds social_media only; no data is affected).
end $$;
commit;
