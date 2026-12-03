// End-to-end proof for the STANDALONE WhatsApp release. Needs MASTER=<approved master html> and Chrome. Skipped (not failed) when MASTER is absent.
// No server, no database: the page is built with integrate-whatsapp.mjs, served as a static file, and driven in headless Chrome.
// Every outbound request is recorded; the only allowed outside destination is wa.me (stubbed, so nothing real is contacted).
import test, {before, after} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {chromium} from 'playwright-core'

const here = path.dirname(fileURLToPath(import.meta.url))
const MASTER = process.env.MASTER
const SITE_FILE = process.env.SITE_FILE // optionally test an already built index.html (the one in the ZIP)
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome'
const skip = (!MASTER || !fs.existsSync(MASTER)) && !SITE_FILE ? 'MASTER not provided' : false
const NUMBER = '254741186538'
let site, browser, siteUrl, outFile, built
const FALSE_CLAIM = /thank you|has been sent|was sent|have been sent|submitted|reference:|enquiry received|booking confirmed|payment received/i

before(async () => {
  if (skip) return
  outFile = SITE_FILE || path.join(here, '.tmp-wa-site.html')
  if (!SITE_FILE) execFileSync('node', [path.join(here, 'integrate-whatsapp.mjs'), MASTER, outFile], {stdio: 'pipe'})
  built = fs.readFileSync(outFile, 'utf8')
  site = http.createServer((req, res) => { res.writeHead(200, {'content-type': 'text/html; charset=utf-8'}); res.end(built) })
  await new Promise(r => site.listen(0, '127.0.0.1', r)); siteUrl = `http://127.0.0.1:${site.address().port}`
  browser = await chromium.launch({executablePath: CHROME, args: ['--no-sandbox', '--disable-background-networking']})
})
after(async () => { await browser?.close(); site?.close(); if (!SITE_FILE) fs.rmSync(path.join(here, '.tmp-wa-site.html'), {force: true}) })

async function open(viewport = {width: 1280, height: 900}) {
  const ctx = await browser.newContext({viewport, permissions: ['clipboard-read', 'clipboard-write']})
  const requests = [], errors = []
  await ctx.route('**/*', r => {
    const u = r.request().url()
    if (u.startsWith(siteUrl) || u.startsWith('data:') || u.startsWith('about:') || u.startsWith('blob:')) return r.continue()
    requests.push(u)
    if (/^https:\/\/wa\.me\//.test(u)) return r.fulfill({status: 200, contentType: 'text/html', body: '<title>WhatsApp stub</title>'})
    return r.abort()
  })
  const p = await ctx.newPage(); p.ctx = ctx; p.requests = requests; p.errors = errors
  p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)) })
  await p.goto(siteUrl); await p.waitForTimeout(500)
  return p
}
// Runs `action`, which must trigger exactly one WhatsApp tab; returns the decoded message and the link.
async function whatsapp(p, action) {
  const popup = p.ctx.waitForEvent('page', {timeout: 5000})
  await action()
  const w = await popup; await w.waitForLoadState().catch(() => {})
  const url = w.url(); await w.close()
  const m = /^https:\/\/wa\.me\/(\d+)\?text=(.*)$/.exec(url)
  assert.ok(m, 'a WhatsApp link opened: ' + url.slice(0, 80)); assert.equal(m[1], NUMBER)
  return {text: decodeURIComponent(m[2]), url}
}
const visible = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')

test('the page loads cleanly, makes no outside requests and has no mailto submission, no false confirmations, no payment', {skip}, async () => {
  const p = await open()
  assert.deepEqual(p.errors, []); assert.deepEqual(p.requests, [])
  assert.doesNotMatch(built, /location\.href\s*=\s*'mailto:/)
  for (const bad of ['Online enquiry submission is not yet available', 'prepares an email enquiry', 'Preview validated', 'not connected in this preview', 'once the email service is connected']) assert.ok(!built.includes(bad), 'removed: ' + bad)
  assert.equal(await p.evaluate(() => typeof window.PSKWA), 'object')
  assert.deepEqual(await p.evaluate(() => ['mpesa', 'card', 'google', 'apple', 'bank'].map(id => window.PSKWA.methodEnabled(id))), [false, false, false, false, false])
  assert.equal(await p.evaluate(() => window.PSKWA.methodEnabled('request')), true)
  const external = await p.$$eval('a[href^="http"]', a => [...new Set(a.map(x => x.href.replace(/\?.*/, '')))])
  assert.deepEqual(external, [`https://wa.me/${NUMBER}`], 'the only outside link is the PSK WhatsApp contact')
  assert.ok(built.includes('WhatsApp us'), 'direct WhatsApp contact buttons kept')
})

test('navigation: every in-page link has a target; header and footer links work; every dialog opener opens', {skip}, async () => {
  const p = await open()
  const missing = await p.$$eval('a[href^="#"]', a => a.map(x => x.getAttribute('href')).filter(h => h.length > 1 && !document.getElementById(h.slice(1)) && !document.querySelector(`[name="${h.slice(1)}"]`)))
  assert.deepEqual([...new Set(missing)], [])
  const hrefs = await p.$$eval('header a[href^="#"], nav a[href^="#"]', a => [...new Set(a.map(x => x.getAttribute('href')))].filter(h => h.length > 1))
  assert.ok(hrefs.length >= 4, 'navigation links found: ' + hrefs.join(','))
  for (const h of hrefs) {
    await p.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'})); await p.waitForFunction(() => scrollY === 0); await p.waitForTimeout(600)
    await p.evaluate(h => document.querySelector(`a[href="${h}"]`).click(), h)
    await p.waitForFunction(h => { const r = document.querySelector(h).getBoundingClientRect(); return r.top < innerHeight * 0.6 && r.bottom > 0 }, h, {timeout: 10000}).catch(async () => { throw new Error(h + ' did not scroll its section into view: ' + JSON.stringify(await p.evaluate(h => ({sy: scrollY, top: document.querySelector(h).getBoundingClientRect().top, ih: innerHeight}), h))) })
  }
  for (const id of ['safariDialog', 'crossBorderDialog', 'quoteDialog']) { await p.evaluate(id => document.getElementById(id).showModal(), id); assert.equal(await p.evaluate(id => document.getElementById(id).open, id), true); await p.evaluate(id => document.getElementById(id).close(), id) }
  assert.deepEqual(p.errors, []); assert.deepEqual(p.requests, [])
})

test('car rental enquiry opens WhatsApp with the details and says honestly that it is not yet sent', {skip}, async () => {
  const p = await open()
  await p.evaluate(() => quote(1)); await p.evaluate(() => document.getElementById('quoteDialog').showModal())
  const f = p.locator('#qf')
  await f.locator('[name=Name]').fill('Test Customer'); await f.locator('[name=Contact]').fill('customer@example.invalid'); await f.locator('[name="Trip details"]').fill('Nairobi to Mara, 3 days')
  const w = await whatsapp(p, () => f.locator('button.wide').click())
  for (const s of ['Car rental enquiry', 'Test Customer', 'customer@example.invalid', 'Nairobi to Mara, 3 days', 'Vehicle']) assert.ok(w.text.includes(s), 'message carries: ' + s + '\n' + w.text)
  const status = await visible(f.locator('[data-psk-status]'))
  assert.match(status, /ready in WhatsApp/i); assert.match(status, /Until you do, PSK has not received it/i); assert.doesNotMatch(status, FALSE_CLAIM)
  assert.equal(await f.locator('[data-psk-wa-open]').getAttribute('href'), w.url)
  assert.equal(await f.locator('[name=Name]').inputValue(), 'Test Customer', 'form stays filled so the customer can retry')
  await f.locator('[data-psk-wa-copy]').click(); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), w.text)
  assert.deepEqual(p.errors, []); assert.deepEqual(p.requests.filter(u => !u.startsWith('https://wa.me/')), [])
})

test('safari form, cross-border and service enquiries each open WhatsApp with their own details', {skip}, async () => {
  const p = await open()
  await p.evaluate(() => document.getElementById('safariDialog').showModal())
  const sf = p.locator('#sf'); await sf.locator('[name=Destination]').first().check(); await sf.locator('input[type=checkbox][required]').check()
  await sf.locator('[name=Name]').fill('Safari Sam'); await sf.locator('[name=Email]').fill('sam@example.invalid'); await sf.locator('[name=Phone]').fill('+254700111222')
  let w = await whatsapp(p, () => sf.locator('button:not([type=button])').last().click())
  for (const s of ['Safari enquiry', 'Safari Sam', 'sam@example.invalid', '+254700111222', 'Destination']) assert.ok(w.text.includes(s), 'safari: ' + s)
  assert.doesNotMatch(await visible(sf.locator('[data-psk-status]')), FALSE_CLAIM)

  await p.evaluate(() => { document.getElementById('crossBorderForm').reset(); document.getElementById('crossBorderDialog').showModal() })
  const cb = p.locator('#crossBorderForm'); await cb.locator('[name=Destination]').fill('Kampala'); await cb.locator('[name=Departure]').fill('2027-03-01'); await cb.locator('[name=Return]').fill('2027-03-05')
  for (const el of await cb.locator('input[required],select[required]').all()) { if (await el.inputValue() === '') { const t = await el.getAttribute('type'); await (await el.evaluate(e => e.tagName)) === 'SELECT' ? el.selectOption({index: 1}) : el.fill(t === 'email' ? 'carl@example.invalid' : t === 'date' ? '2027-03-05' : t === 'number' ? '2' : t === 'tel' ? '+254700000003' : 'Test') } }
  await cb.locator('[name=Name]').fill('Cross Carl'); await cb.locator('[name=Email]').fill('carl@example.invalid')
  w = await whatsapp(p, () => cb.locator('button.wide').click())
  for (const s of ['Cross-border travel enquiry', 'Kampala', '2027-03-01', 'Cross Carl']) assert.ok(w.text.includes(s), 'cross-border: ' + s)

  await p.evaluate(() => serviceOpen(3))
  const sv = p.locator('#serviceForm'); await sv.locator('[name=Name]').fill('Airport Amy'); await sv.locator('[name=Email]').fill('amy@example.invalid'); await sv.locator('[name="Flight number"]').fill('KQ100')
  w = await whatsapp(p, () => sv.locator('button:not([type=button])').last().click())
  for (const s of ['enquiry', 'Airport Amy', 'KQ100']) assert.ok(w.text.includes(s), 'service: ' + s)
  assert.deepEqual(p.errors, [])
})

test('movers: opens WhatsApp with the move details; the panel never says thank you or sent', {skip}, async () => {
  const p = await open()
  await p.evaluate(() => { const i = [...document.querySelectorAll('#moving .fields input')]; i[0].value = 'Karen'; i[1].value = 'Kilimani'; i[2].value = '2027-02-01'; openMovingQuote() })
  const mq = p.locator('#mqForm')
  assert.equal(await mq.locator('input[type=checkbox]').count(), 0, 'automated-updates tick-box hidden')
  await mq.locator('input').nth(0).fill('Mover Mo'); await mq.locator('input').nth(1).fill('mo@example.invalid'); await mq.locator('input').nth(2).fill('+254711000000'); await mq.locator('textarea').fill('Third floor, no lift')
  const w = await whatsapp(p, () => mq.locator('button[type=submit]').click())
  for (const s of ['Movers enquiry', 'Karen', 'Kilimani', 'Mover Mo', 'mo@example.invalid', '+254711000000', 'Third floor, no lift']) assert.ok(w.text.includes(s), 'movers: ' + s + '\n' + w.text)
  const panel = await visible(p.locator('#mqSuccess'))
  assert.match(panel, /ready in WhatsApp/i); assert.match(panel, /Until you do, PSK has not received it/i); assert.doesNotMatch(panel, FALSE_CLAIM)
  assert.equal(await p.locator('#mqSuccess').isVisible(), true)
  assert.deepEqual(p.errors, [])
})

test('Safari Journey Builder (framed): opens WhatsApp with the whole journey and an honest panel', {skip}, async () => {
  const p = await open(); await p.evaluate(() => window.safari())
  const fr = p.frameLocator('#pskSafariInner')
  await fr.locator('#journey [name=destination]').first().check(); await fr.locator('button[form=journey]').first().click()
  await fr.locator('#contact [name=name]').fill('Frame Fiona'); await fr.locator('#contact [name=email]').fill('fiona@example.invalid'); await fr.locator('#contact [name=phone]').fill('+254722000000')
  assert.equal(await fr.locator('#contact input[type=checkbox]').count(), 1, 'only the contact-consent tick-box remains'); await fr.locator('#contact input[type=checkbox]').nth(0).check()
  const w = await whatsapp(p, () => fr.locator('#contact .primary').click())
  for (const s of ['Safari Journey Builder enquiry', 'Destinations', 'Frame Fiona', 'fiona@example.invalid', '+254722000000']) assert.ok(w.text.includes(s), 'frame: ' + s + '\n' + w.text)
  const done = await visible(fr.locator('#done'))
  assert.match(done, /ready in WhatsApp/i); assert.match(done, /Until you do, PSK has not received it/i); assert.doesNotMatch(done, FALSE_CLAIM)
  assert.equal(await fr.locator('#done [data-psk-wa-open]').getAttribute('href'), w.url)
  assert.deepEqual(p.errors, [])
})

test('checkout: only the reservation request exists (no payment method) and it opens WhatsApp', {skip}, async () => {
  const p = await open()
  await p.evaluate(() => {
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})) }
    set('pickup', 'Nairobi / JKIA'); set('drop', 'Nairobi / JKIA'); set('start', '2027-04-01'); set('st', '09:00'); set('end', '2027-04-03'); set('et', '09:00'); set('pass', '2')
  })
  await p.evaluate(() => window.openBooking(true))
  await p.locator('#bookingWindow .bwcar button, #bookingWindow button:has-text("Select vehicle")').first().click()
  const w = p.locator('#bookingWindow'); await w.locator('form#bwCheckout').waitFor()
  assert.equal(await w.locator('input[name=method]').count(), 1); assert.equal(await w.locator('input[name=method]').getAttribute('value'), 'request')
  assert.doesNotMatch(await visible(w), /M-?Pesa|Apple Pay|Google Pay|card number|pay now/i)
  await w.locator('[name=name]').fill('Checkout Chris'); await w.locator('[name=email]').fill('chris@example.invalid'); await w.locator('[name=phone]').fill('+254733000000')
  await w.locator('.bwconsent input').check()
  const m = await whatsapp(p, () => w.locator('.bwsubmit').click())
  for (const s of ['Car rental reservation request', 'Checkout Chris', 'chris@example.invalid', '+254733000000', 'Vehicle', '2027-04-01', 'Nairobi / JKIA']) assert.ok(m.text.includes(s), 'checkout: ' + s + '\n' + m.text)
  const status = await visible(w.locator('#bwSubmitStatus'))
  assert.match(status, /ready in WhatsApp/i); assert.doesNotMatch(status, FALSE_CLAIM)
  assert.deepEqual(p.errors, [])
})

test('very long messages are shortened so the WhatsApp link stays usable, and control characters are removed', {skip}, async () => {
  const p = await open()
  await p.evaluate(() => quote(1)); await p.evaluate(() => document.getElementById('quoteDialog').showModal())
  const f = p.locator('#qf'); await f.locator('[name=Name]').fill('Long Lee'); await f.locator('[name=Contact]').fill('+254700000001')
  await f.locator('[name="Trip details"]').fill(('word '.repeat(300)) + '\u0007bell')
  const w = await whatsapp(p, () => f.locator('button.wide').click())
  assert.ok(w.url.length < 2200, 'link length ' + w.url.length); assert.match(w.text, /shortened/); assert.doesNotMatch(w.text, /\u0007/); assert.ok(w.text.includes('Long Lee') && w.text.includes('+254700000001'))
})

test('mobile (390px): no sideways scrolling; rental, movers and the safari builder work and fit the screen', {skip}, async () => {
  const p = await open({width: 390, height: 844})
  const over = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(await over() <= 1, 'page width fits: ' + await over())
  await p.evaluate(() => quote(1)); await p.evaluate(() => document.getElementById('quoteDialog').showModal())
  const f = p.locator('#qf'); await f.locator('[name=Name]').fill('Mobile Mia'); await f.locator('[name=Contact]').fill('+254700000002')
  const fit = await p.evaluate(() => { const r = document.getElementById('quoteDialog').getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 })
  assert.ok(fit, 'dialog fits the screen')
  let w = await whatsapp(p, () => f.locator('button.wide').click()); assert.ok(w.text.includes('Mobile Mia'))
  await p.evaluate(() => document.getElementById('quoteDialog').close())
  await p.evaluate(() => { const i = [...document.querySelectorAll('#moving .fields input')]; i[0].value = 'A'; i[1].value = 'B'; i[2].value = '2027-02-01'; openMovingQuote() })
  const mq = p.locator('#mqForm'); await mq.locator('input').nth(0).fill('Mobile Mo'); await mq.locator('input').nth(1).fill('m@example.invalid'); await mq.locator('input').nth(2).fill('+254711000001')
  w = await whatsapp(p, () => mq.locator('button[type=submit]').click()); assert.ok(w.text.includes('Mobile Mo'))
  assert.ok(await over() <= 1, 'still no sideways scroll after submitting')
  assert.deepEqual(p.errors, [])
})
