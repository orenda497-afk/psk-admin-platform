// Thin Deno wrapper. NOT DEPLOYED and not covered by automated tests (needs a Supabase staging project).
// Secrets are set with Supabase secrets, never committed:
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//   ENQUIRY_ALLOWED_ORIGINS   comma-separated exact origins of the public website (no wildcard)
//   ENQUIRY_IP_HASH_KEY       random string, 32+ characters (keys the IP hash used for rate limiting)
//   CAPTCHA_PROVIDER          turnstile | hcaptcha        CAPTCHA_SECRET   the provider's secret key
//   ENQUIRY_ALLOW_NO_CAPTCHA  "true" ONLY on staging; without a configured challenge production must refuse submissions
//   PSK_ENVIRONMENT, PSK_PROJECT_REF   required: staging|production and the 20-letter project code. The function refuses (503) unless they agree with SUPABASE_URL
//                             (supplied by the platform) and the database marker public.psk_environment. A staging function can never serve the live project.
// The caller IP comes from the platform's x-forwarded-for header (first value). Verify that on the real platform before relying on
// the per-source limit: if the header can be spoofed there, put a platform-level limit in front as well.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { createHandler } from './handler.mjs'
import { createCaptchaVerifier } from './captcha.mjs'
import { createEnvironmentGate } from './environment.mjs'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const gate = createEnvironmentGate({ environment: Deno.env.get('PSK_ENVIRONMENT') ?? '', projectRef: Deno.env.get('PSK_PROJECT_REF') ?? '', supabaseUrl: Deno.env.get('SUPABASE_URL') ?? '',
  fetchMarker: async () => { const r = await supabase.from('psk_environment').select('name,project_ref').maybeSingle(); return r.error ? null : r.data } })
const provider = Deno.env.get('CAPTCHA_PROVIDER') ?? ''
const captcha = provider ? createCaptchaVerifier({ provider, secret: Deno.env.get('CAPTCHA_SECRET') ?? '' }) : null
const handle = createHandler({
  rpc: (fn: string, args: Record<string, unknown>) => supabase.rpc(fn, args),
  captcha,
  allowNoCaptcha: Deno.env.get('ENQUIRY_ALLOW_NO_CAPTCHA') === 'true',
  allowedOrigins: (Deno.env.get('ENQUIRY_ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  ipHashKey: Deno.env.get('ENQUIRY_IP_HASH_KEY') ?? '',
  log: (e: { status: number; kind?: string }) => console.log(JSON.stringify(e)), // status and kind only: never bodies, names, addresses or IPs
})

serve(async (req: Request) => {
  const env = await gate()
  if (!env.ok) { console.log(JSON.stringify({ refused: env.code })); return new Response('Service unavailable', { status: 503 }) }
  const r = await handle({
    method: req.method,
    pathname: new URL(req.url).pathname,
    origin: req.headers.get('origin') ?? '',
    ip: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim(),
    bodyText: req.method === 'POST' ? (await req.text()).slice(0, 20000) : '',
  })
  return new Response(r.body || null, { status: r.status, headers: r.headers })
})
