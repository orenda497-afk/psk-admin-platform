#!/usr/bin/env python3
"""Generates the ENQUIRY-ONLY production migration from the SAME tested source files as the staging chain (no hand-copied business logic):
digital-auth.sql, the audit part of website-technical.sql, website-enquiries.sql, parts of website-notifications.sql and website-enquiry-retention.sql.
Only the pieces that were welded to booking requests (the notification outbox, the worker claim) are re-expressed here, enquiry-only.
All objects live in schema enquiry_private (renamed from reservation_private) so this can never collide with, or touch, the booking-request tables."""
import re,sys
S='reservation-engine/staging/'
def rd(n): return open(S+n).read().split('\n')
def between(lines,start,end=None,keep_end=False):
    i=next((k for k,l in enumerate(lines) if l.startswith(start)),None)
    assert i is not None,'anchor not found: '+start
    j=len(lines)
    if end is not None:
        j=next((k for k in range(i+1,len(lines)) if lines[k].startswith(end)),None)
        assert j is not None,'end anchor not found: '+end
    return '\n'.join(lines[i:j]+([lines[j]] if keep_end and end else []))+'\n'
def nobc(t): return '\n'.join(l for l in t.split('\n') if l not in ('begin;','commit;'))
DA=rd('digital-auth.sql'); TE=rd('website-technical.sql'); E=rd('website-enquiries.sql'); N=rd('website-notifications.sql'); R=rd('website-enquiry-retention.sql')
out=[]
out.append(nobc('\n'.join(DA)))
out.append('-- ===== audit log (append-only) from website-technical.sql =====\n'+between(TE,'create table digital_private.audit_log','-- Owner: grant time-boxed technical access'))
out.append('-- ===== enquiry_private schema =====\ncreate schema enquiry_private;\nrevoke all on schema enquiry_private from public, anon, authenticated;\n')
out.append('-- ===== enquiry tables (website-enquiries.sql) =====\n'+between(E,'create table reservation_private.enquiry_counters','-- The notification outbox serves'))
out.append('''-- ===== notification outbox: enquiry-only form (the staging chain shares it with booking requests; here it serves enquiries alone) =====
create table reservation_private.notification_outbox (
 id uuid primary key default gen_random_uuid(),
 enquiry_id uuid not null references reservation_private.enquiries(id),
 version integer not null default 1,
 event text not null,
 channel text not null check(channel in ('email','whatsapp')),
 audience text not null check(audience in ('customer','staff')),
 status text not null default 'pending' check(status in ('pending','sent','failed')),
 attempts integer not null default 0,
 created_at timestamptz not null default now(),
 next_attempt_at timestamptz not null default clock_timestamp(),
 locked_until timestamptz,
 sent_at timestamptz,
 provider_ref text,
 last_error text check(last_error ~ '^[a-z_]{1,40}$')
);
create unique index notification_outbox_enquiry_unique on reservation_private.notification_outbox(enquiry_id,event,channel,audience);
create index notification_outbox_due on reservation_private.notification_outbox(next_attempt_at) where status='pending';
'''+between(N,'create table reservation_private.notification_attempts','create index notification_outbox_due')+'''alter table reservation_private.notification_outbox enable row level security;
revoke all on reservation_private.notification_outbox from public,anon,authenticated;
''')
out.append('-- ===== channels, payload whitelist, reference allocation, submission (website-enquiries.sql) =====\n'+between(E,'-- Delivery channels the platform may use','-- The worker claim now also serves enquiries'))
claim=between(E,'create function reservation_private.notification_claim','create function public.notification_claim')
# enquiry-only claim: drop the booking-request branch
claim=claim.replace(', c reservation_private.contacts%rowtype; r reservation_private.requests%rowtype;',';')
claim=claim.replace(' c reservation_private.contacts%rowtype; r reservation_private.requests%rowtype;','')
a=claim.index("  if n.enquiry_id is not null then"); b=claim.index("  if code is null and (rcp is null")
claim=claim[:a]+'''  select * into q from reservation_private.enquiries where enquiries.id=n.enquiry_id;
  if n.audience='customer' then
   if n.channel='email' then rcp:=q.email;
   elsif not coalesce(q.whatsapp_consent,false) then code:='no_consent';
   else rcp:=q.phone; end if;
  else
   select address into rcp from reservation_private.staff_recipients where staff_recipients.channel=n.channel;
  end if;
'''+claim[b:]
claim=claim.replace("rcp:=null; code:=null; r:=null; c:=null; q:=null;","rcp:=null; code:=null; q:=null;")
claim=claim.replace("customer_name:=coalesce(q.name,c.name); reference:=r.reference; pickup:=lower(r.period); return_at:=upper(r.period); enquiry_reference:=q.reference;","customer_name:=q.name; reference:=null; pickup:=null; return_at:=null; enquiry_reference:=q.reference;")
out.append('-- ===== worker claim and completion (enquiry-only) =====\n'+claim)
out.append(between(N,'-- Worker reports the result','create function public.notification_claim'))
out.append('''create function public.notification_claim(p_limit integer default 10,p_lease_seconds integer default 120)
returns table(id uuid,event text,channel text,audience text,attempt integer,recipient text,customer_name text,reference bigint,pickup timestamptz,return_at timestamptz,enquiry_reference text,enquiry_kind text)
language sql security definer set search_path=pg_catalog as $$ select * from reservation_private.notification_claim(p_limit,p_lease_seconds) $$;
create function public.notification_complete(p_id uuid,p_attempt integer,p_ok boolean,p_error text,p_permanent boolean,p_provider_ref text) returns text
language sql security definer set search_path=pg_catalog as $$ select reservation_private.notification_complete(p_id,p_attempt,p_ok,p_error,p_permanent,p_provider_ref) $$;
revoke all on function public.notification_claim(integer,integer),public.notification_complete(uuid,integer,boolean,text,boolean,text) from public,anon,authenticated;
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant execute on function public.notification_claim(integer,integer),public.notification_complete(uuid,integer,boolean,text,boolean,text) to service_role;
 end if;
end $$;
''')
out.append('-- ===== staff inbox and channel switch (website-enquiries.sql) =====\n'+between(E,'-- Staff inbox','-- Overview: new enquiries'))
out.append(between(E,'-- Owner (MFA) switches a delivery channel'))
out.append('-- ===== staff recipient and retry (website-notifications.sql) =====\n'+between(N,'-- Owner (MFA) sets where staff notifications go','-- Communications history'))
out.append(between(N,'-- Staff re-queue a FAILED notification','revoke all on function public.website_set_staff_recipient'))
out.append('''revoke all on function public.website_set_staff_recipient(text,text),public.website_staff_recipients(),public.website_retry_notification(uuid) from public,anon,authenticated;
grant execute on function public.website_set_staff_recipient(text,text),public.website_staff_recipients(),public.website_retry_notification(uuid) to authenticated;
''')
out.append('-- ===== retention and erasure (website-enquiry-retention.sql) =====\n'+nobc('\n'.join(R)))
body='\n'.join(out)
body=body.replace('reservation_private','enquiry_private')
# the generated chain must not mention anything from the booking-request side
for bad in ['requests','contacts','booking_confirmations','payment','allocations','public.bookings','public.vehicles','request_id']:
    hits=[l for l in body.split('\n') if bad in l and not l.lstrip().startswith('--')]
    hits=[l for l in hits if not (bad=='payment' and 'payment_choice' in l)]
    assert not hits,'booking-side reference leaked: '+bad+' :: '+hits[0][:120]
open(sys.argv[1],'w').write(body)
