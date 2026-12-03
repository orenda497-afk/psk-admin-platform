#!/bin/bash
# Builds the Netlify publish folder (index.html + _headers) from the APPROVED master. Run from the repository root.
# Usage: deploy/netlify/build-site.sh <approved-master.html> <supabase-project-origin> <turnstile-SITE-key> [outdir]
#   <supabase-project-origin>  e.g. https://abcdefghijklmnop.supabase.co   (public)
#   <turnstile-SITE-key>       the PUBLIC site key (never the secret key)
set -euo pipefail
M="${1:?approved master html}"; O="${2:?supabase project origin}"; K="${3:?turnstile site key}"; OUT="${4:-deploy/netlify/site-out}"
[[ "$O" =~ ^https://[a-z0-9]+\.supabase\.co$ ]] || { echo "Origin must look like https://<project-ref>.supabase.co (no path, no trailing slash)"; exit 1; }
[[ "$K" =~ ^[0-9]x[A-Za-z0-9_-]{10,}$ ]] || { echo "That does not look like a Turnstile key"; exit 1; }
[ "${#K}" -le 30 ] || { echo "REFUSING: that value is too long to be a Turnstile SITE key and looks like the SECRET key. Do not paste secrets here."; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/cfg.json" <<JSON
{"endpoint":"$O/functions/v1/enquiry","consentVersion":"web-v1","captcha":{"provider":"turnstile","siteKey":"$K"},"whatsappUpdates":false,"payments":{"enabled":false,"methods":[]}}
JSON
echo "{\"functionOrigin\":\"$O\",\"turnstile\":true}" > "$T/nl.json"
node website/integrate.mjs "$M" "$T/integrated.html" "$T/cfg.json" | grep -E '"(input|output)_sha256"|"edits"'
node website/scan-secrets.mjs "$T/integrated.html"
node website/make-netlify.mjs "$T/integrated.html" "$OUT" "$T/nl.json"
echo "Publish folder: $OUT  (upload this folder to Netlify as a PREVIEW deploy first)"
