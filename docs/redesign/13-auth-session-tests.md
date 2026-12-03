# Authentication, session and role-enforcement tests (synthetic accounts)

`redesign-harness/auth-flows.mjs` uses a mock auth service with synthetic accounts (one per role) and a synthetic password that exists only in the mock. Results: `baseline/a/auth-flows-main.json` (current `main` UI) and `auth-flows-security-branch.json` (the hardening branch build).

## Results on `main`: 15 passed, 1 failed
| Area | Result |
|---|---|
| Login with correct credentials, "Signed in" written to the audit log, local cache holds display fields only (no token, no PIN) | pass |
| Wrong password: error shown, no session. Six wrong attempts in a row: each simply rejected; **no lockout in the app** (relies on the auth provider's own rate limits, which must be confirmed in the Supabase dashboard) | pass / noted |
| Forgot password: request goes to the auth service; the same message appears for a real and an unknown address (no account enumeration) | pass |
| **First login: forced password change** | **FAIL (finding)**: after a correct sign-in the app goes straight to the dashboard. `App.tsx` reacts to the sign-in event and loads the profile, which unmounts the login screen before it can show the "set a new password" step. Even if it showed, it has a "Skip for now - use temporary password" button. Temporary passwords can therefore stay in use indefinitely |
| Deactivated account is signed out; account with no profile is refused | pass |
| Idle timeout: still signed in at 29 minutes, signed out at 31 minutes (server sign-out sent, cache cleared); activity keeps the session alive; an expired token with a revoked refresh token returns to sign-in | pass |
| Forged `psk_user` without a session grants nothing; an intern whose cache is edited to say "owner" still sees "Finance Access Restricted" (role comes from the database profile) | pass |

Role by URL on `main` (A = page shown, B = blocked screen, K = master-key prompt):

| Role | /finance | /finance/payouts | /kevin-admin | /audit | /settings |
|---|---|---|---|---|---|
| owner | A | A | K | A | A |
| finance | A | A | K | A | A |
| ops | A | A | K | A | A |
| manager, intern, social_media | B | B | K | A | A |

So today `ops` can open Finance and Owner Payouts screens, and `finance` can open payouts; every role sees the master-key prompt. Database policy (once the hardening migration is applied) is what stops the data itself.

## Same tests on the hardening branch build
| Role | /finance | /finance/payouts | /kevin-admin |
|---|---|---|---|
| owner | A | A | A (owner signed in; no key) |
| finance | A | B | O (owner sign-in required) |
| ops, manager, intern, social_media | B | B | O |

The master key is no longer in the shipped bundle (0 matches). The first-login defect is unchanged there and is listed as a follow-up.

## Follow-ups (need approval because they change behaviour)
1. Make the first-login password change work and non-skippable: set a "profile pending" state so `App.tsx` does not mount the dashboard until `must_change_pw` is false, and remove the skip button; then add `not must_change_pw` to the database `is_staff()` check.
2. Confirm Supabase Auth rate limits and password policy (minimum length, leaked-password check) in the dashboard.
3. Audit page: restrict the screen to owner/finance/manager to match the database rule.
