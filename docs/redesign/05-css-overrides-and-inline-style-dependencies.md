# 05 CSS overrides and inline-style dependencies (main @ b2fb5f7)

Everything here is measured from `src/index.css`, `tailwind.config.ts` and the `.tsx` files on `main`.

## 1. Why this matters
The app styles pages with inline `style={{…}}` objects written for a dark navy theme. `index.css` then **re-writes those colours at runtime** by matching the inline text (`[style*="rgba(255,255,255,0.40)"]`). Changing the palette in a page without understanding these rules gives unpredictable results, and a light (ivory) theme would be fighting them. The redesign (flag `VITE_OPS2`) must switch these rules off when the flag is on.

## 2. Inline-colour override rules: 37 selectors, 1774 matching inline occurrences

| Inline text matched | What the rule forces | Occurrences in code | Main places |
|---|---|---:|---|
| `rgba(255,255,255,0.15)` | `color: rgba(255,255,255,0.55) !important;` | 8 | HandoverChecklists.tsx 3, Documents.tsx 1, Reminders.tsx 1, Bookings.tsx 1 |
| `rgba(255,255,255,0.20)` | `color: rgba(255,255,255,0.60) !important;` | 6 | UserManual.tsx 2, HandoverChecklists.tsx 2, App.tsx 1, SuperAdmin.tsx 1 |
| `rgba(255,255,255,0.25)` | `color: rgba(255,255,255,0.65) !important;` | 22 | Analytics.tsx 6, Finance.tsx 3, Clients.tsx 2, AuditLog.tsx 2 |
| `rgba(255,255,255,0.28)` | `color: rgba(255,255,255,0.68) !important;` | 28 | Finance.tsx 5, PSKFleet.tsx 4, Reminders.tsx 3, ProfilePanel.tsx 2 |
| `rgba(255,255,255,0.30)` | `color: rgba(255,255,255,0.70) !important;` | 39 | PSKFleet.tsx 6, ProfilePanel.tsx 3, Analytics.tsx 3, Documents.tsx 3 |
| `rgba(255,255,255,0.32)` | `color: rgba(255,255,255,0.72) !important;` | 16 | Analytics.tsx 2, Clients.tsx 1, RentalAgreements.tsx 1, Documents.tsx 1 |
| `rgba(255,255,255,0.35)` | `color: rgba(255,255,255,0.78) !important;` | 68 | PSKFleet.tsx 9, HandoverChecklists.tsx 7, Clients.tsx 6, Finance.tsx 6 |
| `rgba(255,255,255,0.38)` | `color: rgba(255,255,255,0.80) !important;` | 27 | LoginPage.tsx 4, HandoverChecklists.tsx 4, Clients.tsx 3, PSKFleet.tsx 3 |
| `rgba(255,255,255,0.40)` | `color: rgba(255,255,255,0.82) !important;` | 58 | PSKFleet.tsx 10, ProfilePanel.tsx 5, VehicleOwners.tsx 5, Drivers.tsx 5 |
| `rgba(255,255,255,0.42)` | `color: rgba(255,255,255,0.84) !important;` | 1 | AddExpense.tsx 1 |
| `rgba(255,255,255,0.45)` | `color: rgba(255,255,255,0.85) !important;` | 61 | UserManual.tsx 22, Finance.tsx 6, Clients.tsx 4, Documents.tsx 4 |
| `rgba(255,255,255,0.50)` | `color: rgba(255,255,255,0.88) !important;` | 42 | UserManual.tsx 10, PSKFleet.tsx 9, Finance.tsx 5, HandoverChecklists.tsx 4 |
| `rgba(255,255,255,0.55)` | `color: rgba(255,255,255,0.90) !important;` | 63 | PSKFleet.tsx 9, Finance.tsx 8, Bookings.tsx 6, RentalAgreements.tsx 4 |
| `rgba(255,255,255,0.58)` | `color: rgba(255,255,255,0.92) !important;` | 1 | Sidebar.tsx 1 |
| `rgba(10,22,34` | `background: var(--card-bg) !important; border-color: var(--card-border) !important;` | 26 | VehicleOwners.tsx 3, Home.tsx 2, LoginPage.tsx 2, App.tsx 1 |
| `rgba(8,18,30` | `background: var(--card-bg) !important; border-color: var(--card-border) !important;` | 24 | Finance.tsx 3, PSKFleet.tsx 3, Clients.tsx 2, RentalAgreements.tsx 2 |
| `rgba(5,15,24` | `background: var(--card-bg) !important; border-color: var(--card-border) !important;` | 1 | FinancePINLock.tsx 1 |
| `rgba(255,255,255,0.032)` | `background: rgba(255,255,255,0.07) !important;` | 0 | - |
| `rgba(255,255,255,0.04)` | `background: rgba(255,255,255,0.07) !important;` | 28 | UserManual.tsx 7, PSKFleet.tsx 4, Documents.tsx 3, Sidebar.tsx 2 |
| `rgba(255,255,255,0.05)` | `background: rgba(255,255,255,0.07) !important;` | 46 | Finance.tsx 8, PSKFleet.tsx 6, HandoverChecklists.tsx 4, Documents.tsx 3 |
| `rgba(255,255,255,0.06)` | `background: rgba(255,255,255,0.09) !important;` | 166 | Documents.tsx 15, PSKFleet.tsx 15, Clients.tsx 14, Finance.tsx 14 |
| `font-size: 9px` | `font-size: 11px !important;` | 0 | - |
| `fontSize:'9px'` | `font-size: 11px !important;` | 32 | Documents.tsx 5, Reminders.tsx 5, HandoverChecklists.tsx 5, Clients.tsx 3 |
| `font-size: 10px` | `font-size: 12px !important;` | 0 | - |
| `fontSize:'10px'` | `font-size: 12px !important;` | 158 | Finance.tsx 24, PSKFleet.tsx 23, HandoverChecklists.tsx 17, RentalAgreements.tsx 10 |
| `font-size: 11px` | `font-size: 13px !important;` | 0 | - |
| `fontSize:'11px'` | `font-size: 13px !important;` | 264 | PSKFleet.tsx 34, Finance.tsx 28, HandoverChecklists.tsx 24, VehicleOwners.tsx 22 |
| `font-size: 11.5px` | `font-size: 14px !important;` | 0 | - |
| `font-size: 12px` | `font-size: 14px !important;` | 0 | - |
| `fontSize:'12px'` | `font-size: 14px !important;` | 375 | Finance.tsx 47, PSKFleet.tsx 36, Documents.tsx 31, VehicleOwners.tsx 27 |
| `font-size: 13px` | `font-size: 15px !important;` | 0 | - |
| `fontSize:'13px'` | `font-size: 15px !important;` | 140 | UserManual.tsx 29, Finance.tsx 25, Documents.tsx 11, PSKFleet.tsx 10 |
| `font-size: 14px` | `font-size: 16px !important;` | 0 | - |
| `fontSize:'14px'` | `font-size: 16px !important;` | 44 | UserManual.tsx 25, Documents.tsx 4, Settings.tsx 3, HandoverChecklists.tsx 2 |
| `fontSize:'28px'` | `font-weight: 800 !important; color: #F1F5F9 !important;` | 7 | VehicleOwners.tsx 2, Drivers.tsx 2, Documents.tsx 1, UserManual.tsx 1 |
| `fontSize:'32px'` | `font-weight: 800 !important; color: #F1F5F9 !important;` | 3 | ErrorBoundary.tsx 1, Partners.tsx 1, AuditLog.tsx 1 |
| `fontSize:'36px'` | `font-weight: 800 !important; color: #F1F5F9 !important;` | 20 | Finance.tsx 5, PSKFleet.tsx 4, VehicleOwners.tsx 3, Clients.tsx 1 |

## 3. Global element rules (not tied to inline text)

These apply to every page, including the printed-document previews unless excluded:
- `input, textarea, select`: 15px, light text, translucent white background, 1px light border, 9px radius, `!important` (so every form control is dark-themed everywhere); focus ring gold.
- `input[type=date|time]`: `color-scheme: dark`. `select` and `select option`: dark navy background.
- `td` and `th` (excluding `.psk-document td/th`): 14px / 12px uppercase, light text colours, `!important`.
- `body`: navy gradient background and light text; `h1,h2,h3` light; scrollbar gold thumb.
- Keyframes `logoPulse`, `fadeIn` and class `.page-enter`.
- Total `!important` declarations in `index.css`: 67.

## 4. Colour tokens and other dependencies

- CSS variables in `index.css` (`--card-bg`, `--card-bg-alt`, `--card-border`, `--text-*`, `--gold`, `--teal`, `--green`, `--orange`, `--danger`, `--success`): navy-theme values.
- `tailwind.config.ts` `psk.*` palette (gold, gold-warm, teal-deep, green-deep, border-gold, text-gold, backgrounds) and the `glow-gold` shadow.
- `Layout.tsx` hard-codes `#0D1B2A` for the main area; `Sidebar.tsx` `#0F1E2E`; `App.tsx` splash gradient `#0D1B2A → #1B4D5C → #2D5F3F`.
- External dependency: the Inter font is loaded from `fonts.googleapis.com` in `index.html` (the only outside request the app makes in the harness).
- Printed templates (`Documents`, `RentalAgreements`, `HandoverChecklists`) use their own cream/teal inline colours (`#F8F6F1`, `#1B4D5C`, ...). They must not be touched; the baseline pixel and markup hashes in `baseline/results/printed/` protect them.

## 5. Inline-style load by file

| File | `style={{` blocks | Hard-coded hex colours |
|---|---:|---:|
| `pages/Finance.tsx` | 255 | 0 |
| `pages/PSKFleet.tsx` | 241 | 0 |
| `pages/UserManual.tsx` | 195 | 0 |
| `pages/Documents.tsx` | 181 | 33 |
| `pages/HandoverChecklists.tsx` | 179 | 37 |
| `pages/RentalAgreements.tsx` | 159 | 21 |
| `pages/VehicleOwners.tsx` | 130 | 14 |
| `pages/Clients.tsx` | 119 | 12 |
| `pages/Drivers.tsx` | 116 | 12 |
| `pages/Bookings.tsx` | 97 | 0 |
| `pages/RegistryBoard.tsx` | 94 | 0 |
| `pages/SuperAdmin.tsx` | 81 | 2 |
| `pages/Reminders.tsx` | 78 | 0 |
| `pages/Analytics.tsx` | 61 | 0 |
| `components/ProfilePanel.tsx` | 55 | 6 |
| `pages/Settings.tsx` | 48 | 0 |
| `pages/LoginPage.tsx` | 45 | 1 |
| `pages/AuditLog.tsx` | 42 | 0 |
| `components/Sidebar.tsx` | 35 | 8 |
| `App.tsx` | 27 | 4 |

Total: 2345 inline style blocks and 225 hard-coded hex colours across 35 `.tsx` files (including 3 files that use hex colours inside template strings, such as the unused `Quotations.tsx` and `Investors.tsx`).

## 6. What the redesign has to do about it (for Step 1, flag off by default)
1. Scope all new CSS under `.ops2` and wrap every rule above in `:root:not(.ops2)` so the current look is unchanged when the flag is off.
2. Replace inline colours screen by screen with primitives/tokens; never edit the matching text in a page that is still on the old theme without checking this table.
3. Keep `.psk-document` isolated from both themes.
