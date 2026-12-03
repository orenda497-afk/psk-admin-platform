import test from 'node:test'; import assert from 'node:assert/strict'
import { createHandler } from './edge/studio/handler.mjs'
const O = 'https://admin.example.invalid', TOKEN = 'a'.repeat(40), ID = '11111111-1111-1111-1111-111111111111', FILE = '22222222-2222-2222-2222-222222222222.jpg'
function mk(over = {}) {
  const calls = [], st = { copyErr: null, removeErr: null, ...over.st }
  const userRpc = async (t, fn, a) => { calls.push(['user', fn, a, t]); return (over.user || {})[fn] ? (over.user[fn])(a) : { data: fn === 'studio_list' ? [] : FILE, error: null } }
  const adminRpc = async (fn, a) => { calls.push(['admin', fn, a]); return (over.admin || {})[fn] ? over.admin[fn](a) : { data: fn === 'studio_cleanup_queue' ? [] : null, error: null } }
  const storage = { copy: async (f, t, n) => { calls.push(['copy', f, t, n]); return st.copyErr ? { error: { message: st.copyErr } } : {} }, remove: async (b, n) => { calls.push(['remove', b, n]); return st.removeErr ? { error: { message: st.removeErr } } : {} } }
  return { h: createHandler({ userRpc, adminRpc, storage, allowedOrigins: over.origins || [O] }), calls }
}
const req = (b, o = {}) => ({ method: 'POST', origin: O, authorization: 'Bearer ' + TOKEN, bodyText: JSON.stringify(b), ...o })
test('publish: staff token starts, file is copied private to public, service role finishes', async () => {
  const { h, calls } = mk(); const r = await h(req({ action: 'publish', id: ID })); assert.equal(r.status, 200)
  assert.deepEqual(calls.map((c) => c.slice(0, 2).join(':')), ['user:studio_begin_publish', 'copy:studio-private', 'admin:studio_finish_publish'])
  assert.equal(calls[0][3], TOKEN); assert.deepEqual(calls[1].slice(1), ['studio-private', 'studio-public', FILE])
})
test('publish: a refused staff member never reaches storage or the service role', async () => {
  const { h, calls } = mk({ user: { studio_begin_publish: () => ({ error: { message: 'Forbidden' } }) } }); const r = await h(req({ action: 'publish', id: ID }))
  assert.equal(r.status, 403); assert.equal(calls.length, 1)
})
test('publish: copy failure aborts back to draft and nothing is published', async () => {
  const { h, calls } = mk({ st: { copyErr: 'boom' } }); const r = await h(req({ action: 'publish', id: ID })); assert.equal(r.status, 502)
  assert.ok(calls.some((c) => c[1] === 'studio_abort_publish')); assert.ok(!calls.some((c) => c[1] === 'studio_finish_publish'))
})
test('publish: database failure after copy removes the public copy again', async () => {
  const { h, calls } = mk({ admin: { studio_finish_publish: () => ({ error: { message: 'x' } }) } }); const r = await h(req({ action: 'publish', id: ID })); assert.equal(r.status, 502)
  assert.ok(calls.some((c) => c[0] === 'remove' && c[1] === 'studio-public')); assert.ok(calls.some((c) => c[1] === 'studio_abort_publish'))
})
test('unpublish: hides first, then removes the public file, then marks it removed', async () => {
  const { h, calls } = mk(); const r = await h(req({ action: 'unpublish', id: ID })); assert.equal(r.status, 200)
  assert.deepEqual(calls.map((c) => c[1]), ['studio_unpublish', 'studio-public', 'studio_public_removed'])
})
test('unpublish: if file removal fails the photo is already hidden and the cleanup stays queued', async () => {
  const { h, calls } = mk({ st: { removeErr: 'network' } }); const r = await h(req({ action: 'unpublish', id: ID }))
  assert.equal(r.status, 200); assert.equal(JSON.parse(r.body).cleanup, 'pending'); assert.ok(!calls.some((c) => c[1] === 'studio_public_removed'))
})
test('delete: removes public then private file, only then the database row', async () => {
  const { h, calls } = mk(); const r = await h(req({ action: 'delete', id: ID, reason: 'Wrong photo uploaded' })); assert.equal(r.status, 200)
  assert.deepEqual(calls.map((c) => c[1]), ['studio_begin_delete', 'studio-public', 'studio-private', 'studio_finish_delete']); assert.equal(calls[0][2].p_reason, 'Wrong photo uploaded')
})
test('delete: storage failure keeps the row (retryable) and does not finish', async () => {
  const { h, calls } = mk({ st: { removeErr: 'network' } }); const r = await h(req({ action: 'delete', id: ID, reason: 'Wrong photo uploaded' }))
  assert.equal(r.status, 502); assert.ok(!calls.some((c) => c[1] === 'studio_finish_delete'))
})
test('delete: a file already missing from storage does not block the delete', async () => {
  const { h } = mk({ st: { removeErr: 'Object not found' } }); assert.equal((await h(req({ action: 'delete', id: ID, reason: 'Wrong photo uploaded' }))).status, 200)
})
test('delete: database refusal (published / short reason) is a 400 and touches no storage', async () => {
  const { h, calls } = mk({ user: { studio_begin_delete: () => ({ error: { message: 'Unpublish the photo before deleting it' } }) } })
  assert.equal((await h(req({ action: 'delete', id: ID, reason: 'x' }))).status, 400); assert.equal(calls.length, 1)
})
test('cleanup: retries queued public removals for staff only', async () => {
  const { h, calls } = mk({ admin: { studio_cleanup_queue: () => ({ data: [{ id: ID, file_name: FILE, status: 'draft' }, { id: ID.replace(/1/g, '3'), file_name: FILE, status: 'deleting' }], error: null }) } })
  const r = await h(req({ action: 'cleanup' })); assert.equal(JSON.parse(r.body).cleaned, 1); assert.equal(calls.filter((c) => c[0] === 'remove').length, 1)
  const d = mk({ user: { studio_list: () => ({ error: { message: 'Forbidden' } }) } }); assert.equal((await d.h(req({ action: 'cleanup' }))).status, 403); assert.ok(!d.calls.some((c) => c[0] === 'admin'))
})
test('transport: origin allow-list, wildcard ignored, token and body validated, no CORS for strangers', async () => {
  const { h, calls } = mk()
  for (const origin of ['', 'https://evil.invalid', 'http://admin.example.invalid', 'null']) assert.equal((await h(req({ action: 'publish', id: ID }, { origin }))).status, 403)
  assert.equal((await mk({ origins: ['*'] }).h(req({ action: 'publish', id: ID }))).status, 403)
  assert.equal((await h(req({ action: 'publish', id: ID }, { authorization: '' }))).status, 401)
  assert.equal((await h(req({ action: 'publish', id: ID }, { authorization: 'Bearer short' }))).status, 401)
  assert.equal((await h(req({ action: 'publish', id: 'not-a-uuid' }))).status, 400)
  assert.equal((await h(req({ action: 'drop table', id: ID }))).status, 400)
  assert.equal((await h({ ...req({}), bodyText: '{bad' })).status, 400)
  assert.equal((await h({ ...req({}), method: 'GET' })).status, 403)
  assert.equal(calls.length, 0)
  const ok = await h(req({ action: 'unpublish', id: ID })); assert.equal(ok.headers['Access-Control-Allow-Origin'], O)
  assert.equal((await h({ method: 'OPTIONS', origin: O })).status, 204); assert.equal((await h({ method: 'OPTIONS', origin: 'https://evil.invalid' })).status, 403)
})
