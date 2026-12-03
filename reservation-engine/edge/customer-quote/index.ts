// Thin Deno wrapper. NOT DEPLOYED and not covered by automated tests (needs a Supabase staging project).
// Deploy only after review, with secrets set via Supabase secrets (never committed):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CUSTOMER_QUOTE_ALLOWED_ORIGIN (exact origin of the public website)
// Put request rate limiting in front of this function (per IP) before enabling it publicly.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { createHandler } from './handler.mjs'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const handle = createHandler({
  rpc: (fn: string, args: Record<string, unknown>) => supabase.rpc(fn, args),
  allowedOrigin: Deno.env.get('CUSTOMER_QUOTE_ALLOWED_ORIGIN') ?? '',
  log: (e: { status: number }) => console.log(JSON.stringify(e)), // status only: never log tokens, bodies or customer data
})

serve(async (req: Request) => {
  const r = await handle({
    method: req.method,
    pathname: new URL(req.url).pathname,
    origin: req.headers.get('origin') ?? '',
    bodyText: req.method === 'POST' ? (await req.text()).slice(0, 2048) : '',
  })
  return new Response(r.body || null, { status: r.status, headers: r.headers })
})
