// Workstream A investigations (synthetic data only). Usage: node a-investigate.mjs --dist <dist> --out <dir>
import fs from 'node:fs'; import path from 'node:path'
import { chromium } from 'playwright-core'
import { serveDist } from './lib/server.mjs'
import { installMock } from './lib/mock.mjs'
import { ROLES, NOW_ISO, TABLES } from './lib/fixtures.mjs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', '/tmp/ops2-dist-flagoff')), OUT = path.resolve(arg('out', '/tmp/a-out')); fs.mkdirSync(OUT, { recursive: true })
const { srv, origin } = await serveDist(DIST)
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
async function open(role, route, { actions } = {}) {
  const log = { siteOrigin: origin, external: [], writes: [], reads: [], rpc: [], unhandled: [] }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Africa/Nairobi', locale: 'en-GB' })
  await installMock(ctx, { role, rls: 'open', log }); const page = await ctx.newPage()
  const pageErrors = [], consoleErrors = []
  page.on('pageerror', e => pageErrors.push(String(e).slice(0, 300))); page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) })
  await page.clock.install({ time: new Date(NOW_ISO) })
  await page.goto(origin + route, { waitUntil: 'load' }); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(900)
  if (actions) await actions(page)
  const res = { log, pageErrors, consoleErrors, page, ctx }; return res
}
const out = {}
// ---- 1. Reminders automatic writes
out.reminders = {}
for (const role of Object.keys(ROLES)) {
  const r = await open(role, '/reminders')
  const posts = r.log.writes.filter(w => w.table === 'reminders')
  out.reminders[role] = posts.map(w => { let rows = []; try { rows = JSON.parse(w.body) } catch {} return { method: w.method, rows: rows.length, types: [...new Set(rows.map(x => x.type))], titles: rows.map(x => x.title) } })
  await r.ctx.close()
}
// duplicate-amplification: the page checks "does an open reminder already exist?" with .single(); with 2 open duplicates .single() errors, so it creates a THIRD.
const before = JSON.stringify(TABLES.reminders)
const one = TABLES.vehicles.find(v => v.inspection_expiry && new Date(v.inspection_expiry) < new Date('2026-12-31'))
out.reminders._amplificationProbe = { vehicleUsed: one ? one.reg : null }
if (one) {
  const dup = { id: 'syn-dup-1', type: 'inspection_expiry', category: 'expiring', entity_id: one.id, entity_type: 'vehicle', resolved: false, title: 'dup', priority: 'red', branch: 'eldoret' }
  const cases = { 'no open reminder': [], 'exactly one open reminder': [dup], 'two open duplicates': [dup, { ...dup, id: 'syn-dup-2' }] }
  for (const [name, extra] of Object.entries(cases)) {
    TABLES.reminders.length = 0; JSON.parse(before).forEach(x => TABLES.reminders.push(x))
    for (let i = TABLES.reminders.length - 1; i >= 0; i--) if (TABLES.reminders[i].entity_id === one.id && TABLES.reminders[i].type === 'inspection_expiry') TABLES.reminders.splice(i, 1)
    extra.forEach(x => TABLES.reminders.push(x))
    const r = await open('owner', '/reminders'); const posts = r.log.writes.filter(w => w.table === 'reminders')
    let created = 0; posts.forEach(w => { try { created += JSON.parse(w.body).filter(x => x.entity_id === one.id && x.type === 'inspection_expiry').length } catch {} })
    out.reminders._amplificationProbe[name] = { inspectionReminderRowsInserted: created }; await r.ctx.close()
  }
  TABLES.reminders.length = 0; JSON.parse(before).forEach(x => TABLES.reminders.push(x))
}
// ---- 2. Drivers / Vehicle Owners crashes
out.crashes = {}
for (const [name, route] of [['drivers', '/drivers'], ['vehicle-owners', '/owners']]) {
  const r = await open('owner', route)
  const entry = { loadPageErrors: r.pageErrors, loadConsoleErrors: r.consoleErrors, afterRowClick: null }
  const body = await r.page.evaluate(() => document.querySelector('main')?.innerText.length || 0)
  entry.mainTextLength = body
  entry.rowCount = await r.page.locator('tbody tr, [role=row]').count()
  entry.clickedFirstRow = false
  const row = r.page.locator('tbody tr').first()
  if (entry.rowCount) { await row.click({ timeout: 4000 }).then(() => { entry.clickedFirstRow = true }).catch(e => { entry.clickError = String(e).slice(0, 160) }); await r.page.waitForTimeout(600) }
  entry.afterRowClick = { pageErrors: r.pageErrors.slice(), consoleErrors: r.consoleErrors.slice(), rootEmpty: await r.page.evaluate(() => (document.getElementById('root')?.innerText || '').trim().length === 0) }
  await r.page.screenshot({ path: path.join(OUT, `${name}-after-edit.png`) }); await r.ctx.close()
  out.crashes[name] = entry
}
fs.writeFileSync(path.join(OUT, 'a-investigate.json'), JSON.stringify(out, null, 2)); console.log(JSON.stringify(out, null, 2).slice(0, 6000))
await browser.close(); srv.close()
