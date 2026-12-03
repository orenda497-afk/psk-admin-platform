# 06 Security findings (Step 0): owner-payout authorisation, branch controls and related issues

Recorded **separately from the redesign**. Nothing here has been fixed: fixing it changes permissions on the live dashboard (`main`), which needs your explicit approval. No production system was contacted. Evidence comes from (a) the code on `main` (b2fb5f7), (b) the browser harness with synthetic users, and (c) a local PostgreSQL run of the repository's own SQL (`redesign-harness/db-policy-probe`, results in `baseline/db-policy-probe-result.txt`).

**Important limit:** the live database's real policies cannot be seen from the repository. Findings marked *conditional* are true if production matches the repository SQL. `baseline/production-readonly-checks.sql` (read-only, structure and counts only) settles it; please run it and send me the results.

## Summary

| ID | Finding | Layer affected | Severity | Status |
|---|---|---|---|---|
| SF-1 | Owner payouts are not restricted to the owner | Screen, API, database | **High** (database part conditional) | Confirmed in code and harness; DB conditional |
| SF-2 | Branch controls do not control anything, and the Kisumu manager is shown as Eldoret | Screen, API, database | **High** for confidentiality between branches, if branch isolation is intended | Confirmed |
| SF-3 | Finance PIN is not enforced (removed 12 Aug), `ops` role can open every Finance screen, yet the Home card still says "PIN protected" | Screen | **High** | Confirmed |
| SF-4 | The RLS migration leaves the old wide-open policies in place | Database | **High** (conditional on production) | Reproduced locally |
| SF-5 | Financial figures reach roles that should not see them | Screen, API | Medium | Confirmed |
| SF-6 | Role names disagree between app, constraint and policies | Screen, database | Low | Confirmed |
| SF-7 | `/help` shows a blank page (not a security issue; pre-existing failure) | Screen | Low | Confirmed |
| SF-8 | Visiting Reminders writes data automatically, for any role | Screen, API | Low | Confirmed |

## SF-1 Owner payouts

**What is intended** (migration `001`, sidebar flag, Finance tab list): owner payouts are Ken's alone.

**What happens**
- *Screen:* the "Owner Payouts" tab is only added to the tab bar when `userRole === 'owner'`, but the tab's content is not guarded. Opening `/finance/payouts` directly renders the payout table, with a "Paid" button, for **finance** and **ops** (harness evidence: `baseline/results/screenshots/evidence/finance-role-opens-owner-payouts.png`). The sidebar flag `roleRestricted: 'owner'` is declared but never read, so the menu item shows for every role that sees Finance. `/owner-payouts` and `/partners/payouts` open for all six roles (the second shows a button that leads to Finance).
- *API:* the Finance screen loads `owner_payouts` for any role that reaches it, and the "mark paid" and "calculate payout" actions are plain table writes from the browser. The only real barrier is the database.
- *Database:* `001_auth_and_rls.sql` creates an "owner only" policy on `owner_payouts`, **but it does not remove the older policy named "open" (`using (true)`) created by `src/lib/schema.sql`**. Postgres combines permissive policies with OR, so the open policy wins. Local reproduction (synthetic users): with the legacy schema applied first, an intern, ops user and Kisumu manager can all read `owner_payouts`; with `001` on its own, only the owner can. **Conditional on whether production still has the "open" policy.**

## SF-2 Branch controls

- *Selector:* the sidebar branch dropdown stores its choice in the component's own state. Nothing reads it: no query, page or document changes when you pick another branch.
- *Branch lock:* `Layout.tsx` takes the branch from `getStaffBranch(email)`, a hard-coded two-person list (`src/data/staff.ts`). Anyone not in it gets `'eldoret'`. The list's entry for Faith uses `faith@psksafaris.co.ke`, while her real login is `@psksafaris.com`. Result in the harness: the Kisumu manager's top bar and sidebar show **"Eldoret HQ"** (evidence: `evidence/kisumu-manager-home-branch-pill.png`). The correct branch from the user's profile reaches only Finance and Add Expense.
- *Data:* no query in the app filters by branch (no `.eq('branch', …)` anywhere). Every signed-in user sees both branches' bookings, clients, documents and vehicles.
- *Database:* `001` defines `my_branch()` but **no policy uses it**. Local probe: the Kisumu manager reads Eldoret bookings and Eldoret staff read Kisumu bookings, under both scenarios.
- *Conclusion:* branch isolation does not exist at the screen, API or database level. Whether it **should** (Faith seeing only Kisumu, for example) is a business decision; the "All Branches" option in the selector suggests a combined view was intended for management only. Until the rule is decided, "respect authorised branch access" can only be implemented for new features (the badges).

## SF-3 Finance PIN and role access

- Commit `401697a` (12 Aug 2026) removed the PIN: "open access for owner/finance/ops, hidden from manager/intern". The `FinancePIN` component and the `verify_finance_pin` / `set_finance_pin` functions remain but no route uses them. Harness: 0 PIN prompts in 336 loads.
- The Home Finance card still reads "PIN protected: authorised access only" and "Tap to unlock", and the project notes describe Finance as PIN-locked and hidden from Evans and Brenda. Both are no longer true on the screen: `ops` is not in the front-end block list (`['manager','intern','social_media']`), so Evans and Brenda can open every Finance screen.
- If `001` is effective in production, `is_finance()` (owner and finance only) makes those screens load empty for `ops`; with the legacy open policies they would see real data (SF-4).

## SF-4 Legacy open policies

`src/lib/schema.sql` enables RLS and then creates `"Allow all"` (capital A) on seven tables and `"open"` on seven more (rental_agreements, psk_documents, maintenance_logs, fuel_logs, expenses, mpesa_transactions, owner_payouts), all `using (true) with check (true)`. `001` drops policies named `"allow all"` (lower case; Postgres names are case-sensitive), `"Enable all access"` and `"public access"`, so **neither "Allow all" nor "open" is removed**. Local reproduction (legacy first, then `001`): an intern can read and **insert** expenses, read M-Pesa transactions and owner payouts. `001` on its own behaves as designed: expenses, M-Pesa and payouts are finance-only, owner payouts owner-only, and interns cannot write. `schema.sql` also fails on a fresh database (vehicles references vehicle_owners before it exists), so production was clearly built some other way: only the read-only checks can say which policies it has.

## SF-5 Financial figures visible to every role

From the harness (all roles, synthetic data): `manager`, `intern` and `social_media` see money amounts on 13 screens: all document lists and previews (invoices, receipts, credit/debit notes, quotations), Fuel log, **Analytics** (revenue and expense charts), and Finance > Documents. Documents and fuel are plausible operational needs; Analytics is a financial view. The Home screen's "Unmatched M-Pesa" tile queries `mpesa_transactions` for every role: under open policies it shows a real count to everyone, under `001` it silently shows 0 to non-finance roles, which is misleading. **The redesign must not add any new financial metric to a screen a role cannot already see, and must hide, not zero, anything the role cannot read.**

## SF-6 Role vocabulary

`profiles.role` is constrained to `owner, finance, manager, ops, intern`. The app refers to `social_media` (not allowed by the constraint, but allowed by `can_write()`), and to `manager` as the default fallback. The front-end Finance block list omits `ops`. Harmless alone, but it is why SF-3 exists.

## SF-7 `/help` is blank (pre-existing failure)

`App.tsx` returns `<UserManual />` for `/help` outside the `<Router>`, and `UserManual` calls `useNavigate()`, which throws. The page renders nothing for every role (harness: 6 of 6; unminified stack confirms `useNavigate` in `UserManual`). The project notes say the manual lives at `/help`, so this probably broke when back buttons were added. Not touched.

## SF-8 Reminders auto-write

Opening Reminders runs checks and inserts reminder rows (and reads `category`, a column that the repository schema does not define; production may differ: see check 4 in the read-only SQL). The harness saw these inserts for all six roles. Under `001` an intern's insert would be refused.

## Other observation (financial calculation, unchanged)
Marking an invoice paid (manual M-Pesa entry, matching, or the receivables button) sets status `paid` and `balance` 0 whatever amount was received, so partial payments are not represented. Out of scope for the redesign; recorded so it is not mistaken for a redesign regression.

## Decisions needed from you
1. Run the read-only SQL and send the output (settles SF-1, SF-4 and the branch/DB parts of SF-2).
2. Should Finance (and Owner Payouts) be reachable by `ops`? Should the PIN return? These change behaviour on `main`, so they stay untouched until you say.
3. What is the branch rule: which roles see one branch only, which see all?
4. When to release "go ahead with the main fixes" (already pending for the hard-coded master key and the Drivers/Vehicle Owners crash).
