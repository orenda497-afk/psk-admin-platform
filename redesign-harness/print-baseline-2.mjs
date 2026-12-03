// Print-preview baselines for the rental agreement and the vehicle handover (check-out and check-in) documents.
// Usage: node print-baseline-2.mjs --dist <dist> --out <dir> [--compare <baseline.json>]
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'
import { chromium } from 'playwright-core'
import { serveDist } from './lib/server.mjs'
import { installMock } from './lib/mock.mjs'
import { NOW_ISO, TABLES } from './lib/fixtures.mjs'
// Extra SYNTHETIC rows for this script only (the shared fixtures, and so the committed baselines, are not changed).
TABLES.handover_checklists.push({ id: 'h-print-out', created_at: '2026-12-02T07:30:00+00:00', checklist_ref: 'SYN-HOC-OUT-001', branch: 'kisumu', type: 'checkout', vehicle_reg: 'KSY 002B', vehicle_make: 'Toyota', vehicle_model: 'Prado', client_name: 'Synthetic Client 1', client_phone: '0710000000', odometer: 45210, fuel_level: '3/4', condition_notes: 'Synthetic: minor scuff on rear bumper, noted at hand-over.', damage_found: true, damage_description: 'Synthetic: scratch, left rear door', photo_urls: [], client_signed: true, staff_name: 'Synthetic Ops' }, { id: 'h-print-in', created_at: '2026-12-03T06:10:00+00:00', checklist_ref: 'SYN-HOC-IN-001', branch: 'eldoret', type: 'checkin', vehicle_reg: 'KSY 001A', vehicle_make: 'Toyota', vehicle_model: 'Land Cruiser', client_name: 'Synthetic Client 2', client_phone: '0720000000', odometer: 80412, fuel_level: 'Full', condition_notes: null, damage_found: false, damage_description: null, photo_urls: [], client_signed: false, staff_name: 'Synthetic Ops' })
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', '/tmp/ops2-dist-flagoff')), OUT = path.resolve(arg('out', '/tmp/print2')), CMP = arg('compare'); fs.mkdirSync(OUT, { recursive: true })
const { srv, origin } = await serveDist(DIST); const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16)
async function open(route) {
  const log = { siteOrigin: origin, external: [], writes: [], reads: [], rpc: [], unhandled: [] }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, reducedMotion: 'reduce', timezoneId: 'Africa/Nairobi', locale: 'en-GB' })
  await installMock(ctx, { role: 'owner', log }); const page = await ctx.newPage(); await page.clock.install({ time: new Date(NOW_ISO) })
  await page.goto(origin + route); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(800); return { ctx, page, log }
}
const res = []
async function capture(name, route, steps, selector) {
  let status = 'ok', hash = null, pdfPages = null, size = null, printable = null
  const { ctx, page, log } = await open(route)
  try {
    await steps(page); const el = page.locator(selector).first(); await el.waitFor({ timeout: 5000 })
    await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' }); await page.waitForTimeout(400)
    await el.screenshot({ path: path.join(OUT, name + '.png') })
    const html = await el.evaluate(e => e.outerHTML.replace(/\s+/g, ' ')); hash = sha(html); fs.writeFileSync(path.join(OUT, name + '.html'), html)
    size = await el.evaluate(e => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) } })
    printable = await el.evaluate(e => !!e.closest('.psk-document'))
    // print preview: the same page in print media, A4, to a PDF; count pages
    await page.emulateMedia({ media: 'print' }); const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: false })
    fs.writeFileSync(path.join(OUT, name + '-print.pdf'), pdf); pdfPages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length
  } catch (e) { status = 'NOT CAPTURED: ' + String(e.message).split('\n')[0].slice(0, 120) }
  res.push({ name, status, markupHash: hash, printPdfPages: pdfPages, inPagePrintShowsDocument: printable, size, externalRequests: log.external.length, writes: log.writes.length }); await ctx.close()
}
await capture('rental-agreement-eldoret', '/agreements', async (p) => { await p.locator('main button:has-text("Preview")').first().click(); await p.waitForTimeout(700) }, '#agreement-doc')
const agrSecond = await (async () => { const { ctx, page } = await open('/agreements'); const n = await page.locator('tbody tr').count(); const t = await page.locator('tbody tr').allInnerTexts(); await ctx.close(); return { n, t: t.map(x => x.slice(0, 60).replace(/\s+/g, ' ')) } })()
for (const [name, ref] of [['handover-checkout-kisumu-with-damage', 'SYN-HOC-OUT-001'], ['handover-checkin-eldoret', 'SYN-HOC-IN-001']])
  await capture(name, '/handover', async (p) => { await p.locator('tr', { hasText: ref }).first().click(); await p.waitForTimeout(400); await p.locator('button:has-text("Print / PDF")').first().click(); await p.waitForTimeout(700) }, 'div[style*="rgb(255, 253, 247)"]')
fs.writeFileSync(path.join(OUT, 'printed-baseline-agreement-handover.json'), JSON.stringify({ capturedAt: NOW_ISO, res, agreementsListed: agrSecond }, null, 1))
console.log(res.map(r => `${r.name}: ${r.status} hash=${r.markupHash} printPages=${r.printPdfPages} inPagePrintShowsDocument=${r.inPagePrintShowsDocument} size=${JSON.stringify(r.size)} writes=${r.writes}`).join('\n'), '\nagreements in fixtures:', agrSecond.n)
if (CMP) { const b = JSON.parse(fs.readFileSync(path.resolve(CMP), 'utf8')); let d = 0; res.forEach((r, i) => { const x = b.res[i]; if (!x || r.markupHash !== x.markupHash || r.printPdfPages !== x.printPdfPages) { d++; console.log('DIFF', r.name) } }); console.log('print differences:', d); process.exitCode = d ? 1 : 0 }
await browser.close(); srv.close()
