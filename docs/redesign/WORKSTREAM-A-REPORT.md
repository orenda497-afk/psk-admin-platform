# Workstream A: complete the baseline: results

| # | Item | Result | Where |
|---|---|---|---|
| 1 | Rental agreement and handover print-preview baselines | 3 documents locked (hash, image, page count); 0 differences across two runs. Handover "Print / PDF" prints a blank page (pre-existing) | `14-print-baselines-agreement-handover.md` |
| 2 | Financial write payloads (expenses, bookings, M-Pesa, payouts, invoices, receipts) | 9 scenarios captured, 0 differences across runs, compare tool in CI. 8 findings incl. random receipt numbers that can silently drop a receipt and a third receipt path with no duplicate check. **Bookings**: creation writes are recorded in `17-booking-status-transitions.md` (booking + vehicle status) | `12-financial-write-baseline.md` |
| 3 | Login, recovery, first-login change, session expiry, role enforcement | 15 of 16 checks pass on `main`; the failing one is a real defect (forced password change never shows, and can be skipped). Same suite on the security branch shows payouts and Super Admin properly gated | `13-auth-session-tests.md` |
| 4 | 12 automatic writes from Reminders | Explained: one batched insert (11 rows) per visit per role; duplicate-amplification reproduced | `16-reminders-auto-writes.md` |
| 5 | Drivers and Vehicle Owners crashes | Reproduced: clicking any row throws (`editingD` / `editingO` not defined); screen replaced by the error boundary | `11-typescript-errors-classified.md`, `baseline/a/*-after-edit.png` |
| 6 | 64 TypeScript errors classified | 21 critical, 3 high, 10 medium, 30 low | `11-typescript-errors-classified.md` |
| 7 | Large datasets, image-heavy, six widths | No mobile layout (sidebar never collapses); M-Pesa screen produces 1,049,396 DOM nodes at 3,000 rows; Analytics downloads 27 MB; no list is paged | `15-responsive-scale-image-results.md` |
| 8 | CI on the development branch | `.github/workflows/ci.yml`: TypeScript gate (64), flag-off and flag-on builds, bundle secret scan, regression compare, financial payload compare, print compare, auth checks, database policy tests when present. Syntax checked; **first run on GitHub pending** | `.github/workflows/ci.yml`, `ci/tsc-baseline.txt` |

See `BLOCKER-REGISTER.md` for what is needed from you.
