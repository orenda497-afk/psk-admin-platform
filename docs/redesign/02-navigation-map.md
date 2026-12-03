# 02 Navigation mapping

Source: `src/data/navigation.ts` (sidebar) and `src/App.tsx` (56 routes inside the layout). The redesign must keep every route below reachable, with the same gating.

## Sidebar structure (kept as is)

| Category | Sub-item | Route | Gate |
|---|---|---|---|
| Home | Home | `/` | all |
| Operations | Registry board | `/registry` | all |
| Operations | Bookings | `/bookings` | all (badge 0, to be wired) |
| Operations | Rental agreements | `/agreements` | all |
| Operations | Handover checklists | `/handover` | all |
| Operations | Documents | `/documents` | all |
| Operations | Reminders | `/reminders` | all (badge 0, to be wired) |
| Operations | Add Expense | `/add-expense` | all |
| Clients | Individual | `/clients/individual` | all |
| Clients | Corporate | `/clients/corporate` | all |
| Clients | Agencies | `/clients/agency` | all |
| Clients | Government | `/clients/government` | all |
| PSK Fleet | Vehicles | `/fleet/vehicles` | all |
| PSK Fleet | Maintenance | `/fleet/maintenance` | all |
| PSK Fleet | Fuel log | `/fleet/fuel` | all |
| PSK Fleet | Compliance calendar | `/fleet/compliance` | all |
| Partners | Drivers & Staff | `/partners/drivers` | all |
| Partners | Vehicle Owners | `/partners/owners` | all |
| Partners | Owner Payouts | `/partners/payouts` | all |
| Partners | Owner Portal | `/partners/portal` | all |
| Finance (PIN) | Dashboard | `/finance` | owner, finance + PIN |
| Finance (PIN) | Documents | `/finance/documents` | route not role-gated |
| Finance (PIN) | M-Pesa recon | `/finance/mpesa` | owner, finance + PIN |
| Finance (PIN) | Expenses | `/finance/expenses` | owner, finance + PIN |
| Finance (PIN) | P&L by vehicle | `/finance/pl` | owner, finance + PIN |
| Finance (PIN) | Owner payouts | `/finance/payouts` | owner, finance + PIN (owner-only flag not enforced in sidebar) |
| Finance (PIN) | Receivables | `/finance/receivables` | owner, finance + PIN |
| Finance (PIN) | Reports | `/finance/reports` | owner, finance + PIN |
| Intelligence | Analytics | `/analytics` | all |
| Intelligence | Audit log | `/audit` | all |
| Intelligence | Settings | `/settings` | all |

The Finance category is hidden from `manager`, `intern`, `social_media`; their direct URLs render `FinanceBlocked`.

## All routes in `App.tsx`

| Route | Renders |
|---|---|
| `/` | <Home /> |
| `/registry` | <RegistryBoard /> |
| `/operations/registry` | <RegistryBoard /> |
| `/bookings` | <Bookings /> |
| `/operations/bookings` | <Bookings /> |
| `/documents` | <Documents /> |
| `/operations/documents` | <Documents /> |
| `/quotations` | <Documents defaultTab="quotation" /> |
| `/operations/quotations` | <Documents defaultTab="quotation" /> |
| `/invoices` | <Documents defaultTab="invoice" /> |
| `/receipts` | <Documents defaultTab="receipt" /> |
| `/credit-notes` | <Documents defaultTab="credit_note" /> |
| `/debit-notes` | <Documents defaultTab="debit_note" /> |
| `/agreements` | <RentalAgreements /> |
| `/operations/agreements` | <RentalAgreements /> |
| `/operations/handover` | <HandoverChecklists /> |
| `/handover` | <HandoverChecklists /> |
| `/operations/reminders` | <Reminders /> |
| `/reminders` | <Reminders /> |
| `/add-expense` | <AddExpense currentBranch={currentBranch} staffName={user?.name||'' |
| `/clients` | <Clients /> |
| `/clients/individual` | <Clients defaultTab="individual" /> |
| `/clients/corporate` | <Clients defaultTab="corporate" /> |
| `/clients/agency` | <Clients defaultTab="agency" /> |
| `/clients/government` | <Clients defaultTab="government" /> |
| `/drivers` | <Drivers /> |
| `/partners/drivers` | <Drivers /> |
| `/fleet/vehicles` | <PSKFleet /> |
| `/fleet/maintenance` | <PSKFleet defaultTab="maintenance" /> |
| `/maintenance` | <PSKFleet defaultTab="maintenance" /> |
| `/fleet/fuel` | <PSKFleet defaultTab="fuel" /> |
| `/fuel` | <PSKFleet defaultTab="fuel" /> |
| `/fleet/compliance` | <PSKFleet defaultTab="compliance" /> |
| `/compliance` | <PSKFleet defaultTab="compliance" /> |
| `/partners` | <Partners /> |
| `/partners/owners` | <VehicleOwners /> |
| `/owners` | <VehicleOwners /> |
| `/partners/payouts` | <VehicleOwners defaultTab="payouts" userRole={user?.role||'manager' |
| `/owner-payouts` | <VehicleOwners defaultTab="payouts" userRole={user?.role||'manager' |
| `/partners/portal` | <VehicleOwners defaultTab="portal" /> |
| `/owner-portal` | <VehicleOwners defaultTab="portal" /> |
| `/finance` | Finance dashboard (FinanceBlocked for manager/intern/social_media) |
| `/finance/documents` | <Documents /> |
| `/finance/mpesa` | Finance tab mpesa (FinanceBlocked for manager/intern/social_media) |
| `/finance/expenses` | Finance tab expenses (FinanceBlocked for manager/intern/social_media) |
| `/finance/pl` | Finance tab pl (FinanceBlocked for manager/intern/social_media) |
| `/finance/payouts` | Finance tab payouts (FinanceBlocked for manager/intern/social_media) |
| `/finance/receivables` | Finance tab receivables (FinanceBlocked for manager/intern/social_media) |
| `/finance/reports` | Finance tab reports (FinanceBlocked for manager/intern/social_media) |
| `/analytics` | <Analytics /> |
| `/intelligence/analytics` | <Analytics /> |
| `/audit` | <AuditLog /> |
| `/intelligence/audit` | <AuditLog /> |
| `/settings` | <Settings /> |
| `/intelligence/settings` | <Settings /> |
| `*` | <Navigate to="/" replace /> |
| `/help` | `UserManual` (outside Layout, before auth) |
| `/kevin-admin` | `SuperAdmin` (outside Layout; restricted) |
| `*` | redirect to `/` |

## Reference-image mapping (to complete when the HTML master arrives)
The approved reference image and the HTML master are **not yet in the repository or uploads**. This table maps each existing area to the design-system slot it will occupy. Anything in the master that has no existing module will be listed as "proposed", never silently built.

| Existing element | Redesign slot | Rule |
|---|---|---|
| Sidebar (6 categories, branch selector, profile) | Deep-forest sidebar, gold active marker | Same items, order, routes, gating |
| TopBar (title, subtitle, branch pill, date) | Ivory header | Titles still come from the route map |
| Home banner | Panoramic safari welcome banner | Greeting + live counts only; no invented numbers |
| Home category cards and today strip | Sage cards, white surfaces | Same links and live queries |
| Page content | Ivory canvas, white cards, sage panels, gold accents | Presentation only |
| Items in the master with no existing module | Listed as "proposed, needs approval" | Not built until approved |
