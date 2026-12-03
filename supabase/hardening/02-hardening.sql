-- 02 HARDENING v2 (PROPOSED - NOT APPROVED FOR PRODUCTION; not applied anywhere). Run only after 01-snapshot.sql and written approval.
-- Implements the Technical Director's D1-D7 development directions of 3 Dec 2026. Final business permissions need PSK management approval.
-- Idempotent; one transaction: if any statement fails nothing changes.
-- ROLLOUT DEPENDENCY: this makes the password-change flag server-enforced (users with must_change_pw = true see no data until they change their
-- password). The front-end fix that actually shows the forced change screen (defect branch, P0) must be deployed BEFORE this is applied.
begin;
create extension if not exists pgcrypto;

-- 0. Additive schema (no existing data is changed except the profiles.pw_marker back-fill below).
alter table public.profiles add column if not exists pw_marker text;                 -- fingerprint of the password hash when a change was demanded
alter table public.profiles add column if not exists access_expires_at timestamptz;  -- optional time limit (used for the NEXORA8 technical administrator)
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('owner','finance','manager','ops','intern','social_media','tech_admin'));
alter table public.expenses add column if not exists submitted_by_uid uuid default auth.uid();
alter table public.expenses add column if not exists review_status text not null default 'submitted';
do $$ declare t text; begin
  foreach t in array array['expenses','mpesa_transactions','owner_payouts','psk_documents'] loop
    if to_regclass('public.'||t) is null then continue; end if;
    execute format('alter table public.%I add column if not exists reversed_at timestamptz, add column if not exists reversed_by uuid, add column if not exists reversal_reason text', t);
  end loop; end $$;
create table if not exists public.record_assignments (
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null check (entity_type in ('booking','client','vehicle','driver','agreement','handover')),
  entity_id uuid not null, assigned_by uuid default auth.uid(), created_at timestamptz not null default now(),
  primary key (user_id, entity_type, entity_id));
alter table public.record_assignments enable row level security;

-- 1. Helper functions (SECURITY DEFINER, fixed search_path). A profile counts only while active, not expired, and not waiting for a mandatory password change.
create or replace function public.my_role() returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() and active and not must_change_pw and (access_expires_at is null or access_expires_at > now()) $$;
create or replace function public.my_branch() returns text language sql stable security definer set search_path = public
as $$ select branch from public.profiles where id = auth.uid() and active and not must_change_pw and (access_expires_at is null or access_expires_at > now()) $$;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path = public as $$ select public.my_role() is not null $$;
create or replace function public.is_finance() returns boolean language sql stable security definer set search_path = public as $$ select coalesce(public.my_role() in ('owner','finance'), false) $$;
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path = public as $$ select coalesce(public.my_role() = 'owner', false) $$;
-- D6: social_media is NOT an operational writer. D5: intern is read-only. tech_admin has no business-data access at all.
create or replace function public.can_write() returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.my_role() in ('owner','finance','manager','ops'), false) $$;
create or replace function public.can_publish() returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.my_role() in ('owner','social_media'), false) $$;   -- hook for PSK Studio / publishing tables when they exist
-- D1: branch isolation. A row with no branch is NOT visible to ordinary staff; only owner and finance see unassigned rows.
create or replace function public.can_see_branch(b text) returns boolean language sql stable security definer set search_path = public
as $$ select case when public.is_finance() then true
                  when public.my_role() in ('manager','ops') then (b is not null and b = public.my_branch())
                  else false end $$;
create or replace function public.can_see_vehicle(v uuid) returns boolean language sql stable security definer set search_path = public
as $$ select case when public.is_finance() then true
                  when public.my_role() in ('manager','ops') then exists (select 1 from public.vehicles x where x.id = v and x.branch is not null and x.branch = public.my_branch())
                  else false end $$;
-- D5: interns see only records assigned to them (and the client/vehicle/driver of an assigned booking).
create or replace function public.intern_can_see(p_entity text, p_id uuid) returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'intern' then return false; end if;
  if exists (select 1 from public.record_assignments a where a.user_id = auth.uid() and a.entity_type = p_entity and a.entity_id = p_id) then return true; end if;
  if p_entity in ('vehicle','client','driver') then
    return exists (select 1 from public.record_assignments a join public.bookings b on b.id = a.entity_id
                   where a.user_id = auth.uid() and a.entity_type = 'booking'
                     and ((p_entity = 'vehicle' and b.vehicle_id = p_id) or (p_entity = 'client' and b.client_id = p_id) or (p_entity = 'driver' and b.driver_id = p_id)));
  end if;
  return false;
end $$;

-- 2. Drop EVERY existing policy on in-scope tables (names are case sensitive; legacy "Allow all"/"open" survived 001).
do $$ declare r record; begin
  for r in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' and tablename in
    ('clients','vehicles','vehicle_owners','drivers','bookings','rental_agreements','handover_checklists','maintenance_logs','fuel_logs','reminders',
     'psk_documents','expenses','mpesa_transactions','owner_payouts','audit_log','profiles','record_assignments')
  loop execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename); end loop; end $$;

-- 3. Operational tables. Read: branch scope (D1) or assigned (D5, interns); write: owner/finance/manager/ops in their branch; delete: owner/finance.
do $$
declare t text; has_branch boolean; has_vehicle boolean; scope text; ent text; readx text;
begin
  foreach t in array array['clients','vehicles','vehicle_owners','drivers','bookings','rental_agreements','handover_checklists','maintenance_logs','fuel_logs','reminders','psk_documents'] loop
    if to_regclass('public.'||t) is null then continue; end if;
    select exists(select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name='branch') into has_branch;
    select exists(select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name='vehicle_id') into has_vehicle;
    scope := case when has_branch then 'public.can_see_branch(branch)' when has_vehicle then 'public.can_see_vehicle(vehicle_id)' else 'public.is_finance()' end;
    ent := case t when 'bookings' then 'booking' when 'clients' then 'client' when 'vehicles' then 'vehicle' when 'drivers' then 'driver' when 'rental_agreements' then 'agreement' when 'handover_checklists' then 'handover' else null end;
    readx := scope || case when ent is not null then format(' or public.intern_can_see(%L, id)', ent) else '' end
                   || case when t = 'vehicles' then ' or (public.my_role() = ''social_media'' and branch is not null and branch = public.my_branch())' else '' end;
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "staff read" on public.%I for select to authenticated using (%s)', t, readx);
    execute format('create policy "staff insert" on public.%I for insert to authenticated with check (public.can_write() and %s)', t, scope);
    execute format('create policy "staff update" on public.%I for update to authenticated using (public.can_write() and %s) with check (public.can_write() and %s)', t, scope, scope);
    if t <> 'psk_documents' then
      execute format('create policy "finance delete" on public.%I for delete to authenticated using (public.is_finance())', t);
    end if;
  end loop;
end $$;
-- D7: financial documents are never deleted through the API. Only a finance user may delete a DRAFT QUOTATION (not a financial record).
create policy "draft quotation delete" on public.psk_documents for delete to authenticated using (public.is_finance() and doc_type = 'quotation' and status = 'draft');

-- 4. Financial tables.
alter table public.expenses enable row level security;
-- D2: authorised staff may submit expenses for their own branch; they read them back only through my_expense_submissions() (limited columns).
create policy "expense submit" on public.expenses for insert to authenticated
  with check (public.can_write() and public.can_see_branch(branch) and coalesce(submitted_by_uid, auth.uid()) = auth.uid() and review_status = 'submitted');
create policy "finance read"   on public.expenses for select to authenticated using (public.is_finance());
create policy "finance update" on public.expenses for update to authenticated using (public.is_finance()) with check (public.is_finance());
alter table public.mpesa_transactions enable row level security;   -- D3: financial reporting data stays with finance/owner
create policy "finance read"   on public.mpesa_transactions for select to authenticated using (public.is_finance());
create policy "finance insert" on public.mpesa_transactions for insert to authenticated with check (public.is_finance());
create policy "finance update" on public.mpesa_transactions for update to authenticated using (public.is_finance()) with check (public.is_finance());
alter table public.owner_payouts enable row level security;
create policy "owner read"   on public.owner_payouts for select to authenticated using (public.is_owner());
create policy "owner insert" on public.owner_payouts for insert to authenticated with check (public.is_owner());
create policy "owner update" on public.owner_payouts for update to authenticated using (public.is_owner()) with check (public.is_owner());
-- D7: no delete policy exists on these three tables, and a trigger refuses deletes from any role (see section 8).

create or replace function public.my_expense_submissions()
returns table (id uuid, created_at timestamptz, expense_date date, category text, description text, amount numeric, review_status text, reversed boolean)
language sql stable security definer set search_path = public as $$
  select e.id, e.created_at, e.date, e.category, e.description, e.amount, e.review_status, (e.reversed_at is not null)
  from public.expenses e where public.is_staff() and e.submitted_by_uid = auth.uid() order by e.created_at desc limit 200 $$;

-- 5. Assignments (D5): owner and manager manage; interns can read their own rows.
create policy "assignments read" on public.record_assignments for select to authenticated using (user_id = auth.uid() or public.my_role() in ('owner','manager'));
create policy "assignments write" on public.record_assignments for insert to authenticated with check (public.my_role() in ('owner','manager'));
create policy "assignments remove" on public.record_assignments for delete to authenticated using (public.my_role() in ('owner','manager'));

-- 6. profiles.
-- Column privileges: the PIN hash and password marker are never readable through the API by anyone (verify_finance_pin runs inside the database).
revoke select on public.profiles from authenticated;
grant select (id, email, name, title, role, branch, active, must_change_pw, backup_email, created_at, pin_attempts, pin_locked_until, access_expires_at) on public.profiles to authenticated;
create policy "read profiles" on public.profiles for select to authenticated using (id = auth.uid() or public.is_owner() or public.my_role() = 'tech_admin');
create policy "update profiles" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_owner() or (public.my_role() = 'tech_admin' and role not in ('owner','finance','tech_admin')))
  with check (id = auth.uid() or public.is_owner() or (public.my_role() = 'tech_admin' and role not in ('owner','finance','tech_admin')));
create or replace function public.guard_profile_changes() returns trigger language plpgsql security definer set search_path = public as $$
declare internal boolean := coalesce(current_setting('psk.pin_write', true),'') = 'on' or coalesce(current_setting('psk.pw_write', true),'') = 'on';
        r text := public.my_role();
begin
  if internal then   -- our own PIN / password functions: identity fields stay frozen
    if new.id is distinct from old.id or new.email is distinct from old.email or new.name is distinct from old.name or new.role is distinct from old.role
       or new.branch is distinct from old.branch or new.active is distinct from old.active then raise exception 'Not permitted to change this profile field'; end if;
    return new;
  end if;
  if r = 'owner' then return new; end if;
  if r = 'tech_admin' and auth.uid() is distinct from old.id then
    -- NEXORA8 technical administrator: manages ordinary staff accounts only. Cannot touch owner/finance/tech_admin rows, PIN data, or grant those roles.
    if old.role in ('owner','finance','tech_admin') or new.role in ('owner','finance','tech_admin') then raise exception 'Technical administrators cannot manage this role'; end if;
    if new.id is distinct from old.id or new.email is distinct from old.email or new.finance_pin_hash is distinct from old.finance_pin_hash
       or new.pin_attempts is distinct from old.pin_attempts or new.pin_locked_until is distinct from old.pin_locked_until or new.pw_marker is distinct from old.pw_marker
       or new.created_at is distinct from old.created_at then raise exception 'Not permitted to change this profile field'; end if;
    if new.must_change_pw is distinct from old.must_change_pw and new.must_change_pw = false then raise exception 'Only the user can complete a password change'; end if;
    return new;
  end if;
  -- everyone else (including a user editing their own row): title and backup e-mail only. The password-change flag is cleared ONLY by complete_password_change().
  if new.id is distinct from old.id or new.email is distinct from old.email or new.name is distinct from old.name or new.role is distinct from old.role
     or new.branch is distinct from old.branch or new.active is distinct from old.active or new.finance_pin_hash is distinct from old.finance_pin_hash
     or new.pin_attempts is distinct from old.pin_attempts or new.pin_locked_until is distinct from old.pin_locked_until or new.created_at is distinct from old.created_at
     or new.must_change_pw is distinct from old.must_change_pw or new.pw_marker is distinct from old.pw_marker or new.access_expires_at is distinct from old.access_expires_at
  then raise exception 'Not permitted to change this profile field'; end if;
  return new;
end $$;
drop trigger if exists guard_profile_changes on public.profiles;
create trigger guard_profile_changes before update on public.profiles for each row execute function public.guard_profile_changes();

-- Whenever a password change is demanded (flag becomes true), remember the current password fingerprint.
create or replace function public.set_pw_marker() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.must_change_pw and (tg_op = 'INSERT' or old.must_change_pw is distinct from true) then
    new.pw_marker := (select md5(coalesce(u.encrypted_password,'')) from auth.users u where u.id = new.id);
  end if;
  return new;
end $$;
drop trigger if exists a_set_pw_marker on public.profiles;
create trigger a_set_pw_marker before insert or update on public.profiles for each row execute function public.set_pw_marker();
-- Back-fill for accounts that already have the flag set (this is the only data write in this script; it fills the new column).
update public.profiles p set pw_marker = (select md5(coalesce(u.encrypted_password,'')) from auth.users u where u.id = p.id) where p.must_change_pw and p.pw_marker is null;

-- The ONLY way the flag is cleared: the database checks that the password really changed since the change was demanded.
create or replace function public.complete_password_change() returns boolean language plpgsql security definer set search_path = public as $$
declare cur text; p record;
begin
  select * into p from public.profiles where id = auth.uid() and active;
  if not found then raise exception 'No active profile'; end if;
  if not p.must_change_pw then return true; end if;
  select md5(coalesce(u.encrypted_password,'')) into cur from auth.users u where u.id = auth.uid();
  if p.pw_marker is null or cur is not distinct from p.pw_marker then raise exception 'The password has not been changed yet'; end if;
  perform set_config('psk.pw_write','on',true);
  update public.profiles set must_change_pw = false, pw_marker = cur where id = auth.uid();
  perform set_config('psk.pw_write','off',true);
  perform public.log_action('Password change completed','Mandatory change satisfied','auth',auth.uid()::text,'🔐');
  return true;
end $$;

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
  update public.profiles set pin_attempts = p.pin_attempts + 1, pin_locked_until = case when p.pin_attempts + 1 >= 5 then now() + interval '15 minutes' else null end where id = auth.uid();
  perform set_config('psk.pin_write','off',true);
  perform public.log_action('Finance PIN failed','Attempt '||(p.pin_attempts+1)||' of 5','finance',null,'⚠️');
  return jsonb_build_object('ok', false, 'reason', 'wrong', 'attempts_left', greatest(5-(p.pin_attempts+1),0));
end $$;

-- 7. Audit log: append-only; only log_action() and the triggers write.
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

-- 8. D7 controlled correction: no deletes, reversal instead, every change audited with before/after of the changed columns.
create or replace function public.prevent_financial_delete() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'psk_documents' and old.doc_type = 'quotation' and old.status = 'draft' then return old; end if;
  raise exception 'Financial records cannot be deleted. Use reverse_financial_record() to void with a reason.';
end $$;
create or replace function public.lock_reversed_record() returns trigger language plpgsql as $$
begin
  if old.reversed_at is not null then raise exception 'This record has been reversed and can no longer be changed'; end if;
  if new.reversed_at is distinct from old.reversed_at and (old.reversed_at is not null or coalesce(current_setting('psk.reverse', true),'') <> 'on') then
    raise exception 'Use reverse_financial_record() to reverse a record'; end if;
  return new;
end $$;
create or replace function public.reverse_financial_record(p_table text, p_id uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_table not in ('expenses','mpesa_transactions','owner_payouts','psk_documents') then raise exception 'Not a financial table'; end if;
  if coalesce(length(trim(p_reason)),0) < 5 then raise exception 'A reason of at least 5 characters is required'; end if;
  if p_table = 'owner_payouts' then if not public.is_owner() then raise exception 'Only the owner can reverse a payout'; end if;
  elsif not public.is_finance() then raise exception 'Only finance or the owner can reverse a financial record'; end if;
  perform set_config('psk.reverse','on',true);
  execute format('update public.%I set reversed_at = now(), reversed_by = auth.uid(), reversal_reason = $1 where id = $2 and reversed_at is null', p_table) using trim(p_reason), p_id;
  get diagnostics n = row_count;
  perform set_config('psk.reverse','off',true);
  if n = 0 then raise exception 'Record not found or already reversed'; end if;
  perform public.log_action('Financial record reversed', p_table||': '||left(trim(p_reason),200), p_table, p_id::text, '↩️');
end $$;

create or replace function public.audit_sensitive() returns trigger language plpgsql security definer set search_path = public as $$
declare rid text; d text; chg jsonb;
begin
  rid := coalesce((to_jsonb(coalesce(new, old))->>'id'), '');
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(o.key, jsonb_build_array(case when o.key in ('finance_pin_hash','pw_marker') then to_jsonb('[hidden]'::text) else o.value end,
                                                          case when o.key in ('finance_pin_hash','pw_marker') then to_jsonb('[hidden]'::text) else n.value end)), '{}'::jsonb)
      into chg from jsonb_each(to_jsonb(old)) o join jsonb_each(to_jsonb(new)) n on n.key = o.key
      where o.value is distinct from n.value and o.key not in ('photos','id_photo_url','photo_urls');
    d := left(chg::text, 1500);
  else d := tg_op; end if;
  insert into public.audit_log (user_id,user_email,user_name,role,action,detail,entity,entity_id,branch,icon)
  select auth.uid(), p.email, p.name, p.role, tg_table_name||' '||lower(tg_op), d, tg_table_name, rid, p.branch, '🛡️'
  from (select 1) x left join public.profiles p on p.id = auth.uid();
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['profiles','owner_payouts','expenses','mpesa_transactions','psk_documents','record_assignments'] loop
    if to_regclass('public.'||t) is null then continue; end if;
    execute format('drop trigger if exists audit_sensitive on public.%I', t);
    execute format('create trigger audit_sensitive after insert or update or delete on public.%I for each row execute function public.audit_sensitive()', t);
  end loop;
  foreach t in array array['expenses','mpesa_transactions','owner_payouts','psk_documents'] loop
    if to_regclass('public.'||t) is null then continue; end if;
    execute format('drop trigger if exists prevent_financial_delete on public.%I', t);
    execute format('create trigger prevent_financial_delete before delete on public.%I for each row execute function public.prevent_financial_delete()', t);
    execute format('drop trigger if exists lock_reversed_record on public.%I', t);
    execute format('create trigger lock_reversed_record before update on public.%I for each row execute function public.lock_reversed_record()', t);
  end loop; end $$;

-- 9. Function execution and anon access.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.my_role(), public.my_branch(), public.is_staff(), public.is_finance(), public.is_owner(), public.can_write(), public.can_publish(),
  public.can_see_branch(text), public.can_see_vehicle(uuid), public.intern_can_see(text,uuid), public.log_action(text,text,text,text,text),
  public.set_finance_pin(text), public.verify_finance_pin(text), public.complete_password_change(), public.my_expense_submissions(),
  public.reverse_financial_record(text,uuid,text) to authenticated;
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
commit;
