# PSK Operations: Proposed Permission Matrix (FOR MANAGEMENT APPROVAL)

Status: **PROPOSED, not approved, not applied anywhere.** It is enforced in the database by `supabase/hardening/02-hardening.sql`
(row-level security), and mirrored in the screens (hidden menus are a convenience only, never the control).
Where today's behaviour differs from this proposal, it is listed under "What changes for staff".

## Roles and branches
Roles in use: `owner`, `finance`, `manager`, `ops`, `intern`, `social_media`. Branches: `eldoret`, `kisumu`.

## Matrix (R read, C create, U update, D delete, - none)
| Data domain | owner | finance | manager | ops | intern | social_media |
|---|---|---|---|---|---|---|
| Bookings, clients, drivers, vehicles, owners, reminders, agreements, documents, maintenance, fuel (own branch) | RCUD | RCUD | RCU | RCU | R | RCU (D6) |
| Same data, other branch | RCUD | RCUD | - | - | - | - |
| Expenses: submit (Add Expense screen), own branch | C | C | C | C | - | C |
| Expenses: read, edit, delete | RUD | RUD | - | - | - | - |
| M-Pesa transactions and reconciliation | RCUD | RCUD | - | - | - | - |
| Owner payouts | RCUD | - | - | - | - | - |
| Finance screens (P&L, receivables, reports) | yes | yes | no | no (D3) | no | no |
| Audit log (read) | R | R | R | - | - | - |
| Audit log (write) | only through `log_action()` by the system; nobody can insert, edit or delete directly | | | | | |
| Staff accounts (profiles): see all, change role/branch/active | yes | own only | own only | own only | own only | own only |
| Own profile: change title, backup email, clear "must change password" | yes | yes | yes | yes | yes | yes |
| Own profile: change PIN fields, role, branch, name, email | owner only | via `set_finance_pin()` only | no | no | no | no |
| Super Admin screen (`/kevin-admin`) | yes (signed in, active owner) | no | no | no | no | no |

Branch scope (D1): `owner` and `finance` see both branches; everyone else sees their own branch only. Rows with no branch are visible to all staff.
Inactive or missing profiles see nothing. The anonymous browser key sees nothing and cannot call any function.

## Decisions needed (security / business rules, per Director's escalation rule)
| ID | Decision | Proposed default | Effect if rejected |
|---|---|---|---|
| D1 | Branch isolation: non-finance staff limited to own branch | as matrix | Manager/ops continue to see both branches |
| D2 | Staff may submit expenses but not read them back | as matrix (keeps today's Add Expense working) | Block staff submission entirely |
| D3 | Ops has no Finance access (matches the original 001 intent "Ken and Miriam, nobody else") | no | Ops would need finance read/write on named tables |
| D4 | Platform-admin access for the technology partner (NEXORA8) | none in this migration; any such access must be a named, individually audited account, never a shared secret | n/a |
| D5 | Intern is read-only everywhere | as matrix | |
| D6 | social_media currently counts as a writer in `can_write()` | keep (no behaviour change) | Reduce to read-only |
| D7 | Delete restricted to owner/finance | as today | |

## What changes for staff once applied
- Ops, manager, intern, social_media can no longer read expenses, M-Pesa or payouts through the browser key (they could today, because legacy "Allow all"/"open" policies exist in the repository's schema file; production state is unverified until the read-only diagnostics are run).
- Kisumu and Eldoret non-finance staff stop seeing each other's records.
- Finance (Miriam) loses access to owner payouts (owner only, as the migration originally intended).
- Users can no longer alter their own PIN-lockout or password-reset flags directly.
