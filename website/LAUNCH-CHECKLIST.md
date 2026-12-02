# PSK website launch checklist (staging first; nothing here authorises production)

No secret ever goes in the HTML, GitHub, logs or chat. Secrets are entered by the account owner directly into the provider's own secret store.
Public values (Turnstile **site** key, the function URL) are not secrets and are the only things put in the website config.

## A. Done and verified (no action needed)
- Enquiry database layer, handler, notification worker, Resend email sender, staff Enquiries inbox, CI (see commit list in the report).
- Integration into the approved v2.0 master with a proof tool; full-page screenshots identical to the master (desktop and mobile).
- Online payments hidden. Existing customer-initiated WhatsApp links untouched. Static Studio gallery untouched.
- WhatsApp sending deferred: channel switched off in the database; consent is still recorded.

## B. I can do without any external account (on request, in this order)
1. Package the SQL chain as one ordered staging migration file with a rollback note.
2. Add a `netlify.toml` with security headers and a Content-Security-Policy that allows only the function URL and Turnstile (needs the function URL, a public value).
3. Add `robots`/`security.txt`-style files only if you ask (not part of the approved design).
4. Dry-run the full flow against any Supabase staging project you create, once you give me temporary access (or run my scripts yourself).

## C. You configure (external accounts)
### Supabase (staging project first)
1. Create a separate **staging** project. Do not reuse the production project.
2. SQL editor: run the chain in the order listed in `.github/workflows/website-enquiries.yml` (fixtures excluded: Supabase already has auth, roles and `service_role`). Staging only.
3. Create the owner and staff users in Auth; enrol MFA for each. Tell me the user IDs to grant roles (owner, reservations, digital_admin).
4. Edge Functions: deploy `reservation-engine/edge/enquiries` and `reservation-engine/edge/notifications`.
5. Function secrets (Dashboard > Edge Functions > Secrets), values typed by you:
   - Enquiries: `ENQUIRY_ALLOWED_ORIGINS` (exact origins, comma-separated, no wildcard), `ENQUIRY_IP_HASH_KEY` (random, 32+ chars), `CAPTCHA_PROVIDER=turnstile`, `CAPTCHA_SECRET`. Leave `ENQUIRY_ALLOW_NO_CAPTCHA` unset.
   - Notifications: `WORKER_SECRET` (random, 32+ chars), `RESEND_API_KEY`, `EMAIL_FROM`, optional `EMAIL_REPLY_TO`.
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by the platform; never paste the service key anywhere else.
6. Schedule the notifications function every minute (Supabase cron or an external scheduler) sending `Authorization: Bearer <WORKER_SECRET>`.
7. As the MFA owner, set the staff address: `select public.website_set_staff_recipient('email','<address>')` (proposed: info@psksafaris.com, to be confirmed).
8. Check how the platform reports the caller IP (header `x-forwarded-for`); tell me the result so the per-IP limit can be trusted.
### Cloudflare Turnstile
1. Add a widget, mode **Managed** (or Invisible), hostnames: psksafariskenya.com, www.psksafariskenya.com, the Netlify address (remove it after launch if unwanted).
2. Give me the **site key** (public). Put the **secret key** only into the Supabase secret `CAPTCHA_SECRET`.
### Resend
1. Create the account (check it permits the use case) and add the sending domain, preferably a subdomain such as `mail.psksafariskenya.com`.
2. Add the DNS records Resend shows (SPF, DKIM, return-path) at Hostinger; wait for "Verified".
3. Create an API key with **sending access only**; put it only into the Supabase secret `RESEND_API_KEY`.
4. Decide `EMAIL_FROM` (e.g. `PSK Safaris <enquiries@mail.psksafariskenya.com>`) and a reply-to the team actually reads.
5. Add a DMARC record (start with `p=none` and a reporting address).
### Netlify
1. Keep the site in the current project. Environment values are not needed (the page is static; the config is baked in by the integration tool).
2. Deploy the integrated HTML as a **draft/preview deploy first**; test there; publish only when approved.
3. When the integrated file is built, I need the final function URL and the Turnstile site key (both public).
### Hostinger (DNS)
1. `www` CNAME to the Netlify target (done). Complete the apex (`psksafariskenya.com`) with Netlify's recommended record (ALIAS/ANAME or A record shown in Netlify > Domain management). Hostinger does not always support ALIAS: if not, use Netlify DNS or the A record Netlify gives.
2. Add the Resend records (section above). Do not change MX records for the existing mailboxes.
3. Wait for Netlify's HTTPS certificate to show as issued before announcing the site.

## D. Decisions still needed from PSK
- Staff notification address confirmation; reply-to address; email sender name.
- Enquiry data retention period and privacy notice wording.
- Approval of the wording changes (listed in the report).
- Safari builder shows "I would like updates via WhatsApp" while WhatsApp sending is deferred: keep, or hide the tick-box (design change needs approval).
- Whether to add a visible contact form (design change).
- Movers original content, if the old Movers section must return.
