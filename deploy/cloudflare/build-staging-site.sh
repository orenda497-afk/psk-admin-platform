#!/bin/bash
# Builds the STAGING publish folder for Cloudflare Pages (index.html + _headers) from the APPROVED master: secure enquiries + PSK Studio gallery sync.
# Run from the repository root. Cloudflare Pages reads _headers in the same format as Netlify. Nothing here deploys anything.
# Usage: deploy/cloudflare/build-staging-site.sh <approved-master.html> <staging-supabase-origin> <turnstile-SITE-key> <supabase-ANON-key> [outdir]
#   All four values are PUBLIC. The script refuses the live dashboard project, a service-role key and a Turnstile secret.
set -euo pipefail
M="${1:?approved master html}"; O="${2:?staging supabase origin}"; K="${3:?turnstile site key}"; A="${4:?supabase anon key}"; OUT="${5:-deploy/cloudflare/site-out}"
LIVE=svijjousbophivmgsftm
[[ "$O" =~ ^https://[a-z]{20}\.supabase\.co$ ]] || { echo "Origin must look like https://<20-letter-ref>.supabase.co"; exit 1; }
[[ "$O" != *"$LIVE"* ]] || { echo "REFUSING: that is the LIVE dashboard project. This script builds STAGING pages only."; exit 1; }
[[ "$K" =~ ^[0-9]x[A-Za-z0-9_-]{10,}$ ]] && [ "${#K}" -le 30 ] || { echo "REFUSING: not a Turnstile SITE key (never paste the secret key)"; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/cfg.json" <<JSON
{"endpoint":"$O/functions/v1/enquiry","consentVersion":"web-v1","captcha":{"provider":"turnstile","siteKey":"$K"},"whatsappUpdates":false,"payments":{"enabled":false,"methods":[]}}
JSON
printf '{"url":"%s","anonKey":"%s"}' "$O" "$A" > "$T/studio.json"
echo "{\"functionOrigin\":\"$O\",\"turnstile\":true,\"studio\":true,\"cspMeta\":true}" > "$T/nl.json"
node website/integrate.mjs "$M" "$T/enq.html" "$T/cfg.json" | grep -E '"(input|output)_sha256"|"edits"'
node website/integrate-studio.mjs "$T/enq.html" "$T/integrated.html" "$T/studio.json"
node website/scan-secrets.mjs "$T/integrated.html"
node website/make-netlify.mjs "$T/integrated.html" "$OUT" "$T/nl.json"
awk 'length($0)>1900{print "WARNING: _headers line "NR" is "length($0)" characters (Cloudflare limit is 2000)"; bad=1} END{exit bad}' "$OUT/_headers" || { echo "Header line too long for Cloudflare Pages"; exit 1; }
echo "Staging publish folder: $OUT  (upload as a Cloudflare Pages PREVIEW/branch deploy only; do not attach the production domain)"
