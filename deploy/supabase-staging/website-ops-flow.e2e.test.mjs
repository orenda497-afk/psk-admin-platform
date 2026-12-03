// Website Operations + PSK Studio, end to end in real Chrome, against the REAL staging SQL running in a scratch PostgreSQL database.
// Every dashboard number, booking row, status change, upload registration, publish and unpublish below is executed by the actual database functions
// (not canned answers); only Supabase's own services (sign-in, file storage, edge function glue) are stood in for. Data is synthetic.
// Needs: playwright-core, Chrome, ffmpeg + ImageMagick (to make sample media), and a PostgreSQL server (PG* env vars) with a database named by PSK_DEMO_DB
// that already holds the migration chain plus demo-seed.sql (the CI job and the local run both prepare it). Screenshots go to SHOTS (default: temp dir).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..')
let chromium; try { ({ chromium } = await import('playwright-core')) } catch { try { ({ chromium } = await import(path.join(root, 'website/node_modules/playwright-core/index.mjs'))) } catch { chromium = null } }
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome', DB = process.env.PSK_DEMO_DB
const have = (c) => spawnSync('which', [c]).status === 0
const skip = !chromium || !fs.existsSync(CHROME) || !DB || !have('ffmpeg') || !have('convert') ? 'needs playwright-core, Chrome, ffmpeg, ImageMagick and PSK_DEMO_DB' : false
const REF = 'abcdefghijklmnopqrst', SB = `https://${REF}.supabase.co`, SITE = 'https://staging-dashboard.test'
const OWNER = '00000000-0000-0000-0000-0000000000a1', SOCIAL = '00000000-0000-0000-0000-0000000000a2'
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'shots-')); fs.mkdirSync(SHOTS, { recursive: true })
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = (o) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(o)}.sig`
const q = (v) => v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`
function pg(sql, uid = '', aal = 'aal1') {
  const r = spawnSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-d', DB], { input: `set test.uid=${q(uid)};set test.aal=${q(aal)};\n${sql}`, encoding: 'utf8' })
  if (r.status !== 0) throw Object.assign(new Error((/ERROR:\s+(.*)/.exec(r.stderr) || [, r.stderr])[1]), { pg: true })
  return r.stdout.trim()
}
const meta = new Map()
function rpc(name, args, uid, aal) {
  if (!meta.has(name)) { const m = pg(`select p.proretset||'|'||pg_get_function_result(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=${q(name)} limit 1`); if (!m) throw new Error('no such function'); meta.set(name, m.split('|')) }
  const [set, ret] = meta.get(name)
  const a = Object.entries(args || {}).map(([k, v]) => `${k} := ${Array.isArray(v) ? q(`{${v.join(',')}}`) : typeof v === 'object' && v ? q(JSON.stringify(v)) : q(v)}`).join(',')
  const call = `public.${name}(${a})`
  const sql = set === 'true' ? `select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from ${call} t` : ret === 'void' ? `select ${call}` : `select to_jsonb(${call})`
  const out = pg(sql, uid, aal); return out ? JSON.parse(out) : null
}
// --- sample media -----------------------------------------------------------
const media = fs.mkdtempSync(path.join(os.tmpdir(), 'media-'))
const COLORS = [['#0B392F', '#F29A13'], ['#165546', '#EAF2E7'], ['#F29A13', '#0B392F'], ['#8A5200', '#F8F7F3'], ['#14513F', '#F29A13']]
function makeMedia() {
  if (fs.existsSync(path.join(media, 'drive.webm'))) return
  COLORS.forEach(([a, b], i) => execFileSync('convert', ['-size', '1600x1000', `gradient:${a}-${b}`, '-gravity', 'center', '-fill', 'white', '-pointsize', '90', '-annotate', '0', `Sample photo ${i + 1}`, path.join(media, `photo-${i + 1}.jpg`)]))
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=15', '-t', '2', '-c:v', 'libvpx', '-b:v', '300k', path.join(media, 'drive.webm')])
  fs.writeFileSync(path.join(media, 'notes.txt'), 'not media'); fs.writeFileSync(path.join(media, 'huge.mp4'), Buffer.alloc(41 * 1024 * 1024 + 1))
}
// --- build -------------------------------------------------------------------
let dist
function build() {
  if (dist) return dist
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-dash-'))
  execFileSync('npm', ['run', 'build:staging', '--', '--outDir', dist], { cwd: root, stdio: 'ignore', env: { ...process.env, VITE_STAGING_PROJECT_REF: REF, VITE_SUPABASE_URL: SB, VITE_SUPABASE_ANON_KEY: jwt({ role: 'anon', ref: REF }), VITE_WEBSITE_OPERATIONS: 'true', VITE_PSK_STUDIO: 'true', VITE_STUDIO_FUNCTION_URL: `${SB}/functions/v1/studio` } })
  return dist
}
async function open({ uid = OWNER, role = 'owner', aal = 'aal1', failUploads = [] } = {}) {
  const d = build(), browser = await chromium.launch({ executablePath: CHROME, headless: true }), ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await ctx.newPage()
  const files = new Map(), state = { uploads: 0, errors: [], consoleErrors: [] }
  page.on('pageerror', (e) => state.errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) state.consoleErrors.push(m.text()) })
  const exp = Math.floor(Date.now() / 1000) + 3600
  const user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'staff@staging.invalid', app_metadata: {}, user_metadata: {}, factors: [], created_at: new Date().toISOString() }
  const session = { access_token: jwt({ sub: uid, role: 'authenticated', aud: 'authenticated', aal, exp, email: 'staff@staging.invalid' }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user }
  await ctx.route(SITE + '/**', (r) => { const u = new URL(r.request().url()); let f = path.join(d, u.pathname); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(d, 'index.html'); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html' : f.endsWith('.png') ? 'image/png' : 'application/octet-stream' }) })
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  await ctx.route(SB + '/**', async (r) => {
    const req = r.request(), u = new URL(req.url()), p = u.pathname, j = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: cors })
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors, body: '' })
    if (p.endsWith('/auth/v1/token')) return j(200, session)
    if (p.endsWith('/auth/v1/user')) return j(200, user)
    if (p.endsWith('/auth/v1/logout')) return j(204, {})
    if (p.endsWith('/rest/v1/profiles')) { const asked = (u.searchParams.get('select') || '*').split(',').map((x) => x.trim()); const row = { id: uid, name: role === 'owner' ? 'Staging Owner' : 'Social Media', role, title: 'Synthetic', email: 'staff@staging.invalid', branch: 'eldoret', active: true, must_change_pw: false }; return j(200, Object.fromEntries(asked.filter((c) => c !== '*').map((c) => [c, row[c] ?? null]))) }
    if (p.includes('/rest/v1/rpc/')) {
      const name = p.split('/rpc/')[1]; const tok = (req.headers().authorization || '').replace('Bearer ', ''), claims = tok.split('.')[1] ? JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()) : {}
      try { return j(200, rpc(name, req.postDataJSON() || {}, claims.sub || '', claims.aal || 'aal1')) } catch (e) { return j(400, { message: e.message }) }
    }
    if (p.includes('/rest/v1/')) return j(200, [])
    if (p.includes('/storage/v1/object/sign/studio-private/') && req.method() === 'POST') return j(200, { signedURL: `/object/sign/studio-private/${decodeURIComponent(p.split('/').pop())}?token=t` })
    if (p.includes('/storage/v1/object/sign/studio-private/')) { const n = decodeURIComponent(p.split('/').pop()), f = files.get(n); return r.fulfill({ status: 200, body: f ? f.body : Buffer.alloc(0), contentType: f ? f.type : 'image/jpeg', headers: cors }) }
    if (p.includes('/storage/v1/object/studio-private/') && req.method() === 'POST') { const n = decodeURIComponent(p.split('/').pop()); state.uploads++; if (failUploads.includes(state.uploads)) return j(500, { message: 'boom' }); const ct = req.headers()['content-type'] || 'image/jpeg'; files.set(n, { body: req.postDataBuffer() || fs.readFileSync(path.join(media, ct.startsWith('video') ? 'drive.webm' : 'photo-1.jpg')), type: ct }); return j(200, { Key: n }) }
    if (p.includes('/storage/v1/object/studio-private') && req.method() === 'DELETE') { return j(200, []) }
    if (p.endsWith('/functions/v1/studio')) {
      const b = req.postDataJSON(), tok = (req.headers().authorization || '').replace('Bearer ', ''), sub = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()).sub
      try { if (b.action === 'publish') { rpc('studio_begin_publish', { p_id: b.id }, sub); rpc('studio_finish_publish', { p_id: b.id }, '') } else if (b.action === 'unpublish') { rpc('studio_unpublish', { p_id: b.id }, sub); rpc('studio_public_removed', { p_id: b.id }, '') } else throw new Error('unsupported in harness'); return j(200, { ok: true }) } catch (e) { return j(200, { ok: false, error: e.message }) }
    }
    return j(404, {})
  })
  await page.goto(SITE + '/'); await page.waitForSelector('input[type=password]', { timeout: 15000 })
  await page.screenshot({ path: path.join(SHOTS, '01-login.png') })
  await page.fill('input[type=email]', 'staff@staging.invalid'); await page.fill('input[type=password]', 'synthetic-password'); await page.keyboard.press('Enter')
  await page.waitForSelector('[data-sidebar=true]', { timeout: 20000 }); await page.waitForTimeout(500)
  return { browser, page, state }
}
const nav = async (page, url) => { await page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }, url); await page.waitForTimeout(400) }
const shot = (page, n, full = false) => page.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: full })
const count = (sql) => Number(pg(sql))
let skipRest = false
test('navigation: Intelligence is gone from sidebar and home, Website Operations is last, routes and data remain', { skip }, async () => {
  makeMedia(); const { browser, page, state } = await open()
  const side = await page.locator('[data-sidebar=true] nav').innerText(), home = await page.locator('main, body').first().innerText()
  assert.ok(!/Intelligence/.test(side), 'sidebar must not show Intelligence'); assert.ok(!/Intelligence/.test(home), 'home must not show Intelligence')
  const buttons = (await page.locator('[data-sidebar=true] nav > button, [data-sidebar=true] nav > div > button').allInnerTexts()).map((s) => s.trim()).filter(Boolean)
  assert.equal(buttons[buttons.length - 1], 'Website Operations', `last main item was ${buttons.at(-1)} in ${buttons}`)
  assert.ok(!/PSK Studio/.test(side), 'Studio is inside Website Operations, not a separate menu item'); assert.ok(!(await page.locator('img[src*=happy_week]').count()), 'monkey greeting removed')
  await page.waitForTimeout(4500); await shot(page, '02-home')
  await nav(page, '/analytics'); await page.waitForTimeout(800); assert.ok((await page.locator('body').innerText()).length > 50, 'Intelligence route still renders')
  assert.deepEqual(state.errors, []); await browser.close()
})
test('overview shows only real database counts and separates enquiries from reservations', { skip }, async () => {
  const { browser, page, state } = await open()
  await page.getByTestId('nav-website-operations').click(); await page.waitForSelector('[data-testid=website-operations]'); await page.waitForTimeout(1200)
  const body = await page.locator('[data-testid=website-operations]').innerText()
  const want = { enq: count("select count(*) from reservation_private.enquiries where status<>'spam'"), conf: count("select count(*) from reservation_private.booking_confirmations c join public.bookings b on b.id=c.booking_id where b.status='confirmed'") }
  const stat = async (label) => Number((await page.locator('button, div', { hasText: new RegExp('^' + label + '\\s*\\d+$', 'i') }).last().innerText()).replace(/\D/g, ''))
  assert.equal(await stat('Total enquiries'), want.enq); assert.equal(await stat('Confirmed'), want.conf)
  assert.match(body, /An enquiry is not a reservation/); assert.match(body, /not yet reservations/i); assert.match(body, /Recent customer enquiries/)
  assert.equal(await page.getByTestId('recent-enquiry').count(), Math.min(8, want.enq))
  assert.match(body, /PSK Studio/); assert.ok(!/NaN|undefined|null/.test(body))
  await shot(page, '03-website-operations-overview', true)
  assert.deepEqual(state.errors, []); await browser.close()
})
test('bookings: search, filter, details and status change work against the real database; no second factor needed', { skip }, async () => {
  const { browser, page } = await open()
  await nav(page, '/website-operations?tab=bookings'); await page.waitForSelector('[data-testid=booking-row]')
  assert.equal(await page.getByTestId('booking-row').count(), 9)
  await page.getByPlaceholder(/Customer name/).fill('Customer E'); await page.getByRole('button', { name: 'Search' }).click(); await page.waitForTimeout(700)
  assert.equal(await page.getByTestId('booking-row').count(), 1)
  await page.getByPlaceholder(/Customer name/).fill('%'); await page.getByRole('button', { name: 'Search' }).click(); await page.waitForTimeout(700)
  assert.equal(await page.getByTestId('booking-row').count(), 0, 'a wildcard character is searched literally')
  await page.getByRole('button', { name: 'Clear' }).click(); await page.selectOption('select', 'awaiting_payment'); await page.waitForTimeout(700)
  assert.equal(await page.getByTestId('booking-row').count(), 1); assert.match(await page.getByTestId('booking-row').first().innerText(), /Customer B/)
  await page.selectOption('select', 'confirmed'); await page.waitForTimeout(700); await page.getByTestId('booking-row').first().click(); await page.waitForSelector('[data-testid=booking-detail]')
  assert.match(await page.getByTestId('booking-detail').innerText(), /Customer E[\s\S]*e@example\.invalid/); await shot(page, '04-bookings-detail', true)
  await page.getByRole('button', { name: 'Mark trip started' }).click(); await page.getByRole('button', { name: /^Yes, mark trip started/i }).click(); await page.waitForTimeout(800)
  assert.equal(pg("select b.status from public.bookings b join reservation_private.booking_confirmations c on c.booking_id=b.id join reservation_private.contacts k on k.request_id=c.request_id where k.name='Customer E'"), 'active')
  assert.ok(count("select count(*) from digital_private.audit_log where action='booking.status_changed'") >= 1)
  await browser.close()
})
test('enquiries remain separate from bookings and can be managed', { skip }, async () => {
  const { browser, page } = await open()
  await nav(page, '/website-operations?tab=enquiries'); await page.waitForTimeout(1200)
  const t = await page.locator('[data-testid=website-operations]').innerText(); assert.match(t, /ENQ-2026-00000[1-5]/); assert.ok(!/ENQ-2026-000006/.test(t) || /spam/i.test(t))
  await shot(page, '05-enquiries'); await browser.close()
})
test('PSK Studio: five photos and one video in one batch; one failure keeps the successes; retry; validation; publish; website feed; reorder; unpublish', { skip }, async () => {
  const { browser, page, state } = await open({ failUploads: [3] })
  await nav(page, '/website-operations?tab=studio'); await page.waitForSelector('[data-testid=studio-panel]'); await page.waitForTimeout(800)
  const input = page.locator('input[type=file]')
  await input.setInputFiles([...[1, 2, 3, 4, 5].map((i) => path.join(media, `photo-${i}.jpg`)), path.join(media, 'drive.webm'), path.join(media, 'notes.txt'), path.join(media, 'huge.mp4')])
  await page.waitForSelector('[data-testid=queue-item]'); assert.equal(await page.getByTestId('queue-item').count(), 6)
  const rej = await page.getByRole('alert').innerText(); assert.match(rej, /notes\.txt/); assert.match(rej, /huge\.mp4[\s\S]*40 MB/)
  await page.getByLabel('Caption for photo-1.jpg').fill('Lion at dawn'); await page.getByLabel('Caption for drive.webm').fill('A morning game drive')
  assert.ok(await page.locator('[data-testid=queue-item] img').count() >= 5 && await page.locator('[data-testid=queue-item] video').count() === 1, 'previews for photos and the video')
  await shot(page, '06-studio-batch-selected', true)
  await page.getByRole('button', { name: 'Upload all' }).click(); await page.waitForFunction(() => /\d+ uploaded as draft/.test(document.body.innerText), null, { timeout: 30000 })
  assert.match(await page.locator('[role=status]').first().innerText(), /5 uploaded as draft, 1 failed/)
  assert.equal(count("select count(*) from studio_private.items"), 5, 'the five that worked are registered')
  assert.equal(await page.locator('[data-testid=queue-item]', { hasText: 'Failed' }).count(), 1); await shot(page, '07-studio-partial-failure', true)
  await page.getByRole('button', { name: /Upload \/ retry failed/ }).click(); await page.waitForFunction(() => /1 uploaded as draft/.test(document.body.innerText), null, { timeout: 30000 })
  assert.equal(count("select count(*) from studio_private.items"), 6); assert.equal(count("select count(*) from studio_private.items where media_type='video'"), 1)
  assert.equal(count("select count(*) from studio_private.items where status='draft'"), 6, 'nothing is public before publishing')
  assert.equal(JSON.parse(pg("select coalesce(jsonb_agg(file_name),'[]') from public.studio_published()")).length, 0)
  await page.waitForSelector('[data-testid=library-item]'); await page.waitForTimeout(800); assert.equal(await page.getByTestId('library-item').count(), 6); await shot(page, '08-studio-library-drafts', true)
  for (let n = 0; n < 6; n++) { await page.getByRole('button', { name: 'Publish', exact: true }).first().click(); await page.waitForTimeout(700) }
  const pub = JSON.parse(pg("select jsonb_agg(to_jsonb(p)) from public.studio_published() p")); assert.equal(pub.length, 6); assert.equal(pub.filter((x) => x.media_type === 'video').length, 1)
  assert.ok(pub.every((x) => Object.keys(x).sort().join() === 'alt_text,caption,file_name,media_type,sort_order'), 'the public feed exposes only the five public fields')
  assert.equal(pub.find((x) => x.caption === 'A morning game drive')?.media_type, 'video')
  await shot(page, '09-studio-published', true)
  await page.getByRole('button', { name: 'Move earlier' }).nth(1).click(); await page.getByRole('button', { name: 'Save order' }).click(); await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Unpublish' }).first().click(); await page.waitForTimeout(800)
  assert.equal(JSON.parse(pg("select jsonb_agg(file_name) from public.studio_published()")).length, 5)
  assert.ok(count("select count(*) from digital_private.audit_log where action in ('studio.uploaded','studio.published','studio.unpublished')") >= 12)
  assert.deepEqual(state.errors, []); await browser.close()
})
test('role split: social media sees Studio only; owner needs two-step verification only for pricing/staff and finance areas', { skip }, async () => {
  const s = await open({ uid: SOCIAL, role: 'social_media' })
  await nav(s.page, '/website-operations'); await s.page.waitForSelector('[data-testid=website-operations]'); await s.page.waitForTimeout(800)
  const tabs = await s.page.getByRole('tab').allInnerTexts(); assert.deepEqual(tabs, ['Overview', 'PSK Studio'], `tabs were ${tabs}`)
  await s.page.getByRole('tab', { name: 'PSK Studio' }).click(); await s.page.waitForSelector('[data-testid=studio-panel]'); await shot(s.page, '10-social-media-studio-only', true); await s.browser.close()
  const o = await open(); await nav(o.page, '/website-operations?tab=pricing'); await o.page.waitForTimeout(1500)
  assert.match(await o.page.locator('[data-testid=website-operations]').innerText(), /two-step verification/i); await shot(o.page, '11-sensitive-area-asks-for-two-step', true); await o.browser.close()
  const v = await open({ aal: 'aal2' }); await nav(v.page, '/website-operations?tab=pricing'); await v.page.waitForTimeout(1500)
  assert.ok(!/needs two-step verification/i.test(await v.page.locator('[data-testid=website-operations]').innerText())); await v.browser.close()
})
// Light theme sweep: every main page renders, throws nothing, and has no text that is (nearly) invisible against its own background.
const SCAN = () => {
  const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]) }
  const alpha = (c) => { const m = c.match(/[\d.]+/g); return m.length > 3 ? Number(m[3]) : 1 }
  const bad = []
  for (const el of document.querySelectorAll('main *, [data-sidebar] *, header *')) {
    if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue
    let bg = null, n = el, unknown = false
    while (n && n !== document.documentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none') { unknown = true; break } if (alpha(s.backgroundColor) > 0.6) { bg = s.backgroundColor; break } n = n.parentElement }
    if (unknown) continue; bg = bg || 'rgb(248,247,243)'
    const fg0 = cs.color; if (alpha(fg0) < 0.3) continue
    const bgv = bg.match(/[\d.]+/g).map(Number), fgv = fg0.match(/[\d.]+/g).map(Number), fa = fgv.length > 3 ? fgv[3] : 1, fg = `rgb(${[0, 1, 2].map((i) => Math.round(fgv[i] * fa + bgv[i] * (1 - fa))).join(',')})`
    const a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    if (ratio < 3) bad.push(`${(el.textContent || '').trim().slice(0, 30)} | ${fg} on ${bg} | ${ratio.toFixed(1)}`)
  }
  return bad
}
const ROUTES = ['/registry', '/bookings', '/clients/individual', '/fleet/vehicles', '/partners/drivers', '/finance', '/agreements', '/handover', '/documents', '/reminders', '/website-operations?tab=bookings']
test('light theme: every main page renders without errors and without invisible text', { skip }, async () => {
  const { browser, page, state } = await open(); await page.waitForTimeout(4200)
  const report = []
  for (const r of ROUTES) {
    await nav(page, r); await page.waitForTimeout(900)
    if (/finance/.test(r)) await page.waitForTimeout(300)
    const bad = await page.evaluate(SCAN); if (bad.length) report.push(r + '\n   ' + [...new Set(bad)].slice(0, 12).join('\n   '))
    await shot(page, '20-page-' + r.replace(/[^a-z]+/gi, '-').replace(/^-|-$/g, ''))
  }
  if (report.length) console.log('CONTRAST FLAGS:\n' + report.join('\n'))
  assert.deepEqual(state.errors, []); assert.deepEqual(report, [], 'text with insufficient contrast found'); await browser.close()
})
