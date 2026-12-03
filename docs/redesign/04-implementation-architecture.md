# 04 Implementation architecture (proposal; no visual work started)

## Constraints (from your decisions)
Branch `feature/psk-operations-2-redesign` from `main` (`b2fb5f7`). Preserve all modules, routes, permissions, branch controls, financial calculations, records and approved printed templates. No hard-coded operational statistics. Nothing removed because it is not in the reference. No production changes, SQL, merges or deployments. Website Operations adopts the same system later; its backend stays a separate workstream.

## Design system
1. **Tokens** in one file `src/styles/ops2-tokens.css`: forest `#0B392F`, gold `#F29A13`, ivory `#F8F7F3`, sage `#EAF2E7`, white `#FFFFFF`, plus derived tints (hover, border, shadow) and the existing status colours (success, warning, danger) kept readable on light surfaces. Mirrored in `tailwind.config.ts`.
2. **UI primitives** in `src/ui/`: `PageHeader`, `Card`, `StatTile`, `Button` (primary forest, accent gold with forest text, quiet), `Field`/`Input`/`Select`, `DataTable`, `Badge`, `Tabs`, `EmptyState`, `Banner`. They carry style only: no data access, no role logic.
3. **Pages keep their logic.** Each page changes by replacing inline `style={{…}}` with primitives or classes. Queries, calculations, handlers, role checks and routes are not edited (enforced by guard layer 1).

## The main technical risk: legacy CSS overrides
`src/index.css` forces colours by matching inline colour strings (67 `!important` declarations) and styles all inputs, selects and tables globally. On an ivory canvas these would turn text pale and inputs dark. Options:

| Option | How | Trade-off |
|---|---|---|
| **A (recommended)** build flag `VITE_OPS2` | Root gets class `ops2` when on. New CSS lives under `.ops2`; the old overrides are wrapped so they only apply when the flag is off. Flag off = today's app, byte-for-byte behaviour. Migrate screen by screen, flip on for review builds, remove the flag and the old overrides at the end | Matches how Website Operations is already gated. Interim builds with the flag on will look mixed until every screen is done |
| B big bang | Replace `index.css` and restyle everything in one branch | No mixed state, but one huge, hard-to-review change |
| C compatibility remap | Remap old dark-theme colours automatically | Fast but fragile; hides unmigrated screens; not recommended |

**Decision needed:** A or B.

## Hard-coded numbers (decision 6)
- Home banner tiles (`value: 0`) and sidebar badges (`0`) become live: reuse the existing `stats` queries in `Home.tsx`; for badges use counts the app can already query (pending/unconfirmed bookings, open reminders). The definition of each badge needs your approval before wiring, because "pending" has a business meaning.
- If a reference widget has no data source, it is not built (or is shown only after a source is agreed). Empty states say "No data", never sample numbers.

## Banner and assets
The panoramic safari banner is one wide image plus a text overlay. The image must be supplied or approved (rights and size); it ships as an optimised `webp` under `public/branding/`, with the greeting and live counts as real text over it so it works at 390 px. Existing logos, stamps and icons are kept; the six category icons are recoloured only if the master requires it.

## Sequence (each step ends with the test gate in 03)
0. Safety net: harness, fixtures, baseline run on `main`, legacy screenshots, tsc baseline. **Can start now; no visual change.**
1. Tokens, primitives and the `VITE_OPS2` flag (flag off; app unchanged).
2. Shell: Layout, Sidebar, TopBar (same items, routes, gating, branch behaviour).
3. Home and banner, with live numbers.
4. Operations: Registry, Bookings, Agreements shell, Handover shell, Reminders, Add Expense.
5. Clients, Drivers, Fleet, Owners and Partners.
6. Finance and Documents screens (screens only; printed templates untouched). Last of the money screens, with a read-only walk-through by the Finance Manager.
7. Intelligence, Settings, Login, Profile, Help.
8. Website Operations screens (visual only).
9. `SuperAdmin` (`/kevin-admin`) last, and only the styling; the pending security fixes on `main` stay a separate approval.
10. Remove the flag and legacy overrides after sign-off.

## Out of scope until approved separately
Merging to `main`, deploying to Render, any SQL, the `main` security fixes, Website Operations backend integration, deleting unused files.

## Waiting on
1. The approved HTML master (and the reference image: it was not attached to the message, so I have not seen it).
2. Option A or B.
3. The panoramic banner image source.
4. Definition of the sidebar badge counts.
