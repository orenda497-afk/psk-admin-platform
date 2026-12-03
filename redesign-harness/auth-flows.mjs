// Authentication and role-enforcement tests with SYNTHETIC accounts against the mock backend. Nothing real is contacted.
// Usage: node auth-flows.mjs --dist <dist> --out <json>
import fs from 'node:fs'; import path from 'node:path'
import { chromium } from 'playwright-core'
import { serveDist } from './lib/server.mjs'
import { installMock, BACKEND, sessionFor } from './lib/mock.mjs'
import { ROLES, NOW_ISO, TABLES } from './lib/fixtures.mjs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', '/tmp/ops2-dist-flagoff')), OUT = path.resolve(arg('out', '/tmp/auth-flows.json'))
const { srv, origin } = await serveDist(DIST); const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const TEST_PW = 'Synthetic-Test-1!'   // synthetic, exists only in this mock
const results = []; const rec = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`) }
const profilesBackup = JSON.stringify(TABLES.profiles)
const resetProfiles = () => { TABLES.profiles.length = 0; JSON.parse(profilesBackup).forEach(p => TABLES.profiles.push(p)) }

async function session({ role = 'owner', signedIn = false, mutate, clock = true, sessionOverride } = {}) {
  resetProfiles(); mutate?.()
  const log = { siteOrigin: origin, external: [], writes: [], reads: [], rpc: [], unhandled: [], auth: [] }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Africa/Nairobi', locale: 'en-GB' })
  await installMock(ctx, { role, rls: 'open', log })
  if (!signedIn) await ctx.addInitScript(() => { localStorage.clear() })
  if (sessionOverride) await ctx.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), ['sb-psk-synthetic-auth-token', sessionOverride])
  // auth endpoints (registered last, so they win over the generic mock)
  await ctx.route(`${BACKEND}/auth/v1/**`, async (route) => {
    const req = route.request(); const u = new URL(req.url()); const p = u.pathname
    log.auth.push(`${req.method()} ${p}${u.search.slice(0, 40)}`)
    if (p.endsWith('/token') && u.searchParams.get('grant_type') === 'password') {
      let b = {}; try { b = req.postDataJSON() } catch {}
      const who = Object.entries(ROLES).find(([, r]) => r.email === b.email)
      if (who && b.password === TEST_PW) return route.fulfill({ json: sessionFor(who[0]) })
      return route.fulfill({ status: 400, json: { error: 'invalid_grant', error_description: 'Invalid login credentials' } })
    }
    if (p.endsWith('/token') && u.searchParams.get('grant_type') === 'refresh_token') {
      if (sessionOverride?.refresh_token === 'revoked') return route.fulfill({ status: 400, json: { error: 'invalid_grant', error_description: 'Invalid Refresh Token' } })
      return route.fulfill({ json: sessionFor(role) })
    }
    if (p.endsWith('/recover')) return route.fulfill({ status: 200, json: {} })
    if (p.endsWith('/logout')) return route.fulfill({ status: 204, body: '' })
    if (p.endsWith('/user')) return route.fulfill({ json: sessionFor(role).user })
    return route.fulfill({ json: sessionFor(role) })
  })
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
  if (clock) await page.clock.install({ time: new Date(NOW_ISO) })
  return { ctx, page, log, errors }
}
const login = async (page, email, pw) => { await page.fill('input[type=email]', email); await page.fill('input[type=password]', pw); await page.click('button[type=submit]') }
const text = async (page) => (await page.evaluate(() => document.body.innerText))

// 1 login success
{ const s = await session(); await s.page.goto(origin + '/'); await s.page.waitForSelector('input[type=email]')
  await login(s.page, ROLES.owner.email, TEST_PW); await s.page.waitForTimeout(1200)
  const cached = await s.page.evaluate(() => localStorage.getItem('psk_user'))
  rec('login: correct credentials reach the app', !(await s.page.locator('input[type=password]').count()), (s.log.auth.join(' | ')).slice(0, 80))
  rec('login: "Signed in" written to audit via log_action', s.log.rpc.includes('log_action'))
  rec('login: psk_user cache holds display fields only (no tokens, no PIN)', !!cached && !/token|pin|password/i.test(cached), cached ? Object.keys(JSON.parse(cached)).join(',') : '')
  await s.ctx.close() }
// 2 wrong password
{ const s = await session(); await s.page.goto(origin + '/'); await s.page.waitForSelector('input[type=email]')
  await login(s.page, ROLES.owner.email, 'wrong-password'); await s.page.waitForTimeout(800)
  const t = await text(s.page)
  rec('login: wrong password shows an error and no session', /Invalid email or password/.test(t) && !(await s.page.evaluate(() => localStorage.getItem('psk_user'))))
  const repeated = []; for (let i = 0; i < 6; i++) { await s.page.fill('input[type=password]', 'bad' + i); await s.page.click('button[type=submit]'); await s.page.waitForTimeout(250); repeated.push((await text(s.page)).includes('Invalid email')) }
  rec('login: six wrong attempts are all just rejected by the server (no client lockout; relies on Supabase rate limits)', repeated.every(Boolean), 'client-side lockout: none')
  await s.ctx.close() }
// 3 forgot password
{ const s = await session(); await s.page.goto(origin + '/'); await s.page.waitForSelector('input[type=email]')
  await s.page.click('text=Forgot password?'); await s.page.fill('input[type=email]', ROLES.ops.email); await s.page.click('button:has-text("Check my account")')
  await s.page.waitForTimeout(800); const t1 = await text(s.page); const recoverCalls1 = s.log.auth.filter(a => a.includes('/recover')).length
  rec('forgot password: request sent to the auth service', recoverCalls1 === 1, s.log.auth.filter(a => a.includes('recover')).join(','))
  const redirect = s.log.auth.find(a => a.includes('/recover')) || ''
  await s.page.fill('input[type=email]', 'nobody@synthetic.test'); await s.page.click('button:has-text("Check my account")'); await s.page.waitForTimeout(600)
  const t2 = await text(s.page)
  const msg = (t) => (t.match(/If that email matches[^.]*\./i) || [''])[0]
  rec('forgot password: same message for a known and an unknown address (no account enumeration)', msg(t1) !== '' && msg(t1) === msg(t2), msg(t1).slice(0, 70))
  await s.ctx.close() }
// 4 first login: change password, and the skip option
{ const s = await session({ mutate: () => { TABLES.profiles.find(p => p.email === ROLES.ops.email).must_change_pw = true } })
  await s.page.goto(origin + '/'); await s.page.waitForSelector('input[type=email]'); await login(s.page, ROLES.ops.email, TEST_PW); await s.page.waitForTimeout(900)
  const shown = /Set my password/.test(await text(s.page))
  rec('first login: forced into "set a new password" screen after a correct sign-in', shown, shown ? '' : 'the app signs the user straight in; the screen is unmounted by the SIGNED_IN handler in App.tsx before it can show: landed on ' + (await text(s.page)).slice(0, 50).replace(/\n/g, ' '))
  if (shown) {
    rec('first login: a "Skip for now - use temporary password" button exists (change is NOT enforced)', /Skip for now/.test(await text(s.page)))
    await s.page.fill('input[placeholder="Choose a strong password"]', 'short'); await s.page.fill('input[placeholder="Type password again"]', 'short'); await s.page.click('text=Set my password'); await s.page.waitForTimeout(300)
    rec('first login: passwords under 8 characters are rejected', /at least 8/.test(await text(s.page)))
    await s.page.fill('input[placeholder="Choose a strong password"]', 'Another-Synthetic-2!'); await s.page.fill('input[placeholder="Type password again"]', 'Another-Synthetic-3!'); await s.page.click('text=Set my password'); await s.page.waitForTimeout(300)
    rec('first login: mismatched passwords are rejected', /do not match/.test(await text(s.page)))
    await s.page.fill('input[placeholder="Type password again"]', 'Another-Synthetic-2!'); await s.page.click('text=Set my password'); await s.page.waitForTimeout(700)
    const w = s.log.writes.map(x => `${x.method} ${x.table} ${x.body || ''}`); const passwordCall = s.log.auth.some(a => a.startsWith('PUT') && a.includes('/user'))
    rec('first login: success updates the password and clears must_change_pw', passwordCall && w.some(x => x.startsWith('PATCH profiles') && /"must_change_pw":false/.test(x)), s.log.auth.filter(a => a.includes('/user')).join(','))
    rec('first login: success moves on to the backup-email step', /backup|recovery/i.test(await text(s.page)))

  }
  await s.ctx.close() }
// 5 deactivated and unassigned accounts
{ const s = await session({ mutate: () => { TABLES.profiles.find(p => p.email === ROLES.intern.email).active = false } })
  await s.page.goto(origin + '/'); await s.page.waitForSelector('input[type=email]'); await login(s.page, ROLES.intern.email, TEST_PW); await s.page.waitForTimeout(1500)
  const t = await text(s.page); const cached = await s.page.evaluate(() => localStorage.getItem('psk_user'))
  rec('deactivated account cannot stay signed in', (await s.page.locator('input[type=password]').count()) > 0 && !cached, /deactivated/.test(t) ? 'message shown' : 'signed out without the specific message (login step never sees "active")')
  await s.ctx.close() }
{ const s = await session({ mutate: () => { TABLES.profiles.length = 0 } })
  await s.page.goto(origin + '/'); await s.page.waitForSelector('input[type=email]'); await login(s.page, ROLES.ops.email, TEST_PW); await s.page.waitForTimeout(1200)
  rec('account with no profile row is refused', /no role assigned/.test(await text(s.page)) || (await s.page.locator('input[type=password]').count()) > 0)
  await s.ctx.close() }
// 6 session expiry
{ const s = await session({ signedIn: true, role: 'owner' }); await s.page.goto(origin + '/'); await s.page.waitForTimeout(1200)
  const before = await s.page.locator('input[type=password]').count()
  await s.page.clock.fastForward(29 * 60 * 1000); await s.page.waitForTimeout(300)
  const at29 = await s.page.locator('input[type=password]').count()
  await s.page.clock.fastForward(2 * 60 * 1000); await s.page.waitForTimeout(1000)
  rec('idle timeout: still signed in after 29 minutes', before === 0 && at29 === 0)
  rec('idle timeout: signed out after 31 minutes idle, cache cleared, sign-out sent to the server', (await s.page.locator('input[type=password]').count()) > 0 && !(await s.page.evaluate(() => localStorage.getItem('psk_user'))) && s.log.auth.some(a => a.includes('/logout')))
  await s.ctx.close() }
{ const s = await session({ signedIn: true, role: 'owner' }); await s.page.goto(origin + '/'); await s.page.waitForTimeout(1000)
  for (let i = 0; i < 4; i++) { await s.page.clock.fastForward(20 * 60 * 1000); await s.page.mouse.move(10 + i * 30, 20); await s.page.waitForTimeout(150) }
  rec('idle timeout: activity (mouse movement) keeps the session alive for 80 minutes', (await s.page.locator('input[type=password]').count()) === 0)
  await s.ctx.close() }
{ const expired = { ...sessionFor('owner'), expires_at: 1700000000, expires_in: -1, refresh_token: 'revoked' }
  const s = await session({ signedIn: false, role: 'owner', sessionOverride: expired }); await s.page.goto(origin + '/'); await s.page.waitForTimeout(1500)
  rec('expired token with a revoked refresh token falls back to the sign-in screen', (await s.page.locator('input[type=password]').count()) > 0)
  await s.ctx.close() }
// 7 tampering with the local cache
{ const s = await session({ signedIn: false, role: 'owner' }); await s.ctx.addInitScript(() => localStorage.setItem('psk_user', JSON.stringify({ name: 'Mallory', role: 'owner', title: 'x', email: 'mallory@synthetic.test' })))
  await s.page.goto(origin + '/'); await s.page.waitForTimeout(1500)
  rec('forged psk_user without a session does not grant access', (await s.page.locator('input[type=password]').count()) > 0)
  await s.ctx.close() }
{ const s = await session({ signedIn: true, role: 'intern' }); await s.ctx.addInitScript(() => localStorage.setItem('psk_user', JSON.stringify({ name: 'Intern', role: 'owner', title: 'x', email: 'intern@synthetic.test' })))
  await s.page.goto(origin + '/finance'); await s.page.waitForTimeout(1500); const t = await text(s.page)
  rec('intern session with a cache edited to say "owner" still sees the Finance block screen (role comes from the database profile)', /Finance Access Restricted/.test(t), t.slice(0, 60).replace(/\n/g, ' '))
  await s.ctx.close() }
// 8 role enforcement by URL
const probes = [['/finance', 'Finance'], ['/finance/payouts', 'Finance payouts'], ['/kevin-admin', 'Super Admin'], ['/audit', 'Audit log'], ['/settings', 'Settings']]
const enforcement = {}
for (const role of Object.keys(ROLES)) {
  enforcement[role] = {}
  for (const [route, label] of probes) {
    const s = await session({ signedIn: true, role }); await s.page.goto(origin + route); await s.page.waitForTimeout(1100)
    const t = await text(s.page); const finalPath = new URL(s.page.url()).pathname
    enforcement[role][route] = { finalPath, blocked: /Access Restricted|do not have permission/i.test(t), unlockedBox: (await s.page.locator('input[placeholder*="master key" i]').count()) > 0, ownerGate: /Owner sign-in required/i.test(t), auditEmpty: false, mainChars: t.length }
    await s.ctx.close()
  }
}
fs.writeFileSync(OUT, JSON.stringify({ capturedAt: NOW_ISO, results, enforcement }, null, 2))
console.log('\nrole x route (B=blocked screen, A=page rendered, K=master-key prompt, O=owner sign-in required, R=redirected):')
for (const role of Object.keys(ROLES)) console.log(role.padEnd(13), probes.map(([r]) => { const e = enforcement[role][r]; return (r + ':' + (e.unlockedBox ? 'K' : e.ownerGate ? 'O' : e.blocked ? 'B' : e.finalPath !== r ? 'R' : 'A')).padEnd(22) }).join(''))
const passed = results.filter(r => r.pass).length
console.log(`\n${passed} passed, ${results.filter(r => !r.pass).length} failed`)
const minPass = Number(arg('min-pass', '0')); if (passed < minPass) { console.log(`REGRESSION: expected at least ${minPass} passing checks`); process.exitCode = 1 }
await browser.close(); srv.close()
