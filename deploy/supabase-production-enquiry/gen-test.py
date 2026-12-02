#!/usr/bin/env python3
"""Derives the enquiry-only test file from the staging enquiry tests: same assertions, schema renamed, and the few checks that only make sense when
booking requests exist (overview metric, request-owned outbox rows) removed. Anything else that fails is a real difference and must be investigated."""
import sys
src=open('reservation-engine/staging/website-enquiries.test.sql').read().split('\n')
drop=("website_overview_metrics","metric wrong","select id into ref from reservation_private.enquiries where status='new' limit 1;","perform public.website_enquiry_set_status(ref,'closed')","v2 is distinct","-- an outbox row must belong to exactly one","insert into reservation_private.notification_outbox(event,channel,audience) values('x'","insert into reservation_private.requests","begin insert into reservation_private.notification_outbox(request_id,enquiry_id")
out=[l for l in src if not any(d in l for d in drop)]
assert len(src)-len(out)>=8,(len(src)-len(out))
t='\n'.join(out).replace('reservation_private','enquiry_private')
t=t.replace('-- Run from a fresh database after the chain through website-booking-confirmation.sql, website-notifications.sql and website-enquiries.sql.','-- ENQUIRY-ONLY edition (generated). Run on a fresh database that holds only the Supabase auth stand-in and 02-migration.sql.')
open(sys.argv[1],'w').write(t)
