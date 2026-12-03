// Responsive, large-dataset and image-heavy tests on synthetic data. Usage: node scale-responsive.mjs --dist <dist> --out <dir> [--part responsive|scale|images|all]
import fs from 'node:fs'; import path from 'node:path'
import { chromium } from 'playwright-core'
import { serveDist } from './lib/server.mjs'
import { installMock, BACKEND } from './lib/mock.mjs'
import { NOW_ISO, TABLES } from './lib/fixtures.mjs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', '/tmp/ops2-dist-flagoff')), OUT = path.resolve(arg('out', '/tmp/scale-out')), PART = arg('part', 'all'); fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true })
if (PART === 'images' || PART === 'all') process.env.MOCK_PROJECT = '1'
const { srv, origin } = await serveDist(DIST); const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const WIDTHS = [390, 768, 1024, 1280, 1440, 1920]
const ROUTES = ['/', '/bookings', '/registry', '/clients', '/documents', '/finance', '/finance/mpesa', '/finance/expenses', '/reminders', '/agreements', '/handover', '/drivers', '/owners', '/vehicles', '/analytics']
const out = { capturedAt: NOW_ISO }
async function visit(route, { width = 1440, height = 900, role = 'owner', shot, collect } = {}) {
  const log = { siteOrigin: origin, external: [], writes: [], reads: [], rpc: [], unhandled: [] }
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', timezoneId: 'Africa/Nairobi', locale: 'en-GB', isMobile: width < 700, hasTouch: width < 700 })
  await installMock(ctx, { role, rls: 'open', log }); const page = await ctx.newPage(); let bytes = 0, reqs = 0
  page.on('response', async (r) => { if (r.url().startsWith(BACKEND + '/rest/')) { reqs++; try { bytes += (await r.body()).length } catch {} } })
  await page.addInitScript(() => { window.__long = 0; try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__long += e.duration)).observe({ entryTypes: ['longtask'] }) } catch {} })
  await page.clock.install({ time: new Date(NOW_ISO) })
  const t0 = Date.now(); await page.goto(origin + route, { waitUntil: 'load' }); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(900)
  const loadMs = Date.now() - t0
  const m = await page.evaluate(() => {
    const de = document.documentElement, main = document.querySelector('main'); const vw = innerWidth
    let off = 0, worst = null; if (main) main.querySelectorAll('*').forEach(el => { const r = el.getBoundingClientRect(); if (r.width > 0 && r.right > vw + 2 && getComputedStyle(el).position !== 'fixed') { off++; if (!worst || r.right > worst.right) worst = { tag: el.tagName, right: Math.round(r.right), cls: String(el.className).slice(0, 30) } } })
    const sidebar = [...document.querySelectorAll('nav, aside')].find(e => e.getBoundingClientRect().width > 100)
    return { pageScrollW: de.scrollWidth, vw, hOverflowPx: Math.max(0, de.scrollWidth - vw), elementsPastRightEdge: off, worst, sidebarVisible: !!sidebar && sidebar.getBoundingClientRect().right > 0 && sidebar.getBoundingClientRect().left >= -1, dom: document.getElementsByTagName('*').length, longTaskMs: Math.round(window.__long || 0), heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, bodyChars: document.body.innerText.length }
  })
  if (shot) await page.screenshot({ path: shot, fullPage: false, type: 'jpeg', quality: 55 })
  const extra = collect ? await collect(page) : null
  await ctx.close(); return { route, width, loadMs, restBytes: log.bytes || bytes, restRequests: reqs, ...m, extra }
}
if (PART === 'responsive' || PART === 'all') {
  out.responsive = []
  for (const w of WIDTHS) for (const r of ROUTES) {
    const slug = (r === '/' ? 'home' : r.replace(/^\//, '').replace(/\//g, '_')); const res = await visit(r, { width: w, height: w < 700 ? 800 : 900, shot: [390, 768, 1920].includes(w) ? path.join(OUT, 'shots', `${slug}-${w}.jpg`) : null })
    out.responsive.push(res); process.stdout.write('.')
  }
  console.log()
}
const clone = (row, i, over) => ({ ...row, id: `big-${i}-${Math.random().toString(16).slice(2, 10)}`, ...over(i) })
function grow(table, n, over) { const base = TABLES[table].slice(); if (!base.length) return; const keep = base.slice(); for (let i = 0; i < n; i++) keep.push(clone(base[i % base.length], i, over)); TABLES[table].length = 0; keep.forEach(x => TABLES[table].push(x)) }
if (PART === 'scale' || PART === 'all') {
  const N = { bookings: 3000, clients: 2000, vehicles: 300, expenses: 5000, mpesa_transactions: 3000, psk_documents: 2000, reminders: 1000, drivers: 200, vehicle_owners: 150, maintenance_logs: 1500, fuel_logs: 3000, rental_agreements: 1500, handover_checklists: 1500, audit_log: 3000 }
  const over = { bookings: (i) => ({ booking_ref: `BIG-${i}`, status: ['confirmed', 'active', 'completed', 'cancelled'][i % 4] }), clients: (i) => ({ name: `Big Client ${i}`, phone: `07${String(10000000 + i)}` }), vehicles: (i) => ({ reg: `BIG ${i}X` }), expenses: (i) => ({ description: `Big expense ${i}` }), mpesa_transactions: (i) => ({ mpesa_ref: `BIGM${i}` }), psk_documents: (i) => ({ doc_ref: `BIG-DOC-${i}` }), reminders: (i) => ({ title: `Big reminder ${i}`, resolved: i % 3 === 0 }), drivers: (i) => ({ name: `Big Driver ${i}` }), vehicle_owners: (i) => ({ name: `Big Owner ${i}` }), maintenance_logs: () => ({}), fuel_logs: () => ({}), rental_agreements: (i) => ({ agreement_ref: `BIG-AGR-${i}` }), handover_checklists: (i) => ({ checklist_ref: `BIG-HOC-${i}` }), audit_log: () => ({}) }
  const before = Object.fromEntries(Object.keys(N).map(k => [k, TABLES[k]?.length])); for (const [t, n] of Object.entries(N)) if (TABLES[t]) grow(t, n, over[t])
  out.scale = { rows: Object.fromEntries(Object.keys(N).map(k => [k, `${before[k]} -> ${TABLES[k]?.length}`])), results: [] }
  for (const r of ['/', '/bookings', '/registry', '/clients', '/documents', '/finance', '/finance/mpesa', '/finance/expenses', '/reminders', '/agreements', '/handover', '/drivers', '/owners', '/vehicles', '/analytics', '/audit']) {
    const res = await visit(r, { width: 1440, collect: async (p) => ({ tableRows: await p.locator('tbody tr').count() }) }); out.scale.results.push(res); process.stdout.write('.')
  }
  console.log()
}
if (PART === 'images' || PART === 'all') {
  // Images: 1.2 MB noise JPEG served by the mock host as data URIs inside rows, like photos stored in the database.
  const { execSync } = await import('node:child_process'); const img = '/tmp/synthetic-noise.jpg'
  execSync(`python3 -c "import os;from PIL import Image;im=Image.frombytes('RGB',(1400,1000),os.urandom(1400*1000*3));im.save('${img}',quality=88)"`)
  const b64 = 'data:image/jpeg;base64,' + fs.readFileSync(img).toString('base64'); out.images = { imageBytesEach: fs.statSync(img).size, results: [] }
  const cl = TABLES.clients.slice(0, 20); cl.forEach(c => { c.id_photo_url = b64; c.photos = [b64, b64] }); TABLES.handover_checklists.forEach(h => { h.photo_urls = [b64, b64, b64] })
  for (const r of ['/clients', '/analytics', '/handover', '/documents', '/']) { const res = await visit(r, { width: 1440 }); out.images.results.push(res); process.stdout.write('.') }
  console.log()
}
fs.writeFileSync(path.join(OUT, 'scale-responsive.json'), JSON.stringify(out, null, 1))
const fmt = (r) => `${r.route.padEnd(18)} w=${String(r.width).padEnd(5)} load=${String(r.loadMs).padStart(5)}ms rest=${(r.restBytes / 1024).toFixed(0).padStart(6)}KB dom=${String(r.dom).padStart(6)} long=${String(r.longTaskMs).padStart(5)}ms heap=${r.heapMB}MB hOverflow=${r.hOverflowPx}px past=${r.elementsPastRightEdge}${r.extra ? ' rows=' + r.extra.tableRows : ''}`
if (out.responsive) { const bad = out.responsive.filter(r => r.hOverflowPx > 0); console.log(`responsive: ${out.responsive.length} cells, ${bad.length} with page-level horizontal overflow`); bad.slice(0, 40).forEach(r => console.log('  ' + fmt(r))) }
if (out.scale) { console.log('scale rows:', JSON.stringify(out.scale.rows)); out.scale.results.forEach(r => console.log('  ' + fmt(r))) }
if (out.images) { console.log('images (each ' + (out.images.imageBytesEach / 1024).toFixed(0) + ' KB):'); out.images.results.forEach(r => console.log('  ' + fmt(r))) }
await browser.close(); srv.close()
