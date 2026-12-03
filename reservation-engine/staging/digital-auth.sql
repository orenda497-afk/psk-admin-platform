-- Staging only. Dedicated digital permissions, independent of legacy Operations roles.
begin;
create schema if not exists digital_private;
revoke all on schema digital_private from public, anon, authenticated;
create table digital_private.memberships (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','digital_admin','finance','reservations','technical_admin')),
 active boolean not null default false,
 expires_at timestamptz,
 check(role <> 'technical_admin' or expires_at is not null)
);
alter table digital_private.memberships enable row level security;
revoke all on digital_private.memberships from public,anon,authenticated;
create function public.digital_can(p_action text) returns boolean
language sql stable security definer set search_path=pg_catalog as $$
 select coalesce((select case m.role
 when 'owner' then p_action in ('dashboard.read','content.write','booking.read','booking.manage','finance.read','refund.approve','staff.manage')
 when 'digital_admin' then p_action in ('dashboard.read','content.write','booking.read')
 when 'finance' then p_action in ('dashboard.read','finance.read','refund.request')
 when 'reservations' then p_action in ('dashboard.read','booking.read','booking.manage')
 when 'technical_admin' then p_action in ('system.health','system.maintain')
 else false end
 from digital_private.memberships m where m.user_id=auth.uid() and m.active
 and (m.expires_at is null or m.expires_at>now())
 and (auth.jwt()->>'aal'='aal2' or p_action not in ('staff.manage','finance.read','refund.approve','refund.request','system.health','system.maintain'))),false)
$$;
revoke all on function public.digital_can(text) from public,anon,authenticated;
grant execute on function public.digital_can(text) to authenticated;
commit;
