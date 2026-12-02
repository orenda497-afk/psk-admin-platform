do $guard$ declare m record; begin
 if to_regclass('public.psk_environment') is null then raise exception 'Refusing to run: this database has no production marker. Run 00-mark-production.sql first (LIVE project only, after technical sign-off).'; end if;
 select * into m from public.psk_environment;
 if m.name is distinct from 'production' or m.project_ref is distinct from 'svijjousbophivmgsftm' then raise exception 'Refusing to run: this database is not marked as the live production project.'; end if;
end $guard$;
-- PSK website: first-time STAGING setup of people and settings. Run AFTER 02-migration.sql and 03-verify.sql, as the project owner in the SQL editor.
-- Replace the placeholders in the first block, then run the whole file. No secret goes here: this file holds only user ids and an address.
--   <OWNER_USER_ID>  : the id of the owner's user in Authentication > Users (a uuid)
--   <STAFF_EMAIL>    : where staging staff alerts are sent (the address PSK has CONFIRMED in writing; proposed info@psksafaris.com, pending client confirmation)
-- Staff members who work the Enquiries inbox are added the same way in section 2 (role reservations or digital_admin).
do $$ declare owner_id text:='<OWNER_USER_ID>'; staff_email text:='<STAFF_EMAIL>'; begin
 if owner_id like '<%' or staff_email like '<%' then raise exception 'Replace the placeholders first'; end if;
 if not exists(select 1 from auth.users where id=owner_id::uuid) then raise exception 'That user id does not exist in Authentication > Users'; end if;
 -- 1. the owner (activated; every staff function additionally requires a multi-factor (aal2) sign-in)
 insert into digital_private.memberships(user_id,role,active) values (owner_id::uuid,'owner',true)
  on conflict (user_id) do update set role='owner',active=true,expires_at=null;
 -- 2. where staff alerts go (email only: WhatsApp stays off until its service is operational)
 insert into enquiry_private.staff_recipients(channel,address,set_by) values ('email',staff_email,owner_id::uuid)
  on conflict (channel) do update set address=excluded.address,set_by=excluded.set_by,set_at=clock_timestamp();
 -- 3. confirm the launch channel settings (these are the defaults; shown here so they are deliberate)
 update enquiry_private.notification_channels set enabled=true  where channel='email';
 update enquiry_private.notification_channels set enabled=false where channel='whatsapp';
end $$;
-- Optional, one block per additional staff member (role: reservations can read and manage enquiries; digital_admin can read):
-- insert into digital_private.memberships(user_id,role,active) values ('<STAFF_USER_ID>','reservations',true) on conflict (user_id) do update set role=excluded.role,active=true;
select m.role,m.active,(select count(*) from auth.users u where u.id=m.user_id) as user_exists from digital_private.memberships m;
