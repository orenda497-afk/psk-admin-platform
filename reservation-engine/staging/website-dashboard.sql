-- Staging only. Website Operations dashboard (real counts only) and booking management. Run after website-studio-media.sql. Idempotent.
begin;
-- One honest summary. Enquiries (people who asked) are counted separately from reservations (bookings that exist). Nothing is estimated.
create or replace function public.website_dashboard() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare r jsonb;
begin
 if not public.digital_can('dashboard.read') then raise exception 'Forbidden'; end if;
 select jsonb_build_object(
  'enquiries', jsonb_build_object(
    'total',(select count(*) from reservation_private.enquiries where status<>'spam'),
    'new',(select count(*) from reservation_private.enquiries where status='new'),
    'in_progress',(select count(*) from reservation_private.enquiries where status='in_progress'),
    'answered',(select count(*) from reservation_private.enquiries where status='answered'),
    'closed',(select count(*) from reservation_private.enquiries where status='closed'),
    'spam',(select count(*) from reservation_private.enquiries where status='spam'),
    'recent',coalesce((select jsonb_agg(x order by x.created_at desc) from (select e.id,e.reference,e.kind,e.status,e.name,e.created_at from reservation_private.enquiries e where e.status<>'spam' order by e.created_at desc limit 8) x),'[]'::jsonb)),
  'requests', jsonb_build_object(
    'awaiting_review',(select count(*) from reservation_private.requests where status='requested'),
    'awaiting_customer_payment',(select count(*) from reservation_private.requests q where q.status='approved' and not exists(select 1 from reservation_private.booking_confirmations c where c.request_id=q.id)),
    'rejected',(select count(*) from reservation_private.requests where status='rejected'),
    'expired',(select count(*) from reservation_private.requests where status='expired')),
  'reservations', jsonb_build_object(
    'confirmed',(select count(*) from reservation_private.booking_confirmations c join public.bookings b on b.id=c.booking_id where b.status='confirmed'),
    'active',(select count(*) from reservation_private.booking_confirmations c join public.bookings b on b.id=c.booking_id where b.status='active'),
    'completed',(select count(*) from reservation_private.booking_confirmations c join public.bookings b on b.id=c.booking_id where b.status='completed'),
    'cancelled',(select count(*) from reservation_private.booking_confirmations c join public.bookings b on b.id=c.booking_id where b.status='cancelled'),
    'needs_staff',(select count(*) from reservation_private.booking_confirmations where state='needs_staff')),
  'studio', jsonb_build_object(
    'published_photos',(select count(*) from studio_private.items where status='published' and media_type='image'),
    'published_videos',(select count(*) from studio_private.items where status='published' and media_type='video'),
    'drafts',(select count(*) from studio_private.items where status='draft'))
 ) into r;
 return r;
end $$;

-- Booking management list. display_status is derived, never stored: pending | awaiting_payment | needs_staff | confirmed | active | completed | cancelled | rejected | expired.
create or replace function public.website_bookings(p_search text default null,p_status text default null,p_limit integer default 50,p_offset integer default 0)
returns table(id uuid,reference bigint,customer_name text,customer_email text,customer_phone text,vehicle text,pickup timestamptz,return_at timestamptz,request_status text,booking_id uuid,booking_status text,display_status text,quote_total bigint,paid_minor bigint,created_at timestamptz,total_count bigint)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 if p_status is not null and p_status not in ('pending','awaiting_payment','needs_staff','confirmed','active','completed','cancelled','rejected','expired') then raise exception 'Invalid filter'; end if;
 if p_search is not null and length(p_search)>100 then raise exception 'Invalid filter'; end if;
 return query
 with base as (
  select q.id,q.reference,c.name as cn,c.email as ce,c.phone as cp,
   coalesce(nullif(trim(coalesce(to_jsonb(v)->>'reg',to_jsonb(v)->>'registration','')||' '||coalesce(to_jsonb(v)->>'make','')||' '||coalesce(to_jsonb(v)->>'model','')),''),'Vehicle '||left(q.vehicle_id::text,8)) as veh,
   lower(q.period) as pk,upper(q.period) as rt,q.status as rs,bc.booking_id as bid,b.status as bs,bc.state as cstate,
   (select qu.subtotal+qu.tax from reservation_private.quotations qu where qu.request_id=q.id) as qt,
   coalesce((select sum(p.counted_minor) from reservation_private.payments p join reservation_private.payment_orders po on po.id=p.order_id where po.request_id=q.id and p.status in ('succeeded')),0)::bigint as paid,
   q.created_at as ca,
   case when q.status='requested' then 'pending'
        when q.status='rejected' then 'rejected'
        when q.status='expired' then 'expired'
        when bc.state='needs_staff' then 'needs_staff'
        when bc.state='confirmed' then coalesce(b.status,'confirmed')
        else 'awaiting_payment' end as ds
  from reservation_private.requests q
  left join reservation_private.contacts c on c.request_id=q.id
  left join public.vehicles v on v.id=q.vehicle_id
  left join reservation_private.booking_confirmations bc on bc.request_id=q.id
  left join public.bookings b on b.id=bc.booking_id)
 select x.id,x.reference,x.cn,x.ce,x.cp,x.veh,x.pk,x.rt,x.rs,x.bid,x.bs,x.ds,x.qt,x.paid,x.ca,count(*) over()
 from base x
 where (p_status is null or x.ds=p_status)
   and (p_search is null or p_search='' or x.cn ilike '%'||replace(replace(p_search,'%','\%'),'_','\_')||'%' or x.ce ilike '%'||replace(replace(p_search,'%','\%'),'_','\_')||'%' or x.cp ilike '%'||replace(replace(p_search,'%','\%'),'_','\_')||'%' or x.reference::text=regexp_replace(p_search,'^#','') or x.veh ilike '%'||replace(replace(p_search,'%','\%'),'_','\_')||'%')
 order by x.ca desc
 limit greatest(1,least(coalesce(p_limit,50),200)) offset greatest(0,coalesce(p_offset,0));
end $$;

-- Status management of a CONFIRMED website booking. Only these moves; the allocation table follows the booking status through its existing trigger.
create or replace function public.website_booking_set_status(p_request uuid,p_status text) returns text
language plpgsql security definer set search_path=pg_catalog,public as $$
declare b public.bookings%rowtype; k uuid;
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 if p_status not in ('active','completed','cancelled') then raise exception 'Invalid status'; end if;
 select bc.booking_id into k from reservation_private.booking_confirmations bc where bc.request_id=p_request and bc.state='confirmed';
 if k is null then raise exception 'No confirmed booking for this request'; end if;
 select * into b from public.bookings where id=k for update;
 if not ((b.status='confirmed' and p_status in ('active','cancelled')) or (b.status='active' and p_status in ('completed','cancelled'))) then raise exception 'That change is not allowed from %',b.status; end if;
 update public.bookings set status=p_status where id=k;
 perform digital_private.audit('booking.status_changed',jsonb_build_object('request',p_request,'booking',k,'from',b.status,'to',p_status));
 return p_status;
end $$;
revoke all on function public.website_dashboard(),public.website_bookings(text,text,integer,integer),public.website_booking_set_status(uuid,text) from public,anon,authenticated;
grant execute on function public.website_dashboard(),public.website_bookings(text,text,integer,integer),public.website_booking_set_status(uuid,text) to authenticated;
commit;
