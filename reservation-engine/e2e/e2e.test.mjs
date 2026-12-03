// Browser end-to-end tests for Website Operations. The real React screens run in headless Chrome; the Supabase backend is replaced
// at the network layer, so these tests prove what the BROWSER shows and sends, not database behaviour (the SQL suites cover that).
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFileSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {chromium} from 'playwright-core';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = join(here, '..', '..');
const dist = join(here, 'dist');
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
let server, base, browser;

before(async () => {
  execFileSync('npx', ['vite', 'build', '--config', 'reservation-engine/e2e/vite.config.mjs'], {cwd: repo, stdio: 'pipe'});
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'};
  server = http.createServer((req, res) => {
    const p = req.url.split('?')[0].split('#')[0];
    const f = join(dist, p === '/' ? 'index.html' : p.replace(/\.\./g, ''));
    if (!existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'content-type': types[extname(f)] || 'application/octet-stream'});
    res.end(readFileSync(f));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({executablePath: CHROME, args: ['--no-sandbox', '--disable-background-networking', '--disable-sync', '--no-first-run']});
});
after(async () => { await browser?.close(); server?.close(); });

const J = {'content-type': 'application/json'};
const CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'};
async function open(handlers, hash = '') {
  const context = await browser.newContext({acceptDownloads: true});
  const page = await context.newPage();
  const calls = [], errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('http://mock.invalid/**', async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({status: 204, headers: CORS});
    const m = req.url().match(/\/rest\/v1\/rpc\/([a-z_]+)/);
    if (!m) return route.fulfill({status: 404, headers: {...CORS, ...J}, body: '{}'});
    let args = {}; try { args = JSON.parse(req.postData() || '{}'); } catch {}
    calls.push({fn: m[1], args});
    const h = handlers[m[1]];
    if (!h) return route.fulfill({status: 403, headers: {...CORS, ...J}, body: JSON.stringify({message: 'Forbidden'})});
    const r = await h(args);
    if (r && r.__error) return route.fulfill({status: r.status || 400, headers: {...CORS, ...J}, body: JSON.stringify({message: r.__error})});
    if (r === undefined) return route.fulfill({status: 204, headers: CORS});
    return route.fulfill({status: 200, headers: {...CORS, ...J}, body: JSON.stringify(r)});
  });
  await page.goto(base + hash);
  return {page, calls, errors, close: () => context.close()};
}
const can = (...allowed) => ({p_action}) => allowed.includes(p_action);
const METRICS = [['pending_booking_requests', 2, true], ['confirmed_online_reservations', 1, true], ['new_enquiries', null, false]].map(([metric, value, available]) => ({metric, value, available}));
const LIST = [{id: 'req-1', reference: 1042, status: 'requested', created_at: '2099-01-01T08:00:00Z'}];
const detail = (o = {}) => ({id: 'req-1', reference: 1042, status: 'requested', version: 0, created_at: '2099-01-01T08:00:00Z', pickup: '2099-02-01T08:00:00Z', return: '2099-02-03T08:00:00Z',
  destination: 'Maasai Mara', rental_type: 'self_drive', requirements: null, vehicle_status: 'available', quote: null, link: null, payment_order: null,
  customer: {name: 'Asha Njeri', email: 'asha@example.invalid', phone: null}, history: [], ...o});
const base_handlers = (extra = {}) => ({
  digital_can: can('booking.read', 'booking.manage', 'dashboard.read', 'finance.read'),
  website_overview_metrics: () => METRICS, website_request_list: () => LIST, website_request_detail: () => detail(),
  website_check_availability: () => ({available: true, reason: null}), website_list_extras: () => [],
  website_request_payments: () => null, website_request_booking: () => null, website_request_communications: () => [], ...extra});

test('without access nothing but the permission check is requested', async () => {
  const t = await open({digital_can: can()});
  await t.page.getByText('Website Operations unavailable.').waitFor();
  assert.deepEqual([...new Set(t.calls.map(c => c.fn))], ['digital_can']);
  assert.deepEqual(t.errors, []); await t.close();
});

test('staff opens a request and approves it only after an explicit confirmation, sending exact minor-unit amounts', async () => {
  let approved = false;
  const t = await open(base_handlers({
    website_request_detail: () => detail(approved ? {status: 'approved', version: 1} : {}),
    website_approve_request: () => { approved = true; return {reference: 1042}; }}));
  await t.page.getByText('Pending booking requests').waitFor();
  await t.page.getByRole('cell', {name: '1042'}).click();
  await t.page.getByText('Asha Njeri').waitFor();
  const deposit = t.page.getByPlaceholder('e.g. 5000');
  await deposit.fill('abc');
  assert.equal(await t.page.getByRole('button', {name: 'Approve…'}).isDisabled(), true);
  await deposit.fill('5000');
  await t.page.getByRole('button', {name: 'Approve…'}).click();
  assert.equal(t.calls.some(c => c.fn === 'website_approve_request'), false, 'must not approve before confirmation');
  await t.page.getByRole('button', {name: 'Yes, approve'}).click();
  await t.page.getByText('approved', {exact: true}).waitFor();
  const call = t.calls.find(c => c.fn === 'website_approve_request');
  assert.deepEqual(call.args, {p_id: 'req-1', p_version: 0, p_agreed_deposit: 500000, p_extra_codes: []});
  assert.equal(t.calls.filter(c => c.fn === 'website_approve_request').length, 1);
  assert.deepEqual(t.errors, []); await t.close();
});

test('customer-supplied text is shown as text and never executed', async () => {
  const evil = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>';
  const t = await open(base_handlers({website_request_detail: () => detail({customer: {name: evil, email: 'a@example.invalid', phone: null}, requirements: evil})}));
  await t.page.getByRole('cell', {name: '1042'}).click();
  await t.page.getByText('Customer:').waitFor();
  assert.equal(await t.page.evaluate(() => window.__pwned), undefined);
  assert.equal(await t.page.locator('img[src="x"]').count(), 0);
  assert.ok((await t.page.locator('body').innerText()).includes('<img src=x'));
  assert.deepEqual(t.errors, []); await t.close();
});

test('backend failures show friendly messages and never leak internals', async () => {
  const t = await open(base_handlers({website_request_detail: () => ({__error: 'relation "reservation_private.requests" does not exist', status: 500})}));
  await t.page.getByRole('cell', {name: '1042'}).click();
  await t.page.getByText('Request details unavailable.').waitFor();
  const text = await t.page.locator('body').innerText();
  assert.ok(!/reservation_private|relation|does not exist/.test(text));
  assert.deepEqual(t.errors, []); await t.close();
});

test('a paid-late request shows its flag; honouring it needs a second click and sends the explicit flag', async () => {
  const t = await open(base_handlers({
    website_request_detail: () => detail({status: 'approved', version: 1, quote: {subtotal: 1600000, tax: 256000, deposit: 100000, security_deposit: 50000, total: 1856000, expires_at: '2099-01-01T09:00:00Z'},
      link: {expires_at: '2099-01-01T09:00:00Z', used_at: '2099-01-01T08:30:00Z'}, payment_order: {amount_minor: 150000, status: 'prepared', expires_at: '2099-01-01T09:00:00Z'}}),
    website_request_payments: () => ({amount_due_minor: 150000, paid_minor: 150000, outstanding_minor: 0, order_expires_at: '2099-01-01T09:00:00Z',
      payments: [{at: '2099-01-01T09:30:00Z', provider: 'sandbox', status: 'succeeded', amount_minor: 150000, currency: 'KES', counted_minor: 150000, review: 'late_payment'}]}),
    website_request_booking: () => ({state: 'needs_staff', booking_id: null, reason: 'late_payment', review: null, confirmed_at: null}),
    website_confirm_booking: () => 'confirmed'}));
  await t.page.getByRole('cell', {name: '1042'}).click();
  await t.page.getByText('after the order expired').first().waitFor();
  const body = await t.page.locator('body').innerText();
  assert.ok(body.includes('Needs staff') && body.includes('Needs review'));
  assert.ok(!/gateway|provider_ref|BR-|REF-/i.test(body));
  await t.page.getByRole('button', {name: 'Honour late payment…'}).click();
  assert.equal(t.calls.some(c => c.fn === 'website_confirm_booking'), false);
  await t.page.getByRole('button', {name: 'Yes, honour'}).click();
  await t.page.getByText('Booking confirmed.').waitFor();
  assert.deepEqual(t.calls.find(c => c.fn === 'website_confirm_booking').args, {p_id: 'req-1', p_honor_late: true});
  assert.deepEqual(t.errors, []); await t.close();
});

test('reports: range validation, figures, and CSV downloads neutralise spreadsheet formulas', async () => {
  const t = await open(base_handlers({
    website_funnel_report: () => ({received: 6, approved: 5, rejected: 0, expired: 0, accepted_by_customer: 5, confirmed: 3, needs_staff: 0, conversion_bps: 5000}),
    website_money_report: () => ({received_minor: 400000, refunded_minor: 0, disputed_count: 0, unreconciled_minor: 20000, flagged_payments: 1, outstanding_count: 2, outstanding_minor: 200000, confirmed_quoted_tax_minor: 768000,
      daily: [{day: '2099-01-01', received_minor: 400000}], by_vehicle: [{vehicle_id: '=HYPERLINK("http://evil.invalid","x")', confirmed: 2, quoted_total_minor: 3712000, received_minor: 150000}]})}));
  await t.page.getByRole('button', {name: 'Reports'}).click();
  await t.page.getByText('Confirmed bookings').first().waitFor();
  const body = await t.page.locator('body').innerText();
  assert.ok(body.includes('50.0%') && body.includes('not tax collected'));
  const [dl] = await Promise.all([t.page.waitForEvent('download'), t.page.getByRole('button', {name: 'Download CSV'}).nth(0).click()]);
  assert.match(dl.suggestedFilename(), /^online-receipts_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/);
  assert.equal(readFileSync(await dl.path(), 'utf8'), 'Day,Received (KES)\r\n2099-01-01,4000.00\r\n');
  const [dl2] = await Promise.all([t.page.waitForEvent('download'), t.page.getByRole('button', {name: 'Download CSV'}).nth(1).click()]);
  const csv = readFileSync(await dl2.path(), 'utf8');
  assert.ok(csv.includes(`"'=HYPERLINK(""http://evil.invalid"",""x"")"`), csv);
  assert.ok(!csv.split('\r\n').some(l => l.startsWith('=')));
  const before = t.calls.filter(c => c.fn === 'website_money_report').length;
  await t.page.locator('input[type=date]').nth(1).fill('2000-01-01');
  await t.page.getByText('Choose a valid date range').waitFor();
  assert.equal(t.calls.filter(c => c.fn === 'website_money_report').length, before, 'an invalid range must not be sent');
  assert.deepEqual(t.errors, []); await t.close();
});

test('technical console: health only, no business data requested, maintenance needs confirmation', async () => {
  let released = false;
  const t = await open({
    digital_can: can('system.health'),
    system_health: () => ({checked_at: '2099-01-01T08:00:00Z', notifications_pending: 3, notifications_failed: 1, notifications_oldest_pending_seconds: 90, last_payment_event_at: null, payment_events_last_hour: 0,
      confirmations_needing_staff: 0, expired_holds_unpurged: 4, active_holds: 2, technical_access_expires_at: '2099-01-02T08:00:00Z'}),
    system_release_expired_holds: () => { released = true; return 4; }}, '#tech');
  await t.page.getByText('NEXORA8 technical console').waitFor();
  await t.page.getByText('Messages waiting').waitFor();
  await t.page.getByRole('button', {name: 'Clear expired holds…'}).click();
  assert.equal(released, false, 'maintenance must wait for confirmation');
  await t.page.getByRole('button', {name: 'Yes, clear'}).click();
  await t.page.getByText('Holds cleared: 4 item(s).').waitFor();
  assert.ok(t.calls.every(c => c.fn === 'digital_can' || c.fn.startsWith('system_')), JSON.stringify([...new Set(t.calls.map(c => c.fn))]));
  const body = await t.page.locator('body').innerText();
  assert.ok(!/@|KES|customer name/i.test(body.replace('No customer, message or financial data is shown here.', '')));
  assert.deepEqual(t.errors, []); await t.close();
});

test('technical console refuses a user without technical access', async () => {
  const t = await open({digital_can: can('booking.read')}, '#tech');
  await t.page.getByText('Technical console unavailable.').waitFor();
  assert.deepEqual([...new Set(t.calls.map(c => c.fn))], ['digital_can']);
  await t.close();
});

test('owner grants technical access: invalid input is blocked in the browser, server refusals are explained plainly', async () => {
  const t = await open(base_handlers({
    digital_can: can('booking.read', 'dashboard.read', 'finance.read', 'staff.manage'),
    website_pricing_config: () => null, website_staff_recipients: () => [], website_technical_members: () => [], website_audit_log: () => [],
    website_grant_technical_access: () => ({__error: 'User already has a role'})}));
  await t.page.getByRole('button', {name: 'Pricing (owner)'}).click();
  await t.page.getByText('Technical access (NEXORA8)').waitFor();
  const grant = t.page.getByRole('button', {name: 'Grant'});
  assert.equal(await grant.isDisabled(), true);
  await t.page.getByLabel('User ID').fill('not-a-uuid');
  assert.equal(await grant.isDisabled(), true);
  await t.page.getByLabel('User ID').fill('00000000-0000-0000-0000-0000000000a2');
  await t.page.getByLabel('Hours (1–168)').fill('500');
  assert.equal(await grant.isDisabled(), true);
  await t.page.getByLabel('Hours (1–168)').fill('24');
  assert.equal(await grant.isDisabled(), false);
  await grant.click();
  await t.page.getByText('That user already has another role.').waitFor();
  assert.deepEqual(t.calls.find(c => c.fn === 'website_grant_technical_access').args, {p_user: '00000000-0000-0000-0000-0000000000a2', p_hours: 24});
  assert.ok(!(await t.page.locator('body').innerText()).includes('User already has a role'));
  assert.deepEqual(t.errors, []); await t.close();
});

const ENQ_ROWS = [
  {id: 'enq-1', reference: 'ENQ-2099-000002', kind: 'movers', status: 'new', name: 'Juma Test', created_at: '2099-01-02T08:00:00Z', failed_notifications: 1},
  {id: 'enq-2', reference: 'ENQ-2099-000001', kind: 'safari', status: 'answered', name: 'Neema Test', created_at: '2099-01-01T08:00:00Z', failed_notifications: 0}];
const enqDetail = (o = {}) => ({id: 'enq-1', reference: 'ENQ-2099-000002', kind: 'movers', status: 'new', name: 'Juma Test', email: 'juma@example.invalid', phone: '+254700000002', message: 'Third floor, no lift',
  payload: {from: 'Eldoret', to: 'Kisumu', moving_date: '2099-04-01', extra_services: 'Packing and unpacking'}, whatsapp_consent: false, consent_version: 'v1', created_at: '2099-01-02T08:00:00Z',
  events: [{action: 'received', detail: null, at: '2099-01-02T08:00:00Z', by_staff: false}],
  communications: [{id: 'n-1', event: 'enquiry_received', channel: 'email', audience: 'staff', status: 'failed', attempts: 1, created_at: '2099-01-02T08:00:01Z', sent_at: null, error: 'no_recipient'},
    {id: 'n-2', event: 'enquiry_received', channel: 'email', audience: 'customer', status: 'sent', attempts: 1, created_at: '2099-01-02T08:00:01Z', sent_at: '2099-01-02T08:00:05Z', error: null}], ...o});

test('staff works the enquiries inbox: filters, reads, changes status, adds a note and retries a failed alert, all with exact arguments', async () => {
  let status = 'new', notes = [], failed = true;
  const t = await open(base_handlers({
    digital_can: can('booking.read', 'booking.manage', 'dashboard.read'),
    website_enquiries: ({p_status, p_kind}) => ENQ_ROWS.filter(r => (!p_status || r.status === p_status) && (!p_kind || r.kind === p_kind)),
    website_enquiry_detail: () => enqDetail({status, events: [enqDetail().events[0], ...notes], communications: enqDetail().communications.map(c => c.id === 'n-1' && !failed ? {...c, status: 'pending', error: null} : c)}),
    website_enquiry_set_status: ({p_status}) => { status = p_status; notes = [...notes, {action: 'status', detail: p_status, at: '2099-01-02T09:00:00Z', by_staff: true}]; return 'updated'; },
    website_enquiry_add_note: ({p_note}) => { notes = [...notes, {action: 'note', detail: p_note.trim(), at: '2099-01-02T09:05:00Z', by_staff: true}]; },
    website_retry_notification: () => { failed = false; return 'requeued'; }}));
  await t.page.getByRole('button', {name: 'Enquiries'}).click();
  await t.page.getByRole('cell', {name: 'ENQ-2099-000002'}).waitFor();
  assert.equal(await t.page.getByRole('cell', {name: 'ENQ-2099-000001'}).count(), 1);
  assert.ok((await t.page.locator('body').innerText()).includes('1 failed'));
  await t.page.getByLabel('Filter by type').selectOption('safari');
  await t.page.getByRole('cell', {name: 'ENQ-2099-000001'}).waitFor();
  await t.page.waitForFunction(() => !document.body.innerText.includes('ENQ-2099-000002'));
  assert.deepEqual(t.calls.filter(c => c.fn === 'website_enquiries').at(-1).args, {p_status: null, p_kind: 'safari', p_limit: 50, p_offset: 0});
  await t.page.getByLabel('Filter by type').selectOption('');
  await t.page.getByRole('cell', {name: 'ENQ-2099-000002'}).click();
  await t.page.getByText('Third floor, no lift').waitFor();
  const text = await t.page.locator('body').innerText();
  for (const s of ['juma@example.invalid', '+254700000002', 'Moving date:', 'Extra services:', 'WhatsApp updates not requested', 'No address on file. Staff addresses are set by the owner.']) assert.ok(text.includes(s), s);
  await t.page.getByRole('button', {name: 'Mark in progress'}).click();
  await t.page.getByText('Status set to In progress').waitFor();
  assert.deepEqual(t.calls.find(c => c.fn === 'website_enquiry_set_status').args, {p_id: 'enq-1', p_status: 'in_progress'});
  assert.equal(await t.page.getByRole('button', {name: 'Mark in progress'}).count(), 0, 'current status has no button');
  const add = t.page.getByRole('button', {name: 'Add note'});
  assert.equal(await add.isDisabled(), true);
  await t.page.getByLabel('Internal note').fill('  Called, will send a quote  ');
  await add.click();
  await t.page.getByText('Note (staff): Called, will send a quote').waitFor();
  assert.deepEqual(t.calls.find(c => c.fn === 'website_enquiry_add_note').args, {p_id: 'enq-1', p_note: '  Called, will send a quote  '});
  assert.equal(await t.page.getByLabel('Internal note').inputValue(), '', 'note box clears after saving');
  await t.page.getByRole('button', {name: 'Try again'}).click();
  await t.page.getByText('Queued', {exact: true}).waitFor();
  assert.equal(await t.page.getByRole('button', {name: 'Try again'}).count(), 0, 'a re-queued alert has no retry button');
  assert.deepEqual(t.calls.find(c => c.fn === 'website_retry_notification').args, {p_id: 'n-1'});
  assert.deepEqual(t.errors, []); await t.close();
});

test('enquiry text from customers is shown as text and never executed', async () => {
  const evil = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>';
  const t = await open(base_handlers({
    website_enquiries: () => [{...ENQ_ROWS[0], name: evil}],
    website_enquiry_detail: () => enqDetail({name: evil, message: evil, payload: {from: evil, destinations: [evil, 'Amboseli']}})}));
  await t.page.getByRole('button', {name: 'Enquiries'}).click();
  await t.page.getByRole('cell', {name: evil}).click();
  await t.page.getByText('Message', {exact: true}).waitFor();
  assert.equal(await t.page.evaluate(() => window.__pwned), undefined);
  assert.equal(await t.page.locator('img[src="x"]').count(), 0);
  assert.ok((await t.page.locator('body').innerText()).includes('<img src=x'));
  assert.deepEqual(t.errors, []); await t.close();
});

test('enquiries: refusals and failures are explained plainly and never leak internals', async () => {
  const denied = await open(base_handlers({website_enquiries: () => ({__error: 'permission denied for table enquiries', status: 403})}));
  await denied.page.getByRole('button', {name: 'Enquiries'}).click();
  await denied.page.getByText('Enquiries are unavailable to your account.').waitFor();
  assert.ok(!/permission denied|table/.test(await denied.page.locator('body').innerText()));
  assert.deepEqual(denied.errors, []); await denied.close();
  const t = await open(base_handlers({
    digital_can: can('booking.read', 'dashboard.read'),
    website_enquiries: () => ENQ_ROWS, website_enquiry_detail: () => enqDetail(),
    website_enquiry_set_status: () => ({__error: 'Forbidden'}), website_enquiry_add_note: () => ({__error: 'Invalid note'})}));
  await t.page.getByRole('button', {name: 'Enquiries'}).click();
  await t.page.getByRole('cell', {name: 'ENQ-2099-000002'}).click();
  await t.page.getByRole('button', {name: 'Close', exact: true}).first().waitFor();
  await t.page.getByRole('button', {name: 'Mark answered'}).click();
  await t.page.getByText('You do not have permission to do this.').waitFor();
  await t.page.getByLabel('Internal note').fill('x');
  await t.page.getByRole('button', {name: 'Add note'}).click();
  await t.page.getByText('Notes must be between 1 and 2000 characters.').waitFor();
  assert.ok(!(await t.page.locator('body').innerText()).includes('Invalid note'));
  assert.deepEqual(t.errors, []); await t.close();
});

test('the overview shows a real new-enquiries count once available', async () => {
  const t = await open(base_handlers({website_overview_metrics: () => [{metric: 'new_enquiries', value: 7, available: true}]}));
  await t.page.getByText('New enquiries').waitFor();
  assert.ok(!(await t.page.locator('body').innerText()).includes('Not available yet'));
  await t.page.getByText('7', {exact: true}).waitFor();
  assert.deepEqual(t.errors, []); await t.close();
});
