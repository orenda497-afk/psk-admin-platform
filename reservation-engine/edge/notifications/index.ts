// Thin Deno wrapper that runs the notification worker once per call. NOT DEPLOYED. Invoke it from a schedule (for example every minute).
// Secrets are set as platform secrets, never committed:
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//   WORKER_SECRET        random string, 32+ characters; the caller must send it as "Authorization: Bearer <secret>"
//   RESEND_API_KEY       the Resend API key (sending access only)
//   EMAIL_FROM           proposed: "PSK Safaris & Car Rentals <enquiries@mail.psksafariskenya.com>" (the sending domain must be verified in Resend; address pending client confirmation)
//   EMAIL_REPLY_TO       proposed: info@psksafaris.com (pending client confirmation)
//   PSK_ENVIRONMENT      staging | production (required; the function refuses to run without it)
//   PSK_PROJECT_REF      the 20-letter project code; must match SUPABASE_URL and the database marker (public.psk_environment), or the function refuses (503)
//   EMAIL_ALLOWED_RECIPIENTS  comma-separated exact addresses or @domains. REQUIRED on staging (empty = nothing is sent), so tests only reach controlled test inboxes.
//                        Optional on production (empty = unrestricted).
// WhatsApp has no sender yet (deferred): the channel is switched off in the database, so nothing is queued for it.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { createWorker } from './worker.mjs'
import { createResendSender } from './resend.mjs'
import { createRecipientPolicy } from './recipients.mjs'
import { createEnvironmentGate } from './environment.mjs'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const secret = Deno.env.get('WORKER_SECRET') ?? ''
const email = createResendSender({ apiKey: Deno.env.get('RESEND_API_KEY') ?? '', from: Deno.env.get('EMAIL_FROM') ?? '', replyTo: Deno.env.get('EMAIL_REPLY_TO') || null })
const environment = Deno.env.get('PSK_ENVIRONMENT') ?? ''
const gate = createEnvironmentGate({ environment, projectRef: Deno.env.get('PSK_PROJECT_REF') ?? '', supabaseUrl: Deno.env.get('SUPABASE_URL') ?? '',
  fetchMarker: async () => { const r = await supabase.from('psk_environment').select('name,project_ref').maybeSingle(); return r.error ? null : r.data } })
const recipientPolicy = createRecipientPolicy({ environment, allowList: Deno.env.get('EMAIL_ALLOWED_RECIPIENTS') ?? '' })
const run = createWorker({ recipientPolicy, rpc: (fn: string, args: Record<string, unknown>) => supabase.rpc(fn, args), senders: { email }, log: (e: unknown) => console.log(JSON.stringify(e)) })

function same(a: string, b: string) { // constant-time comparison
  if (a.length !== b.length) return false
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
serve(async (req: Request) => {
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '')
  if (secret.length < 32 || !same(given, secret)) return new Response('Forbidden', { status: 403 })
  const env = await gate()
  if (!env.ok) { console.log(JSON.stringify({ refused: env.code })); return new Response('Service unavailable', { status: 503 }) } // fixed code only, never values
  try { return new Response(JSON.stringify(await run()), { headers: { 'content-type': 'application/json' } }) }
  catch { return new Response('error', { status: 500 }) } // counts and codes only; never content
})
