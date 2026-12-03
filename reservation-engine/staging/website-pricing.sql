-- Staging only. Trusted approval path for website requests (screen B, part 2).
-- Prices are calculated HERE from owner-approved configuration, never from client input.
-- Nothing is seeded: no rate, VAT percentage, security deposit or extra exists until the owner (MFA) sets it.
-- Owner-only functions use digital_can('staff.manage'), which only the owner role holds.
-- The arithmetic mirrors reservation-engine/pricing.mjs; shared vectors in pricing-vectors.json pin both sides.
begin;
create table reservation_private.pricing_policies (
 id bigint generated always as identity primary key,
 tax_mode text not null check(tax_mode='exclusive'),
 tax_bps integer not null check(tax_bps between 0 and 10000),
 security_minor bigint not null check(security_minor>=0),
 conditions_version text not null check(length(trim(conditions_version))>0),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default clock_timestamp(),
 active boolean not null default true
);
create unique index one_active_pricing_policy on reservation_private.pricing_policies(active) where active;
create table reservation_private.vehicle_rates (
 vehicle_id uuid not null references public.vehicles(id),
 daily_minor bigint not null check(daily_minor>0),
 set_by uuid not null references auth.users(id),
 set_at timestamptz not null default clock_timestamp(),
 primary key(vehicle_id,set_at)
);
create table reservation_private.approved_extras (
 code text primary key check(code ~ '^[a-z0-9_]{1,40}$'),
 label text not null check(length(trim(label)) between 1 and 100),
 minor bigint not null check(minor>=0),
 set_by uuid not null references auth.users(id),
 active boolean not null default true
);
alter table reservation_private.pricing_policies enable row level security;
alter table reservation_private.vehicle_rates enable row level security;
alter table reservation_private.approved_extras enable row level security;
revoke all on reservation_private.pricing_policies,reservation_private.vehicle_rates,reservation_private.approved_extras from public,anon,authenticated;

create function public.website_set_vehicle_rate(p_vehicle uuid,p_daily_minor bigint) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 if p_daily_minor is null or p_daily_minor<=0 then raise exception 'Invalid rate'; end if;
 insert into reservation_private.vehicle_rates(vehicle_id,daily_minor,set_by) values(p_vehicle,p_daily_minor,auth.uid());
end $$;
create function public.website_set_extra(p_code text,p_label text,p_minor bigint,p_active boolean default true) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 if p_minor is null or p_minor<0 then raise exception 'Invalid extra'; end if;
 insert into reservation_private.approved_extras(code,label,minor,set_by,active) values(p_code,p_label,p_minor,auth.uid(),p_active)
 on conflict(code) do update set label=excluded.label,minor=excluded.minor,set_by=excluded.set_by,active=excluded.active;
end $$;
create function public.website_activate_policy(p_tax_bps integer,p_security_minor bigint,p_conditions text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 update reservation_private.pricing_policies set active=false where active;
 insert into reservation_private.pricing_policies(tax_mode,tax_bps,security_minor,conditions_version,created_by) values('exclusive',p_tax_bps,p_security_minor,p_conditions,auth.uid());
end $$;

create function reservation_private.compute_quote(p_start timestamptz,p_end timestamptz,p_daily bigint,p_tax_bps integer,p_extras bigint)
returns table(days integer,base bigint,tax bigint,total bigint) language sql immutable as $$
 with d as (select ceil(extract(epoch from (p_end-p_start))/86400.0)::integer as n),
 b as (select n, (n*p_daily+p_extras)::numeric as base from d)
 select n, base::bigint, round(base*p_tax_bps/10000.0)::bigint, (base+round(base*p_tax_bps/10000.0))::bigint from b
$$;
revoke all on function reservation_private.compute_quote(timestamptz,timestamptz,bigint,integer,bigint) from public,anon,authenticated;

create function public.website_approve_request(p_id uuid,p_version integer,p_agreed_deposit bigint,p_extra_codes text[] default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare r reservation_private.requests%rowtype; pol reservation_private.pricing_policies%rowtype; rate bigint; ex bigint; codes text[]; q record; ref bigint;
begin
 if not public.digital_can('booking.manage') then raise exception 'Forbidden'; end if;
 select * into r from reservation_private.requests where id=p_id;
 if not found then raise exception 'Not found'; end if;
 select * into pol from reservation_private.pricing_policies where active;
 if not found then raise exception 'No approved pricing policy'; end if;
 select daily_minor into rate from reservation_private.vehicle_rates where vehicle_id=r.vehicle_id order by set_at desc limit 1;
 if rate is null then raise exception 'No approved rate'; end if;
 select coalesce(array_agg(distinct c),'{}') into codes from unnest(coalesce(p_extra_codes,'{}')) c;
 select coalesce(sum(minor),0) into ex from reservation_private.approved_extras where code=any(codes) and active;
 if (select count(*) from reservation_private.approved_extras where code=any(codes) and active)<>cardinality(codes) then raise exception 'Unknown extra'; end if;
 select * into q from reservation_private.compute_quote(lower(r.period),upper(r.period),rate,pol.tax_bps,ex);
 if p_agreed_deposit is null or p_agreed_deposit<0 or p_agreed_deposit>q.total then raise exception 'Invalid agreed deposit'; end if;
 ref:=reservation_private.approve_request(p_id,p_version,q.base,q.tax,p_agreed_deposit,pol.security_minor,pol.conditions_version);
 return jsonb_build_object('reference',ref,'days',q.days,'subtotal',q.base,'tax',q.tax,'total',q.total,'deposit',p_agreed_deposit,'security_deposit',pol.security_minor,'due_now',p_agreed_deposit+pol.security_minor);
end $$;
create function public.website_reject_request(p_id uuid,p_version integer,p_reason text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform reservation_private.reject_request(p_id,p_version,p_reason);
end $$;

create function public.website_list_extras() returns table(code text,label text,minor bigint)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 return query select e.code,e.label,e.minor from reservation_private.approved_extras e where e.active order by e.label;
end $$;
-- Owner-only view of the pricing configuration. Vehicle label uses whichever identifying column exists (registration/plate/name), else the id; only id, label and status are returned.
create function public.website_pricing_config() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 return jsonb_build_object(
  'policy',(select jsonb_build_object('tax_bps',p.tax_bps,'security_minor',p.security_minor,'conditions_version',p.conditions_version,'created_at',p.created_at) from reservation_private.pricing_policies p where p.active),
  'extras',coalesce((select jsonb_agg(jsonb_build_object('code',e.code,'label',e.label,'minor',e.minor,'active',e.active) order by e.label) from reservation_private.approved_extras e),'[]'::jsonb),
  'vehicles',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',coalesce(to_jsonb(v)->>'registration',to_jsonb(v)->>'reg_number',to_jsonb(v)->>'plate',to_jsonb(v)->>'name',v.id::text),'status',v.status,
      'daily_minor',(select vr.daily_minor from reservation_private.vehicle_rates vr where vr.vehicle_id=v.id order by vr.set_at desc limit 1)) order by v.id) from public.vehicles v),'[]'::jsonb));
end $$;
revoke all on function public.website_list_extras(),public.website_pricing_config() from public,anon,authenticated;
grant execute on function public.website_list_extras(),public.website_pricing_config() to authenticated;
revoke all on function public.website_set_vehicle_rate(uuid,bigint),public.website_set_extra(text,text,bigint,boolean),public.website_activate_policy(integer,bigint,text),public.website_approve_request(uuid,integer,bigint,text[]),public.website_reject_request(uuid,integer,text) from public,anon,authenticated;
grant execute on function public.website_set_vehicle_rate(uuid,bigint),public.website_set_extra(text,text,bigint,boolean),public.website_activate_policy(integer,bigint,text),public.website_approve_request(uuid,integer,bigint,text[]),public.website_reject_request(uuid,integer,text) to authenticated;
commit;
