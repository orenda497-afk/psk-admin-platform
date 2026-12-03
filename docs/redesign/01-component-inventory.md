# 01 Component inventory (main @ b2fb5f7)

Generated from the code on `main`, not estimated. `style=` is the count of inline `style={{` blocks (the redesign surface). `hex` is hard-coded colours. `DB` is direct Supabase calls (data bindings that must not change). Role = file reads the user role.

| File | Lines | style= | hex | DB | Role | What it does | Group |
|---|---:|---:|---:|---:|:-:|---|---|
| `src/App.tsx` | 444 | 27 | 4 | 3 | yes | Auth gate, splash, Finance PIN gate, role checks, all routes | Shell / security |
| `src/components/CategoryOverview.tsx` | 79 | 1 | 0 | 0 |  | UNUSED (no importer) | Dead code |
| `src/components/DocumentEditor.tsx` | 212 | 20 | 0 | 0 |  | Crop/rotate/save for uploaded photos | Shared |
| `src/components/ErrorBoundary.tsx` | 40 | 8 | 0 | 0 |  | Top-level crash guard | Shared |
| `src/components/FinancePINLock.tsx` | 251 | 7 | 2 | 1 |  | Finance PIN entry (bcrypt check in Postgres) | Security |
| `src/components/Layout.tsx` | 60 | 5 | 1 | 0 | yes | Sidebar + TopBar + content frame; locks branch by staff email | Shell |
| `src/components/ProfilePanel.tsx` | 444 | 55 | 6 | 4 | yes | Profile and password panel | Shell |
| `src/components/PskLogoOrbit.tsx` | 34 | 0 | 0 | 0 |  | Animated logo | Shared |
| `src/components/SafariCarSVG.tsx` | 56 | 0 | 7 | 0 |  | Decorative SVG car | Shared |
| `src/components/Sidebar.tsx` | 354 | 35 | 8 | 0 | yes | Collapsible 6-category nav, branch selector, profile popover | Shell |
| `src/components/TopBar.tsx` | 115 | 10 | 6 | 0 |  | Page title/subtitle by route, branch pill, date | Shell |
| `src/pages/AddExpense.tsx` | 154 | 20 | 0 | 1 |  | Standalone expense entry (all staff) | Operations / finance data |
| `src/pages/Analytics.tsx` | 299 | 61 | 0 | 7 |  | Recharts analytics | Intelligence |
| `src/pages/AuditLog.tsx` | 192 | 42 | 0 | 8 |  | Audit log viewer | Intelligence |
| `src/pages/Bookings.tsx` | 492 | 97 | 0 | 8 |  | Bookings, status sync, agreement hand-off | Operations |
| `src/pages/CategoryPages.tsx` | 123 | 0 | 0 | 0 |  | UNUSED; contains hard-coded badges 8/3/9 | Dead code |
| `src/pages/Clients.tsx` | 603 | 119 | 12 | 5 |  | 4 client types, ID photo, agreements | Clients |
| `src/pages/Documents.tsx` | 868 | 181 | 33 | 6 |  | Invoice, quotation, receipt, credit/debit notes | Finance docs (printed doc) |
| `src/pages/Drivers.tsx` | 405 | 116 | 12 | 4 |  | Drivers, doc-expiry dots | Partners |
| `src/pages/Finance.tsx` | 777 | 255 | 0 | 18 | yes | Dashboard, M-Pesa recon, expenses, P&L, payouts, receivables, reports | Finance (PIN, money) |
| `src/pages/HandoverChecklists.tsx` | 623 | 179 | 37 | 6 |  | Handover checklist, camera, print/WhatsApp | Operations (printed doc) |
| `src/pages/Home.tsx` | 249 | 27 | 17 | 5 |  | Welcome banner, category cards, today strip; live stats | Home |
| `src/pages/Investors.tsx` | 626 | 0 | 22 | 0 |  | UNUSED | Dead code |
| `src/pages/LoginPage.tsx` | 280 | 45 | 1 | 4 | yes | Login, first-login password change, forgot password | Auth |
| `src/pages/PSKFleet.tsx` | 828 | 241 | 0 | 9 |  | Vehicles, maintenance, fuel, compliance | Fleet |
| `src/pages/Partners.tsx` | 33 | 9 | 0 | 0 |  | Partners hub | Partners |
| `src/pages/Quotations.tsx` | 555 | 0 | 20 | 0 |  | UNUSED (superseded by Documents) | Dead code |
| `src/pages/RegistryBoard.tsx` | 387 | 94 | 0 | 3 |  | Live fleet board | Operations |
| `src/pages/Reminders.tsx` | 457 | 78 | 0 | 8 |  | Auto + manual reminders | Operations |
| `src/pages/RentalAgreements.tsx` | 781 | 159 | 21 | 8 |  | Rental agreement form/print | Operations (printed doc) |
| `src/pages/Settings.tsx` | 189 | 48 | 0 | 0 |  | Settings | Intelligence |
| `src/pages/SuperAdmin.tsx` | 304 | 81 | 2 | 4 | yes | /kevin-admin panel (touch last; main fixes pending) | Restricted |
| `src/pages/UserManual.tsx` | 772 | 195 | 0 | 0 | yes | /help manual | Help |
| `src/pages/VehicleOwners.tsx` | 386 | 130 | 14 | 5 |  | Owners, 70/30 split, payouts, portal tab | Partners / money |

Totals: 34 files, 12,472 lines, **2,345 inline style blocks**, 117 direct database calls.

## Findings that shape the redesign
1. **Global CSS overrides.** `src/index.css` (205 lines) holds 67 `!important` declarations (37 inline-colour selectors) keyed on inline colour strings (for example any element whose style contains `rgba(255,255,255,0.40)` is forced to another colour; any `rgba(10,22,34...)` card background is replaced by `--card-bg`). Inputs, selects, tables and scrollbars are also styled globally. A new palette cannot simply be dropped in: the old overrides would fight it.
2. **Styling is almost entirely inline**, so there is no single place to change a colour. Most inline styles: Finance 255, PSKFleet 241, UserManual 195, Documents 181, HandoverChecklists 179, RentalAgreements 159, VehicleOwners 130.
3. **Unused files:** `Quotations.tsx`, `Investors.tsx`, `CategoryPages.tsx`, `CategoryOverview.tsx` have no importer. `CategoryPages.tsx` contains fictional badge numbers (8, 3, 9). They are not shipped, so they are out of scope; do not restyle them and do not delete them without approval.
4. **Existing placeholder numbers (decision 6).** (a) The `Home.tsx` welcome banner shows three tiles (Available, Out on hire, In service) with a hard-coded `value: 0`, while the real counts exist in `stats` just below. (b) `navigation.ts` sidebar badges for Bookings and Reminders are hard-coded `0` and never wired to data. The redesign must bind both to the existing live queries and never show invented figures. This is today's behaviour, recorded here, not yet changed.
5. **Printed documents** (`Documents`, `RentalAgreements`, `HandoverChecklists`, and the stamp/logo assets) use their own approved cream/teal templates. `index.css` already excludes `.psk-document` from table rules. They are out of scope for restyling and are protected by pixel tests (see 03).
6. **Roles:** `owner`, `finance`, `manager`, `intern`, `social_media` (fallback `manager`). Finance is blocked for `manager`, `intern`, `social_media`.
7. **Observation, not changed:** `roleRestricted:'owner'` on Finance > Owner payouts is declared in `navigation.ts` but Sidebar does not enforce it; the route is protected by the Finance role gate and PIN only. Any change is a permissions change and needs your decision.
8. **Observation, not changed:** the Sidebar branch selector keeps its own local state. The real branch comes from the user's profile via `App` and `Layout` (`getStaffBranch`). The redesign keeps both behaviours exactly.
