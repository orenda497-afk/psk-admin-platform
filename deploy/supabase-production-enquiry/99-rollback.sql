-- PSK ENQUIRY-ONLY production ROLLBACK. GENERATED. NOT AUTHORISED TO RUN.
-- DESTROYS ALL DATA in schemas enquiry_private (enquiries, notifications, recipients) and digital_private (staff memberships, append-only audit log). Leaves every pre-existing object and the environment marker.
do $guard$ declare m record; begin
 if to_regclass('public.psk_environment') is null then raise exception 'Refusing to run: this database has no production marker. Run 00-mark-production.sql first (LIVE project only, after technical sign-off).'; end if;
 select * into m from public.psk_environment;
 if m.name is distinct from 'production' or m.project_ref is distinct from 'svijjousbophivmgsftm' then raise exception 'Refusing to run: this database is not marked as the live production project.'; end if;
end $guard$;
do $$ begin if current_setting('psk.rollback_confirm',true) is distinct from 'DELETE-PRODUCTION-ENQUIRY-DATA' then raise exception 'Refusing to run. To confirm: select set_config(''psk.rollback_confirm'',''DELETE-PRODUCTION-ENQUIRY-DATA'',false); in the same session, after a verified backup.'; end if; end $$;
begin;
drop function if exists public.digital_can(text);
drop function if exists public.enquiry_rate_purge();
drop function if exists public.enquiry_retention_purge(interval,text[]);
drop function if exists public.enquiry_submit(text,text,text,text,text,text,jsonb,boolean,boolean,text,text,text);
drop function if exists public.notification_claim(integer,integer);
drop function if exists public.notification_complete(uuid,integer,boolean,text,boolean,text);
drop function if exists public.website_enquiries(text,text,integer,integer);
drop function if exists public.website_enquiry_add_note(uuid,text);
drop function if exists public.website_enquiry_detail(uuid);
drop function if exists public.website_enquiry_erase(uuid);
drop function if exists public.website_enquiry_set_status(uuid,text);
drop function if exists public.website_retry_notification(uuid);
drop function if exists public.website_set_channel_enabled(text,boolean);
drop function if exists public.website_set_staff_recipient(text,text);
drop function if exists public.website_staff_recipients();
drop schema if exists enquiry_private cascade;
drop schema if exists digital_private cascade;
commit;
