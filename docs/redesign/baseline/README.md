# Baseline (unmodified `main` @ b2fb5f7)

All numbers are from `main` with **no redesign applied**. This is the reference every redesign step is compared with. Everything uses synthetic data; the build points at a fake backend URL (`https://psk-synthetic.test`) and the harness blocks every other network request.

| File | What it is |
|---|---|
| `tsc-main.txt` | Full TypeScript output: **64 errors**, all pre-existing (`tsc --noEmit`) |
| `build-main.txt` | `vite build` result: succeeds (about 8.5 s); one large-chunk warning (2.0 MB JS, 527 KB gzipped) |
| `results/summary.json` | 56 routes × 6 roles = 336 loads: 0 crashes, 6 page errors (all `/help`), 1 external request (Google Fonts), 12 automatic writes (Reminders) |
| `results/matrix-open.json` | Per role and route: final path, blocked screen, PIN prompt, errors, writes, tables read, money figures, text hash |
| `results/matrix-intended-rls.json` | Same for Finance-related routes with the repository's intended database policies applied |
| `results/text-owner.json` | Visible text of every screen as the owner sees it (for "same numbers and labels" comparison) |
| `results/screenshots/desktop/*.png` | Every route, owner, 1440×900 (56) |
| `results/screenshots/mobile/*.png` | Every route, owner, 390×844 (56) |
| `results/screenshots/evidence/*.png` | Four screenshots that evidence the security findings |
| `results/printed/*.png, *.html, printed-baseline.json` | Six printed document templates (quotation, invoice ×2, receipt, credit note, debit note; Eldoret and Kisumu) with markup hashes |
| `db-policy-probe-result.txt` | Local run of the repository's RLS SQL with five synthetic users |
| `production-readonly-checks.sql` | Read-only queries for you to run on production (not run by Claude) |

## Re-running
```
cd redesign-harness && npm ci
# build any version against the fake backend:
VITE_SUPABASE_URL=https://psk-synthetic.test VITE_SUPABASE_ANON_KEY=x npx vite build --outDir /tmp/candidate-dist
node run.mjs --dist /tmp/candidate-dist --out /tmp/candidate-results
node print-baseline.mjs --dist /tmp/candidate-dist --out /tmp/candidate-results/printed
node compare.mjs docs/redesign/baseline/results /tmp/candidate-results     # exit 1 on any behaviour change
bash db-policy-probe/run.sh ..                                              # local database policy probe
```
The harness freezes the clock at 3 Dec 2026 09:30 Nairobi, so results are repeatable. Two identical runs gave identical results for all 112 owner and manager loads, and a deliberate one-word text change in a build was detected, so the comparison does detect change.

## Pre-existing failures (not redesign regressions)
1. `/help` renders a blank page for every role (`UserManual` uses `useNavigate` outside the router).
2. 64 TypeScript errors (VehicleOwners 13, Drivers 8, Documents 8, Bookings 5, App 5, ...).
3. Home banner tiles Available / Out on hire / In service are hard-coded 0; sidebar badges are hard-coded 0.
4. The Google Fonts request is the app's only outside dependency.
5. Findings SF-1 to SF-8 in `../06-security-findings.md`.
Any difference from this baseline in a later run is a redesign regression until explained.
