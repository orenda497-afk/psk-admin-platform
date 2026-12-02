# Backend release: outstanding technical-review items (recorded 2026-12-02)

Backend checkpoint: commit 672c10f (tag `backend-checkpoint-672c10f`). Parked while the standalone WhatsApp website launches.
None of these are fixed yet and none delay the website.

1. **Scope production verification to new objects.** Verify only objects the enquiry release introduces; compare legacy objects against a captured baseline instead of asserting their state.
2. **Data-preserving production recovery.** The current rollback is destructive. Provide a recovery strategy that keeps enquiry data (export/archive first, or disable-in-place).
3. **Remove hard-coded production details from staging builds.** `SuperAdmin.tsx` carries the live project ref, Paybill and URLs; the `build:staging` bundle still contains them.
4. **Website Operations enquiry-only mode** should open directly on the Enquiries view.

Related, still awaiting Kevin: production duplicate-check SQL output, enquiry-only production chain approval, "go ahead with the main fixes".
