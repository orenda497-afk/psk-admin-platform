#!/usr/bin/env node
// Refuses to pass a page that contains anything shaped like a secret. Embedded images (data: URIs) are skipped; everything else is scanned.
// Usage: node scan-secrets.mjs <file>...   Exit 1 and the NAME of the pattern (never the match) if something is found.
import fs from 'node:fs'
const RULES = [
  ['Resend API key', /\bre_[A-Za-z0-9]{16,}/], ['JWT (Supabase anon/service key)', /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}\./],
  ['Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{10,}/], ['service role mention', /service_role/i], ['Turnstile secret key (long 0x… value)', /\b0x[0-9A-Za-z_-]{32,}\b/],
  ['webhook secret', /\bwhsec_[A-Za-z0-9]{10,}/], ['live payment key', /\b(sk|rk)_live_[A-Za-z0-9]{10,}/], ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
]
let bad = 0
for (const f of process.argv.slice(2)) {
  const t = fs.readFileSync(f, 'utf8').replace(/data:[a-z/+.-]+;base64,[A-Za-z0-9+/=]+/g, 'data:DROPPED')
  for (const [name, re] of RULES) if (re.test(t)) { console.error(`SECRET-SHAPED CONTENT in ${f}: ${name}`); bad = 1 }
}
if (!bad) console.log('no secret-shaped content found')
process.exit(bad)
