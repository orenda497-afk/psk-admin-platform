// Baseline / regression runner. Usage: node run.mjs --dist <built dist> --out <results dir> [--app ../src/App.tsx] [--no-shots]
// Runs the SAME checks against any build, so baseline (main) and redesign results can be diffed.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { chromium } from 'playwright-core'
import { serveDist } from './lib/server.mjs'
import { installMock, BACKEND } from './lib/mock.mjs'
import { ROLES, NOW_ISO } from './lib/fixtures.mjs'
import { routesFrom } from './lib/routes.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', '/tmp/ops2-dist-main')), OUT = path.resolve(arg('out', 'results')), APP = path.resolve(arg('app', '../src/App.tsx'))
const SHOTS = !process.argv.includes('--no-shots')
const SHOTS_ONLY = process.argv.includes('--shots-only')
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome'
fs.mkdirSync(OUT, { recursive: true })
const ROUTES = routesFrom(APP)
const MONEY = /(KES|KSh|Ksh|KShs)\.?\s?[\d,]+(\.\d+)?/gi
const slug = (r) => (r === '/' ? 'home' : r.replace(/^\//, '').replace(/\//g, '_'))
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16)

const { srv, origin } = await serveDist(DIST)
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

async function visit({ role, route, rls = 'open', viewport = { width: 1440, height: 900 }, shot = null }) {
  const log = { siteOrigin: origin, external: [], writes: [], reads: [], rpc: [], unhandled: [] }
  const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce', timezoneId: 'Africa/Nairobi', locale: 'en-GB' })
  await installMock(ctx, { role, rls, log })
  const page = await ctx.newPage()
  const errors = [], consoleErrors = []
  page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 120)) })
  await page.clock.install({ time: new Date(NOW_ISO) })
  await page.goto(origin + route, { waitUntil: 'load' })
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(700)
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' })
  const info = await page.evaluate(() => {
    const main = document.querySelector('main'); const header = document.querySelector('header')
    return { path: location.pathname, header: (header?.innerText || '').replace(/\s+/g, ' ').trim(), text: (main?.innerText || document.body.innerText || '').replace(/[ \t]+/g, ' ').trim() }
  })
  if (shot) { fs.mkdirSync(path.dirname(shot), { recursive: true }); await page.screenshot({ path: shot }) }
  await ctx.close()
  const money = info.text.match(MONEY) || []
  return {
    role, route, rls, finalPath: info.path, header: info.header,
    financeBlockedScreen: /Finance Access Restricted/.test(info.text), pinPrompt: /Enter your \d-digit PIN|Unlock Finance/i.test(info.text),
    crashed: /Something went wrong on this page/.test(info.text), pageErrors: errors, consoleErrors: consoleErrors.length,
    externalRequests: log.external, writes: log.writes.map(w => `${w.method} ${w.table}`), reads: [...new Set(log.reads)].sort(), rpc: [...new Set(log.rpc)],
    moneyFigures: money.length, textLen: info.text.length, textHash: sha(info.text), _text: info.text,
  }
}
async function pool(items, n, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]) } })); return out }

const t0 = Date.now()
// 0. smoke test: session + profile load
const smoke = await visit({ role: 'owner', route: '/' })
if (!/Synthetic Owner|Good (morning|afternoon|evening)/i.test(smoke._text + smoke.header)) { console.error('SMOKE FAILED: app did not reach the signed-in home screen', smoke.header, smoke._text.slice(0, 200)); process.exit(2) }

// 1. role x route matrix (database gives no help: shows what the UI enforces)
const jobs = []
const ONLY = arg('roles', '').split(',').filter(Boolean)
for (const role of Object.keys(ROLES)) if (!ONLY.length || ONLY.includes(role)) for (const route of ROUTES) jobs.push({ role, route, rls: 'open' })
const matrix = SHOTS_ONLY ? [] : await pool(jobs, 5, async (j) => visit({ ...j }))
// 2. owner screenshots: desktop 1440 and mobile 390 for every route
if (SHOTS) {
  await pool(ROUTES, 4, async (route) => { await visit({ role: 'owner', route, shot: path.join(OUT, 'screenshots/desktop', slug(route) + '.png') }) })
  await pool(ROUTES, 4, async (route) => { await visit({ role: 'owner', route, viewport: { width: 390, height: 844 }, shot: path.join(OUT, 'screenshots/mobile', slug(route) + '.png') }) })
  // evidence screenshots for findings
  const ev = [['finance', '/finance/payouts', 'finance-role-opens-owner-payouts'], ['ops', '/finance', 'ops-role-opens-finance'], ['manager', '/finance', 'manager-blocked-from-finance'], ['manager', '/', 'kisumu-manager-home-branch-pill']]
  for (const [role, route, name] of ev) await visit({ role, route, shot: path.join(OUT, 'screenshots/evidence', name + '.png') })
}
// 3. exposure check with the repository's intended database policies applied
const exposure = []
if (!SHOTS_ONLY) for (const role of ['finance', 'ops', 'manager', 'intern', 'social_media']) for (const route of ['/', '/finance', '/finance/payouts', '/finance/mpesa', '/analytics', '/partners/payouts']) exposure.push(await visit({ role, route, rls: 'intended' }))

const strip = ({ _text, ...r }) => r
if (SHOTS_ONLY) { console.log('screenshots written to', OUT); await browser.close(); srv.close(); process.exit(0) }
fs.writeFileSync(path.join(OUT, 'matrix-open.json'), JSON.stringify(matrix.map(strip), null, 1))
fs.writeFileSync(path.join(OUT, 'matrix-intended-rls.json'), JSON.stringify(exposure.map(strip), null, 1))
// owner text snapshot for later "same numbers and labels" comparison
const ownerText = Object.fromEntries(matrix.filter(m => m.role === 'owner').map(m => [m.route, m._text]))
fs.writeFileSync(path.join(OUT, 'text-owner.json'), JSON.stringify(ownerText, null, 1))
const summary = {
  builtFrom: DIST, nowFrozenAt: NOW_ISO, routes: ROUTES.length, roles: Object.keys(ROLES).length, cells: matrix.length,
  crashed: matrix.filter(m => m.crashed).map(m => `${m.role} ${m.route}`),
  pageErrors: matrix.filter(m => m.pageErrors.length).map(m => `${m.role} ${m.route}: ${m.pageErrors[0]}`),
  externalRequests: [...new Set(matrix.flatMap(m => m.externalRequests))],
  unexpectedWrites: matrix.filter(m => m.writes.length).map(m => `${m.role} ${m.route}: ${m.writes.join(', ')}`),
  seconds: Math.round((Date.now() - t0) / 1000),
}
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1))
console.log(JSON.stringify({ ...summary, crashed: summary.crashed.length, pageErrors: summary.pageErrors.length, unexpectedWrites: summary.unexpectedWrites.length }, null, 1))
await browser.close(); srv.close()
