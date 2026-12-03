cd into this folder, then (after `supabase login`):
  supabase functions deploy enquiry        --project-ref <STAGING_PROJECT_REF> --no-verify-jwt
  supabase functions deploy notifications  --project-ref <STAGING_PROJECT_REF> --no-verify-jwt
  supabase functions deploy studio         --project-ref <STAGING_PROJECT_REF>        (KEEP JWT verification ON: staff call it with their own login)
Secrets are set separately (never in files): see deploy/DEPLOYMENT.md.
