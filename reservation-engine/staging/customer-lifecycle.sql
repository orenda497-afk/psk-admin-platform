-- Staging only. Trusted server generates random tokens and stores SHA-256 digests.
begin;
create table reservation_private.contacts (
 request_id uuid primary key references reservation_private.requests(id),
 name text not null check(length(trim(name)) between 1 and 200),
 email text not null check(length(email) between 3 and 254),
 phone text, whatsapp_consent boolean not null default false
);
create table reservation_private.quote_history (
 request_id uuid not null references reservation_private.requests(id),
 version integer not null,
 snapshot jsonb not null,
 archived_at timestamptz not null default now(),
 primary key(request_id,version)
);
create table reservation_private.acceptance_links (
 digest text primary key check(digest ~ '^[0-9a-f]{64}$'),
 request_id uuid not null references reservation_private.requests(id),
 version integer not null,
 expires_at timestamptz not null,
 used_at timestamptz,
 unique(request_id,version)
);
create table reservation_private.payment_orders (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references reservation_private.requests(id),
 version integer not null,
 amount_minor bigint not null check(amount_minor>0),
 currency text not null default 'KES' check(currency='KES'),
 status text not null default 'prepared' check(status in ('prepared','expired')),
 expires_at timestamptz not null,
 unique(request_id,version)
);
create table reservation_private.notification_outbox (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references reservation_private.requests(id),
 version integer not null,
 event text not null,
 channel text not null check(channel in ('email','whatsapp')),
 audience text not null check(audience in ('customer','staff')),
 status text not null default 'pending' check(status in ('pending','sent','failed')),
 attempts integer not null default 0,
 created_at timestamptz not null default now(),
 unique(request_id,version,event,channel,audience)
);
alter table reservation_private.contacts enable row level security;
alter table reservation_private.quote_history enable row level security;
alter table reservation_private.acceptance_links enable row level security;
alter table reservation_private.payment_orders enable row level security;
alter table reservation_private.notification_outbox enable row level security;
revoke all on reservation_private.contacts,reservation_private.quote_history,reservation_private.acceptance_links,reservation_private.payment_orders,reservation_private.notification_outbox from public,anon,authenticated;
create function reservation_private.accept_quote(p_digest text) returns uuid
language plpgsql security definer set search_path=pg_catalog as $$
declare l reservation_private.acceptance_links%rowtype; r reservation_private.requests%rowtype; q reservation_private.quotations%rowtype; result uuid;
begin
 select * into strict l from reservation_private.acceptance_links where digest=p_digest;
 select * into strict r from reservation_private.requests where id=l.request_id for update;
 select * into strict l from reservation_private.acceptance_links where digest=p_digest for update;
 if l.used_at is not null or l.expires_at<=clock_timestamp() or r.status<>'approved' or r.version<>l.version then raise exception 'Invalid acceptance'; end if;
 select * into strict q from reservation_private.quotations where request_id=r.id;
 if q.expires_at<=clock_timestamp() or not exists(select 1 from reservation_private.allocations where id=q.allocation_id and booking_id is null and expires_at>clock_timestamp() and vehicle_id=r.vehicle_id and period=r.period) then raise exception 'Allocation expired'; end if;
 if not exists(select 1 from reservation_private.contacts where request_id=r.id) then raise exception 'Missing contact'; end if;
 insert into reservation_private.payment_orders(request_id,version,amount_minor,expires_at) values(r.id,r.version,q.deposit+q.security_deposit,least(l.expires_at,q.expires_at)) returning id into result;
 update reservation_private.acceptance_links set used_at=clock_timestamp() where digest=p_digest;
 insert into reservation_private.notification_outbox(request_id,version,event,channel,audience) values(r.id,r.version,'accepted','email','customer'),(r.id,r.version,'accepted','email','staff'),(r.id,r.version,'accepted','whatsapp','staff');
 return result;
end $$;
create function reservation_private.reopen_quote(p_id uuid,p_version integer) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare r reservation_private.requests%rowtype; q reservation_private.quotations%rowtype;
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 select * into strict r from reservation_private.requests where id=p_id for update;
 if r.status<>'approved' or r.version<>p_version or exists(select 1 from reservation_private.payment_orders where request_id=p_id and version=p_version) then raise exception 'Cannot revise'; end if;
 select * into strict q from reservation_private.quotations where request_id=p_id;
 insert into reservation_private.quote_history(request_id,version,snapshot) values(p_id,p_version,to_jsonb(q));
 delete from reservation_private.acceptance_links where request_id=p_id and version=p_version;
 delete from reservation_private.quotations where request_id=p_id;
 delete from reservation_private.allocations where id=q.allocation_id and booking_id is null;
 update reservation_private.requests set status='requested',version=version+1 where id=p_id;
end $$;
revoke all on function reservation_private.accept_quote(text),reservation_private.reopen_quote(uuid,integer) from public,anon,authenticated;
commit;
