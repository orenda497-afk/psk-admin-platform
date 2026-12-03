-- 02 HARDENING (PROPOSED - NOT APPROVED FOR PRODUCTION). Run only after 01-snapshot.sql and written approval.
-- Idempotent. Everything runs in one transaction: if any statement fails, nothing changes.
-- Decisions that need management sign-off are marked  -- DECISION Dn  and listed in docs/security/PERMISSION-MATRIX.md.
begin;
create extension if not exists pgcrypto;

-- 0. profiles.role must allow every role the app and can_write() already use.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('owner','finance','manager','ops','intern','social_media'));

-- 1. Helper functions. SECURITY DEFINER, fixed search_path, active profile required.
create or replace function public.my_role() returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() and active $$;
create or replace function public.my_branch() returns text language sql stable security definer set search_path = public
as $$ select branch from public.profiles where id = auth.uid() and active $$;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.profiles where id = auth.uid() and active) $$;
create or replace function public.is_finance() returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.my_role() in ('owner','finance'), false) $$;
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.my_role() = 'owner', false) $$;
create or replace function public.can_write() returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.my_role() in ('owner','finance','manager','ops','social_media'), false) $$;  -- DECISION D6: social_media write access
-- Branch scope. DECISION D1: owner and finance see both branches; everyone else sees their own branch plus rows with no branch.
create or replace function public.can_see_branch(b text) returns boolean language sql stable security definer set search_path = public
as $$ select public.is_staff() and (public.is_finance() or b is null or b = public.my_branch()) $$;
create or replace function public.can_see_vehicle(v uuid) returns boolean language sql stable security definer set search_path = public
as $$ select public.is_staff() and (public.is_finance() or v is null
        or exists (select 1 from public.vehicles x where x.id = v and (x.branch is null or x.branch = public.my_branch()))) $$;

-- 2. Drop EVERY existing policy on in-scope tables (names are case sensitive, legacy "Allow all"/"open" survived 001).
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
           where schemaname = 'public' and tablename in
           ('clients','vehicles','vehicle_owners','drivers','bookings','rental_agreements','handover_checklists','maintenance_logs',
            'fuel_logs','reminders','psk_documents','expenses','mpesa_transactions','owner_payouts','audit_log','profiles')
  loop execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename); end loop;
end $$;

-- 3. Operational tables: branch-scoped read/insert/update, owner/finance delete.
do $$
declare t text; has_branch boolean; has_vehicle boolean; scope text;
begin
  foreach t in array array['clients','vehicles','vehicle_owners','drivers','bookings','rental_agreements','handover_checklists',
                           'maintenance_logs','fuel_logs','reminders','psk_documents'] loop
    if to_regclass('public.'||t) is null then continue; end if;
    select exists(select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name='branch') into has_branch;
    select exists(select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name='vehicle_id') into has_vehicle;
    scope := case when has_branch then 'public.can_see_branch(branch)'
                  when has_vehicle then 'public.can_see_vehicle(vehicle_id)'
                  else 'public.is_staff()' end;
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "staff read" on public.%I for select to authenticated using (%s)', t, scope);
    execute format('create policy "staff insert" on public.%I for insert to authenticated with check (public.can_write() and %s)', t, scope);
    execute format('create policy "staff update" on public.%I for update to authenticated using (public.can_write() and %s) with check (public.can_write() and %s)', t, scope, scope);
    execute format('create policy "finance delete" on public.%I for delete to authenticated using (public.is_finance())', t);
  end loop;
end $$;

-- 4. Financial tables.
alter table public.expenses enable row level security;
-- DECISION D2: staff (can_write) may SUBMIT expenses for their own branch (the Add Expense screen does this today); only owner/finance read, edit or delete.
create policy "expense submit" on public.expenses for insert to authenticated with check (public.can_write() and public.can_see_branch(branch));
create policy "finance read"   on public.expenses for select to authenticated using (public.is_finance());
create policy "finance update" on public.expenses for update to authenticated using (public.is_finance()) with check (public.is_finance());
create policy "finance delete" on public.expenses for delete to authenticated using (public.is_finance());
alter table public.mpesa_transactions enable row level security;
create policy "finance only" on public.mpesa_transactions for all to authenticated using (public.is_finance()) with check (public.is_finance());
alter table public.owner_payouts enable row level security;
create policy "owner only" on public.owner_payouts for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- 5. profiles: read own (owner reads all); self-update limited by trigger; only owner inserts/deletes.
create policy "read own profile" on public.profiles for select to authenticated using (id = auth.uid() or public.is_owner());
create policy "update own or owner" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_owner()) with check (id = auth.uid() or public.is_owner());
-- SECURITY DEFINER functions (set/verify PIN) run as the function owner; the trigger must allow them. They run with auth.uid() set, and
-- is_owner() is false for finance. So they write pin fields through a session flag the trigger honours:
create or replace function public.guard_profile_changes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_owner() or current_setting('psk.pin_write', true) = 'on' then
    if current_setting('psk.pin_write', true) = 'on' and not public.is_owner() then
      if new.id is distinct from old.id or new.email is distinct from old.email or new.name is distinct from old.name
         or new.role is distinct from old.role or new.branch is distinct from old.branch or new.active is distinct from old.active then
        raise exception 'Not permitted to change this profile field';
      end if;
    end if;
    return new;
  end if;
  if new.id is distinct from old.id or new.email is distinct from old.email or new.name is distinct from old.name
     or new.role is distinct from old.role or new.branch is distinct from old.branch or new.active is distinct from old.active
     or new.finance_pin_hash is distinct from old.finance_pin_hash or new.pin_attempts is distinct from old.pin_attempts
     or new.pin_locked_until is distinct from old.pin_locked_until or new.created_at is distinct from old.created_at
     or (new.must_change_pw is distinct from old.must_change_pw and new.must_change_pw = true) then
    raise exception 'Not permitted to change this profile field';
  end if;
  return new;
end $$;
drop trigger if exists guard_profile_changes on public.profiles;
create trigger guard_profile_changes before update on public.profiles for each row execute function public.guard_profile_changes();
-- set_finance_pin / verify_finance_pin flip the flag only inside their own transaction (set_config(...,true) = transaction local).
create or replace function public.set_finance_pin(new_pin text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_finance() then raise exception 'Not permitted to set a Finance PIN'; end if;
  if new_pin !~ '^[0-9]{4,6}$' then raise exception 'PIN must be 4 to 6 digits'; end if;
  perform set_config('psk.pin_write','on',true);
  update public.profiles set finance_pin_hash = crypt(new_pin, gen_salt('bf')), pin_attempts = 0, pin_locked_until = null where id = auth.uid();
  perform set_config('psk.pin_write','off',true);
  perform public.log_action('Finance PIN changed','User set a new Finance PIN','profiles',auth.uid()::text,'🔑');
end $$;
create or replace function public.verify_finance_pin(pin text) returns jsonb language plpgsql security definer set search_path = public as $$
declare p record; ok boolean;
begin
  select * into p from public.profiles where id = auth.uid() and active;
  if not found or not public.is_finance() then
    perform public.log_action('Finance access DENIED','Role not permitted','finance',null,'⛔');
    return jsonb_build_object('ok', false, 'reason', 'not_permitted');
  end if;
  if p.pin_locked_until is not null and p.pin_locked_until > now() then return jsonb_build_object('ok', false, 'reason', 'locked', 'until', p.pin_locked_until); end if;
  if p.finance_pin_hash is null then return jsonb_build_object('ok', false, 'reason', 'no_pin_set'); end if;
  ok := p.finance_pin_hash = crypt(pin, p.finance_pin_hash);
  perform set_config('psk.pin_write','on',true);
  if ok then
    update public.profiles set pin_attempts = 0, pin_locked_until = null where id = auth.uid();
    perform set_config('psk.pin_write','off',true);
    perform public.log_action('Finance section unlocked',null,'finance',null,'🔓');
    return jsonb_build_object('ok', true);
  end if;
  update public.profiles set pin_attempts = p.pin_attempts + 1,
         pin_locked_until = case when p.pin_attempts + 1 >= 5 then now() + interval '15 minutes' else null end where id = auth.uid();
  perform set_config('psk.pin_write','off',true);
  perform public.log_action('Finance PIN failed','Attempt '||(p.pin_attempts+1)||' of 5','finance',null,'⚠️');
  return jsonb_build_object('ok', false, 'reason', 'wrong', 'attempts_left', greatest(5-(p.pin_attempts+1),0));
end $$;

-- 6. Audit log: no direct inserts (forgery). Only log_action() writes; it requires an active signed-in profile. Append-only.
alter table public.audit_log enable row level security;
create policy "audit read" on public.audit_log for select to authenticated using (public.my_role() in ('owner','finance','manager'));
create or replace function public.log_action(p_action text, p_detail text default null, p_entity text default null, p_entity_id text default null, p_icon text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select email, name, role, branch into p from public.profiles where id = auth.uid() and active;
  if not found then return; end if;
  insert into public.audit_log (user_id,user_email,user_name,role,action,detail,entity,entity_id,branch,icon)
  values (auth.uid(), p.email, p.name, p.role, left(p_action,200), left(p_detail,2000), left(p_entity,100), left(p_entity_id,100), p.branch, left(p_icon,20));
end $$;
revoke insert, update, delete, truncate on public.audit_log from anon, authenticated;
create or replace function public.audit_block_mutation() returns trigger language plpgsql as $$ begin raise exception 'audit_log is append-only'; end $$;
drop trigger if exists audit_log_no_update on public.audit_log;
create trigger audit_log_no_update before update or delete on public.audit_log for each row execute function public.audit_block_mutation();

-- 7. Sensitive-operation audit triggers (server-side, cannot be skipped by the client).
create or replace function public.audit_sensitive() returns trigger language plpgsql security definer set search_path = public as $$
declare rid text; d text;
begin
  rid := coalesce((to_jsonb(coalesce(new, old))->>'id'), '');
  if tg_table_name = 'profiles' and tg_op = 'UPDATE' then
    d := 'role '||(to_jsonb(old)->>'role')||'->'||(to_jsonb(new)->>'role')||', branch '||(to_jsonb(old)->>'branch')||'->'||(to_jsonb(new)->>'branch')||
         ', active '||(to_jsonb(old)->>'active')||'->'||(to_jsonb(new)->>'active')||
         ', pin_changed '||((to_jsonb(old)->>'finance_pin_hash') is distinct from (to_jsonb(new)->>'finance_pin_hash'));
  else d := tg_op; end if;
  insert into public.audit_log (user_id,user_email,user_name,role,action,detail,entity,entity_id,branch,icon)
  select auth.uid(), p.email, p.name, p.role, tg_table_name||' '||lower(tg_op), d, tg_table_name, rid, p.branch, '🛡️'
  from (select 1) x left join public.profiles p on p.id = auth.uid();
  return coalesce(new, old);
end $$;
do $$
declare t text;
begin
  foreach t in array array['profiles','owner_payouts','expenses','mpesa_transactions'] loop
    if to_regclass('public.'||t) is null then continue; end if;
    execute format('drop trigger if exists audit_sensitive on public.%I', t);
    execute format('create trigger audit_sensitive after insert or update or delete on public.%I for each row execute function public.audit_sensitive()', t);
  end loop;
end $$;

-- 8. Function execution: nothing callable by anon or PUBLIC except what must be.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.my_role(), public.my_branch(), public.is_staff(), public.is_finance(), public.is_owner(), public.can_write(),
  public.can_see_branch(text), public.can_see_vehicle(uuid), public.log_action(text,text,text,text,text),
  public.set_finance_pin(text), public.verify_finance_pin(text) to authenticated;
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
commit;
