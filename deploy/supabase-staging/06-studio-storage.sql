-- PSK Studio storage buckets and policies. STAGING ONLY. GENERATED from src/06-studio-storage.sql by build.sh.
-- Run in the Supabase SQL editor AFTER 02-migration.sql (needs public.digital_can with the Studio actions). Safe to run twice.
do $guard$ declare m record; begin
 if to_regclass('public.psk_environment') is null then raise exception 'Refusing to run: this database has no staging marker. Run 00-mark-staging.sql first (STAGING projects only).'; end if;
 select * into m from public.psk_environment;
 if m.name is distinct from 'staging' or m.project_ref = 'svijjousbophivmgsftm' then raise exception 'Refusing to run: this database is not marked as the staging project.'; end if;
end $guard$;
-- Two buckets. Staff upload to the PRIVATE bucket; only the edge function (service role) writes the PUBLIC bucket, and only on publish.
-- Unpublished photographs therefore never exist in a publicly readable location.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('studio-private','studio-private',false,41943040,array['image/jpeg','image/png','image/webp','video/mp4','video/webm']),
 ('studio-public','studio-public',true,41943040,array['image/jpeg','image/png','image/webp','video/mp4','video/webm'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists studio_private_insert on storage.objects;
drop policy if exists studio_private_select on storage.objects;
create policy studio_private_insert on storage.objects for insert to authenticated with check (bucket_id='studio-private' and public.digital_can('studio.write'));
create policy studio_private_select on storage.objects for select to authenticated using (bucket_id='studio-private' and public.digital_can('studio.read'));
-- No update/delete policies for users; no policies at all for studio-public (service role bypasses RLS). Public READ of studio-public is the bucket's public flag.
commit;
