// Captures the payloads the app sends for financial writes, using synthetic data and the mock backend (nothing is applied anywhere).
// Usage: node financial-payloads.mjs --dist <dist> --out <json>   |   node financial-payloads.mjs --dist <dist> --out <json> --compare <baseline.json>
import fs from 'node:fs'; import path from 'node:path'
import { chromium } from 'playwright-core'
import { serveDist } from './lib/server.mjs'
import { installMock } from './lib/mock.mjs'
import { NOW_ISO, TABLES } from './lib/fixtures.mjs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', '/tmp/ops2-dist-flagoff')), OUT = path.resolve(arg('out', '/tmp/fin-payloads.json')), CMP = arg('compare')
const { srv, origin } = await serveDist(DIST); const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const norm = (s) => s.replace(/PSK-([A-Z]+)-(\d{4})-\d{4}/g, 'PSK-$1-$2-<rand>').replace(/syn-new-\d+/g, 'syn-new')
async function scenario(name, route, fn, role = 'owner') {
  const log = { siteOrigin: origin, external: [], writes: [], reads: [], rpc: [], unhandled: [] }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', timezoneId: 'Africa/Nairobi', locale: 'en-GB' })
  await installMock(ctx, { role, rls: 'open', log }); const page = await ctx.newPage()
  const popups = []; await ctx.route('https://wa.me/**', r => { let u = r.request().url(); try { u = decodeURIComponent(u) } catch { u = unescape(u) } popups.push(norm(u.slice(0, 400))); r.abort() })
  page.on('dialog', d => d.dismiss().catch(() => {}))
  await page.clock.install({ time: new Date(NOW_ISO) })
  await page.goto(origin + route, { waitUntil: 'load' }); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(800)
  let error = null; try { await fn(page) } catch (e) { error = String(e).slice(0, 200) }
  await page.waitForTimeout(600)
  const writes = log.writes.filter(w => !(w.table === 'audit_log')).map(w => ({ method: w.method, table: w.table, query: norm(w.query), body: w.body ? norm(w.body) : null }))
  await ctx.close(); return { name, error, writes, whatsapp: popups.map(p => p.replace(/^https:\/\/wa\.me\/(\d+).*?text=/, 'wa.me/<phone> text=')) }
}
const fill = (page, ph, v) => page.locator(`input[placeholder="${ph}"]`).first().fill(String(v))
const results = []
results.push(await scenario('expense via Finance modal', '/finance/expenses', async (p) => {
  await p.locator('button:has-text("expense")').first().click().catch(async () => p.locator('button:has-text("Expense")').first().click())
  await p.waitForTimeout(300)
  await p.locator('input[placeholder="e.g. Fuel — Shell Eldoret"]').fill('SYNTHETIC fuel test'); await p.locator('input[placeholder="0"]').first().fill('1500')
  await p.locator('button:has-text("Save Expense")').last().click()
}))
results.push(await scenario('expense via Add Expense page (staff screen)', '/add-expense', async (p) => {
  await p.locator('input[placeholder="e.g. Fuel — Shell Eldoret"]').fill('SYNTHETIC staff expense'); await p.locator('input[placeholder="0"]').first().fill('900')
  await p.locator('main button').filter({ hasText: /submit|save|log/i }).last().click()
}, 'ops'))
results.push(await scenario('M-Pesa log, matched to an invoice (creates receipt)', '/finance/mpesa', async (p) => {
  await p.locator('button:has-text("Log M-Pesa")').first().click(); await p.waitForTimeout(300)
  await p.locator('input[placeholder="e.g. RGJ4K8L9QP"]').fill('SYNTEST0001'); await p.locator('input[placeholder="0"]').first().fill('5000'); await p.locator('input[placeholder="e.g. JOHN KAMAU"]').fill('SYNTHETIC PAYER')
  const inv = TABLES.psk_documents.find(d => d.doc_type === 'invoice' && d.status !== 'paid')
  await p.locator('select').filter({ has: p.locator('option', { hasText: 'Not matched yet' }) }).selectOption(inv.doc_ref)
  await p.locator('button:has-text("Log M-Pesa Transaction")').last().click()
}))
results.push(await scenario('M-Pesa log, unmatched', '/finance/mpesa', async (p) => {
  await p.locator('button:has-text("Log M-Pesa")').first().click(); await p.waitForTimeout(300)
  await p.locator('input[placeholder="e.g. RGJ4K8L9QP"]').fill('SYNTEST0002'); await p.locator('input[placeholder="0"]').first().fill('2500'); await p.locator('input[placeholder="e.g. JOHN KAMAU"]').fill('SYNTHETIC PAYER 2')
  await p.locator('button:has-text("Log M-Pesa Transaction")').last().click()
}))
results.push(await scenario('M-Pesa reconcile existing transaction to invoice', '/finance/mpesa', async (p) => {
  const inv = TABLES.psk_documents.find(d => d.doc_type === 'invoice' && d.status !== 'paid')
  await p.locator('select:has(option:text("Match to..."))').first().selectOption(inv.doc_ref); await p.waitForTimeout(200)
  await p.locator('button:has-text("Match"), button:has-text("✓")').last().click()
}))
results.push(await scenario('owner payout create', '/finance/payouts', async (p) => {
  await p.locator('button:has-text("Calculate payout")').first().click(); await p.waitForTimeout(300)
  await p.locator('select').filter({ has: p.locator('option', { hasText: 'Select owner' }) }).selectOption({ index: 1 })
  await p.locator('input[placeholder="e.g. January 2026"]').fill('SYNTHETIC 2026-12'); const nums = p.locator('input[placeholder="0"]'); await nums.nth(0).fill('200000'); await nums.nth(1).fill('20000')
  await p.locator('button:has-text("Save Payout Record")').last().click()
}))
results.push(await scenario('owner payout mark paid', '/finance/payouts', async (p) => { await p.locator('button:has-text("Paid")').first().click() }))
results.push(await scenario('Documents: create invoice', '/finance/documents', async (p) => {
  await p.locator('main button:has-text("Invoice (")').click(); await p.waitForTimeout(300)
  await p.locator('main button:has-text("+ New Invoice")').click(); await p.waitForTimeout(500)
  await p.locator('select').filter({ has: p.locator('option', { hasText: 'Select client or fill manually' }) }).selectOption({ index: 1 })
  await p.locator('input[placeholder*="Prado hire"]').first().fill('SYNTHETIC vehicle hire')
  const nums = p.locator('input[type=number]'); const n = await nums.count(); if (n >= 2) { await nums.nth(0).fill('2'); await nums.nth(1).fill('15000') }
  await p.locator('button:has-text("Create Invoice")').last().click()
}))
results.push(await scenario('Documents: mark invoice paid (auto-creates receipt)', '/finance/documents', async (p) => {
  await p.locator('main button:has-text("Invoice (")').click(); await p.waitForTimeout(300)
  await p.locator('main button:has-text("View")').first().click(); await p.waitForTimeout(500)
  await p.locator('button:has-text("Mark Paid")').first().click()
}))
const outObj = { capturedAt: NOW_ISO, results }
fs.writeFileSync(OUT, JSON.stringify(outObj, null, 2))
for (const r of results) console.log(`${r.error ? 'ERR ' : 'ok  '} ${r.name}: ${r.writes.length} writes${r.error ? ' | ' + r.error : ''}${r.writes.length ? ' [' + r.writes.map(w => w.method + ' ' + w.table).join(', ') + ']' : ''}${r.whatsapp.length ? ' + WhatsApp message' : ''}`)
if (CMP) {
  const base = JSON.parse(fs.readFileSync(path.resolve(CMP), 'utf8')); let diffs = 0
  results.forEach((r, i) => { const b = base.results[i]; const same = JSON.stringify([r.writes, r.whatsapp]) === JSON.stringify([b.writes, b.whatsapp]); if (!same) { diffs++; console.log('DIFF', r.name) } })
  console.log(`financial payload differences: ${diffs}`); process.exitCode = diffs ? 1 : 0
}
await browser.close(); srv.close()
