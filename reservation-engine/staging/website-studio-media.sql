-- Staging only. PSK Studio v2: videos, file sizes, library usage. Idempotent; safe on a fresh chain (after website-studio.sql) and on a database that already has Studio v1.
begin;
alter table studio_private.items add column if not exists media_type text not null default 'image';
alter table studio_private.items add column if not exists size_bytes bigint not null default 0;
alter table studio_private.items drop constraint if exists items_media_type_check;
alter table studio_private.items add constraint items_media_type_check check(media_type in ('image','video'));
alter table studio_private.items drop constraint if exists items_file_name_check;
alter table studio_private.items add constraint items_file_name_check check(file_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|mp4|webm)$');
alter table studio_private.items drop constraint if exists items_size_check;
-- Limits (keep in step with the browser and the storage buckets): photos up to 8 MB, videos up to 40 MB (the free-plan hard cap is 50 MB per file).
alter table studio_private.items add constraint items_size_check check(size_bytes>=0 and ((media_type='image' and size_bytes<=8388608) or (media_type='video' and size_bytes<=41943040)));

-- Routine Website Operations and Studio work needs a signed-in, active, authorised staff member. Sensitive actions still need two-step verification (aal2).
create or replace function public.digital_can(p_action text) returns boolean
language sql stable security definer set search_path=pg_catalog as $$
 select coalesce((select case m.role
 when 'owner' then p_action in ('dashboard.read','content.write','booking.read','booking.manage','finance.read','refund.approve','staff.manage','studio.read','studio.write','studio.publish','studio.delete')
 when 'digital_admin' then p_action in ('dashboard.read','content.write','booking.read','studio.read','studio.write','studio.publish','studio.delete')
 when 'social_media' then p_action in ('studio.read','studio.write','studio.publish')
 when 'finance' then p_action in ('dashboard.read','finance.read','refund.request')
 when 'reservations' then p_action in ('dashboard.read','booking.read','booking.manage')
 when 'technical_admin' then p_action in ('system.health','system.maintain')
 else false end
 from digital_private.memberships m where m.user_id=auth.uid() and m.active
 and (m.expires_at is null or m.expires_at>now())
 and (auth.jwt()->>'aal'='aal2' or p_action not in ('staff.manage','finance.read','refund.approve','refund.request','system.health','system.maintain'))),false)
$$;

drop function if exists public.studio_register(text,text,text);
drop function if exists public.studio_list();
drop function if exists public.studio_published();
create function public.studio_register(p_file text,p_caption text default '',p_alt text default '',p_size bigint default 0) returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v uuid; so integer; mt text:=case when p_file ~ '\.(mp4|webm)$' then 'video' else 'image' end;
begin
 perform studio_private.need('studio.write');
 if p_size is null or p_size<=0 then raise exception 'Invalid size'; end if;
 if (mt='image' and p_size>8388608) or (mt='video' and p_size>41943040) then raise exception 'File too large'; end if;
 select coalesce(max(sort_order),0)+1 into so from studio_private.items;
 insert into studio_private.items(file_name,caption,alt_text,sort_order,created_by,media_type,size_bytes) values(p_file,left(coalesce(p_caption,''),300),left(coalesce(p_alt,''),300),so,auth.uid(),mt,p_size) returning id into v;
 perform studio_private.audit_item('studio.uploaded',v,jsonb_build_object('file',p_file,'type',mt,'bytes',p_size));
 return v;
end $$;
create function public.studio_list() returns table(id uuid,file_name text,caption text,alt_text text,sort_order integer,status text,public_copy boolean,created_at timestamptz,published_at timestamptz,media_type text,size_bytes bigint)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin perform studio_private.need('studio.read');
 return query select i.id,i.file_name,i.caption,i.alt_text,i.sort_order,i.status,i.public_copy,i.created_at,i.published_at,i.media_type,i.size_bytes from studio_private.items i where i.status<>'deleting' order by i.sort_order,i.created_at; end $$;
create function public.studio_published() returns table(file_name text,caption text,alt_text text,sort_order integer,media_type text)
language sql stable security definer set search_path=pg_catalog,public as $$
 select i.file_name,i.caption,i.alt_text,i.sort_order,i.media_type from studio_private.items i where i.status='published' order by i.sort_order,i.published_at limit 200 $$;
-- Library usage for the staff screen (counts and sizes only).
create function public.studio_usage() returns table(photos bigint,videos bigint,published_photos bigint,published_videos bigint,drafts bigint,total_bytes bigint)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin perform studio_private.need('studio.read');
 return query select count(*) filter(where media_type='image'),count(*) filter(where media_type='video'),count(*) filter(where media_type='image' and status='published'),count(*) filter(where media_type='video' and status='published'),count(*) filter(where status='draft'),coalesce(sum(size_bytes),0)::bigint from studio_private.items where status<>'deleting'; end $$;
revoke all on function public.studio_register(text,text,text,bigint),public.studio_list(),public.studio_published(),public.studio_usage() from public,anon,authenticated;
grant execute on function public.studio_register(text,text,text,bigint),public.studio_list(),public.studio_usage() to authenticated;
grant execute on function public.studio_published() to anon,authenticated;
commit;
