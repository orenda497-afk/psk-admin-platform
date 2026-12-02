# DRAFT enquiry retention policy: for PSK approval
**Status: proposal. PSK must choose the periods; none has been adopted. Booking and financial records are outside this policy and follow tax/accounting rules [to be confirmed by PSK's accountant].**

| Data | Proposed period (PSK to approve) | Mechanism |
|---|---|---|
| Enquiries marked Answered or Closed | [proposed 24 months after last update] | Manual purge until approved |
| Enquiries marked Spam | [proposed 90 days] | Manual purge |
| New / In progress enquiries | Never auto-deleted; staff review | Staff action |
| Abuse-limit counters (hashed address) | 3 days | Automatic, daily scheduled task |
| Email delivery log | Same period as its enquiry [to confirm] | With the enquiry |
| Audit log entries (reference only, no personal data) | [to be decided] | n/a |

## How it works in the system
- `reservation_private.enquiry_retention_purge(interval, statuses)` deletes only enquiries that are answered, closed or spam and older than the interval. It refuses intervals under 30 days, and its audit entry records counts only. It is **not scheduled**: it runs only when an authorised person runs it, for example `select reservation_private.enquiry_retention_purge(interval '730 days');` after PSK approves a period. Run it first as a count in staging.
- A single person's enquiry can be erased on request with `public.website_enquiry_erase(<enquiry id>)` (owner with two-step sign-in only). The audit records the reference number only.
- Scheduling the purge is a later decision, taken only after the period is approved in writing.
