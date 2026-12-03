# The 64 TypeScript errors, classified by severity and functional impact

Source: `npx tsc --noEmit` on `main` plus the redesign foundation (64 before and after; full list in `baseline/a/tsc-64-errors.txt`).
Severity: **Critical** = a screen fails at run time (proved in the browser). **High** = wrong behaviour or a security-relevant gap. **Medium** = latent defect, no visible failure today. **Low** = type-only or unused code.

| Sev | # | Where | What it means | Impact | Evidence |
|---|---|---|---|---|---|
| Critical | 8 | `Drivers.tsx` 264-281 | Edit-driver state and handlers (`editingD`, `editDForm`, `startEditDriver`, `saveEditDriver`…) are used but never declared | Clicking any driver row opens the detail panel, which throws `ReferenceError: editingD is not defined`; the app's error boundary replaces the screen. Drivers cannot be viewed or edited | reproduced, `baseline/a/drivers-after-edit.png`, `a-investigate.json` |
| Critical | 13 | `VehicleOwners.tsx` 43-52, 222-237 | Same pattern (`editingO`, `editOForm`, `setEditOForm`…) | Clicking any owner row throws `editingO is not defined` and the screen fails | reproduced, `vehicle-owners-after-edit.png` |
| High | 1 | `LoginPage.tsx` 64 | `active` is checked but not selected from `profiles` | The deactivation check at the login step never fires. `App.tsx` does select `active` and signs the user out right after, so the gap is brief; the hardening migration also makes an inactive profile see nothing | code, 02-hardening test "inactive user reads nothing" |
| High | 2 | `App.tsx` 409-410 | `userRole` passed to `VehicleOwners`, which does not accept it | Today harmless (the payouts tab there is a "coming soon" placeholder). If real payout data is ever put there, it would have no role check | code |
| Medium | 2 | `Documents.tsx` 460, 473 | Comparison to `'receipt'` inside a branch where the type can never be a receipt | "Received From" label branch is dead for that block; wording only | code; printed baselines unchanged |
| Medium | 1 | `Documents.tsx` 176 | Argument type mismatch on document creation | Payload shape not checked; possible silent field drop | code |
| Medium | 5 | `Bookings.tsx` 143-158, 469-475 | `daily_charge` / `hire_deposit` not in the form's declared type | Works because values are added when typed; if untouched, amount saves as null and deposit as 0 | code |
| Medium | 1 | `Clients.tsx` 108 | Duplicate county key in the lookup object | The later list silently replaces the earlier one (some town options lost) | code |
| Medium | 1 | `SuperAdmin.tsx` 268 | `defaultPin` does not exist; screen would print "undefined (default)" and reads `fin_pin_*` from localStorage | Legacy of the removed client-side PIN; nothing writes that key any more. Remove in a follow-up | code |
| Low | 1 | `RegistryBoard.tsx` 104 | `road_licence_expiry` not on the `Vehicle` type | None | code |
| Low | 2 | `lib/supabase.ts` 4-5 | `import.meta.env` typing (no `vite/client` types) | None; build works | build |
| Low | 27 | unused variables/imports (`TS6133`) in App, Analytics, AuditLog, Clients, Documents, FinancePINLock, HandoverChecklists, RentalAgreements, Reminders, SuperAdmin | Dead code | None | tsc |

Totals: Critical 21, High 3, Medium 10, Low 30 (1 + 2 + 27) = 64. The three unused `App.tsx` items, `loadErr` and `clearFinancePin` are among the 27.

Recommendation: fix the 21 Critical errors first, on their own branch with a before/after browser test (the code shape suggests an edit feature that was deleted or lost in a merge). Fixing them changes behaviour (screens start working), so they are not in this branch and need your go-ahead. "No new TypeScript errors" is the release gate; the baseline stays 64 until then.
