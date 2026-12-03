-- Staging only. Website Operations screen B, review slice: detail, availability check, internal notes, history.
-- Approve/reject stay in reservation_private and need a trusted server (prices are server-calculated); not exposed here.
begin;
alter table reservation_private.requests
 add column destination text check(destination is null or length(destination)<=200),
 add column rental_type text check(rental_type is null or rental_type in ('self_drive','chauffeur','safari','airport_transfer','corporate','cross_border')),
 add column requirements text check(requirements is null or length(requirements)<=2000);
create table reservation_private.request_notes (
 id bigint generated always as identity primary key,
 request_id uuid not null references reservation_private.requests(id),
 author uuid not null references auth.users(id),
 body text not null check(length(trim(body)) between 1 and 2000),
 created_at timestamptz not null default clock_timestamp()
);
alter table reservation_private.request_notes enable row level security;
revoke all on reservation_private.request_notes from public,anon,authenticated;

create function public.website_request_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare r reservation_private.requests%rowtype; c reservation_private.contacts%rowtype; v public.vehicles%rowtype; q reservation_private.quotations%rowtype; l reservation_private.acceptance_links%rowtype; po reservation_private.payment_orders%rowtype;
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 select * into r from reservation_private.requests where id=p_id;
 if not found then raise exception 'Not found'; end if;
 select * into c from reservation_private.contacts where request_id=p_id;
 select * into q from reservation_private.quotations where request_id=p_id;
 select * into l from reservation_private.acceptance_links where request_id=p_id and version=r.version;
 select * into po from reservation_private.payment_orders where request_id=p_id and version=r.version;
 select * into v from public.vehicles where id=r.vehicle_id;
 return jsonb_build_object(
  'id',r.id,'reference',r.reference,'status',r.status,'version',r.version,'created_at',r.created_at,
  'pickup',lower(r.period),'return',upper(r.period),
  'destination',r.destination,'rental_type',r.rental_type,'requirements',r.requirements,
  'vehicle_id',r.vehicle_id,'vehicle_status',v.status,
  'quote',case when q.request_id is null then null else jsonb_build_object('subtotal',q.subtotal,'tax',q.tax,'deposit',q.deposit,'security_deposit',q.security_deposit,'total',q.subtotal+q.tax,'approved_at',q.approved_at,'expires_at',q.expires_at) end,
  'link',case when l.request_id is null then null else jsonb_build_object('expires_at',l.expires_at,'used_at',l.used_at) end,
  'payment_order',case when po.id is null then null else jsonb_build_object('amount_minor',po.amount_minor,'status',po.status,'expires_at',po.expires_at) end,
  'customer',case when c.request_id is null then null else jsonb_build_object('name',c.name,'email',c.email,'phone',c.phone) end,
  'history',coalesce((select jsonb_agg(h order by h->>'at') from (
     select jsonb_build_object('at',e.created_at,'type',e.event,'detail',e.reason) h from reservation_private.approval_events e where e.request_id=p_id
     union all
     select jsonb_build_object('at',n.created_at,'type','note','detail',n.body) from reservation_private.request_notes n where n.request_id=p_id) x),'[]'::jsonb));
end $$;

create function public.website_check_availability(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare r reservation_private.requests%rowtype; vs text; clash boolean;
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 select * into r from reservation_private.requests where id=p_id;
 if not found then raise exception 'Not found'; end if;
 select status into vs from public.vehicles where id=r.vehicle_id;
 if vs is distinct from 'available' then return jsonb_build_object('available',false,'reason','vehicle_not_available'); end if;
 select exists(select 1 from reservation_private.allocations a
   where a.vehicle_id=r.vehicle_id and a.period && r.period
     and (a.expires_at is null or a.expires_at>clock_timestamp())
     and a.id is distinct from (select q.allocation_id from reservation_private.quotations q where q.request_id=r.id)) into clash;
 if clash then return jsonb_build_object('available',false,'reason','period_conflict'); end if;
 return jsonb_build_object('available',true,'reason',null);
end $$;

create function public.website_add_request_note(p_id uuid,p_body text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 if p_body is null or length(trim(p_body))=0 or length(p_body)>2000 then raise exception 'Invalid note'; end if;
 if not exists(select 1 from reservation_private.requests where id=p_id) then raise exception 'Not found'; end if;
 insert into reservation_private.request_notes(request_id,author,body) values(p_id,auth.uid(),trim(p_body));
end $$;

create function public.website_request_list() returns table(id uuid,reference bigint,status text,created_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 return query select r.id,r.reference,r.status,r.created_at from reservation_private.requests r order by r.created_at desc limit 100;
end $$;

revoke all on function public.website_request_list() from public,anon,authenticated;
grant execute on function public.website_request_list() to authenticated;
revoke all on function public.website_request_detail(uuid),public.website_check_availability(uuid),public.website_add_request_note(uuid,text) from public,anon,authenticated;
grant execute on function public.website_request_detail(uuid),public.website_check_availability(uuid),public.website_add_request_note(uuid,text) to authenticated;
commit;
