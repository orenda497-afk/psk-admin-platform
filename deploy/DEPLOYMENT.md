# PSK website enquiries: STAGING deployment, one step at a time

Scope: **staging only** (project `PSK-Staging`). Nothing here touches production, `main`, the live Operations dashboard or the live website. Payments stay off.
Rules for every step: secrets are typed only into the provider's own secret screen, never into a file, chat, the HTML or the repository. Public values (project address, project code, Turnstile **site** key) are not secrets.
Do one step, send me the result, then do the next. Each step says what "done" looks like.

**Test recipients rule.** Until go-live, staging may only email addresses you control. Staging staff alerts go to a test inbox you own (not `info@psksafaris.com`), the email worker refuses any other recipient (step 9), and `04-owner-setup.sql` refuses PSK addresses.

## Step 1. Mark the database as staging   [you, Supabase SQL editor]
1. Find the 20-letter project code: Project Settings > General > Reference ID (it is also the first part of `https://<code>.supabase.co`).
2. Open `deploy/supabase-staging/00-mark-staging.sql`, replace `<STAGING_PROJECT_REF>` with that code, run the whole file.
Done = a one-row result `staging | <code>`. It refuses the live project's code, malformed codes, and any database that already holds bookings or vehicles. Send me the one-row result.

## Step 2. Prerequisite tables   [you]
Run `01-prerequisites.sql` (creates empty stand-ins for the legacy `vehicles` and `bookings` tables with production column names; skip only if staging already holds a copy of the production schema). Done = no error.

## Step 3. Migration   [you]
Run `02-migration.sql` as one run. It is atomic (any error undoes everything) and begins by re-checking the marker. Done = no error.

## Step 4. Verify   [you]
Run `03-verify.sql`. Done = `VERIFY OK`. It checks the marker, that anonymous users can run nothing, that every staff function and every server function has an **explicit** grant (this project uses the new "tables and functions are not exposed automatically" setting), that private data is closed, and that email is on and WhatsApp is off. If it fails, send me the message.

## Step 5. Owner and test inbox   [you]
1. Authentication > Users > Add user (your email); copy the user id. Enable TOTP in Authentication > Multi-Factor.
2. Run `04-owner-setup.sql` after replacing `<OWNER_USER_ID>` and `<STAFF_EMAIL>` (a **test inbox you own**). Done = a role row `owner | true | 1`.

## Step 6. Dashboard sign-in profile   [you]
Run `05-staging-dashboard-login.sql` after replacing its placeholders (user id from step 5, your name, the test email). Done = a row with `grants OK`. It gives signed-in users read-only access to their own profile row through explicit grants and checks that anonymous users have none.

## Step 7. Cloudflare Turnstile   [you, already created]
Confirm the widget hostnames contain the staging site address only (add the real domains at launch). Keep the **secret key** for step 9 only.

## Step 8. Resend   [you]
Add the sending domain (proposed `mail.psksafariskenya.com`), add the DNS records in Hostinger (keep all MX records), wait for **Verified**, create a **sending-access** key restricted to that domain. Keep the key for step 9 only.

## Step 9. Edge Functions and secrets   [me + you]
1. Me: `bash deploy/supabase-staging/build-functions.sh` (already tested under Deno: it answers 503 when the environment settings disagree).
2. You: `supabase login`, then in `deploy/supabase-staging/functions-bundle`: `supabase functions deploy enquiry --project-ref <CODE> --no-verify-jwt` and the same for `notifications`.
3. You: Dashboard > Edge Functions > Secrets, add (using the screen):
| Name | Value |
|---|---|
| `PSK_ENVIRONMENT` | `staging` |
| `PSK_PROJECT_REF` | the 20-letter code |
| `ENQUIRY_ALLOWED_ORIGINS` | the staging Netlify address, exact, no trailing slash |
| `ENQUIRY_IP_HASH_KEY` | random, 32+ characters |
| `CAPTCHA_PROVIDER` | `turnstile` |
| `CAPTCHA_SECRET` | Turnstile secret key |
| `WORKER_SECRET` | a different random string, 32+ characters |
| `RESEND_API_KEY` | the sending key |
| `EMAIL_FROM` | `PSK Safaris & Car Rentals <enquiries@mail.psksafariskenya.com>` |
| `EMAIL_REPLY_TO` | a test inbox you own while testing (switch to `info@psksafaris.com` at go-live) |
| `EMAIL_ALLOWED_RECIPIENTS` | your test addresses, comma-separated (exact addresses or `@domain`). **Required on staging: empty means nothing is sent.** |
Leave `ENQUIRY_ALLOW_NO_CAPTCHA` unset. Done = `https://<code>.supabase.co/functions/v1/notifications` answers 403 without the secret.

## Step 10. Schedule email delivery   [you]
SQL editor, replace `<CODE>` and type `<WORKER_SECRET>` yourself once:
```sql
create extension if not exists pg_cron; create extension if not exists pg_net;
select vault.create_secret('<WORKER_SECRET>','psk_worker_secret');
select cron.schedule('psk-notifications','* * * * *',$$ select net.http_post(
  url:='https://<CODE>.supabase.co/functions/v1/notifications',
  headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='psk_worker_secret'),'Content-Type','application/json'),
  body:='{}'::jsonb, timeout_milliseconds:=20000) $$);
select cron.schedule('psk-rate-purge','17 3 * * *','select public.enquiry_rate_purge()');
```
Not testable in my environment: confirm in step 12.

## Step 11. Staging website (Netlify)   [me + you]
1. You: create a separate Netlify site `psk-website-staging`; turn **Post processing OFF** (bundle/minify, pretty URLs).
2. Me: build the folder with `deploy/netlify/build-site.sh <approved-master.html> https://<CODE>.supabase.co <TURNSTILE_SITE_KEY>` (refuses secret-looking keys).
3. You: drag the folder onto Deploys. Done = the page loads and the browser console shows no security-policy errors.

## Step 12. Staging dashboard (Render)   [me + you]
New static site from branch `feature/reservation-engine` (never `main`), build command `npm ci && npm run build:staging`, publish `dist`, rewrite `/*` to `/index.html`. Environment: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (the public anon key), `VITE_STAGING_PROJECT_REF`, `VITE_WEBSITE_OPERATIONS=true`. **The build refuses to run if any is missing or if any points at the live project or carries a secret key**, so it cannot fall back to the live `.env`.
Restrict who can open this staging site (its code includes the whole existing dashboard, which currently contains hard-coded live details; do not publish its address).

## Step 13. Acceptance test   [both]
1. Submit one enquiry of each kind (car rental, safari, movers, cross-border, general service) **using your own test email**. Expect distinct references `ENQ-2026-00000N`, a confirmation email from `PSK Safaris & Car Rentals` in your inbox, and a staff alert in your test staff inbox.
2. Sign in to the staging dashboard (password, then the two-step code), open Website Operations > Enquiries: all listed, status New, delivery Sent.
3. Safety checks: a submission to a non-listed recipient must NOT send (the enquiry still saves; delivery shows failed `recipient_blocked`). Double-click submit gives one enquiry. A request from another origin is refused. The 11th submission in an hour from one connection is refused.
4. Re-run `03-verify.sql`: `VERIFY OK`.

## Rollback (staging)
`select set_config('psk.rollback_confirm','DELETE-STAGING-DATA',false);` then `99-rollback.sql`. Deletes everything this migration added and all its data; never touches `vehicles`/`bookings`.

## Production later: not authorised
A separate **enquiry-only** package is prepared for technical review in `deploy/supabase-production-enquiry/` (see its `REVIEW.md`). The staging chain must never be run on production.
