// Staging dashboard sign-in flow in real Chrome against a schema-faithful mock of the staging Supabase project.
// The mock's public.profiles columns are PARSED from 05-staging-dashboard-login.sql, so this test fails if that script ever lacks a column the dashboard reads.
// Needs: playwright-core, Chrome (CHROME_PATH or /usr/bin/google-chrome), and the repository's node_modules (for the build).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..')
let chromium; try { ({ chromium } = await import('playwright-core')) } catch { try { ({ chromium } = await import(path.join(root, 'website/node_modules/playwright-core/index.mjs'))) } catch { chromium = null } }
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome'
const skip = !chromium || !fs.existsSync(CHROME) ? 'playwright-core or Chrome not available' : false
const REF = 'abcdefghijklmnopqrst', SB = `https://${REF}.supabase.co`, SITE = 'https://staging-dashboard.test'
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (o) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(o)}.sig`
const UID = '00000000-0000-0000-0000-0000000000a1'
export function profileColumns(sql) {
  const create = /create table if not exists public\.profiles \(([^;]*?)\);/s.exec(sql)[1]
  const cols = create.split(/,(?![^(]*\))/).map((x) => x.trim().split(/\s+/)[0]).filter(Boolean)
  for (const m of sql.matchAll(/add column if not exists (\w+)/g)) cols.push(m[1])
  return new Set(cols)
}
let dist
function build() {
  if (dist) return dist
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'stg-dash-'))
  const anon = jwt({ role: 'anon', ref: REF })
  execFileSync('npm', ['run', 'build:staging', '--', '--outDir', dist], { cwd: root, stdio: 'ignore', env: { ...process.env, VITE_STAGING_PROJECT_REF: REF, VITE_SUPABASE_URL: SB, VITE_SUPABASE_ANON_KEY: anon, VITE_WEBSITE_OPERATIONS: 'true', VITE_PSK_STUDIO: 'true', VITE_STUDIO_FUNCTION_URL: `${SB}/functions/v1/studio` } })
  return dist
}
async function signIn(cols, { role = 'owner', mustChange = false, noProfile = false } = {}) {
  const d = build(), browser = await chromium.launch({ executablePath: CHROME, headless: true }), ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }), page = await ctx.newPage()
  const seen = { logout: 0, profileQueries: [], rejected: [] }
  const session = { access_token: jwt({ sub: UID, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, email: 'owner@staging.invalid' }), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: { id: UID, aud: 'authenticated', role: 'authenticated', email: 'owner@staging.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } }
  await ctx.route(SITE + '/**', (r) => { const u = new URL(r.request().url()); let f = path.join(d, u.pathname); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(d, 'index.html'); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }) })
  await ctx.route(SB + '/**', (r) => {
    const req = r.request(), u = new URL(req.url()), p = u.pathname, j = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (req.method() === 'OPTIONS') return j(204, {})
    if (p.endsWith('/auth/v1/token')) return j(200, session)
    if (p.endsWith('/auth/v1/user')) return j(200, session.user)
    if (p.endsWith('/auth/v1/logout')) { seen.logout++; return j(204, {}) }
    if (p.endsWith('/rest/v1/profiles')) {
      const asked = (u.searchParams.get('select') || '*').split(',').map((x) => x.trim()), bad = asked.filter((c) => c !== '*' && !cols.has(c))
      seen.profileQueries.push(asked.join(','))
      if (bad.length) { seen.rejected.push(bad.join(',')); return j(400, { code: '42703', message: `column profiles.${bad[0]} does not exist` }) }
      if (noProfile) return j(406, { code: 'PGRST116', details: 'The result contains 0 rows', message: 'JSON object requested, multiple (or no) rows returned' })
      const row = { id: UID, name: 'Staging Owner', role, title: 'Staging owner (synthetic)', email: 'owner@staging.invalid', branch: 'eldoret', active: true, must_change_pw: mustChange }
      return j(200, Object.fromEntries(asked.filter((c) => c !== '*').map((c) => [c, row[c] ?? null])))   // .maybeSingle() sends an object Accept header
    }
    if (p.includes('/rest/v1/rpc/')) return j(404, { code: 'PGRST202', message: 'not found' })
    if (p.includes('/rest/v1/')) return j(200, [])
    return j(404, {})
  })
  await page.goto(SITE + '/'); await page.waitForSelector('input[type=password]', { timeout: 15000 })
  await page.fill('input[type=email]', 'owner@staging.invalid'); await page.fill('input[type=password]', 'synthetic-password'); await page.keyboard.press('Enter')
  await page.waitForTimeout(6500)          // longer than the 3.5 s welcome splash
  const onLogin = await page.locator('input[type=password]').count() > 0
  const text = (await page.locator('body').innerText()).slice(0, 4000)
  await browser.close(); return { ...seen, onLogin, text }
}
const SQL_NOW = fs.readFileSync(path.join(here, '05-staging-dashboard-login.sql'), 'utf8')
test('the dashboard reads exactly the profile columns the staging script creates', { skip }, async () => {
  const src = ['src/App.tsx', 'src/pages/LoginPage.tsx'].map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n')
  const asked = [...src.matchAll(/\.select\('([^']*(?:role|must_change_pw)[^']*)'\)/g)].flatMap((m) => m[1].split(',').map((x) => x.trim()))
  const have = profileColumns(SQL_NOW); const missing = [...new Set(asked)].filter((c) => !have.has(c)); assert.deepEqual(missing, [])
})
test('REPRODUCTION: a profiles table without must_change_pw (the original script) sends the user back to login', { skip }, async () => {
  const oldCols = new Set(['id', 'name', 'role', 'title', 'email', 'branch', 'active'])
  const r = await signIn(oldCols)
  assert.ok(r.rejected.some((c) => c.includes('must_change_pw')), 'sign-in query should have been rejected'); assert.equal(r.onLogin, true); assert.ok(r.logout >= 1, 'dashboard signs the user out')
})
test('FIX: with the corrected script the user stays signed in on the dashboard (no sign-out, no redirect)', { skip }, async () => {
  const r = await signIn(profileColumns(SQL_NOW))
  assert.deepEqual(r.rejected, []); assert.equal(r.logout, 0); assert.equal(r.onLogin, false); assert.match(r.text, /Bookings|Dashboard|Welcome|Fleet/i)
})
test('authentication is not bypassed: a signed-in user with NO profile row is signed out and told so', { skip }, async () => {
  const r = await signIn(profileColumns(SQL_NOW), { noProfile: true })
  assert.equal(r.onLogin, true); assert.ok(r.logout >= 1); assert.match(r.text, /no role assigned/i)
})
