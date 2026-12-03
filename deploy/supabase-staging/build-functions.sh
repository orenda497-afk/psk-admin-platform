#!/bin/bash
# Lays the two Edge Functions out the way the Supabase CLI expects, in ./functions-bundle (git-ignored). Run from the repository root.
#   enquiry        public intake endpoint   -> deploy with --no-verify-jwt (visitors have no login; it defends itself: origin list, bot challenge, rate limits)
#   notifications  email delivery worker    -> deploy with --no-verify-jwt (it is protected by WORKER_SECRET, checked in constant time)
set -euo pipefail
E=reservation-engine/edge; B=deploy/supabase-staging/functions-bundle
rm -rf "$B"; mkdir -p "$B/supabase/functions/enquiry" "$B/supabase/functions/notifications" "$B/supabase/functions/studio"
cp $E/shared/environment.mjs $E/enquiries/handler.mjs $E/enquiries/captcha.mjs $E/enquiries/index.ts "$B/supabase/functions/enquiry/"
cp $E/shared/environment.mjs $E/notifications/worker.mjs $E/notifications/templates.mjs $E/notifications/resend.mjs $E/notifications/recipients.mjs $E/notifications/index.ts "$B/supabase/functions/notifications/"
cp $E/shared/environment.mjs $E/studio/handler.mjs "$B/supabase/functions/studio/"
sed "s#'../shared/environment.mjs'#'./environment.mjs'#" $E/studio/index.ts > "$B/supabase/functions/studio/index.ts"
cat > "$B/README.txt" <<'TXT'
cd into this folder, then (after `supabase login`):
  supabase functions deploy enquiry        --project-ref <STAGING_PROJECT_REF> --no-verify-jwt
  supabase functions deploy notifications  --project-ref <STAGING_PROJECT_REF> --no-verify-jwt
  supabase functions deploy studio         --project-ref <STAGING_PROJECT_REF>        (KEEP JWT verification ON: staff call it with their own login)
Secrets are set separately (never in files): see deploy/DEPLOYMENT.md.
TXT
echo "bundle ready: $B"
