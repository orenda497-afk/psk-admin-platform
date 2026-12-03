# 03 Regression-testing plan

**Starting point:** `main` has no automated tests and no CI (only `vite build`). The reservation-engine branch has a browser-test harness that is not on `main` and must not be merged. So the first job is to create a safety net on the redesign branch **before any visual change**, run it against unmodified `main` to record the "before", then run the identical suite after each step.

## Principle
The same suite runs against two builds: `main` (baseline) and the redesign branch. Every check produces a result file; the redesign passes only when its results equal the baseline's, apart from checks that are explicitly about appearance.

## Layers

| # | Layer | What it proves | How |
|---|---|---|---|
| 0 | Build and types | Nothing breaks the build; no new type errors | `vite build`; record `tsc --noEmit` error count on main as the baseline; fail if it rises |
| 1 | **Logic-equivalence guard** | Only presentation changed | Script parses each changed file with the TypeScript compiler, strips `style` and `className` props and swaps for allowed UI primitives, then compares what is left (queries, calculations, handlers, role and route checks) with `main`. Any other difference fails and must be approved by name |
| 2 | Route and role matrix | Every route is reachable or blocked exactly as before | 5 roles (owner, finance, manager, intern, social_media) × all routes, with a mocked sign-in; record status (renders / FinanceBlocked / redirect); compare with baseline |
| 3 | Data-text equivalence | The same numbers and labels appear | With a fixed synthetic fixture, extract visible text and numbers per screen; compare with baseline ignoring styling. Covers Home counts, Registry, Bookings, Finance tabs (totals, P&L split, receivables, payouts) |
| 4 | Financial operations | Money behaviour unchanged | Drive add expense, record payment, receipt creation, owner payout and 70/30 split against the mocked backend; assert identical request payloads and totals before and after |
| 5 | Finance PIN and permissions | Security unchanged | PIN set/enter/lockout flow with mocked RPC; manager/intern/social_media blocked from every `/finance*` URL; Owner payouts and Owner Payouts tab visibility as today |
| 6 | Branch controls | Branch behaviour unchanged | Staff locked to their branch by email (`getStaffBranch`), profile branch applied, TopBar pill, Add Expense and Finance receive the same branch |
| 7 | Printed documents | Approved templates untouched | Render invoice, quotation, receipt, credit/debit note, rental agreement and handover for both branches; compare pixels with `main`. Zero tolerance |
| 8 | Visual baseline | Reference fidelity and no layout breakage | Screenshots of every screen at 1440, 1280, 1024 and 390 px, taken on `main` now (the "legacy" set) and against the approved HTML master later (the "target" set). Differences are reviewed by you, not auto-approved |
| 9 | Accessibility and contrast | The palette is readable | axe checks per screen plus the contrast rules below |
| 10 | Existing-record safety | No data touched | The harness blocks any write the test did not expect; a redesign branch contains no SQL and no migration |

## Contrast rules (calculated for the working palette)
| Text on background | Ratio | Rule |
|---|---:|---|
| Forest `#0B392F` on ivory / white / sage | 11.9 / 12.8 / 11.2 | Body text, fine |
| White on forest | 12.8 | Sidebar text, fine |
| Gold `#F29A13` on forest | 5.7 | Fine for text and icons on dark |
| Forest on gold | 5.7 | **Use forest text on gold buttons** |
| Gold on ivory / white / sage | 2.1 / 2.2 / 2.0 | **Fails.** Gold may be an accent line, icon or border on light surfaces, never body text |
| White on gold | 2.2 | **Fails.** No white text on gold buttons |

## Test data
All fixtures are synthetic and labelled as test data. Nothing is read from the live database, and no fictional figure is ever put in the product itself.

## Gate for each implementation step
Layers 0 to 3 and 5 to 7 must be identical to baseline, layer 8 reviewed, layer 9 clean. Then a short report with screenshots to you before the next step starts.

## Not covered (needs you or PSK)
Real-device checks on the Eldoret and Kisumu staff laptops, and a read-only walk-through by the Finance Manager before Finance is released.
