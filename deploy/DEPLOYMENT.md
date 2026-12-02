# PSK website enquiries: exact STAGING deployment instructions

Scope: a **staging** setup only. Nothing here touches production data, the live Operations dashboard, `main`, or the live website.
No secret is ever typed into a file in this repository, into the HTML, into chat, or into a command that is saved in shell history. Secrets go only into the
provider's own secret screen (steps 3, 4, 6). Public values (project URL, Turnstile **site** key) are not secrets.

Legend: **[Kevin]** needs your account; **[Claude]** I can do or have done; **[Both]** you click, I check.

## 0. Before you start (decisions already given)
- Sender name: `PSK Safaris & Car Rentals`. Staff alert address and reply-to: `info@psksafaris.com` (pending client confirmation).
- Email only. WhatsApp automation stays off. Payments stay off. Static Studio gallery and the Movers section stay as approved.
- Use a **separate staging Supabase project** and a **separate Netlify staging site** (not the live one), so that testing can never reach customers.

## 1. Supabase staging project  [Kevin]
1. supabase.com > New project, name `psk-staging`. Choose a region close to Kenya if offered. Save the database password in your password manager (not in chat).
2. Authentication > Users > Add user: create the owner user (your email). Copy the user's **ID** (a uuid).
3. Authentication > Multi-Factor: enable TOTP, then sign in as the owner once and enrol your authenticator. (Every staff function requires a multi-factor sign-in.)
4. Project Settings > API: copy the **Project URL** (`https://<ref>.supabase.co`). It is public.

## 2. Database  [Both]
In the Supabase SQL editor, as the project owner, run these files from `deploy/supabase-staging/` **in this order**, each as one run:
1. `00-prerequisites.sql` **only if** the staging project does not already contain copies of the legacy `vehicles` and `bookings` tables.
   Before it, in the same editor session run: `select set_config('psk.staging_confirm','yes',false);` (the file refuses otherwise).
2. `01-migration.sql` (same session setting). It is **atomic**: any error undoes everything. Expected end state: no error.
3. `02-verify.sql` must print `VERIFY OK`. If it raises an error, stop and send me the message (it contains no data).
4. `03-owner-setup.sql` after replacing `<OWNER_USER_ID>` and `<STAFF_EMAIL>` (use `info@psksafaris.com`). It makes you the owner, sets the staff address, and confirms email on / WhatsApp off.
5. `04-staging-dashboard-login.sql` (same session setting; replace its placeholders): a minimal sign-in profile for the staging dashboard, needed only because a new staging project has no legacy `profiles` table.
**Rollback:** run `select set_config('psk.rollback_confirm','DELETE-STAGING-DATA',false);` then `99-rollback.sql`. It removes everything this migration added and **deletes all data in the two new schemas**. It never touches `vehicles`/`bookings`.
Important: `01-migration.sql` installs a trigger on `public.bookings` (it records vehicle allocations). It is staging-only by design. **Do not run it on the production database**: see "Production later" below.

## 2b. Staging dashboard (so staff can open the Enquiries inbox)  [Both]
The inbox is a screen of the existing dashboard app, shown only when `VITE_WEBSITE_OPERATIONS=true`. Do **not** change the live dashboard. Create a **second, separate** Render service:
1. Render > New > Static Site > connect the repository, branch **`feature/reservation-engine`** (never `main`). Name `psk-dashboard-staging`.
2. Build command `npm ci && npm run build`, publish directory `dist`, add a rewrite rule `/*` to `/index.html`.
3. Environment: `VITE_SUPABASE_URL` = the staging Project URL, `VITE_SUPABASE_ANON_KEY` = the staging project's **anon** key (Project Settings > API; public by design, protected by the database rules), `VITE_WEBSITE_OPERATIONS` = `true`. **Set all three**: the repository contains an `.env` with the live project's public values, and an unset variable would silently fall back to it.
4. After the first build, open the site, sign in with the staging owner, and confirm in the browser's developer tools (Network tab) that every request goes to the **staging** project address, not the live one.

## 3. Cloudflare Turnstile  [Kevin]
1. Cloudflare dashboard > Turnstile > Add widget. Widget mode: Managed. Hostnames: the staging Netlify hostname (step 5). Add `psksafariskenya.com` and `www.psksafariskenya.com` later, at launch.
2. Copy the **Site key** (public, short) and the **Secret key** (private, longer). The secret goes only into Supabase (step 4).

## 4. Resend  [Kevin]
1. resend.com > Domains > Add domain. Use a subdomain you control at Hostinger, proposed `mail.psksafariskenya.com`. (Staff mail at `psksafaris.com` can stay as is.)
2. Add the DNS records Resend shows (SPF, DKIM, return-path) in Hostinger > Domains > DNS. Wait until the domain shows **Verified**.
3. Add a DMARC record at Hostinger: type TXT, name `_dmarc`, value `v=DMARC1; p=none; rua=mailto:info@psksafaris.com` (monitor first; tighten later).
4. API Keys > Create, permission **Sending access**, domain restricted to the one above. Copy it once, straight into Supabase (step 6). Do not paste it anywhere else.

## 5. Netlify staging site  [Both]
1. Netlify > Add new site > Deploy manually. Name it `psk-website-staging`. Note its address, `https://psk-website-staging.netlify.app` (or similar).
2. Site configuration > Build & deploy > **Post processing: turn OFF** "Bundle/Minify CSS/JS" and "Pretty URLs" (they rewrite inline scripts and would break the security policy).
3. **[Claude]** After step 6 gives the function address, build the folder: `deploy/netlify/build-site.sh <approved-master.html> https://<ref>.supabase.co <TURNSTILE_SITE_KEY>` (the script refuses anything that looks like a secret key).
4. **[Kevin]** Deploys > drag the produced folder (contains `index.html` and `_headers`) onto the page. Open the site.

## 6. Edge Functions and secrets  [Both]
1. **[Claude]** `bash deploy/supabase-staging/build-functions.sh` makes `deploy/supabase-staging/functions-bundle/`.
2. **[Kevin]** Install the Supabase CLI, `supabase login`, `cd deploy/supabase-staging/functions-bundle`, then:
   `supabase functions deploy enquiry --project-ref <REF> --no-verify-jwt`
   `supabase functions deploy notifications --project-ref <REF> --no-verify-jwt`
   (`--no-verify-jwt` is required: visitors have no login. The functions defend themselves, see "Why this is safe" below.)
3. **[Kevin]** Dashboard > Edge Functions > Secrets. Add each one using the screen (do not use the terminal for secrets):
   | Name | Value |
   |---|---|
   | `ENQUIRY_ALLOWED_ORIGINS` | `https://psk-website-staging.netlify.app` (exact, no trailing slash; add real domains only at launch) |
   | `ENQUIRY_IP_HASH_KEY` | a random string, 32+ characters (password manager) |
   | `CAPTCHA_PROVIDER` | `turnstile` |
   | `CAPTCHA_SECRET` | Turnstile **secret** key |
   | `WORKER_SECRET` | a different random string, 32+ characters |
   | `RESEND_API_KEY` | the Resend sending key |
   | `EMAIL_FROM` | `PSK Safaris & Car Rentals <enquiries@mail.psksafariskenya.com>` |
   | `EMAIL_REPLY_TO` | `info@psksafaris.com` |
   Leave `ENQUIRY_ALLOW_NO_CAPTCHA` **unset**. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are supplied by Supabase automatically.
4. **[Kevin]** Schedule the email worker. In the SQL editor, replace `<REF>` and `<WORKER_SECRET>` (type the value yourself, once), then run:
   ```sql
   create extension if not exists pg_cron; create extension if not exists pg_net;
   select vault.create_secret('<WORKER_SECRET>','psk_worker_secret');
   select cron.schedule('psk-notifications','* * * * *',$$ select net.http_post(
     url:='https://<REF>.supabase.co/functions/v1/notifications',
     headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='psk_worker_secret'),'Content-Type','application/json'),
     body:='{}'::jsonb, timeout_milliseconds:=20000) $$);
   select cron.schedule('psk-rate-purge','17 3 * * *','select public.enquiry_rate_purge()');
   ```
   (This is the standard Supabase pattern; I could not run pg_cron/pg_net in my test environment, so confirm in step 8 that the first email arrives within two minutes.)

## 7. Hostinger DNS  [Kevin]
- Resend records (step 4). Keep every existing MX and mailbox record unchanged.
- `www` CNAME to the Netlify target (already done). For the apex `psksafariskenya.com`, use exactly what Netlify > Domain management shows. If Hostinger cannot create the ALIAS/ANAME Netlify asks for, use the A record Netlify lists, or move DNS to Netlify DNS. Do this only at launch, not for staging.

## 8. Acceptance test (staging)  [Both]
1. Open the staging site. Submit a **car rental** enquiry with your own email. Expect: a reference like `ENQ-2026-000001` on screen, a confirmation email within about two minutes from `PSK Safaris & Car Rentals`, and an alert at `info@psksafaris.com`.
2. Submit one each of: Safari builder, Movers, Cross-border, a General service. Each gets a different reference.
3. Sign in to the **staging dashboard** (step 2b) with the owner user (with MFA) and open Website Operations > Enquiries: all five are listed with the right type, status New, and delivery shown as Sent.
4. Double-click a submit button: only one enquiry. Turn Wi-Fi off and submit: an honest error and the form stays filled in.
5. Open the page from another site/origin (or use a different browser profile with the page saved locally and submit): refused. Submit 11 enquiries within an hour from one connection: the 11th is refused.
6. Run `deploy/supabase-staging/02-verify.sql` again: `VERIFY OK`.
Send me the references and the results. I will check them against the evidence format from the earlier demonstration.

## Why this is safe to leave open
The public endpoint accepts only exact allowed origins, a 16 KB body, known fields, a hidden-field check, a minimum fill time and a server-verified Turnstile token (it refuses everything if the secret is missing).
It stores only a keyed hash of the visitor's address for rate limiting, validates every field again in the database, and answers failures with generic messages.
The database functions are executable only by the server role (submission, worker) or by signed-in staff with the right role **and** a multi-factor session; `02-verify.sql` proves this on your project.

## Production later (not authorised yet)
The staging migration includes parts for requests, bookings and holds that install a trigger on the live `bookings` table and could block overlapping bookings in the existing dashboard.
For production launch I recommend a **separate, smaller migration containing only the enquiry parts** (enquiries, notifications, staff roles and the inbox), which does not touch `bookings`. That needs your approval and a separate review before any production step.
