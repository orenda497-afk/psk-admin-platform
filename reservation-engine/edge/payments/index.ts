// Thin Deno wrapper. NOT DEPLOYED and not covered by automated tests (needs a Supabase staging project).
// Secrets come from Supabase secrets, never from the repository: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PAYMENT_WEBHOOK_SECRET_SANDBOX.
// Live providers (M-Pesa/Daraja, hosted card checkout) need their own adapter, merchant approval and PSK sign-off first.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { createWebhookHandler } from './webhook-handler.mjs'
import { sandbox } from './providers.mjs'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const handle = createWebhookHandler({
  providers: { sandbox },
  secrets: { sandbox: Deno.env.get('PAYMENT_WEBHOOK_SECRET_SANDBOX') ?? '' },
  rpc: (fn: string, args: Record<string, unknown>) => supabase.rpc(fn, args),
  log: (e: Record<string, unknown>) => console.log(JSON.stringify(e)), // status/provider/outcome only: never payloads or references
})

serve(async (req: Request) => {
  const headers: Record<string, string> = {}
  req.headers.forEach((v, k) => { headers[k] = v })
  const r = await handle({ method: req.method, pathname: new URL(req.url).pathname, headers, rawBody: req.method === 'POST' ? (await req.text()).slice(0, 16384) : '' })
  return new Response(r.body, { status: r.status, headers: r.headers })
})
