// End-to-end proof for the integrated website: the REAL handler and the REAL database functions run behind a local endpoint,
// and the integrated page is driven in headless Chrome. Needs: MASTER=<approved master html>, a database with the chain through
// website-enquiries.sql (PG* env vars, PGDATABASE), and Chrome. Skipped (not failed) when MASTER is absent.
import test, {before, after} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {chromium} from 'playwright-core'
import {buildHeaders} from './make-netlify.mjs'
import {createHandler} from '../reservation-engine/edge/enquiries/handler.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const MASTER = process.env.MASTER
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome'
const skip = !MASTER || !fs.existsSync(MASTER) ? 'MASTER not provided' : false
let site, api, browser, siteUrl, outFile
let ipn = Math.floor(Math.random() * 200); const seen = [] // what the endpoint received (kind only, never printed)
const psql = (sql, vars = {}) => execFileSync('psql', ['-tA', '-q', '-v', 'ON_ERROR_STOP=1', ...Object.entries(vars).flatMap(([k, v]) => ['-v', `${k}=${v}`]), '-f', '-'], {encoding: 'utf8', input: sql}).trim()

before(async () => {
  if (skip) return
  const origin = await new Promise(r => { api = http.createServer(); api.listen(0, '127.0.0.1', () => r(api.address().port)) })
  site = http.createServer((req, res) => { const html = fs.readFileSync(outFile, 'utf8'); const hdr = {'content-type': 'text/html; charset=utf-8'}; if (!process.env.NO_CSP) hdr['content-security-policy'] = buildHeaders(html, {functionOrigin: `http://127.0.0.1:${origin}`, turnstile: true, allowLocalHttp: true}).csp; res.writeHead(200, hdr); res.end(html) })
  await new Promise(r => site.listen(0, '127.0.0.1', r))
  siteUrl = `http://127.0.0.1:${site.address().port}`
  const cfg = path.join(here, '.tmp-cfg.json'); outFile = path.join(here, '.tmp-site.html')
  fs.writeFileSync(cfg, JSON.stringify({endpoint: `http://127.0.0.1:${origin}/enquiry`, payments: {enabled: false, methods: []}}))
  execFileSync('node', [path.join(here, 'integrate.mjs'), MASTER, outFile, cfg], {stdio: 'pipe'})
  const handle = createHandler({
    allowedOrigins: [siteUrl], ipHashKey: 'x'.repeat(40), allowNoCaptcha: true,
    rpc: async (fn, a) => { try { const out = psql(`select public.${fn}(p_key=>:'a'::jsonb->>'p_key',p_kind=>:'a'::jsonb->>'p_kind',p_name=>:'a'::jsonb->>'p_name',p_email=>:'a'::jsonb->>'p_email',p_phone=>:'a'::jsonb->>'p_phone',p_message=>:'a'::jsonb->>'p_message',p_payload=>:'a'::jsonb->'p_payload',p_contact_consent=>(:'a'::jsonb->>'p_contact_consent')::boolean,p_whatsapp_consent=>(:'a'::jsonb->>'p_whatsapp_consent')::boolean,p_consent_version=>:'a'::jsonb->>'p_consent_version',p_ip_hash=>:'a'::jsonb->>'p_ip_hash',p_origin=>:'a'::jsonb->>'p_origin')`, {a: JSON.stringify(a)}); return {data: JSON.parse(out), error: null} } catch (e) { if (process.env.DEBUG_RPC) console.error('RPC', String(e.stderr || e.message).slice(0, 300)); return {data: null, error: {message: 'db'}} } },
  })
  api.on('request', async (req, res) => {
    let body = ''; for await (const c of req) body += c
    const r = await handle({method: req.method, pathname: req.url, origin: req.headers.origin || '', ip: `198.51.100.${(ipn++ % 250) + 1}`, bodyText: body})
    seen.push(req.method + ' ' + r.status)
    res.writeHead(r.status, r.headers); res.end(r.body)
  })
  browser = await chromium.launch({executablePath: CHROME, args: ['--no-sandbox', '--disable-background-networking']})
})
after(async () => { await browser?.close(); site?.close(); api?.close(); for (const f of ['.tmp-cfg.json', '.tmp-site.html']) fs.rmSync(path.join(here, f), {force: true}) })

async function page() {
  const p = await (await browser.newContext()).newPage()
  const errors = []; p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (/Content Security Policy|Refused to (execute|load|connect|apply|frame)/i.test(m.text())) errors.push('CSP: ' + m.text().slice(0, 200)) }); p.errors = errors
  await p.goto(siteUrl); await p.waitForTimeout(1700) // the endpoint refuses submissions faster than a human could fill a form
  return p
}
const row = ref => psql(`select kind||'|'||status||'|'||contact_consent||'|'||whatsapp_consent from reservation_private.enquiries where reference='${ref}'`)
const queued = ref => psql(`select count(*) from reservation_private.notification_outbox o join reservation_private.enquiries e on e.id=o.enquiry_id where e.reference='${ref}'`)

test('car rental enquiry stores, references and queues notifications', {skip}, async () => {
  const p = await page()
  await p.evaluate(() => quote(1)); await p.evaluate(() => document.getElementById('quoteDialog').showModal())
  const f = p.locator('#qf')
  await f.locator('[name=Name]').fill('Test Customer'); await f.locator('[name=Contact]').fill('customer.test@example.invalid'); await f.locator('[name="Trip details"]').fill('Nairobi to Mara, 3 days')
  await f.locator('button.wide').click()
  const status = f.locator('[data-psk-status]'); await status.waitFor()
  await p.waitForFunction(() => /Reference: ENQ-/.test(document.querySelector('#qf [data-psk-status]').textContent))
  const ref = (await status.textContent()).match(/ENQ-\d{4}-\d{6}/)[0]
  assert.match(row(ref), /^car_rental\|new\|true\|false$/)
  assert.ok(Number(queued(ref)) >= 2, 'customer email and staff notification are queued')
  assert.deepEqual(p.errors, [])
})

test('retry after a double click never creates a second enquiry', {skip}, async () => {
  const p = await page(); const before = Number(psql('select count(*) from reservation_private.enquiries'))
  await p.evaluate(() => quote(2)); await p.evaluate(() => document.getElementById('quoteDialog').showModal())
  const f = p.locator('#qf'); await f.locator('[name=Name]').fill('Double Click'); await f.locator('[name=Contact]').fill('+254700000000')
  await f.locator('button.wide').dblclick({delay: 5}); await p.waitForFunction(() => /Reference: ENQ-/.test(document.querySelector('#qf [data-psk-status]').textContent))
  assert.equal(Number(psql('select count(*) from reservation_private.enquiries')) - before, 1)
})

test('safari, cross-border, service and movers forms all reach the inbox with the right kind', {skip}, async () => {
  const p = await page(); const ids = []
  await p.evaluate(() => safari ? 0 : 0).catch(() => {})
  await p.evaluate(() => document.getElementById('safariDialog').showModal())
  const sf = p.locator('#sf'); await sf.locator('[name=Destination]').first().check(); await sf.locator('input[type=checkbox][required]').check(); await sf.locator('[name=Name]').fill('Safari Sam'); await sf.locator('[name=Email]').fill('sam.test@example.invalid')
  await sf.locator('button:not([type=button])').last().click(); await p.waitForFunction(() => /Reference: ENQ-/.test(document.querySelector('#sf [data-psk-status]').textContent))
  ids.push([(await sf.locator('[data-psk-status]').textContent()).match(/ENQ-\d{4}-\d{6}/)[0], 'safari'])

  await p.evaluate(() => { document.getElementById('crossBorderForm').reset(); document.getElementById('crossBorderDialog').showModal() })
  const cb = p.locator('#crossBorderForm'); await cb.locator('[name=Destination]').fill('Kampala'); await cb.locator('[name=Departure]').fill('2027-03-01'); await cb.locator('[name=Return]').fill('2027-03-05'); await cb.locator('[name=Travellers]').fill('3')
  await cb.locator('[name=Name]').fill('Cross Carl'); await cb.locator('[name=Email]').fill('carl.test@example.invalid'); await cb.locator('button.wide').click()
  await p.waitForFunction(() => /Reference: ENQ-/.test(document.querySelector('#crossBorderForm [data-psk-status]').textContent))
  ids.push([(await cb.locator('[data-psk-status]').textContent()).match(/ENQ-\d{4}-\d{6}/)[0], 'cross_border'])

  await p.evaluate(() => serviceOpen(3))
  const sv = p.locator('#serviceForm'); await sv.locator('[name=Name]').fill('Airport Amy'); await sv.locator('[name=Email]').fill('amy.test@example.invalid'); await sv.locator('[name="Flight number"]').fill('KQ100')
  await sv.locator('button:not([type=button])').last().click(); await p.waitForFunction(() => /Reference: ENQ-/.test(document.querySelector('#serviceForm [data-psk-status]').textContent))
  ids.push([(await sv.locator('[data-psk-status]').textContent()).match(/ENQ-\d{4}-\d{6}/)[0], 'service'])

  await p.evaluate(() => { const i = [...document.querySelectorAll('#moving .fields input')]; i[0].value = 'Karen'; i[1].value = 'Kilimani'; i[2].value = '2027-02-01'; openMovingQuote() })
  const mq = p.locator('#mqForm'); await mq.locator('input').nth(0).fill('Mover Mo'); await mq.locator('input').nth(1).fill('mo.test@example.invalid'); assert.equal(await mq.locator('input[type=checkbox]').count(), 0, 'no WhatsApp-updates tick-box on movers'); await mq.locator('input').nth(2).fill('+254711000000'); await mq.locator('button[type=submit]').click()
  await p.waitForFunction(() => /ENQ-/.test(document.getElementById('mqRef').textContent))
  ids.push([(await p.locator('#mqRef').textContent()).match(/ENQ-\d{4}-\d{6}/)[0], 'movers'])
  for (const [ref, kind] of ids) { assert.equal(row(ref).split('|')[0], kind); assert.equal(row(ref).split('|')[1], 'new') }
  assert.equal(new Set(ids.map(i => i[0])).size, 4)
  assert.deepEqual(p.errors, [])
})

test('Safari Journey Builder (framed) submits and shows the real reference', {skip}, async () => {
  const p = await page(); await p.evaluate(() => window.safari())
  const fr = p.frameLocator('#pskSafariInner')
  await fr.locator('#journey [name=destination]').first().check(); await fr.locator('button[form=journey]').first().click()
  await fr.locator('#contact [name=name]').fill('Frame Fiona'); await fr.locator('#contact [name=email]').fill('fiona.test@example.invalid'); await fr.locator('#contact [name=phone]').fill('+254722000000')
  assert.equal(await fr.locator('#contact input[type=checkbox]').count(), 1, 'only the contact-consent tick-box remains'); await fr.locator('#contact input[type=checkbox]').nth(0).check()
  await fr.locator('#contact .primary').click()
  await fr.locator('#doneRef').filter({hasText: 'ENQ-'}).waitFor()
  const ref = (await fr.locator('#doneRef').textContent()).match(/ENQ-\d{4}-\d{6}/)[0]
  assert.match(row(ref), /^safari\|new\|true\|false$/)
})

test('failure keeps the form filled and never claims success', {skip}, async () => {
  const p = await page(); await p.route('**/enquiry', r => r.abort())
  await p.evaluate(() => quote(1)); await p.evaluate(() => document.getElementById('quoteDialog').showModal())
  const f = p.locator('#qf'); await f.locator('[name=Name]').fill('Offline Olu'); await f.locator('[name=Contact]').fill('olu.test@example.invalid'); await f.locator('button.wide').click()
  await p.waitForFunction(() => /could not reach/i.test(document.querySelector('#qf [data-psk-status]').textContent))
  assert.equal(await f.locator('[name=Name]').inputValue(), 'Offline Olu')
  assert.doesNotMatch(await f.locator('[data-psk-status]').textContent(), /ENQ-|has been sent/)
})

test('only the reservation-request method is offered; no payment method is shown', {skip}, async () => {
  const p = await page(); const html = await p.content()
  assert.doesNotMatch(html, /location\.href\s*=\s*'mailto:/)
  assert.doesNotMatch(html, /Online enquiry submission is not yet available/)
  const methods = await p.evaluate(() => [1, 2, 3, 4].map(id => window.PSKIntake.methodEnabled(['mpesa', 'card', 'google', 'apple'][id - 1])))
  assert.deepEqual(methods, [false, false, false, false]); assert.equal(await p.evaluate(() => window.PSKIntake.methodEnabled('request')), true)
})

test('checkout: only the request method shows and a reservation request is stored', {skip}, async () => {
  const p = await page()
  await p.evaluate(() => {
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})) }
    set('pickup', 'Nairobi'); set('drop', 'Nairobi'); set('start', '2027-04-01'); set('st', '09:00'); set('end', '2027-04-03'); set('et', '09:00'); set('pass', '2')
  })
  await p.evaluate(() => window.openBooking(true))
  await p.locator('#bookingWindow .bwcar button, #bookingWindow button:has-text("Select vehicle")').first().click()
  const w = p.locator('#bookingWindow')
  await w.locator('form#bwCheckout').waitFor()
  assert.equal(await w.locator('input[name=method]').count(), 1, 'only the reservation request method is shown')
  assert.equal(await w.locator('input[name=method]').getAttribute('value'), 'request')
  await w.locator('[name=name]').fill('Checkout Chris'); await w.locator('[name=email]').fill('chris.test@example.invalid'); await w.locator('[name=phone]').fill('+254733000000')
  await w.locator('.bwconsent input').check(); await w.locator('.bwsubmit').click()
  await p.waitForFunction(() => /Reference: ENQ-/.test(document.querySelector('#bwSubmitStatus')?.textContent || ''))
  const ref = (await w.locator('#bwSubmitStatus').textContent()).match(/ENQ-\d{4}-\d{6}/)[0]
  assert.match(row(ref), /^car_rental\|new\|true\|false$/)
  assert.equal(psql(`select (payload ? 'vehicle')::text||(payload->>'payment_choice') from reservation_private.enquiries where reference='${ref}'`), 'truerequest')
  assert.deepEqual(p.errors, [])
})

test('direct WhatsApp contact links are untouched and no automated-updates wording remains', {skip}, async () => {
  const p = await page(); const html = await p.content()
  assert.ok(/wa\.me\/254741186538/.test(html), 'direct contact link kept')
  assert.ok(html.includes('WhatsApp us'), 'WhatsApp us button kept')
  assert.doesNotMatch(html, /updates (about this enquiry )?via WhatsApp/)
  assert.equal(await p.locator('a[href*="wa.me"]').count() > 0, true)
})

test('the content security policy is really enforced: injected inline script and handlers do not run, foreign connections are refused', {skip: skip || (process.env.NO_CSP ? 'CSP disabled' : false)}, async () => {
  const p = await page()
  const r = await p.evaluate(async () => {
    document.body.insertAdjacentHTML('beforeend', '<img src="x" onerror="window.__pwn=1">'); await new Promise(r => setTimeout(r, 300))
    const s = document.createElement('script'); s.textContent = 'window.__pwn2=1'; document.body.appendChild(s)
    let foreign = 'allowed'; try { await fetch('https://example.invalid/x', {mode: 'no-cors'}); } catch { foreign = 'refused' }
    return {pwn: window.__pwn, pwn2: window.__pwn2, foreign}
  })
  assert.equal(r.pwn, undefined); assert.equal(r.pwn2, undefined); assert.equal(r.foreign, 'refused')
  assert.ok(p.errors.some(e => e.startsWith('CSP:')), 'the browser reported the blocked attempts')
})
