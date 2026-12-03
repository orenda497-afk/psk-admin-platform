# Workstream C: design foundation (no visible redesign)

## Added
- `src/lib/ops2.ts`: `VITE_OPS2` build flag, **off by default** (`isOps2Active()`).
- `src/styles/ops2-tokens.css`: all design tokens as CSS variables scoped to `.ops2` (forest `#0B392F`, gold `#F29A13`, ivory `#F8F7F3`, sage `#EAF2E7`, white; text, lines, status colours, radii, spacing, shadow, focus ring).
- `src/ui/`: `tokens.ts` and reusable primitives: PageHeader, Card, StatTile, Button, Field/Input/Select, Badge, Tabs, EmptyState, Banner, DataTable. Presentation only; no data access or money logic; StatTile shows "Not available" for `null` rather than a made-up number.
- `src/main.tsx`: adds class `ops2` to `<html>` only when the flag is on.

## Not changed
Every screen, route, permission, document template and existing stylesheet. `src/index.css` and its 37 colour-override selectors are untouched; wrapping them in `:root:not(.ops2)` is deferred to the first screen migration because changing selector specificity is a risk with no benefit until then.

## Proof the flag-off build is unchanged
Built with `VITE_OPS2` unset, then ran the full harness (all roles × routes, both viewports, printed templates) and compared with the committed Step 0 baseline:
`behaviour differences: 0, missing: 0, text differences: 0, printed-template differences: 0`.
Flag-on probe: `<html class="ops2">` with `--ops2-forest` resolving; flag-off: no class and the variable is empty.
TypeScript errors: 64 before, 64 after (no new errors).
