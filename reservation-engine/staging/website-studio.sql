-- Staging only. PSK Studio: photo management and publishing for the public website gallery.
-- Run AFTER digital-auth.sql and website-technical.sql (needs digital_private.audit). Additive: touches no existing business table.
-- Roles: owner, digital_admin and (new) social_media may upload, edit, reorder, publish and unpublish. Deleting a photo: owner and digital_admin only.
-- Final permissions need PSK management approval. Routine Website Operations and Studio actions need a signed-in, active, authorised staff member (no mandatory two-step verification). Sensitive actions (staff.manage, finance.read, refund.*, system.*) still require an aal2 session.
begin;
alter table digital_private.memberships drop constraint if exists memberships_role_check;
alter table digital_private.memberships add constraint memberships_role_check
 check(role in ('owner','digital_admin','finance','reservations','technical_admin','social_media'));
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

create schema if not exists studio_private;
revoke all on schema studio_private from public, anon, authenticated;
create table studio_private.items (
 id uuid primary key default gen_random_uuid(),
 file_name text not null unique check(file_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
 caption text not null default '' check(char_length(caption)<=300),
 alt_text text not null default '' check(char_length(alt_text)<=300),
 sort_order integer not null default 0,
 status text not null default 'draft' check(status in ('draft','publishing','published','deleting')),
 public_copy boolean not null default false,          -- true while a copy exists in the public bucket
 requested_by uuid,                                   -- who started the pending publish / delete
 created_by uuid not null, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 published_at timestamptz, published_by uuid
);
alter table studio_private.items enable row level security;
revoke all on studio_private.items from public, anon, authenticated;

create function studio_private.need(p_action text) returns void language plpgsql stable security definer set search_path=pg_catalog as $$
begin if not public.digital_can(p_action) then raise exception 'Forbidden'; end if; end $$;
revoke all on function studio_private.need(text) from public,anon,authenticated;
create function studio_private.audit_item(p_action text, p_id uuid, p_extra jsonb default '{}') returns void language plpgsql security definer set search_path=pg_catalog as $$
begin perform digital_private.audit(p_action, jsonb_build_object('item',p_id)||coalesce(p_extra,'{}'::jsonb)); end $$;
revoke all on function studio_private.audit_item(text,uuid,jsonb) from public,anon,authenticated;

-- Staff: register a file already uploaded to the PRIVATE bucket as a draft.
create function public.studio_register(p_file text, p_caption text default '', p_alt text default '') returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v uuid; so integer;
begin
 perform studio_private.need('studio.write');
 select coalesce(max(sort_order),0)+1 into so from studio_private.items;
 insert into studio_private.items(file_name,caption,alt_text,sort_order,created_by) values(p_file,left(coalesce(p_caption,''),300),left(coalesce(p_alt,''),300),so,auth.uid()) returning id into v;
 perform studio_private.audit_item('studio.uploaded',v,jsonb_build_object('file',p_file));
 return v;
end $$;
create function public.studio_list() returns table(id uuid,file_name text,caption text,alt_text text,sort_order integer,status text,public_copy boolean,created_at timestamptz,published_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin perform studio_private.need('studio.read');
 return query select i.id,i.file_name,i.caption,i.alt_text,i.sort_order,i.status,i.public_copy,i.created_at,i.published_at from studio_private.items i where i.status<>'deleting' order by i.sort_order,i.created_at; end $$;
create function public.studio_update_caption(p_id uuid,p_caption text,p_alt text) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o studio_private.items%rowtype;
begin perform studio_private.need('studio.write');
 select * into o from studio_private.items where id=p_id and status in ('draft','published') for update;
 if not found then raise exception 'Not found'; end if;
 update studio_private.items set caption=left(coalesce(p_caption,''),300),alt_text=left(coalesce(p_alt,''),300),updated_at=now() where id=p_id;
 perform studio_private.audit_item('studio.caption_edited',p_id,jsonb_build_object('before',left(o.caption,100),'after',left(coalesce(p_caption,''),100)));
end $$;
create function public.studio_reorder(p_ids uuid[]) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare n integer;
begin perform studio_private.need('studio.write');
 if p_ids is null or cardinality(p_ids)=0 or cardinality(p_ids)>500 then raise exception 'Invalid order'; end if;
 if (select count(distinct x) from unnest(p_ids) x)<>cardinality(p_ids) then raise exception 'Invalid order'; end if;
 select count(*) into n from studio_private.items where id=any(p_ids) and status<>'deleting';
 if n<>cardinality(p_ids) then raise exception 'Unknown item'; end if;
 update studio_private.items i set sort_order=t.ord,updated_at=now() from unnest(p_ids) with ordinality t(id,ord) where i.id=t.id;
 perform studio_private.audit_item('studio.reordered',null,jsonb_build_object('count',n));
end $$;

-- Publish: step 1 (staff) validates and marks pending; the edge function copies the file to the public bucket; step 2 (service role) completes.
create function public.studio_begin_publish(p_id uuid) returns text
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o studio_private.items%rowtype;
begin perform studio_private.need('studio.publish');
 select * into o from studio_private.items where id=p_id for update;
 if not found or o.status not in ('draft','publishing') then raise exception 'Not found'; end if;
 if o.status='draft' and o.public_copy then raise exception 'Public copy still being removed; try again shortly'; end if;
 update studio_private.items set status='publishing',requested_by=auth.uid(),updated_at=now() where id=p_id;
 return o.file_name;
end $$;
create function public.studio_finish_publish(p_id uuid) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o studio_private.items%rowtype;
begin
 select * into o from studio_private.items where id=p_id and status='publishing' for update;
 if not found then raise exception 'Not pending'; end if;
 update studio_private.items set status='published',public_copy=true,published_at=now(),published_by=o.requested_by,updated_at=now() where id=p_id;
 insert into digital_private.audit_log(actor,actor_role,action,detail) values(o.requested_by,(select role from digital_private.memberships where user_id=o.requested_by),'studio.published',jsonb_build_object('item',p_id));
end $$;
create function public.studio_abort_publish(p_id uuid) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
begin update studio_private.items set status='draft',requested_by=null,updated_at=now() where id=p_id and status='publishing'; end $$;
-- Unpublish: the public list stops showing the photo immediately; public_copy stays true until the edge function has removed the file.
create function public.studio_unpublish(p_id uuid) returns text
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o studio_private.items%rowtype;
begin perform studio_private.need('studio.publish');
 select * into o from studio_private.items where id=p_id and status='published' for update;
 if not found then raise exception 'Not found'; end if;
 update studio_private.items set status='draft',published_at=null,published_by=null,requested_by=auth.uid(),updated_at=now() where id=p_id;
 perform studio_private.audit_item('studio.unpublished',p_id);
 return o.file_name;
end $$;
create function public.studio_public_removed(p_id uuid) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
begin update studio_private.items set public_copy=false,updated_at=now() where id=p_id and status in ('draft','deleting'); end $$;
-- Delete: only an unpublished photo, owner/digital_admin only, with a reason; the row goes after both files are removed. The audit entry keeps the facts.
create function public.studio_begin_delete(p_id uuid,p_reason text) returns text
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o studio_private.items%rowtype;
begin perform studio_private.need('studio.delete');
 if coalesce(length(trim(p_reason)),0)<5 then raise exception 'A reason of at least 5 characters is required'; end if;
 select * into o from studio_private.items where id=p_id for update;
 if not found or o.status not in ('draft','deleting') then raise exception 'Unpublish the photo before deleting it'; end if;
 update studio_private.items set status='deleting',requested_by=auth.uid(),updated_at=now() where id=p_id;
 perform studio_private.audit_item('studio.delete_requested',p_id,jsonb_build_object('file',o.file_name,'caption',left(o.caption,100),'reason',left(trim(p_reason),200)));
 return o.file_name;
end $$;
create function public.studio_finish_delete(p_id uuid) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o studio_private.items%rowtype;
begin
 select * into o from studio_private.items where id=p_id and status='deleting' for update;
 if not found then raise exception 'Not pending'; end if;
 delete from studio_private.items where id=p_id;
 insert into digital_private.audit_log(actor,actor_role,action,detail) values(o.requested_by,(select role from digital_private.memberships where user_id=o.requested_by),'studio.deleted',jsonb_build_object('item',p_id,'file',o.file_name));
end $$;
-- Work the edge function must retry (public copies that should no longer exist).
create function public.studio_cleanup_queue() returns table(id uuid,file_name text,status text)
language sql stable security definer set search_path=pg_catalog,public as $$
 select i.id,i.file_name,i.status from studio_private.items i where i.status in ('draft','deleting') and (i.public_copy or i.status='deleting') order by i.updated_at limit 100 $$;

-- Public (anonymous): published photos only. Nothing else in the database is exposed.
create function public.studio_published() returns table(file_name text,caption text,alt_text text,sort_order integer)
language sql stable security definer set search_path=pg_catalog,public as $$
 select i.file_name,i.caption,i.alt_text,i.sort_order from studio_private.items i where i.status='published' order by i.sort_order,i.published_at limit 200 $$;

revoke all on function public.studio_register(text,text,text),public.studio_list(),public.studio_update_caption(uuid,text,text),public.studio_reorder(uuid[]),
 public.studio_begin_publish(uuid),public.studio_finish_publish(uuid),public.studio_abort_publish(uuid),public.studio_unpublish(uuid),public.studio_public_removed(uuid),
 public.studio_begin_delete(uuid,text),public.studio_finish_delete(uuid),public.studio_cleanup_queue(),public.studio_published() from public,anon,authenticated;
grant execute on function public.studio_register(text,text,text),public.studio_list(),public.studio_update_caption(uuid,text,text),public.studio_reorder(uuid[]),
 public.studio_begin_publish(uuid),public.studio_unpublish(uuid),public.studio_begin_delete(uuid,text) to authenticated;
grant execute on function public.studio_published() to anon,authenticated;
do $$ begin if exists(select 1 from pg_roles where rolname='service_role') then
 grant execute on function public.studio_finish_publish(uuid),public.studio_abort_publish(uuid),public.studio_public_removed(uuid),public.studio_finish_delete(uuid),public.studio_cleanup_queue() to service_role;
 grant usage on schema studio_private to service_role; end if; end $$;
commit;
