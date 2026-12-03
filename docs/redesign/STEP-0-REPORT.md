# Step 0 completion report: regression harness and baseline

Date: 3 Dec 2026 · Branch `feature/psk-operations-2-redesign` (from `main` b2fb5f7) · No visual implementation · No change to `main`, the reservation-engine checkpoint, the standalone website checkpoint or the production database · Nothing deployed.

## 1. What was delivered
| Requirement | Result | Where |
|---|---|---|
| Regression harness on isolated synthetic data | Built: mock backend, fixtures, role × route runner, printed-template capture, comparer, local database policy probe. The app is built against a fake URL, so the live project is not even in the test bundle | `redesign-harness/` |
| Baseline screenshots of every accessible screen | 56 routes at desktop (1440) and mobile (390) as the owner, plus 4 evidence shots: 116 images | `baseline/results/screenshots/` |
| Record TypeScript errors, build, test results | 64 TypeScript errors (all pre-existing); build succeeds; **`main` has no tests or CI**, so the harness results are the only test baseline | `baseline/tsc-main.txt`, `build-main.txt`, `results/summary.json` |
| Inventory routes, modules, role permissions, financial workflows | 56 routes, 35 files, 6 roles measured (336 loads); every money-writing workflow listed | `02`, `01`, `08` |
| Document CSS overrides and inline styling | 37 inline-colour override selectors matching 1,774 inline occurrences; 67 `!important`; about 2,100 inline style blocks | `05` |
| Owner-payout and branch-selector issues as security findings, and whether they reach API and database | Recorded separately (SF-1, SF-2) with screen, API and database layers each assessed; database part reproduced locally, production part needs your read-only SQL | `06`, `baseline/production-readonly-checks.sql` |
| Preserve printed templates | Six templates baselined (pixels and markup hash); no template file touched | `results/printed/` |
| Preserve unused components | `Quotations`, `Investors`, `CategoryPages`, `CategoryOverview` untouched and listed | `01` |
| Distinguish pre-existing failures from regressions | Pre-existing list fixed in `baseline/README.md`; `compare.mjs` reports any later difference | `baseline/README.md` |
| Do not expose financial metrics to unauthorised roles | All fixtures are invented. Exposure measured per role, with findings SF-3 and SF-5; no screen was changed | `06`, `results/matrix-intended-rls.json` |
| Badge definitions validated against schema, branch access, Nairobi time | Done; Notifications has no data source; Website Operations is not on `main`; two open questions on Bookings | `07` |

## 2. Test evidence
- **Build:** `vite build` succeeds in 8.5 s (2.0 MB JS, 527 KB gzipped, large-chunk warning).
- **TypeScript:** 64 errors on `main` (27 unused-variable, 19 undefined-name, 9 missing-property and others), concentrated in VehicleOwners 13, Drivers 8, Documents 8, Bookings 5, App 5, RentalAgreements 4, Clients 4, Analytics 4. Reservation-engine notes quoted 62 on that branch's own configuration; this 64 is the measured figure for `main` and is the baseline for the redesign.
- **Harness, 336 page loads (6 roles × 56 routes):** 0 crashed screens; 6 page errors, all `/help`; only outside request is Google Fonts; 12 automatic writes, all from Reminders on load.
- **Repeatability:** two identical runs gave identical results (112 loads, including text hashes). **Sensitivity:** a deliberate one-word change in a build was detected.
- **Printed templates:** 6 of 6 captured.
- **Database probe (local, synthetic users):** two scenarios, five roles; results in `baseline/db-policy-probe-result.txt`.
- **Not run:** anything against Supabase, Render, Netlify or the live site.

## 3. Security findings (full detail in `06-security-findings.md`)
1. **SF-1 Owner payouts:** the tab is hidden for non-owners but the content renders at `/finance/payouts` for finance and ops (screenshot evidence); the menu flag is not enforced; the database "owner only" policy is defeated by the legacy "open" policy if production still has it (reproduced locally).
2. **SF-2 Branch controls:** selector does nothing; the Kisumu manager is shown as Eldoret HQ (hard-coded staff list with a wrong address); no query filters by branch; no policy uses `my_branch()`; so branch isolation is absent at all three layers.
3. **SF-3 Finance PIN:** removed 12 Aug, yet the Home card says "PIN protected" and `ops` can open every Finance screen.
4. **SF-4** the RLS migration does not remove the legacy "open"/"Allow all" policies (case-sensitive name mismatch), so finance tables may be open to every signed-in user, including writes.
5. **SF-5** Analytics and documents show money to intern, manager and social media; **SF-6** role names disagree; **SF-7** `/help` blank; **SF-8** Reminders writes on page load.

## 4. Outstanding blockers and decisions
1. **Approved HTML master and the panoramic banner** (from ChatGPT/NEXORA8). No visual work until approved. I have still not seen the reference image: it was not attached to the message that approved it.
2. **Run `baseline/production-readonly-checks.sql`** and send the results: needed to confirm SF-1, SF-4 and the production side of SF-2, and to verify the `reminders` columns for the badge.
3. **Branch rule** (who sees one branch, who sees all) and whether `ops` should reach Finance / the PIN returns.
4. **Bookings badge:** do staff mark bookings `active` at handover? Should a confirmed booking past its pickup date count before its return date passes?
5. **Notifications badge** needs a new table and policies (a migration), so it is outside "no SQL"; proposal is to keep the bell without a number.
6. **"Go ahead with the main fixes"** is still pending for the security fixes on `main` (master key, Drivers/Vehicle Owners crash, plus SF-1 to SF-4).

## 5. Gaps in the baseline (honest list)
- Rental agreement and handover print previews are not baselined yet (they need scripted form entry); the five Documents templates are.
- Layer 4 (payload capture for each money-writing workflow) and form-level flows start in Step 1.
- Login, first-login password change, forgot password and `/kevin-admin` were not exercised.
- Screens were exercised with small synthetic datasets; very large lists and real photos are not covered.
- The harness cannot see the production database; the policy findings that depend on it are marked conditional.

## 6. Proposed Step 1 (not started; needs your go)
Tokens, UI primitives and the `VITE_OPS2` flag with the flag off, then re-run the harness and require zero differences from this baseline before any screen changes.
