# 07 Badge definitions: validation against the schema (Step 0)

Your definitions are validated here against the schema and status values in the repository and the production column export (`PSK-production-columns.csv`, which covers only `bookings`, `mpesa_transactions` and `psk_documents`). Nothing is implemented. Where the production columns were not exported, the item is marked **unverified**.

## Time: Africa/Nairobi
Nairobi is UTC+3 all year (no daylight saving), so "today" is `(now() at time zone 'Africa/Nairobi')::date`.

**Pre-existing time problem that the badges must work around (not changed):**
- Booking dates are saved by the app as a wall-clock string without a zone (`2026-12-03T08:00:00`, `Bookings.tsx` lines 137-138). The database column is `timestamptz`, and Supabase's session zone is UTC, so the stored instant is `08:00 UTC`, i.e. the digits staff typed are stored as UTC.
- `Home.tsx` computes "today" in **UTC** (`new Date().toISOString()`), so between 00:00 and 03:00 Nairobi its Pickups/Returns today use yesterday's date.
- Screens display with `new Date(x).toLocaleDateString()` in the browser's zone (Nairobi), which shifts a value by +3 hours: a pickup typed as 22:00 displays as 01:00 the next day.
- `Reminders.tsx` decides "overdue" by comparing the stored value to the current UTC instant, which flags a return typed as 17:00 three hours late (at 20:00 Nairobi).
- **Rule for the badges:** read a booking's date and time as the digits staff typed (the UTC fields of the stored value) and compare them with the current Nairobi date and time. This is the only reading that matches what staff meant, and it does not rewrite any historical record. Reminders' `due_date` is a plain `date`, so it has no zone issue.

## Branch access
There is currently no branch rule in the app or the database (finding SF-2), so "authorised branch access" has to be defined. Proposed, for the badges only: `owner` and `finance` see all branches; `manager`, `ops`, `intern`, `social_media` see only the branch on their profile (`profiles.branch`, never the hard-coded staff list). `bookings.branch` is `NOT NULL` ('eldoret' or 'kisumu'); `reminders.branch` is nullable (a null reminder would count for every branch). **Needs your confirmation.**

## 1. Bookings badge
*Your definition:* outstanding pickups and returns due today, plus overdue returns; each booking once.

*Schema and statuses:* `bookings.status` allows `confirmed, active, completed, cancelled, overdue` (check constraint in `schema.sql`; the production column is nullable `text`, constraint unverified). The app only ever sets `confirmed` (on create), `active` (the "mark active" button), `completed` and `cancelled`. **Nothing sets `overdue`**, and `Reminders.tsx` treats a `confirmed` booking whose return time has passed as overdue.

*Proposed rule (count each booking once):* branch is authorised AND status is not completed/cancelled AND any of
- outstanding pickup: status `confirmed` and pickup date = today;
- return due today: status `active` or `overdue` and return date = today;
- overdue return: status `active`, `overdue` **or `confirmed`** and return date-time earlier than now (this mirrors the existing reminder rule).

*Expected on the synthetic data* (now = 3 Dec 2026 09:30 Nairobi): SYN-001 (pickup today), SYN-002 (return today), SYN-003 (overdue), SYN-004 (Kisumu, pickup today), SYN-007 (return 22:30 today) → **5 in total** (Eldoret 4, Kisumu 1). Not counted: SYN-005 completed, SYN-006 future pickup, SYN-008 cancelled. For comparison, the current Home tiles show Pickups today 2 and Returns today 2 and ignore overdue returns.

*Open questions:* (1) Do staff mark bookings `active` at handover? If not, vehicles on hire stay `confirmed` and a confirmed booking with a future return date is invisible to the "returns today" part. (2) A `confirmed` booking whose pickup date has passed without being marked active: counts only once its return date passes (as overdue). Say if it should count earlier.

## 2. Reminders badge
*Your definition:* unresolved reminders due today or overdue.

*Schema:* `reminders.resolved boolean default false`, `due_date date` (nullable), `branch` nullable. Proposed rule: `resolved = false AND due_date <= today (Nairobi) AND branch authorised`. Reminders without a due date are not counted. Synthetic expectation: SYN due today (Eldoret) and SYN overdue (Kisumu) → **2** (Eldoret 1, Kisumu 1); the future and the resolved one are excluded. Home currently counts every unresolved reminder (3 on this data).

*Unverified:* `Reminders.tsx` reads and writes a `category` column that `schema.sql` does not define; production may have it. Check 4 in the read-only SQL confirms.

*Limitation:* reminders for overdue bookings, expiring insurance and driver documents are only created when someone opens the Reminders page (SF-8). The badge can only count what has been created, so it can be behind. Moving that generation to the server is a separate decision.

## 3. Website Operations badge
*Your definition:* new enquiries awaiting staff action, when integrated.

The enquiries tables exist only in the unmerged reservation-engine work (checkpoint `672c10f`), not in `main` or in the production column export. The badge will stay hidden until that is integrated and approved. It will also respect the website permission model (only roles with website access see it; nobody else sees even a zero).

## 4. Notifications badge
*Your definition:* unread notifications for the authenticated user.

**No source exists.** There is no per-user notifications table on `main`, in the repository SQL or in the production export. The reservation-engine `notifications` table is the outbound customer-message queue, not a staff inbox. The bell in the top bar is a static icon with no click handler or count. This badge needs a new table with per-user read state and its own policies (a database migration), so it needs a separate design and approval and cannot be built under "no SQL" in the redesign. Proposal: keep the bell without a number until then.

## Validation summary
| Badge | Source exists | Rule validated | Blocked by |
|---|---|---|---|
| Bookings | Yes | Yes, with 2 open questions | Branch rule; confirmation of the `active` practice |
| Reminders | Yes | Yes | Production `category` column (does not affect the count); branch rule |
| Website Operations | Not on `main` | Pending integration | Backend integration (separate workstream) |
| Notifications | **No** | Not possible today | New table and policies (approval) |

None of the four badges exposes a financial figure, so no badge needs hiding for finance reasons. Counts will be computed with the existing read access (no new SQL); that protects nothing by itself (a signed-in user can already read every booking), which is why the branch rule is a business decision and not a security control.
