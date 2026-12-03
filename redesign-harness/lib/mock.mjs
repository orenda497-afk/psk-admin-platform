// Mock Supabase for Playwright. Intercepts the synthetic backend URL only; everything else is blocked and logged.
import { TABLES, ROLES, FINANCE_ONLY, OWNER_ONLY } from './fixtures.mjs'
export const BACKEND = 'https://psk-synthetic.test'
export const STORAGE_KEY = 'sb-psk-synthetic-auth-token'

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
export function sessionFor(role) {
  const r = ROLES[role]
  const jwt = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: r.id, email: r.email, role: 'authenticated', exp: 4102444800 })}.synthetic`
  return { access_token: jwt, refresh_token: 'synthetic-refresh', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: { id: r.id, aud: 'authenticated', role: 'authenticated', email: r.email, app_metadata: {}, user_metadata: {} } }
}

function applyFilters(rows, params) {
  let out = rows
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue
    const m = /^(not\.)?(eq|neq|lt|lte|gt|gte|is|in|like|ilike)\.(.*)$/.exec(v); if (!m) continue
    const [, neg, op, val] = m
    const test = (x) => {
      const s = x == null ? null : String(x)
      switch (op) {
        case 'eq': return s === val
        case 'neq': return s !== val
        case 'lt': return s != null && s < val
        case 'lte': return s != null && s <= val
        case 'gt': return s != null && s > val
        case 'gte': return s != null && s >= val
        case 'is': return val === 'null' ? x == null : String(x) === val
        case 'in': return val.replace(/^\(|\)$/g, '').split(',').map(t => t.replace(/^"|"$/g, '')).includes(s)
        case 'like': case 'ilike': return s != null && new RegExp('^' + val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 'i').test(s)
      }
      return true
    }
    out = out.filter(r => (neg ? !test(r[k]) : test(r[k])))
  }
  const ord = params.get('order'); if (ord) { const [col, dir] = ord.split('.'); out = [...out].sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === 'desc' ? -1 : 1)) }
  const lim = params.get('limit'); if (lim) out = out.slice(0, Number(lim))
  return out
}

// rls: 'open' = the database gives no help (shows what the UI itself enforces)
//      'intended' = the repository's 001 migration behaviour (expenses/mpesa finance-only, owner_payouts owner-only, profiles own row)
export async function installMock(ctx, { role, rls = 'open', log }) {
  await ctx.addInitScript(([key, session, user]) => {
    localStorage.setItem(key, JSON.stringify(session))
    localStorage.setItem('psk_user', JSON.stringify(user))
  }, [STORAGE_KEY, sessionFor(role), { name: ROLES[role].name, role: ROLES[role].role, title: ROLES[role].title, email: ROLES[role].email }])

  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url())
    if (url.origin === log.siteOrigin || url.protocol === 'data:' || url.protocol === 'blob:') return route.continue()
    if (url.origin !== BACKEND) { log.external.push(req.method() + ' ' + url.origin + url.pathname); return route.abort() }
    const path = url.pathname
    if (path.startsWith('/auth/v1/')) {
      if (path.endsWith('/user')) return route.fulfill({ json: sessionFor(role).user })
      return route.fulfill({ json: sessionFor(role) })
    }
    const rpc = /^\/rest\/v1\/rpc\/(\w+)/.exec(path)
    if (rpc) {
      log.rpc.push(rpc[1])
      if (rpc[1] === 'verify_finance_pin') return route.fulfill({ json: { ok: true } })
      return route.fulfill({ status: 200, contentType: 'application/json', body: 'null' })
    }
    const t = /^\/rest\/v1\/(\w+)/.exec(path)
    if (!t) { log.unhandled.push(req.method() + ' ' + path); return route.fulfill({ status: 404, json: { message: 'not mocked' } }) }
    const table = t[1]
    if (req.method() !== 'GET' && req.method() !== 'HEAD') {
      let body = null; try { body = req.postDataJSON() } catch { /* empty */ }
      log.writes.push({ method: req.method(), table, query: url.search.slice(0, 120), body: body ? JSON.stringify(body).slice(0, 8000) : null })
      const echo = Array.isArray(body) ? body.map((b, i) => ({ id: `syn-new-${i}`, ...b })) : body ? [{ id: 'syn-new-0', ...body }] : []
      const wantRep = /return=representation/.test(req.headers()['prefer'] || '')
      return route.fulfill({ status: req.method() === 'POST' ? 201 : 200, contentType: 'application/json', body: wantRep ? JSON.stringify(echo) : '' })
    }
    log.reads.push(table)
    let rows = TABLES[table]
    if (!rows) { log.unhandled.push('GET ' + table); return route.fulfill({ json: [] }) }
    if (rls === 'intended') {
      const r = ROLES[role].role
      if (FINANCE_ONLY.includes(table) && !['owner', 'finance'].includes(r)) rows = []
      if (OWNER_ONLY.includes(table) && r !== 'owner') rows = []
      if (table === 'profiles') rows = rows.filter(p => p.id === ROLES[role].id || r === 'owner')
    }
    let out = applyFilters(rows, url.searchParams)
    // Optional (tests only): honour column selection like PostgREST does, so payload-size tests are realistic. Off by default.
    if (process.env.MOCK_PROJECT) { const sel = url.searchParams.get('select'); if (sel && sel !== '*' && !sel.includes('(')) { const cols = sel.split(',').map(c => c.trim()); out = out.map(r => Object.fromEntries(cols.filter(c => c in r).map(c => [c, r[c]]))) } }
    log.bytes = (log.bytes || 0) + JSON.stringify(out).length
    const accept = req.headers()['accept'] || ''
    if (/pgrst\.object/.test(accept)) {
      if (out.length !== 1) return route.fulfill({ status: 406, json: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${out.length} rows` } })
      return route.fulfill({ json: out[0] })
    }
    return route.fulfill({ json: out, headers: { 'content-range': `0-${Math.max(out.length - 1, 0)}/${out.length}` } })
  })
}
