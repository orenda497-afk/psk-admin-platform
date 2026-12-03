-- Staging only; trusted server creates requests and calculates approved amounts.
begin;
create table reservation_private.requests (
 id uuid primary key default gen_random_uuid(),
 reference bigint generated always as identity unique,
 vehicle_id uuid not null references public.vehicles(id),
 period tstzrange not null check(not isempty(period) and not lower_inf(period) and not upper_inf(period)),
 status text not null default 'requested' check(status in ('requested','approved','rejected','expired')),
 version integer not null default 0,
 created_at timestamptz not null default now()
);
create table reservation_private.quotations (
 request_id uuid primary key references reservation_private.requests(id),
 allocation_id uuid not null unique,
 subtotal bigint not null check(subtotal>0),
 tax bigint not null check(tax>=0),
 deposit bigint not null check(deposit>=0 and deposit<=subtotal+tax),
 security_deposit bigint not null check(security_deposit>=0),
 conditions_version text not null check(length(trim(conditions_version))>0),
 approved_by uuid not null references auth.users(id),
 approved_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null
);
create table reservation_private.approval_events (
 id bigint generated always as identity primary key,
 request_id uuid not null references reservation_private.requests(id),
 actor uuid not null references auth.users(id),
 event text not null check(event in ('approved','rejected')),
 reason text,
 created_at timestamptz not null default clock_timestamp()
);
alter table reservation_private.requests enable row level security;
alter table reservation_private.quotations enable row level security;
alter table reservation_private.approval_events enable row level security;
revoke all on reservation_private.requests,reservation_private.quotations,reservation_private.approval_events from public,anon,authenticated;
-- No public RPC: server must calculate prices from approved configuration.
create function reservation_private.approve_request(p_id uuid,p_version integer,p_subtotal bigint,p_tax bigint,p_deposit bigint,p_security bigint,p_conditions text)
returns bigint language plpgsql security definer set search_path=pg_catalog as $$
declare r reservation_private.requests%rowtype; h uuid; expiry timestamptz;
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 select * into strict r from reservation_private.requests where id=p_id for update;
 if r.status<>'requested' or r.version<>p_version then raise exception 'Stale request'; end if;
 h:=reservation_private.create_hold(r.vehicle_id,lower(r.period),upper(r.period));
 select expires_at into strict expiry from reservation_private.allocations where id=h;
 insert into reservation_private.quotations(request_id,allocation_id,subtotal,tax,deposit,security_deposit,conditions_version,approved_by,expires_at)
 values(r.id,h,p_subtotal,p_tax,p_deposit,p_security,p_conditions,auth.uid(),expiry);
 update reservation_private.requests set status='approved',version=version+1 where id=r.id;
 insert into reservation_private.approval_events(request_id,actor,event) values(r.id,auth.uid(),'approved');
 return r.reference;
end $$;
create function reservation_private.reject_request(p_id uuid,p_version integer,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 if p_reason is null or length(trim(p_reason))=0 then raise exception 'Reason required'; end if;
 update reservation_private.requests set status='rejected',version=version+1 where id=p_id and version=p_version and status='requested';
 if not found then raise exception 'Stale request'; end if;
 insert into reservation_private.approval_events(request_id,actor,event,reason) values(p_id,auth.uid(),'rejected',p_reason);
end $$;
revoke all on function reservation_private.approve_request(uuid,integer,bigint,bigint,bigint,bigint,text),reservation_private.reject_request(uuid,integer,text) from public,anon,authenticated;
commit;
