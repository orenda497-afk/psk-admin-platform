# 08 Permissions and financial workflows (measured baseline, main @ b2fb5f7)

Measured by the harness with synthetic data: 6 roles × 56 routes = 336 page loads, with the database giving no help (so this is exactly what the **front end** enforces). "open" means the screen rendered; "blocked" means the app's own Finance Access Restricted screen. The database is covered separately in `06-security-findings.md`.

## 1. Route access by role (front end only)

| Route | owner | finance | ops | manager | intern | social_media |
|---|---|---|---|---|---|---|
| `/` | open | open | open | open | open | open |
| `/add-expense` | open | open | open | open | open | open |
| `/agreements` | open | open | open | open | open | open |
| `/analytics` | open | open | open | open | open | open |
| `/audit` | open | open | open | open | open | open |
| `/bookings` | open | open | open | open | open | open |
| `/clients` | open | open | open | open | open | open |
| `/clients/agency` | open | open | open | open | open | open |
| `/clients/corporate` | open | open | open | open | open | open |
| `/clients/government` | open | open | open | open | open | open |
| `/clients/individual` | open | open | open | open | open | open |
| `/compliance` | open | open | open | open | open | open |
| `/credit-notes` | open | open | open | open | open | open |
| `/debit-notes` | open | open | open | open | open | open |
| `/documents` | open | open | open | open | open | open |
| `/drivers` | open | open | open | open | open | open |
| `/finance` | open | open | open | blocked | blocked | blocked |
| `/finance/documents` | open | open | open | open | open | open |
| `/finance/expenses` | open | open | open | blocked | blocked | blocked |
| `/finance/mpesa` | open | open | open | blocked | blocked | blocked |
| `/finance/payouts` | open | open | open | blocked | blocked | blocked |
| `/finance/pl` | open | open | open | blocked | blocked | blocked |
| `/finance/receivables` | open | open | open | blocked | blocked | blocked |
| `/finance/reports` | open | open | open | blocked | blocked | blocked |
| `/fleet/compliance` | open | open | open | open | open | open |
| `/fleet/fuel` | open | open | open | open | open | open |
| `/fleet/maintenance` | open | open | open | open | open | open |
| `/fleet/vehicles` | open | open | open | open | open | open |
| `/fuel` | open | open | open | open | open | open |
| `/handover` | open | open | open | open | open | open |
| `/help` | BLANK (error) | BLANK (error) | BLANK (error) | BLANK (error) | BLANK (error) | BLANK (error) |
| `/intelligence/analytics` | open | open | open | open | open | open |
| `/intelligence/audit` | open | open | open | open | open | open |
| `/intelligence/settings` | open | open | open | open | open | open |
| `/invoices` | open | open | open | open | open | open |
| `/maintenance` | open | open | open | open | open | open |
| `/operations/agreements` | open | open | open | open | open | open |
| `/operations/bookings` | open | open | open | open | open | open |
| `/operations/documents` | open | open | open | open | open | open |
| `/operations/handover` | open | open | open | open | open | open |
| `/operations/quotations` | open | open | open | open | open | open |
| `/operations/registry` | open | open | open | open | open | open |
| `/operations/reminders` | open | open | open | open | open | open |
| `/owner-payouts` | open | open | open | open | open | open |
| `/owner-portal` | open | open | open | open | open | open |
| `/owners` | open | open | open | open | open | open |
| `/partners` | open | open | open | open | open | open |
| `/partners/drivers` | open | open | open | open | open | open |
| `/partners/owners` | open | open | open | open | open | open |
| `/partners/payouts` | open | open | open | open | open | open |
| `/partners/portal` | open | open | open | open | open | open |
| `/quotations` | open | open | open | open | open | open |
| `/receipts` | open | open | open | open | open | open |
| `/registry` | open | open | open | open | open | open |
| `/reminders` | open | open | open | open | open | open |
| `/settings` | open | open | open | open | open | open |

## 2. What differs between roles

- `manager`, `intern`, `social_media`: every `/finance*` route except `/finance/documents` shows the restricted screen. The Finance menu is hidden in the sidebar.
- `owner`, `finance` and **`ops`**: every Finance screen opens. `ops` (Evans, Brenda) is not in the front-end block list. See finding SF-3.
- `/owner-payouts` and `/partners/payouts` open for all roles. `/finance/payouts` opens for owner, finance and ops, and shows payout rows (SF-1).
- No role is ever asked for a Finance PIN (0 PIN prompts in 336 loads): the PIN screen was removed on 12 Aug 2026 (`401697a`).
- There is no per-role difference outside Finance: all roles see the same operational screens.

## 3. Financial workflows (every place the app writes money-related data)

Taken from the code on `main`. None of these may change in the redesign; Layer 4 of the test plan will assert identical request payloads before and after.

| Workflow | Where | Writes | Notes (observed, not changed) |
|---|---|---|---|
| Add expense (any staff) | `AddExpense.tsx` | insert `expenses` | Compulsory "Your Name"; branch from profile |
| Add expense (finance) | `Finance.tsx` expenses tab | insert `expenses` | |
| Record M-Pesa payment manually | `Finance.tsx` | insert `mpesa_transactions`; update `psk_documents` (status paid, amount_paid, balance 0); insert receipt `psk_documents`; update `mpesa_transactions.receipt_sent` | Balance is set to 0 and status to paid whatever the amount received (partial payments are not modelled) |
| Match an M-Pesa transaction to an invoice | `Finance.tsx` `matchTxn` | update `mpesa_transactions` (matched, invoice_ref); update invoice (paid, balance 0); insert receipt | Same observation |
| Mark invoice paid | `Finance.tsx` receivables | update `psk_documents` (paid, amount_paid = total, balance 0) | |
| Calculate owner payout | `Finance.tsx` payouts tab | insert `owner_payouts` | 70/30 split calculated in the browser |
| Mark payout paid | `Finance.tsx` | update `owner_payouts` (paid, paid_date) | See SF-1 |
| Create document (invoice, quotation, receipt, credit/debit note) | `Documents.tsx` | insert `psk_documents` | Auto-receipt on payment (`Documents.tsx` ~line 197) |
| Change document status / delete | `Documents.tsx` | update / delete `psk_documents` | |
| Create booking, change status | `Bookings.tsx` | insert/update `bookings`; update `vehicles` status | Amount and amount_paid stored on the booking |
| Vehicle owner records | `VehicleOwners.tsx` | insert/update/delete `vehicle_owners` | Includes M-Pesa/bank details |
| Rental agreement | `RentalAgreements.tsx` | insert/update `rental_agreements` | Deposit and totals are text fields in the agreement |
| Auto-generated reminders | `Reminders.tsx` | insert `reminders` on page load | Happens for any role that opens the page (12 writes seen in the baseline: 2 routes × 6 roles) |
| Sign-in/out audit | `App.tsx`, `LoginPage.tsx` | rpc `log_action` | Append-only log |
| Finance PIN set/verify | `App.tsx` `FinancePIN`, `ProfilePanel.tsx` | rpc `set_finance_pin`, `verify_finance_pin` | `FinancePIN` component is defined but not used by any route |

The M-Pesa edge function (`supabase/functions/mpesa-callback`) exists in the repository; whether it is deployed is not visible from the code.

## 4. Not covered yet
- Form-level workflows (payload capture for each of the writes above) are Layer 4 and start in Step 1 because they need scripted form entry on each screen.
- Rental agreement and handover checklist print previews (only the five Documents templates are baselined).
- Login, forgot-password, first-login password change and `/kevin-admin` (needs the master key; not exercised).
