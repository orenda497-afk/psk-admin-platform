// Thin Deno wrapper. NOT DEPLOYED. Secrets via Supabase secrets, never committed:
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (platform-provided)
//   STUDIO_ALLOWED_ORIGINS  comma-separated exact https origins of the dashboard (no wildcard)
//   PSK_ENVIRONMENT, PSK_PROJECT_REF  required; refuses (503) unless they agree with SUPABASE_URL and the database marker (staging can never serve production)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { createHandler } from './handler.mjs'
import { createEnvironmentGate } from '../shared/environment.mjs'
const url = Deno.env.get('SUPABASE_URL')!
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const gate = createEnvironmentGate({ environment: Deno.env.get('PSK_ENVIRONMENT') ?? '', projectRef: Deno.env.get('PSK_PROJECT_REF') ?? '', supabaseUrl: url,
  fetchMarker: async () => { const r = await admin.from('psk_environment').select('name,project_ref').maybeSingle(); return r.error ? null : r.data } })
const handle = createHandler({
  userRpc: (token: string, fn: string, args: Record<string, unknown>) => createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } }).rpc(fn, args),
  adminRpc: (fn: string, args: Record<string, unknown>) => admin.rpc(fn, args),
  storage: {
    copy: (from: string, to: string, name: string) => admin.storage.from(from).copy(name, name, { destinationBucket: to }),
    remove: (bucket: string, name: string) => admin.storage.from(bucket).remove([name]),
  },
  allowedOrigins: (Deno.env.get('STUDIO_ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  log: (e: Record<string, unknown>) => console.log(JSON.stringify(e)),   // action and status only
})
serve(async (req: Request) => {
  const env = await gate(); if (!env.ok) return new Response('Service unavailable', { status: 503 })
  const r = await handle({ method: req.method, origin: req.headers.get('origin') ?? '', authorization: req.headers.get('authorization') ?? '', bodyText: req.method === 'POST' ? (await req.text()).slice(0, 4000) : '' })
  return new Response(r.body || null, { status: r.status, headers: r.headers })
})
