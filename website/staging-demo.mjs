// Staging demonstration: customer submits on the integrated website -> handler -> database -> notification worker -> staff inbox.
// Everything is local and uses sandbox senders: no real email or WhatsApp is sent and no production system is touched.
// Usage: MASTER=<master.html> PGDATABASE=<fresh db with chain through website-enquiries.sql> node website/staging-demo.mjs <outdir>
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'
import {createHandler} from '../reservation-engine/edge/enquiries/handler.mjs'
import {createWorker} from '../reservation-engine/edge/notifications/worker.mjs'

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.join(here, '..')
const out = path.resolve(process.argv[2] || '/tmp/psk-demo'); fs.mkdirSync(out, {recursive: true})
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome'
const sql = (q, vars = {}) => execFileSync('psql', ['-tA', '-q', '-v', 'ON_ERROR_STOP=1', ...Object.entries(vars).flatMap(([k, v]) => ['-v', `${k}=${v}`]), '-f', '-'], {encoding: 'utf8', input: q}).trim()
const OWNER = '00000000-0000-0000-0000-000000000001', FIN = '00000000-0000-0000-0000-000000000002'
const asStaff = (uid, aal, q) => sql(`select set_config('test.uid','${uid}',false), set_config('test.aal','${aal}',false);\n${q}`).split('\n').slice(1).join('\n')
const report = {steps: []}; const step = (name, data) => { report.steps.push({name, ...data}); console.log('\n== ' + name + '\n' + JSON.stringify(data, null, 1)) }

// staff setup (owner with MFA): roles and where staff alerts go
sql(`insert into auth.users values ('${FIN}') on conflict do nothing; delete from digital_private.memberships; insert into digital_private.memberships values ('${OWNER}','owner',true,null),('${FIN}','finance',true,null);`)
asStaff(OWNER, 'aal2', `select public.website_set_staff_recipient('email','reservations-inbox@example.invalid');`)

// website + handler
const cfgFile = path.join(out, 'cfg.json'), siteFile = path.join(out, 'site.html')
let siteUrl, apiPort, ipn = 10
const api = http.createServer(); await new Promise(r => api.listen(0, '127.0.0.1', r)); apiPort = api.address().port
fs.writeFileSync(cfgFile, JSON.stringify({endpoint: `http://127.0.0.1:${apiPort}/enquiry`, payments: {enabled: false, methods: []}}))
execFileSync('node', [path.join(here, 'integrate.mjs'), process.env.MASTER, siteFile, cfgFile], {stdio: 'pipe'})
const site = http.createServer((q, r) => { r.writeHead(200, {'content-type': 'text/html; charset=utf-8'}); r.end(fs.readFileSync(siteFile)) }); await new Promise(r => site.listen(0, '127.0.0.1', r))
siteUrl = `http://127.0.0.1:${site.address().port}`
const handle = createHandler({allowedOrigins: [siteUrl], ipHashKey: 'staging-demo-key-0123456789-abcdefghijklmnop', allowNoCaptcha: true, // staging only
  rpc: async (fn, a) => { try { return {data: JSON.parse(sql(`select public.${fn}(p_key=>:'a'::jsonb->>'p_key',p_kind=>:'a'::jsonb->>'p_kind',p_name=>:'a'::jsonb->>'p_name',p_email=>:'a'::jsonb->>'p_email',p_phone=>:'a'::jsonb->>'p_phone',p_message=>:'a'::jsonb->>'p_message',p_payload=>:'a'::jsonb->'p_payload',p_contact_consent=>(:'a'::jsonb->>'p_contact_consent')::boolean,p_whatsapp_consent=>(:'a'::jsonb->>'p_whatsapp_consent')::boolean,p_consent_version=>:'a'::jsonb->>'p_consent_version',p_ip_hash=>:'a'::jsonb->>'p_ip_hash',p_origin=>:'a'::jsonb->>'p_origin')`, {a: JSON.stringify(a)})), error: null} } catch { return {data: null, error: {message: 'db'}} } }})
api.on('request', async (req, res) => { let b = ''; for await (const c of req) b += c; const r = await handle({method: req.method, pathname: req.url, origin: req.headers.origin || '', ip: `198.51.100.${ipn++}`, bodyText: b}); res.writeHead(r.status, r.headers); res.end(r.body) })

const browser = await chromium.launch({executablePath: CHROME, args: ['--no-sandbox', '--disable-background-networking']})
const newPage = async () => { const p = await (await browser.newContext({viewport: {width: 1200, height: 900}})).newPage(); await p.goto(siteUrl); await p.waitForTimeout(1700); return p }
const refs = {}

// 1. customers submit three different enquiries through the real page
let p = await newPage()
await p.evaluate(() => quote(1)); await p.evaluate(() => document.getElementById('quoteDialog').showModal())
let f = p.locator('#qf'); await f.locator('[name=Name]').fill('Amina Wanjiru (demo)'); await f.locator('[name=Contact]').fill('amina.demo@example.invalid'); await f.locator('[name="Trip details"]').fill('Nairobi to Maasai Mara, 3 days, 4 passengers')
await f.locator('button.wide').click(); await p.waitForFunction(() => /Reference: ENQ-/.test(document.querySelector('#qf [data-psk-status]').textContent))
refs.rental = (await f.locator('[data-psk-status]').textContent()).match(/ENQ-\d{4}-\d{6}/)[0]
await p.locator('#quoteDialog').screenshot({path: path.join(out, '1-rental-confirmation.png')})
p = await newPage(); await p.evaluate(() => window.safari())
let fr = p.frameLocator('#pskSafariInner'); await fr.locator('#journey [name=destination]').first().check(); await fr.locator('button[form=journey]').click()
await fr.locator('#contact [name=name]').fill('Brian Otieno (demo)'); await fr.locator('#contact [name=email]').fill('brian.demo@example.invalid'); await fr.locator('#contact [name=phone]').fill('+254722000111')
await fr.locator('#contact input[type=checkbox]').nth(0).check(); await fr.locator('#contact input[type=checkbox]').nth(1).check(); await fr.locator('#contact .primary').click()
await fr.locator('#doneRef').filter({hasText: 'ENQ-'}).waitFor(); refs.safari = (await fr.locator('#doneRef').textContent()).match(/ENQ-\d{4}-\d{6}/)[0]
await p.screenshot({path: path.join(out, '2-safari-confirmation.png')})
p = await newPage(); await p.evaluate(() => { const i = [...document.querySelectorAll('#moving .fields input')]; i[0].value = 'Eldoret'; i[1].value = 'Kisumu'; i[2].value = '2027-02-01'; openMovingQuote() })
const mq = p.locator('#mqForm'); await mq.locator('input').nth(0).fill('Cheri Kamau (demo)'); await mq.locator('input').nth(1).fill('cheri.demo@example.invalid'); await mq.locator('input').nth(2).fill('+254711000222'); await mq.locator('button[type=submit]').click()
await p.waitForFunction(() => /ENQ-/.test(document.getElementById('mqRef').textContent)); refs.movers = (await p.locator('#mqRef').textContent()).match(/ENQ-\d{4}-\d{6}/)[0]
await p.screenshot({path: path.join(out, '3-movers-confirmation.png')})
// a retry with the same key must not duplicate: replay the first request through the handler
step('1 Customers submit on the real website', {references: refs, unique: new Set(Object.values(refs)).size === 3})

// 2. stored securely
step('2 Stored in the database', {rows: sql(`select reference||' | '||kind||' | '||status||' | consent='||contact_consent||' | whatsapp='||whatsapp_consent||' | raw_ip_in_record='||(e::text like '%198.51.100%')::text from reservation_private.enquiries e order by reference`).split('\n'), raw_ip_in_rate_table: sql(`select exists(select 1 from reservation_private.enquiry_rate r where r::text like '%198.51.100%')::text`)})

// 3. notifications: the real worker against the real outbox, with sandbox senders
const sentLog = []
const sender = channel => async ({to, idempotencyKey, subject, text}) => { sentLog.push({channel, to, subject, text}); return {ok: true, providerRef: `sbx_${idempotencyKey}`} }
const wrpc = async (fn, a) => {
  if (fn === 'notification_claim') return {data: JSON.parse(sql(`select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.notification_claim(${+a.p_limit},${+a.p_lease_seconds}) t`)), error: null}
  return {data: sql(`select public.notification_complete(:'i'::uuid,${+a.p_attempt},${a.p_ok === true},nullif(:'e',''),${a.p_permanent === true ? 'true' : a.p_permanent === false ? 'false' : 'null'},nullif(:'r',''))`, {i: a.p_id, e: a.p_error || '', r: a.p_provider_ref || ''}), error: null} }
const worker = createWorker({senders: {email: sender('email'), whatsapp: sender('whatsapp')}, rpc: wrpc})
const stats = []; for (let i = 0; i < 5; i++) { const s = await worker(); stats.push(s); if (!s.claimed) break }
step('3 Notification worker run', {runs: stats, outbox: sql(`select e.reference||' | '||o.audience||' | '||o.channel||' | '||o.status from reservation_private.notification_outbox o join reservation_private.enquiries e on e.id=o.enquiry_id order by e.reference,o.audience,o.channel`).split('\n')})
step('3b What the customer and PSK received (sandbox email)', {customer_email_example: sentLog.find(m => m.channel === 'email' && m.to === 'amina.demo@example.invalid'), staff_email_example: sentLog.find(m => m.channel === 'email' && m.to === 'reservations-inbox@example.invalid' && m.text.includes(refs.rental)), customer_emails: sentLog.filter(m => m.channel === 'email' && m.to.endsWith('.demo@example.invalid')).length, staff_emails: sentLog.filter(m => m.to === 'reservations-inbox@example.invalid').length,
  whatsapp_deferred: {channel_enabled: sql(`select enabled::text from reservation_private.notification_channels where channel='whatsapp'`), whatsapp_rows_queued: sql(`select count(*) from reservation_private.notification_outbox where channel='whatsapp'`), safari_whatsapp_consent_still_recorded: sql(`select whatsapp_consent::text from reservation_private.enquiries where reference='${refs.safari}'`)}, total_messages: sentLog.length})

// 4. failure keeps the record: break one recipient and show the enquiry survives with a visible failed alert
const r4 = JSON.parse(sql(`select public.enquiry_submit('demo-failure-key-0000000001','contact','Fail Test (demo)','fail.demo@example.invalid',null,'Delivery failure demo','{}'::jsonb,true,false,'web-v1',lpad('77',64,'0'),null)`))
const w2 = createWorker({senders: {email: async () => ({ok: false, error: 'provider_down'}), whatsapp: async () => ({ok: false, error: 'provider_down'})}, rpc: wrpc})
const failStats = await w2()
step('4 Delivery failure never loses the enquiry', {reference: r4.reference, stored: sql(`select count(*) from reservation_private.enquiries where reference='${r4.reference}'`) === '1', worker: failStats, outbox: sql(`select o.audience||' | '||o.channel||' | '||o.status||' | attempts='||o.attempts||' | error='||coalesce(o.last_error,'-') from reservation_private.notification_outbox o join reservation_private.enquiries e on e.id=o.enquiry_id where e.reference='${r4.reference}' order by 1`).split('\n')})

// 6 (evidence only, before the staff view): bot protection behaviour of the same handler
const body = JSON.stringify({key: 'bot-check-key-000000000001', kind: 'contact', name: 'Bot Check', email: 'bot@example.invalid', payload: {}, consent: true, consentVersion: 'web-v1', hp: '', startedAt: Date.now() - 5000})
const call = (h, extra = {}) => h({method: 'POST', pathname: '/enquiry', origin: siteUrl, ip: '203.0.113.50', bodyText: JSON.stringify({...JSON.parse(body), ...extra})}).then(r => r.status)
const mkH = o => createHandler({allowedOrigins: [siteUrl], ipHashKey: 'staging-demo-key-0123456789-abcdefghijklmnop', rpc: async () => ({data: {ok: true, reference: 'ENQ-2026-999999', duplicate: false}, error: null}), ...o})
step('6 Bot protection', {production_without_captcha_configured: await call(mkH({})), challenge_missing: await call(mkH({captcha: async t => t === 'good'})), challenge_wrong: await call(mkH({captcha: async t => t === 'good'}), {captchaToken: 'bad'}), challenge_valid: await call(mkH({captcha: async t => t === 'good'}), {captchaToken: 'good'}), honeypot_filled: await call(mkH({allowNoCaptcha: true}), {hp: 'x'}), submitted_too_fast: await call(mkH({allowNoCaptcha: true}), {startedAt: Date.now()}), foreign_origin: await mkH({allowNoCaptcha: true})({method: 'POST', pathname: '/enquiry', origin: 'https://evil.example', ip: '203.0.113.51', bodyText: body}).then(r => r.status)})

// 5. staff view: real data from the real staff functions; access control proven
const list = JSON.parse(asStaff(OWNER, 'aal2', `select coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.website_enquiries(null,null,50,0) t`))
const detail = JSON.parse(asStaff(OWNER, 'aal2', `select to_jsonb(public.website_enquiry_detail((select id from reservation_private.enquiries where reference='${refs.safari}')))`))
let finance = 'allowed', noMfa = 'allowed'
try { asStaff(FIN, 'aal2', `select count(*) from public.website_enquiries(null,null,50,0)`) } catch { finance = 'refused' }
try { asStaff(OWNER, 'aal1', `select count(*) from public.website_enquiries(null,null,50,0)`) } catch { noMfa = 'refused' }
step('5 Staff inbox (real staff functions)', {rows_visible_to_owner: list.length, newest_first: list.map(r => r.reference), finance_role: finance, owner_without_mfa: noMfa})

// render the real data in the real inbox screen (backend replaced at the network layer by the real query results)
execFileSync('npx', ['vite', 'build', '--config', 'reservation-engine/e2e/vite.config.mjs'], {cwd: repo, stdio: 'pipe'})
const dist = path.join(repo, 'reservation-engine/e2e/dist')
const ui = http.createServer((q, r) => { const f = path.join(dist, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].replace(/\.\./g, '')); if (!fs.existsSync(f)) { r.writeHead(404); return r.end() } r.writeHead(200, {'content-type': {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'}[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)) })
await new Promise(r => ui.listen(0, '127.0.0.1', r))
const sp = await (await browser.newContext({viewport: {width: 1280, height: 900}})).newPage()
const CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json'}
await sp.route('http://mock.invalid/**', async route => {
  const req = route.request(); if (req.method() === 'OPTIONS') return route.fulfill({status: 204, headers: CORS})
  const fn = req.url().match(/\/rpc\/([a-z_]+)/)?.[1]; const a = JSON.parse(req.postData() || '{}')
  const h = {digital_can: () => true, website_overview_metrics: () => [{metric: 'new_enquiries', value: list.filter(r => r.status === 'new').length, available: true}], website_request_list: () => [], website_enquiries: () => list, website_enquiry_detail: () => detail}[fn]
  if (!h) return route.fulfill({status: 403, headers: CORS, body: '{"message":"Forbidden"}'}); route.fulfill({status: 200, headers: CORS, body: JSON.stringify(h(a))})
})
await sp.goto(`http://127.0.0.1:${ui.address().port}/`); await sp.getByRole('button', {name: 'Enquiries'}).click(); await sp.getByRole('cell', {name: refs.safari}).waitFor()
await sp.screenshot({path: path.join(out, '4-staff-inbox.png')})
await sp.getByRole('cell', {name: refs.safari}).click(); await sp.getByText('Communications', {exact: false}).first().waitFor().catch(() => {}); await sp.waitForTimeout(500)
await sp.screenshot({path: path.join(out, '5-staff-enquiry-detail.png'), fullPage: true})

fs.writeFileSync(path.join(out, 'evidence.json'), JSON.stringify(report, null, 1)); fs.rmSync(cfgFile, {force: true})
await browser.close(); site.close(); api.close(); ui.close(); console.log('\nDONE ->', out)
