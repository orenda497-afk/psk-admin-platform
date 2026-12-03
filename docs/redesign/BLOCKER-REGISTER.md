# Blocker register (PSK Operations 2.0): Thu 3 Dec 2026

| # | Blocker | Blocks | Owner | What is needed |
|---|---|---|---|---|
| B1 | Approved HTML master, panoramic banner and reference image have not been received by this session | Any visible redesign (Workstream C beyond the foundation) | Director / NEXORA8 / ChatGPT | Deliver the files; confirm behaviour below 1024 px (the app has no mobile layout today) |
| B2 | Read-only production diagnostics not yet approved or run | Confirming which security findings are live in production; snapshot scope | Independent reviewer | Approve `supabase/hardening/00-production-readonly-diagnostics.sql` (16 SELECT-only queries); run it; return results |
| B3 | No staging environment (separate Supabase project plus a preview deployment) | "Successful staging tests" and "tested rollback" release conditions; the owner pilot (option A) | Director | Create or approve a staging Supabase project and a preview deploy; Claude can then run the migrations and browser tests there |
| B4 | Permission decisions D1-D7 | Applying the hardening migration | Management | Approve or amend `docs/security/PERMISSION-MATRIX.md` |
| B5 | Booking badge rules Q1-Q4 | Bookings badge (sidebar and Home) | Management | Answer `17-booking-status-transitions.md` questions; approve D14-D16 counts |
| B6 | Approval to fix known defects (each changes behaviour): Drivers and Vehicle Owners crash (21 errors), handover blank print, receipt numbering and duplicate-receipt path, Reminders duplicates, first-login password enforcement, Analytics/handover over-fetching | "No unexplained financial regression" can only be judged against an agreed list | Director | Prioritise; each fix gets a before/after test on its own branch |
| B7 | Git history still contains the old temporary PINs and the old Super Admin key | Clean secret hygiene | Director | Approve history rewrite, or accept rotation only (PINs cleared, passwords reset) |
| B8 | Real database test of policies under Supabase's own API layer and auth (only a plain PostgreSQL with a stand-in auth schema was available here) | Final confidence in RLS | Depends on B3 | Run `supabase/hardening/tests` equivalents against staging with real role accounts |
| B9 | Staff `branch` values in production unverified (diagnostics D8, D11) | Branch isolation correctness (a wrong or empty branch would hide data from that user) | Depends on B2 | Review D8/D11 output before applying |
| B10 | Platform-admin access for NEXORA8 (security decision) | Any technology-partner admin screen | Director | Decide; if yes, named individual audited accounts only |

# Release conditions: status today

| Condition | Status |
|---|---|
| No unauthorised financial access | Fix built and tested locally (122/122). **Not applied.** Needs B2-B4, B8 |
| No unauthorised cross-branch access | Same |
| No hardcoded privileged credentials | Removed from the code on the security branch. Historic values need rotation (B7) |
| No new TypeScript errors | Held: 64 before and after on both branches; CI gate added |
| No unexplained financial regression | Baseline of 9 financial write scenarios locked, compare tool in CI. No financial code changed |
| No duplicate transactions or receipts | Existing duplicate-receipt and random-number risks documented (`12-financial-write-baseline.md`); nothing new introduced; fixes await B6 |
| No loss of existing records | Migrations and tools write no data; snapshot and rollback tested locally |
| No unapproved changes to printed documents | 9 printed templates locked with hashes; flag-off build identical |
| Successful staging tests | Not possible yet (B3) |
| Tested rollback procedure | Tested locally for the database (99-rollback.sql) and for the front end (flag-off = baseline). Staging rehearsal pending (B3) |
