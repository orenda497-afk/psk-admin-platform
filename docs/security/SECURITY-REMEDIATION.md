# Workstream B: Security Remediation (branch `feature/psk-security-hardening`)

Nothing here has been run against production. All database tests used a throwaway local PostgreSQL with synthetic users.

## Findings and fixes
| # | Finding | Fix on this branch | Evidence |
|---|---|---|---|
| 1 | Legacy open policies (`"Allow all"`, `"open"`, `using(true)`) survive migration 001 (policy names are case sensitive), so RLS may not restrict anything | `02` drops **every** policy on in-scope tables, then recreates the intended ones | tests: "no unconditional policies", all finance/branch checks, legacy scenario |
| 2 | Owner payouts: Finance UI tab unguarded; DB rule only as strong as policy 1 | UI guard (route + tab) and DB `owner only` | tests: finance reads 0 / cannot insert |
| 3 | Financial access not enforced for ops/manager/intern/social_media | `finance only`; staff may only submit expenses (D2) | tests |
| 4 | No branch isolation (`my_branch()` unused) | `can_see_branch()` / `can_see_vehicle()` on all operational tables | tests |
| 5 | Hard-coded Super Admin key, client-side only, and also printed on the screen | Removed; screen requires a signed-in active owner; PIN hashes no longer loaded into the browser | `SuperAdmin.tsx`; TS errors unchanged at 64 |
| 6 | Plaintext temporary Finance PINs in committed SQL (`003`, commit `50b9b35`) | File replaced by a PIN-clearing template; **treat old PINs as compromised**; rotate | see Credentials |
| 7 | Users can edit their own `finance_pin_hash`, `pin_attempts`, `pin_locked_until`, `must_change_pw`, name, email | Guard trigger freezes everything except title, backup email and must_change_pw true→false; PIN functions use a transaction-local flag | tests (5 cases) |
| 8 | Audit log forgery: any signed-in user could insert rows; helper functions executable by anon/PUBLIC | direct insert revoked; `log_action()` validates an active profile; anon/PUBLIC execute revoked; update/delete blocked by trigger | tests |
| 9 | No server-side audit of sensitive changes | triggers on profiles, owner_payouts, expenses, mpesa_transactions | tests |
| 10 | `profiles.role` check excludes `social_media`, which `can_write()` uses | constraint widened | migration |
| 11 | Finance routes used a deny-list that omitted `ops` | allow-list `owner`/`finance`; payouts owner only | `App.tsx` |

## Test results
`supabase/hardening/tests/run-tests.sh`: **122 passed, 0 failed**: legacy-policies database and fresh database, each: snapshot, apply, 55+ behaviour assertions, idempotent re-apply, rollback restoring prior access.
Re-run: `PGHOST=/tmp PGPORT=5433 PGUSER=postgres supabase/hardening/tests/run-tests.sh <repo-root>`.

## Production read-only diagnostics (for independent approval)
`supabase/hardening/00-production-readonly-diagnostics.sql`: 16 SELECT-only queries (D1-D13 security, D14-D16 booking-status counts) in a `BEGIN READ ONLY` transaction.
Safety review: (a) static scan finds no DML/DDL keywords; (b) run locally against a database with the policies installed: exit 0, database state checksum identical before and after; (c) a write attempted inside the same kind of transaction is refused by PostgreSQL itself; (d) output contains counts and structure only, with no emails, hashes, amounts or names (grep for `@` and bcrypt prefixes: 0 hits). It reads `auth.users` only to count accounts without profiles.
**Please approve before anyone runs it.** Its output decides whether findings 1, 3 and 8 are live in production, and what the snapshot must capture.

## Apply order (when approved) and rollback
1. Run diagnostics; review output against these findings. 2. Run on a **staging copy** first: `01-snapshot.sql`, `02-hardening.sql`, then the browser tests with real role accounts. 3. Production only with written approval and during a quiet window. 4. Rollback: `99-rollback.sql` restores policies, functions, triggers and grants from the snapshot (tested). Data is never modified by any of these scripts, and audit rows are kept.
Known rollback limit: `profiles_role_check` stays widened (harmless).

## Credentials
- Old temporary Finance PINs: assume compromised. Apply `003` (clears hashes) in staging first; Ken and Miriam then set new PINs via Profile.
- Old temporary account passwords mentioned in history: force a reset for any account that still has `must_change_pw = true` or has not changed since creation (diagnostic D10 counts these).
- Git history still contains both. Removing it requires rewriting history on a shared repository; **not done, needs approval**. Rotation makes the exposed values useless.
- The old Super Admin key was in the repository and in the shipped JavaScript bundle; it is now unused. Nothing should treat it as a secret any more.
- No hidden admin, shared master password or bypass was added.

## Authentication and session review (no code change needed unless noted)
- Session truth is the Supabase session; `psk_user` in localStorage is only a display cache and cannot grant access (confirmed in `App.tsx`).
- Idle timeout 30 minutes signs out and clears the cache. Token refresh reloads the profile; inactive profiles are signed out.
- First-login password change and backup email are enforced client-side through `must_change_pw`; the database now stops users setting it back to true or clearing other flags. Server-side enforcement that blocks all data until the password is changed is not implemented. Proposed follow-up (needs approval): add `not must_change_pw` to `is_staff()`.
- Password recovery uses Supabase's emailed link; the redirect is the site origin. Confirm the Supabase redirect allow-list contains only the production and staging URLs (dashboard setting, needs Kevin).
- Staff list `src/data/staff.ts` drives the branch label in the header, not the profile branch (display bug; follow-up).

## Open items needing a decision
D1-D7 in the permission matrix; approval for the diagnostics; approval for staging apply; approval to rewrite git history (or accept rotation only).
