// PSK Studio edge handler (pure logic; the Deno wrapper in index.ts supplies real clients). Staff call it with their own login token;
// the database decides who may do what (digital_can + MFA). The service role is used only to finish steps the staff member started.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const json = (status, obj, origin) => ({ status, body: JSON.stringify(obj), headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}) } })
export function createHandler({ userRpc, adminRpc, storage, allowedOrigins, log = () => {} }) {
  const origins = new Set((allowedOrigins || []).filter((o) => o && o !== '*' && /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o)))
  const fail = (e, origin) => {
    const msg = String(e?.message || e || '')
    if (/forbidden/i.test(msg)) return json(403, { ok: false, error: 'forbidden' }, origin)
    if (/reason of at least|unpublish the photo|not found|not pending|invalid|unknown item|still being removed/i.test(msg)) return json(400, { ok: false, error: msg.slice(0, 120) }, origin)
    return json(502, { ok: false, error: 'failed' }, origin)
  }
  async function removePublic(item) { const r = await storage.remove('studio-public', item.file_name); if (r?.error && !/not.?found/i.test(String(r.error.message || r.error))) throw new Error('storage'); }
  async function cleanupQueue(token) {
    const q = await userRpc(token, 'studio_list', {}); if (q.error) throw q.error
    const w = await adminRpc('studio_cleanup_queue', {}); if (w.error) throw w.error
    let cleaned = 0
    for (const it of w.data || []) {
      if (it.status === 'deleting') continue          // deletions are retried by the owner repeating the delete
      try { await removePublic(it); const d = await adminRpc('studio_public_removed', { p_id: it.id }); if (!d.error) cleaned++ } catch { /* stays queued */ }
    }
    return cleaned
  }
  return async function handle({ method, origin, authorization, bodyText }) {
    const o = origins.has(origin) ? origin : ''
    if (method === 'OPTIONS') return o ? { status: 204, body: '', headers: { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'POST', Vary: 'Origin' } } : { status: 403, body: '', headers: {} }
    if (method !== 'POST' || !o) return json(403, { ok: false, error: 'forbidden' })
    const m = /^Bearer ([A-Za-z0-9._-]{20,4000})$/.exec(authorization || '')
    if (!m) return json(401, { ok: false, error: 'unauthorised' }, o)
    let b; try { b = JSON.parse(bodyText || '') } catch { return json(400, { ok: false, error: 'invalid' }, o) }
    const token = m[1], action = b?.action, id = b?.id
    try {
      if (action === 'cleanup') { const n = await cleanupQueue(token); log({ status: 200, action }); return json(200, { ok: true, cleaned: n }, o) }
      if (typeof id !== 'string' || !UUID.test(id)) return json(400, { ok: false, error: 'invalid' }, o)
      if (action === 'publish') {
        const r = await userRpc(token, 'studio_begin_publish', { p_id: id }); if (r.error) return fail(r.error, o)
        const file = r.data
        const c = await storage.copy('studio-private', 'studio-public', file)
        if (c?.error) { await adminRpc('studio_abort_publish', { p_id: id }); log({ status: 502, action }); return json(502, { ok: false, error: 'copy_failed' }, o) }
        const f = await adminRpc('studio_finish_publish', { p_id: id })
        if (f.error) { try { await removePublic({ file_name: file }) } catch {} await adminRpc('studio_abort_publish', { p_id: id }); return json(502, { ok: false, error: 'failed' }, o) }
        log({ status: 200, action }); return json(200, { ok: true }, o)
      }
      if (action === 'unpublish') {
        const r = await userRpc(token, 'studio_unpublish', { p_id: id }); if (r.error) return fail(r.error, o)
        try { await removePublic({ file_name: r.data }); const d = await adminRpc('studio_public_removed', { p_id: id }); if (d.error) throw d.error }
        catch { log({ status: 200, action, cleanup: 'pending' }); return json(200, { ok: true, cleanup: 'pending' }, o) }   // already hidden from the public list; retried by 'cleanup'
        log({ status: 200, action }); return json(200, { ok: true }, o)
      }
      if (action === 'delete') {
        const r = await userRpc(token, 'studio_begin_delete', { p_id: id, p_reason: String(b.reason ?? '') }); if (r.error) return fail(r.error, o)
        try {
          await removePublic({ file_name: r.data })
          const p = await storage.remove('studio-private', r.data); if (p?.error && !/not.?found/i.test(String(p.error.message || p.error))) throw new Error('storage')
        } catch { return json(502, { ok: false, error: 'storage_failed_retry' }, o) }
        const f = await adminRpc('studio_finish_delete', { p_id: id }); if (f.error) return json(502, { ok: false, error: 'failed' }, o)
        log({ status: 200, action }); return json(200, { ok: true }, o)
      }
      return json(400, { ok: false, error: 'invalid' }, o)
    } catch (e) { log({ status: 502, action }); return fail(e, o) }
  }
}
