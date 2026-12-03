# PSK Operations 2.0 redesign: planning pack
Status 2026-12-03: Step 0 complete (harness and baseline). No visual implementation. Branch `feature/psk-operations-2-redesign` from `main` b2fb5f7.

Decisions recorded: approved reference image is the visual benchmark; branch from `main`; preserve the reservation-engine (`672c10f`, tag `backend-checkpoint-672c10f`) and standalone WhatsApp website (`6177b70`) checkpoints; Website Operations follows the same design system later, backend integration separate; preserve all modules, routes, permissions, branch controls, financial calculations, records and printed templates; no hard-coded operational statistics or fictional data; nothing removed for not appearing in the reference.

Palette: forest `#0B392F`, gold `#F29A13`, ivory `#F8F7F3`, sage `#EAF2E7`, white `#FFFFFF`.

Documents: 01 component inventory, 02 navigation map, 03 regression-test plan, 04 implementation architecture, 05 CSS overrides and inline-style dependencies, 06 security findings, 07 badge definitions validation, 08 permissions and financial workflows, STEP-0-REPORT, `baseline/` (evidence), `../../redesign-harness/` (harness).
Not authorised: production changes, SQL, merges, deployments.
