-- Staging only. NEXORA8 restricted technical workspace (screen H).
-- A technical admin can see system HEALTH (counts, ages, timestamps) and run two narrow maintenance actions. They can NOT see customers,
-- messages, amounts, payments, reports or bookings, and cannot approve, refund or confirm anything: their role holds only system.health / system.maintain.
-- Access is granted by the owner (MFA), is time-boxed (max 7 days), can be revoked at once, and every grant, revoke, maintenance action and
-- health view is written to an append-only audit log that technical admins cannot read.
begin;
create table digital_private.audit_log (
 id bigint generated always as identity primary key,
 at timestamptz not null default clock_timestamp(),
 actor uuid,
 actor_role text,
 action text not null check(action ~ '^[a-z_.]{1,60}$'),
 detail jsonb not null default '{}'::jsonb check(pg_column_size(detail)<2000)
);
alter table digital_private.audit_log enable row level security;
revoke all on digital_private.audit_log from public,anon,authenticated;
create function digital_private.audit_immutable() returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'Audit log is append-only'; end $$;
revoke all on function digital_private.audit_immutable() from public,anon,authenticated;
create trigger audit_no_change before update or delete on digital_private.audit_log for each row execute function digital_private.audit_immutable();
create trigger audit_no_truncate before truncate on digital_private.audit_log for each statement execute function digital_private.audit_immutable();
-- Callers pass counts and ids only, never names, addresses or amounts.
create function digital_private.audit(p_action text,p_detail jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 insert into digital_private.audit_log(actor,actor_role,action,detail)
 values(auth.uid(),(select role from digital_private.memberships where user_id=auth.uid()),p_action,coalesce(p_detail,'{}'::jsonb));
end $$;
revoke all on function digital_private.audit(text,jsonb) from public,anon,authenticated;

-- Owner: grant time-boxed technical access. Never changes an existing non-technical membership.
create function public.website_grant_technical_access(p_user uuid,p_hours integer) returns timestamptz
language plpgsql security definer set search_path=pg_catalog as $$
declare m digital_private.memberships%rowtype; exp timestamptz;
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 if p_user is null or p_hours is null or p_hours<1 or p_hours>168 then raise exception 'Invalid grant'; end if;
 if p_user=auth.uid() then raise exception 'Invalid grant'; end if;
 if not exists(select 1 from auth.users where id=p_user) then raise exception 'Unknown user'; end if;
 select * into m from digital_private.memberships where user_id=p_user for update;
 if found and m.role<>'technical_admin' then raise exception 'User already has a role'; end if;
 exp:=clock_timestamp()+make_interval(hours=>p_hours);
 insert into digital_private.memberships(user_id,role,active,expires_at) values(p_user,'technical_admin',true,exp)
  on conflict(user_id) do update set active=true,expires_at=excluded.expires_at;
 perform digital_private.audit('technical_access.granted',jsonb_build_object('user',p_user,'hours',p_hours));
 return exp;
end $$;
create function public.website_revoke_technical_access(p_user uuid) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare n integer;
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 update digital_private.memberships set active=false,expires_at=least(expires_at,clock_timestamp()) where user_id=p_user and role='technical_admin';
 get diagnostics n=row_count;
 if n>0 then perform digital_private.audit('technical_access.revoked',jsonb_build_object('user',p_user)); end if;
 return n>0;
end $$;
create function public.website_technical_members() returns table(user_id uuid,active boolean,expires_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 return query select m.user_id,(m.active and m.expires_at>clock_timestamp()),m.expires_at from digital_private.memberships m where m.role='technical_admin' order by m.expires_at desc;
end $$;
-- Owner reads the audit trail (newest first).
create function public.website_audit_log(p_limit integer default 100) returns table(at timestamptz,actor uuid,actor_role text,action text,detail jsonb)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 if p_limit is null or p_limit<1 or p_limit>500 then raise exception 'Invalid limit'; end if;
 return query select a.at,a.actor,a.actor_role,a.action,a.detail from digital_private.audit_log a order by a.id desc limit p_limit;
end $$;

-- Technical: operational health only. Counts, ages and timestamps; no names, addresses, amounts or message text.
create function public.system_health() returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare res jsonb;
begin
 if not public.digital_can('system.health') then raise exception 'Forbidden'; end if;
 res:=jsonb_build_object('checked_at',clock_timestamp(),
  'notifications_pending',(select count(*) from reservation_private.notification_outbox where status='pending'),
  'notifications_failed',(select count(*) from reservation_private.notification_outbox where status='failed'),
  'notifications_oldest_pending_seconds',(select floor(extract(epoch from clock_timestamp()-min(created_at)))::bigint from reservation_private.notification_outbox where status='pending'),
  'last_payment_event_at',(select max(received_at) from reservation_private.payment_events),
  'payment_events_last_hour',(select count(*) from reservation_private.payment_events where received_at>clock_timestamp()-interval '1 hour'),
  'confirmations_needing_staff',(select count(*) from reservation_private.booking_confirmations where state='needs_staff'),
  'expired_holds_unpurged',(select count(*) from reservation_private.allocations where booking_id is null and expires_at<=clock_timestamp()),
  'active_holds',(select count(*) from reservation_private.allocations where booking_id is null and expires_at>clock_timestamp()),
  'technical_access_expires_at',(select expires_at from digital_private.memberships where user_id=auth.uid()));
 -- one audit row per minute per user for health views, so refreshing cannot flood the log
 if not exists(select 1 from digital_private.audit_log where actor=auth.uid() and action='system.health.viewed' and at>clock_timestamp()-interval '1 minute') then
  perform digital_private.audit('system.health.viewed');
 end if;
 return res;
end $$;
-- Maintenance 1: release holds that have already expired (they are also released lazily on the next hold; this just tidies up).
create function public.system_release_expired_holds() returns integer
language plpgsql security definer set search_path=pg_catalog as $$
declare n integer;
begin
 if not public.digital_can('system.maintain') then raise exception 'Forbidden'; end if;
 delete from reservation_private.allocations where booking_id is null and expires_at<=clock_timestamp();
 get diagnostics n=row_count;
 perform digital_private.audit('system.holds_released',jsonb_build_object('count',n));
 return n;
end $$;
-- Maintenance 2: re-queue messages that failed for infrastructure reasons (e.g. after a provider outage). Never touches consent or bad-address failures.
-- Delivery stays idempotent (provider key = notification id), so a message that did go out is not sent twice.
create function public.system_requeue_infrastructure_failures() returns integer
language plpgsql security definer set search_path=pg_catalog as $$
declare n integer;
begin
 if not public.digital_can('system.maintain') then raise exception 'Forbidden'; end if;
 update reservation_private.notification_outbox set status='pending',attempts=0,last_error=null,locked_until=null,next_attempt_at=clock_timestamp()
  where status='failed' and last_error in ('no_sender','sender_exception','sender_error','max_attempts');
 get diagnostics n=row_count;
 perform digital_private.audit('system.notifications_requeued',jsonb_build_object('count',n));
 return n;
end $$;
revoke all on function public.website_grant_technical_access(uuid,integer),public.website_revoke_technical_access(uuid),public.website_technical_members(),public.website_audit_log(integer),public.system_health(),public.system_release_expired_holds(),public.system_requeue_infrastructure_failures() from public,anon,authenticated;
grant execute on function public.website_grant_technical_access(uuid,integer),public.website_revoke_technical_access(uuid),public.website_technical_members(),public.website_audit_log(integer),public.system_health(),public.system_release_expired_holds(),public.system_requeue_infrastructure_failures() to authenticated;
commit;
