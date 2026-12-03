begin;
create function public.website_request_overview() returns table(reference bigint,status text,created_at timestamptz)
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not public.digital_can('booking.read') then raise exception 'Forbidden'; end if;
 return query select r.reference,r.status,r.created_at from reservation_private.requests r order by r.created_at desc limit 100;
end $$;
revoke all on function public.website_request_overview() from public,anon,authenticated;
grant execute on function public.website_request_overview() to authenticated;
commit;
