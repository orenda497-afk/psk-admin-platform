# PSK Safaris — Website Operations: handover report
Date: 1 December 2026 · Branch: `feature/reservation-engine` (last code commit `42c2157`) · Status: **built and tested in staging; nothing deployed; production untouched**

## 1. In one paragraph
Website Operations is an extension of the existing PSK dashboard, switched off by default (`VITE_WEBSITE_OPERATIONS`). Customers' website requests stay separate from real bookings until staff approve them. Only after approval can a customer accept a quotation and pay. A request becomes a confirmed booking only when the payment provider has verified payments that cover the full amount. Messages are queued and sent afterwards, reports show verified money only, and a restricted technical workspace (NEXORA8) can see system health but no customer or financial data. The work is complete up to the limit of what can be proven without your real database. Receipts and refunds are **not built** because they depend on your real finance tables, which I have not seen.

## 2. What has and has not changed
- `main` is unchanged (last commit `b2fb5f7`). Nothing here has been merged, applied to Supabase or deployed to Render.
- A continuous check (`legacy-regression.yml`) fails if anything under `src/pages`, `src/lib`, `src/data` or `supabase` differs from `b2fb5f7`. Verified: 0 differences.
- The only edits to existing app files are two small, flag-gated hooks: a route and a sidebar link in `src/App.tsx` and `src/components/Sidebar.tsx` for Website Operations, plus a second route and link for the technical console.
- All database changes live as SQL files in `reservation-engine/staging/`. None has been run against your real Supabase project.
- To turn everything off: leave `VITE_WEBSITE_OPERATIONS` unset (this is the default).

## 3. What was built
| Area | What it does | Where |
|---|---|---|
| Access and security | Separate website roles (owner, digital admin, finance, reservations, technical admin), MFA required, technical access expires | `digital-auth.sql` |
| Availability and holds | One shared rule so a vehicle can never be double-allocated, including under concurrent requests | `allocation.sql` |
| Request review (screen B) | Staff list, detail, availability check, notes, approve and reject with two-step confirmation | `website-requests.sql`, `RequestActions.tsx` |
| Pricing | Owner sets rates, extras, VAT and security deposit; the server calculates every amount; nothing is pre-filled | `website-pricing.sql`, `pricing.mjs`, `PricingSettings.tsx` |
| Customer quotation links | Single-use, expiring, 256-bit links; only a digest is stored; one uniform error for every failure | `website-quote-links.sql`, `edge/customer-quote/` |
| Payments (E1) | Only provider-verified events create payments; idempotent; late, over- and foreign-currency payments are recorded and flagged, not dropped | `website-payments.sql`, `edge/payments/` |
| Booking confirmation (E2) | Confirms only on full verified payment, in the same transaction as the payment; problems flag the request for staff and never lose money | `website-booking-confirmation.sql` |
| Notifications and history (F) | Queue with retries, backoff and crash recovery; consent respected; failures visible and retryable; no addresses or text stored | `website-notifications.sql`, `edge/notifications/` |
| Reports (G) | Requests funnel; money received, refunds, held-but-uncounted amounts, outstanding; per day and per vehicle; safe CSV export | `website-reports.sql`, `ReportsTab.tsx` |
| NEXORA8 (H) | Health-only technical console, two narrow maintenance actions, time-boxed grants, append-only audit log | `website-technical.sql`, `TechnicalConsole.tsx` |
| Browser tests | Real screens in headless Chrome against a mocked backend | `reservation-engine/e2e/` |

## 4. How your rules are enforced
- **One dashboard, not a separate app:** the screens sit inside the existing app behind a flag.
- **Requests stay separate from bookings until approved:** requests live in their own private schema; a booking is only created by the confirmation step.
- **No customer payment before approval:** a payment order exists only after staff approval and customer acceptance.
- **Verified-only payments:** the only path that creates or changes a payment is the provider webhook handler, which checks the signature first. Staff, the browser and the customer cannot mark anything paid, and a test proves staff cannot override it.
- **Role limits:** every staff function checks a permission, and a structural test fails if any new one does not. Customer, payment and worker functions cannot be called by logged-in users.
- **Technical workspace restricted:** a test calls about 25 business functions as a technical admin; all are refused.
- **Audit and idempotency:** grants, revokes, maintenance and health views are logged to a log that cannot be edited or deleted. Provider events, payments, confirmations and notifications are each processed once.
- **VAT, cancellation and deposit rules configurable:** nothing is seeded. The owner must set VAT, rates and security deposit before any quotation can be approved.

## 5. Evidence
- **Automated:** 69 JavaScript tests, 9 browser tests, 8 database test suites and 3 concurrency tests all pass. Type-check errors are unchanged at 62 (the same as before this work).
- **Deliberate breakage:** for each area I broke the code on purpose (roughly 75 times in total) and confirmed the tests failed. Where a break was not caught I strengthened the test. Several weak spots were found and fixed this way, including one test that passed only because of how SQL treats empty values.
- **Concurrency:** 12 simultaneous payments counted exactly the amount due; 12 racing payments produced exactly one booking; 8 parallel workers never took the same message twice.
- **What the tests do not prove:** they ran on a local PostgreSQL 16 with a simplified stand-in for your tables. The 17 GitHub workflows have **not been run on GitHub yet**: please open the Actions tab and confirm they pass. The browser tests use a mocked backend, not real sign-in or MFA.

## 6. Not built
| Item | Why |
|---|---|
| Receipts using your existing numbering | Needs your real finance tables and receipt numbering |
| Refunds with owner approval | Same dependency; also needs your cancellation rules |
| Customer-facing quote and payment pages | The secure links and server logic exist; the public pages and the checkout start do not |
| Real M-Pesa and card connections | Needs provider accounts; only a signed sandbox provider exists |
| Real email and WhatsApp sending | Needs provider accounts; only a test sender exists |
| Enquiries inbox | Not started |
| Edge function deployment | Written but never deployed or run (needs a staging Supabase project) |
| Financial regression against real data | Needs the sanitised staging copy of your database |

## 7. Decisions and inputs needed
**From you (Kevin):**
1. The exact columns of your real `bookings` table and finance tables (receipts, invoices, payments). Without them, automatic confirmation will fail against the real table. The single mapping point is `insert_legacy_booking`.
2. A staging Supabase project and a sanitised copy of your data. This is a blocker for any deployment.
3. Your approval before anything is applied to production or merged to `main`.

**From PSK:**
1. VAT percentage, and confirmation that deposits are not tax invoices.
2. Cancellation rules (72 hours' notice, possible 30% retention) and the security-deposit refund rules.
3. How long a quotation hold should last. The current 15 minutes is provisional.
4. Which Paybill supports M-Pesa STK Push, and whether the rate card is per vehicle or per category (built per vehicle).
5. Email and WhatsApp Business accounts, and where staff notifications should go.

## 8. Suggested order to go live
1. Check the 17 workflows pass on GitHub.
2. Create the staging Supabase project and load the sanitised data.
3. Adapt `insert_legacy_booking` and build receipts and refunds against the real tables.
4. Apply the SQL files in the order listed in any workflow, on staging only.
5. Run the existing financial regression, comparing results before and after.
6. Connect sandbox payment, email and WhatsApp providers; test end to end.
7. PSK sign-off, then apply to production, switch the flag on for the owner only, then widen.

## 9. Known limits and assumptions
- Tax is exclusive-only. Reports show quoted tax, never collected tax.
- "Outstanding" counts a refunded booking's balance again; this matches the overview figure.
- Reports show vehicles by short id until the real vehicles table is reviewed.
- Delivery is at-least-once; the provider idempotency key is the notification id.
- Staff notifications go to one address per channel, set by the owner; none is seeded.
- Technical admins are granted by user ID, copied from Supabase.

## 10. Separate: issues on the live dashboard (`main`)
Found in the earlier health check and **not fixed**, waiting for your explicit go-ahead because pushing to `main` redeploys production:
1. A hard-coded master key in `SuperAdmin.tsx`, readable in the public bundle and repository.
2. Deactivated accounts can still log in (the login does not read the `active` flag).
3. The Drivers and Vehicle Owners edit screens crash on undeclared variables.
4. Minor: a props mismatch on two Vehicle Owners routes.
Also unconfirmed: the repository's visibility, and that the earlier `submitted_by` column SQL was run.

## 11. Running the tests
- JavaScript: `node --test reservation-engine/*.test.mjs`
- Browser: `cd reservation-engine/e2e && npm ci && node --test e2e.test.mjs`
- Database: each `.github/workflows/website-*.yml` lists the exact SQL order and test file for a fresh PostgreSQL 16.

## 12. Website enquiry intake (staging; not deployed)
- **Flow:** website form -> `edge/enquiries` handler (`POST .../enquiry`) -> `public.enquiry_submit` (service role only) -> `reservation_private.enquiries` -> notification outbox (customer email, customer WhatsApp if consented, staff email and WhatsApp) -> staff **Enquiries** tab (Website Operations).
- **Reference:** `ENQ-YYYY-NNNNNN`, sequential per Africa/Nairobi year, gap-free, allocated under a row lock. Idempotent on the client key (retries and double clicks return the same reference).
- **Kinds:** car_rental, safari, movers, cross_border, service, contact. The payload whitelist per kind is in `enquiry_clean_payload`; unknown keys are rejected, so a changed form is a deliberate SQL change.
- **Protection:** exact-origin allow list (no wildcard); 16 KB body limit; honeypot; minimum fill time; server-verified bot challenge that fails closed (Turnstile or hCaptcha, provider not yet chosen); 10/hour and 30/day per IP-hash, 5/hour per contact; only keyed IP hashes stored; consent mandatory; WhatsApp consent separate.
- **Access:** `booking.read` = owner, digital_admin, reservations; `booking.manage` = owner, reservations; MFA (aal2) required. Finance and technical_admin have no access.
- **Edge environment variables:** SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ENQUIRY_ALLOWED_ORIGINS, ENQUIRY_IP_HASH_KEY, CAPTCHA_PROVIDER, CAPTCHA_SECRET, ENQUIRY_ALLOW_NO_CAPTCHA (staging only).
- **Website wiring:** `website/integrate.mjs <master.html> <out.html> [config.json]` patches the approved master (20 listed regions, proven by the tool; screenshots identical to the master). `website/psk-intake-client.js` is the injected script. Config: endpoint, consentVersion, captcha {provider,siteKey}, payments {enabled,methods}. Payments stay hidden unless explicitly enabled.
- **Tests:** `website-enquiries.yml` (SQL, notification compatibility, concurrency, handler); `MASTER=<file> node --test website/intake.e2e.test.mjs` drives the integrated page against the real handler and SQL (skipped in CI because the master is not in the repository).
- **Open before go-live:** captcha provider and keys; real email and WhatsApp providers; staff notification addresses; enquiry retention period; confirm the platform's `x-forwarded-for` behaviour; deploy the handler to staging; PSK approval of the wording changes listed in the website report (Movers consent sentence, "Send rental enquiry" button, status messages).
