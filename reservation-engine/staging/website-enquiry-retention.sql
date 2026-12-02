-- Enquiry retention and erasure. Staging. Applied last (it records to the audit log created in website-technical.sql).
-- NOTHING here runs by itself: there is no schedule. The retention period is a PSK decision, so it is a parameter, never a built-in number.
begin;

-- Retention: server-side only (service role, for example from a scheduled function once PSK has approved a period).
-- Deletes only enquiries that staff have finished with (answered, closed or spam) and whose LAST ACTIVITY (the latest of its last status change and its last staff note or event) is older than p_older_than. Age is measured from last activity, never from the date the enquiry arrived. New and in-progress enquiries are never touched.
-- A floor of 30 days stops a typing mistake from wiping recent records. Every run is written to the audit log (counts only, no personal data).
create function reservation_private.enquiry_retention_purge(p_older_than interval,p_statuses text[] default array['answered','closed','spam']) returns integer
language plpgsql security definer set search_path=pg_catalog as $$
declare ids uuid[]; n integer;
begin
 if p_older_than is null or p_older_than < interval '30 days' then raise exception 'Invalid period'; end if;
 if p_statuses is null or cardinality(p_statuses)=0 or exists(select 1 from unnest(p_statuses) s where s not in ('answered','closed','spam')) then raise exception 'Invalid status'; end if;
 select coalesce(array_agg(id),'{}') into ids from reservation_private.enquiries where status=any(p_statuses) and greatest(updated_at,coalesce((select max(v.at) from reservation_private.enquiry_events v where v.enquiry_id=enquiries.id),updated_at)) < clock_timestamp()-p_older_than;
 delete from reservation_private.notification_attempts where notification_id in (select id from reservation_private.notification_outbox where enquiry_id=any(ids));
 delete from reservation_private.notification_outbox where enquiry_id=any(ids);
 delete from reservation_private.enquiry_events where enquiry_id=any(ids);
 delete from reservation_private.enquiries where id=any(ids);
 get diagnostics n=row_count;
 perform digital_private.audit('enquiry_retention_purge',jsonb_build_object('deleted',n,'older_than',p_older_than::text,'statuses',to_jsonb(p_statuses)));
 return n;
end $$;
revoke all on function reservation_private.enquiry_retention_purge(interval,text[]) from public,anon,authenticated;
create function public.enquiry_retention_purge(p_older_than interval,p_statuses text[] default array['answered','closed','spam']) returns integer
language sql security invoker set search_path=pg_catalog as $$ select reservation_private.enquiry_retention_purge(p_older_than,p_statuses) $$;
revoke all on function public.enquiry_retention_purge(interval,text[]) from public,anon,authenticated;
do $$ begin if exists(select 1 from pg_roles where rolname='service_role') then grant execute on function public.enquiry_retention_purge(interval,text[]) to service_role; end if; end $$;

-- Erasure on request: the owner (MFA) permanently removes one enquiry and everything attached to it (a data-subject request).
-- The audit log keeps only the reference number and who did it, never the customer's details.
create function public.website_enquiry_erase(p_id uuid) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare ref text;
begin
 if not public.digital_can('staff.manage') then raise exception 'Forbidden'; end if;
 select reference into ref from reservation_private.enquiries where id=p_id for update;
 if ref is null then return 'not_found'; end if;
 delete from reservation_private.notification_attempts where notification_id in (select id from reservation_private.notification_outbox where enquiry_id=p_id);
 delete from reservation_private.notification_outbox where enquiry_id=p_id;
 delete from reservation_private.enquiry_events where enquiry_id=p_id;
 delete from reservation_private.enquiries where id=p_id;
 perform digital_private.audit('enquiry_erased',jsonb_build_object('reference',ref));
 return 'erased';
end $$;
revoke all on function public.website_enquiry_erase(uuid) from public,anon;
grant execute on function public.website_enquiry_erase(uuid) to authenticated;
commit;
