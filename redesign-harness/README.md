# Operations 2.0 regression harness
Synthetic-data browser harness. It never contacts a real backend: the app is built against `https://psk-synthetic.test`, a mock Supabase (`lib/mock.mjs`) answers it from invented fixtures (`lib/fixtures.mjs`), and every other request is blocked and logged. The clock is frozen at 3 Dec 2026 09:30 Africa/Nairobi.

- `run.mjs`: role × route matrix, owner screenshots (desktop and mobile), exposure check with the intended database policies
- `print-baseline.mjs`: printed document templates (pixels and markup hash)
- `compare.mjs`: baseline versus candidate; exit 1 on any behaviour or template change
- `db-policy-probe/`: runs the repository's SQL on a **local** PostgreSQL with five synthetic users
See `docs/redesign/baseline/README.md` for commands and results. Requires Node 18+, Chrome (`CHROME_PATH`, default `/usr/bin/google-chrome`).
