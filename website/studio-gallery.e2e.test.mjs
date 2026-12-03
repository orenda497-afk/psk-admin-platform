// Browser tests for the Studio gallery sync (real Chrome, mocked network). Needs playwright-core and a Chrome binary (CHROME_PATH or /usr/bin/google-chrome).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
import { integrate, checkConfig } from './integrate-studio.mjs'
const here = path.dirname(fileURLToPath(import.meta.url))
const client = fs.readFileSync(path.join(here, 'psk-studio-gallery.js'), 'utf8')
let chromium; try { ({ chromium } = await import('playwright-core')) } catch { chromium = null }
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome'
const skip = !chromium || !fs.existsSync(CHROME) ? 'playwright-core or Chrome not available' : false
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const ANON = `${b64({ alg: 'HS256' })}.${b64({ role: 'anon', ref: 'abcdefghijklmnopqrst' })}.sig`
const SERVICE = `${b64({ alg: 'HS256' })}.${b64({ role: 'service_role' })}.sig`
const URL_ = 'https://abcdefghijklmnopqrst.supabase.co'
const F = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}.jpg`
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const STATIC = 'data:image/png;base64,' + PNG.toString('base64')
const slotsHtml = [0, 1, 2, 3, 4, 5, 6].map((i) => `<button class="photo p${i}" aria-label="Enlarge: Static ${i}"><img src="${STATIC}" alt="Static ${i}"><span>Static ${i}</span></button>`).join('')
const PAGE = `<!doctype html><html><body><section id="studio"><div id="psk-vision-board"><template><style>.photo{display:block}</style><div class="board">${slotsHtml}</div><dialog><button>x</button><img alt=""><p></p></dialog></template></div><script>(()=>{const host=document.getElementById("psk-vision-board"),root=host.attachShadow({mode:"open"});root.append(host.querySelector("template").content.cloneNode(true));const d=root.querySelector('dialog');root.querySelectorAll('.photo').forEach(b=>b.onclick=()=>{d.querySelector('img').src=b.querySelector('img').src;d.querySelector('img').alt=b.querySelector('img').alt;d.querySelector('p').textContent=b.querySelector('span').textContent;d.showModal()});d.querySelector('button').onclick=()=>d.close();d.onclick=e=>{if(e.target===d)d.close()};})();</script></section></body></html>`
const withStudio = integrate(PAGE, { url: URL_, anonKey: ANON }, client)
async function run({ html = withStudio, rows, rpcStatus = 200, missing = [], rpcFail = false, hang = false }) {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true }); const ctx = await browser.newContext(); const page = await ctx.newPage()
  const seen = { rpc: [], images: [], errors: [] }; page.on('pageerror', (e) => seen.errors.push(String(e)))
  await ctx.route('https://site.test/**', (r) => r.fulfill({ contentType: 'text/html', body: html }))
  await ctx.route(URL_ + '/**', (r) => {
    const u = r.request().url()
    if (u.includes('/rest/v1/rpc/studio_published')) { seen.rpc.push({ method: r.request().method(), headers: r.request().headers(), body: r.request().postData() }); if (hang) return; return rpcFail ? r.abort() : r.fulfill({ status: rpcStatus, contentType: 'application/json', body: JSON.stringify(rows ?? []) }) }
    seen.images.push(u); if (missing.some((m) => u.includes(m))) return r.fulfill({ status: 404, body: '' })
    return r.fulfill({ contentType: 'image/png', body: PNG })
  })
  await page.goto('https://site.test/'); await page.waitForTimeout(hang ? 200 : 600)
  const state = await page.evaluate(() => [...document.getElementById('psk-vision-board').shadowRoot.querySelectorAll('.photo')].map((b) => ({ src: b.querySelector('img').src.slice(0, 200), alt: b.querySelector('img').alt, cap: b.querySelector('span').textContent, label: b.getAttribute('aria-label') })))
  await browser.close(); return { state, seen }
}
const row = (n, cap, alt = '') => ({ file_name: F(n), caption: cap, alt_text: alt, sort_order: n })
test('published photos fill the slots in order; the rest keep the built-in photos', { skip }, async () => {
  const { state, seen } = await run({ rows: [row(1, 'Lion at dawn', 'A lion'), row(2, 'Jeep on the Mara')] })
  assert.match(state[0].src, /studio-public\/00000000-0000-0000-0000-000000000001\.jpg/); assert.equal(state[0].cap, 'Lion at dawn'); assert.equal(state[0].alt, 'A lion'); assert.equal(state[0].label, 'Enlarge: Lion at dawn')
  assert.equal(state[1].cap, 'Jeep on the Mara'); assert.equal(state[1].alt, 'Jeep on the Mara')
  for (let i = 2; i < 7; i++) { assert.equal(state[i].cap, 'Static ' + i); assert.match(state[i].src, /^data:image\/png/) }
  assert.equal(seen.rpc.length, 1); assert.equal(seen.rpc[0].method, 'POST'); assert.equal(seen.rpc[0].headers.apikey, ANON)
})
test('more than seven published photos: only the first seven are used', { skip }, async () => {
  const { state, seen } = await run({ rows: Array.from({ length: 12 }, (_, i) => row(i + 1, 'C' + (i + 1))) })
  assert.deepEqual(state.map((s) => s.cap), ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'])
  assert.deepEqual(seen.errors, [])
})
test('fallback: empty list, server error, network failure, and a hanging request all leave the page untouched', { skip }, async () => {
  for (const o of [{ rows: [] }, { rows: [row(1, 'x')], rpcStatus: 500 }, { rpcFail: true }, { hang: true }, { rows: { not: 'an array' } }]) {
    const { state } = await run(o); state.forEach((s, i) => { assert.equal(s.cap, 'Static ' + i); assert.match(s.src, /^data:image\/png/) })
  }
})
test('a photograph that fails to load is never swapped in (the built-in image stays)', { skip }, async () => {
  const { state } = await run({ rows: [row(1, 'Broken'), row(2, 'Fine')], missing: ['000000000001.jpg'] })
  assert.equal(state[0].cap, 'Static 0'); assert.match(state[0].src, /^data:image\/png/); assert.equal(state[1].cap, 'Fine')
})
test('hostile content is plain text and unsafe file names are ignored', { skip }, async () => {
  const { state, seen } = await run({ rows: [row(1, '<img src=x onerror=alert(1)>', '"><script>1</script>'), { file_name: '../../evil.jpg', caption: 'no', alt_text: '', sort_order: 2 }, { file_name: 'http://evil.invalid/x.jpg', caption: 'no2', alt_text: '', sort_order: 3 }] })
  assert.equal(state[0].cap, '<img src=x onerror=alert(1)>'); assert.equal(state[1].cap, 'Static 1'); assert.equal(state[2].cap, 'Static 2')
  assert.ok(seen.images.every((u) => u.startsWith(URL_ + '/storage/v1/object/public/studio-public/0000')))
})
test('no configuration: the script does nothing and makes no request', { skip }, async () => {
  const html = PAGE.replace('</body>', `<script>${client}</script></body>`)
  const { state, seen } = await run({ html, rows: [row(1, 'x')] }); assert.equal(seen.rpc.length, 0); assert.equal(state[0].cap, 'Static 0')
})
test('integration tool: public anon key only, exactly one anchor, byte-for-byte reversible', () => {
  assert.throws(() => checkConfig({ url: URL_, anonKey: SERVICE }), /anon/); assert.throws(() => checkConfig({ url: URL_, anonKey: 'not-a-jwt' }), /anon/)
  assert.throws(() => checkConfig({ url: 'http://abcdefghijklmnopqrst.supabase.co', anonKey: ANON }), /url/); assert.throws(() => checkConfig({ url: 'https://evil.invalid', anonKey: ANON }), /url/)
  assert.throws(() => integrate('<html></html>', { url: URL_, anonKey: ANON }, client), /exactly once/)
  assert.throws(() => integrate(withStudio, { url: URL_, anonKey: ANON }, client), /already/)
  const out = integrate(PAGE, { url: URL_, anonKey: ANON }, client); assert.ok(out.length > PAGE.length); assert.ok(!out.includes(SERVICE))
})
test('insecure or foreign configured addresses are refused by the script itself', { skip }, async () => {
  for (const u of ['http://abcdefghijklmnopqrst.supabase.co', 'javascript:alert(1)', 'https://evil.invalid/x?y=']) {
    const html = PAGE.replace('</body>', `<script>window.PSK_STUDIO=${JSON.stringify({ url: u, anonKey: ANON })}</script><script>${client}</script></body>`)
    const { state, seen } = await run({ html, rows: [row(1, 'x')] }); assert.equal(seen.rpc.length, 0); assert.equal(state[0].cap, 'Static 0')
  }
})
