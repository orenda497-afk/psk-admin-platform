// Fail-closed environment guard for the new modules (Website Operations and PSK Studio). They run only when the build is explicitly marked
// as a staging build AND the database address is not the live PSK project. Anything else (missing marker, production address, unreadable
// address) switches the modules off. Moving them to production needs a deliberate, separately approved code change to this file.
export const LIVE_PROJECT_REF = 'svijjousbophivmgsftm'
export function modulesAllowed(env: { flag?: string; psk_env?: string; supabase_url?: string }): boolean {
  if (env.flag !== 'true') return false
  if (env.psk_env !== 'staging') return false
  const url = String(env.supabase_url || '')
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url)) return false      // also refuses localhost, proxies and custom domains
  if (url.toLowerCase().includes(LIVE_PROJECT_REF)) return false
  return true
}
