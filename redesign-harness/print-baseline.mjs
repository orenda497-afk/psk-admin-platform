// Printed-document baseline: renders each approved document template from synthetic rows and stores a pixel image plus a hash of the rendered markup.
// Usage: node print-baseline.mjs --dist <dist> --out <dir>
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { chromium } from 'playwright-core'
import { serveDist } from './lib/server.mjs'
import { installMock } from './lib/mock.mjs'
import { NOW_ISO } from './lib/fixtures.mjs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', '/tmp/ops2-dist-main')), OUT = path.resolve(arg('out', 'results/printed'))
fs.mkdirSync(OUT, { recursive: true })
const { srv, origin } = await serveDist(DIST)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const cases = [
  ['/quotations', 'SYN-QUO-001', 'quotation-eldoret'], ['/invoices', 'SYN-INV-001', 'invoice-eldoret'], ['/receipts', 'SYN-REC-001', 'receipt-eldoret'],
  ['/credit-notes', 'SYN-CRN-001', 'credit-note-kisumu'], ['/debit-notes', 'SYN-DBN-001', 'debit-note-kisumu'], ['/invoices', 'SYN-INV-002', 'invoice-kisumu'],
]
const res = []
for (const [route, ref, name] of cases) {
  const log = { siteOrigin: origin, external: [], writes: [], reads: [], rpc: [], unhandled: [] }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', timezoneId: 'Africa/Nairobi', locale: 'en-GB' })
  await installMock(ctx, { role: 'owner', log }); const page = await ctx.newPage()
  await page.clock.install({ time: new Date(NOW_ISO) })
  await page.goto(origin + route); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(600)
  let status = 'ok', hash = null
  try {
    const row = page.locator('tr', { hasText: ref }).first(); await row.waitFor({ timeout: 4000 })
    await row.locator('button').first().click()
    const el = page.locator('.psk-document').first(); await el.waitFor({ timeout: 4000 })
    await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' }); await page.waitForTimeout(400)
    await el.screenshot({ path: path.join(OUT, name + '.png') })
    const html = await el.evaluate(e => e.outerHTML.replace(/\s+/g, ' ')); hash = crypto.createHash('sha256').update(html).digest('hex').slice(0, 16)
    fs.writeFileSync(path.join(OUT, name + '.html'), html)
  } catch (e) { status = 'NOT CAPTURED: ' + String(e.message).split('\n')[0].slice(0, 100) }
  res.push({ name, ref, status, markupHash: hash }); await ctx.close()
}
fs.writeFileSync(path.join(OUT, 'printed-baseline.json'), JSON.stringify(res, null, 1))
console.log(res.map(r => `${r.name}: ${r.status} ${r.markupHash || ''}`).join('\n'))
await browser.close(); srv.close()
