-- PSK website: first-time STAGING setup of people and settings. Run AFTER 02-migration.sql and 03-verify.sql, as the project owner in the SQL editor.
do $guard$ declare m record; begin
 if to_regclass('public.psk_environment') is null then raise exception 'Refusing to run: this database has no staging marker. Run 00-mark-staging.sql first (STAGING projects only).'; end if;
 select * into m from public.psk_environment;
 if m.name is distinct from 'staging' or m.project_ref = 'svijjousbophivmgsftm' then raise exception 'Refusing to run: this database is not marked as the staging project.'; end if;
end $guard$;
-- Replace the placeholders in the first block, then run the whole file. No secret goes here: this file holds only user ids and an address.
--   <OWNER_USER_ID>  : the id of the owner's user in Authentication > Users (a uuid)
--   <STAFF_EMAIL>    : where staging staff alerts are sent (STAGING: a controlled TEST address that you own, never a PSK staff address; the real address is configured only at go-live)
-- Staff members who work the Enquiries inbox are added the same way in section 2 (role reservations or digital_admin).
do $$ declare owner_id text:='<OWNER_USER_ID>'; staff_email text:='<STAFF_EMAIL>'; begin
 if owner_id like '<%' or staff_email like '<%' then raise exception 'Replace the placeholders first'; end if;
 if lower(staff_email) ~ '@(psksafaris|psksafariskenya)\.' or lower(staff_email) ~ '@.*(psksafaris|psksafariskenya)' then raise exception 'Refusing: staging alerts must go to a controlled test address, not a PSK staff mailbox. PSK addresses are set only at go-live.'; end if;
 if not exists(select 1 from auth.users where id=owner_id::uuid) then raise exception 'That user id does not exist in Authentication > Users'; end if;
 -- 1. the owner (activated; every staff function additionally requires a multi-factor (aal2) sign-in)
 insert into digital_private.memberships(user_id,role,active) values (owner_id::uuid,'owner',true)
  on conflict (user_id) do update set role='owner',active=true,expires_at=null;
 -- 2. where staff alerts go (email only: WhatsApp stays off until its service is operational)
 insert into reservation_private.staff_recipients(channel,address,set_by) values ('email',staff_email,owner_id::uuid)
  on conflict (channel) do update set address=excluded.address,set_by=excluded.set_by,set_at=clock_timestamp();
 -- 3. confirm the launch channel settings (these are the defaults; shown here so they are deliberate)
 update reservation_private.notification_channels set enabled=true  where channel='email';
 update reservation_private.notification_channels set enabled=false where channel='whatsapp';
end $$;
-- Optional, one block per additional staff member (role: reservations can read and manage enquiries; digital_admin can read):
-- insert into digital_private.memberships(user_id,role,active) values ('<STAFF_USER_ID>','reservations',true) on conflict (user_id) do update set role=excluded.role,active=true;
select m.role,m.active,(select count(*) from auth.users u where u.id=m.user_id) as user_exists from digital_private.memberships m;
