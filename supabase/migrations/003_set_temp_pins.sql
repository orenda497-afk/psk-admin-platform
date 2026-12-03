-- 003 (REPLACED by security hardening). The original version of this file contained plaintext temporary Finance PINs.
-- Those values remain in git history, so treat them as COMPROMISED: they must be rotated, never reused.
--
-- Safe replacement behaviour: clear Finance PIN hashes so each Finance user sets a NEW PIN themselves
-- (Profile -> Finance PIN, which calls set_finance_pin() and stores only a bcrypt hash).
-- No credential values belong in this repository, in comments, or in SQL files.
-- Requires explicit approval before it is run in any live database.

update public.profiles
set finance_pin_hash = null,
    pin_attempts = 0,
    pin_locked_until = null
where role in ('owner','finance');

-- Verify (shows no PINs, only whether one is set)
select email, role, (finance_pin_hash is not null) as pin_set
from public.profiles
where role in ('owner','finance');
