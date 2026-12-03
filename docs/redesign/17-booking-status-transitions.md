# Booking status transitions (from the code) and the Bookings badge

No business rule is invented here: this records what the app does today and lists what needs your answer before the badge is finalised.

## Statuses and who sets them
Database allows: `confirmed, active, completed, cancelled, overdue` (`schema.sql`, production not yet checked).

| Transition | Where | Side effects |
|---|---|---|
| (new booking) → `confirmed` | `Bookings.tsx` create | Vehicle status is set at once to chauffeured / safari / self-drive (airport → chauffeured), **even for a future booking** |
| `confirmed` → `active` | "Start" button, only shown while `confirmed` | none on the vehicle |
| `confirmed` or `active` → `completed` | button + confirmation | vehicle set to `available` |
| `confirmed` or `active` → `cancelled` | button + confirmation | vehicle set to `available` |
| → `overdue` | **nothing writes it** | The Reminders screen treats a `confirmed` booking with a past return time as overdue and creates an "Overdue return" reminder |
No re-open, no automatic change at pickup time, no change when the return time passes. Completing a booking frees the vehicle even if that vehicle has another booking coming up (observation).
Today's Home counters (`pickups`, `returns`) count every booking whose date starts with today's **UTC** date, including completed and cancelled ones, so they differ from the approved badge definition.

## Badge: what can be built from the approved definition without new rules
"Outstanding pickups and returns due today, plus overdue returns; each booking once; authorised branches; Africa/Nairobi time."
- Outstanding pickup: `status = confirmed` and pickup date (read as Nairobi wall-clock) is today.
- Outstanding return: `status = active` and return date is today.
- Overdue return: `status = active` and return time is before now (Nairobi).
- Count each booking once (a booking that matches two rules counts once).
Stored times are the digits staff typed (no zone), so they are read as Nairobi local time, not converted.

## Questions only you can answer (the badge stays off until these are settled)
1. A `confirmed` booking whose return time has passed and was never started: count as an overdue return (the Reminders convention) or as a missed pickup?
2. A `confirmed` booking whose pickup was yesterday or earlier and was never started: should it appear in the badge (as a missed pickup), or not at all?
3. Should the app start writing `overdue`, or keep deriving it?
4. Should a `confirmed` booking with a pickup today count as "outstanding" until the Start button is pressed, even after the pickup time has passed? (The proposal says yes.)

## Evidence to collect (read-only, counts only)
Production queries D14-D16 (in `supabase/hardening/00-production-readonly-diagnostics.sql` on the security branch, and `baseline/production-readonly-booking-status.sql` here): status distribution, bookings by timing bucket, and how many `confirmed` bookings were never started a day after pickup. They need your independent approval before anyone runs them. Their answers show how staff actually use the Start button and how large questions 1-2 are.

## Notifications bell
Unchanged: it stays a plain icon with **no number** until a reliable per-user notification store exists (needs its own table with per-user read state and branch-aware rules, a separate approved change).
