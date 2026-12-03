# The 12 automatic writes from Reminders

**What they are.** In the Step 0 matrix every one of the 12 owner and manager loads of the Reminders screen sent one `POST reminders`. Each of those is a single batched insert; with the synthetic data it carries **11 new rows** (8 vehicle NTSA-inspection expiries and 3 driver PSV-badge expiries). Evidence: `baseline/a/a-investigate.json`. The same batch is sent for **every role**, including intern and social media, and on every visit to the screen.

**Why it happens.** `Reminders.tsx` runs `generateAutoReminders()` each time the screen opens. It reads overdue bookings, vehicle documents and driver documents, and for anything expired or due within 30 days it checks "is there already an unresolved reminder for this item?" and inserts one if not.

## Defects found
1. **The existence check can fail open and create duplicates.** It uses `.single()`, which returns an error (and no data) when more than one row matches. Probe results (synthetic): no open reminder → 1 inserted; exactly one open → 0 inserted (correct); **two open duplicates → a third is inserted**. Once two duplicates exist, each visit adds another, so the table grows without bound.
2. **Two people, or two tabs, opening the screen at the same moment** both pass the check and both insert (no uniqueness rule on reminders).
3. **Runs for read-only roles.** Interns and social-media users trigger writes; under the proposed hardening these inserts are refused for interns (the screen would then silently create nothing).
4. **Slow:** one query per item, one after another: 7.7 s to load with 1,000 reminders and 3,000 bookings (see `15-responsive-scale-image-results.md`).
5. **Dates use UTC** (`toISOString`), so the "today" and overdue boundaries are 3 hours off Nairobi time between 00:00 and 03:00.
6. Auto reminders carry no `branch`, so a branch-isolated user cannot be shown only their own branch's expiries.

## Not changed
Behaviour is recorded, not altered (it changes what records are created). Proposed fix for approval: do the check in one query, key reminders on (entity, type, unresolved) with a database uniqueness rule, create them from a scheduled job or an owner/manager-only action rather than on page load, and set `branch` from the vehicle or driver.
