import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require('esbuild')
const code = esbuild.transformSync(fs.readFileSync(new URL('../src/website/guard.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' }).code
const { modulesAllowed, LIVE_PROJECT_REF } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
const STAGING = 'https://abcdefghijklmnopqrst.supabase.co'
const ok = { flag: 'true', psk_env: 'staging', supabase_url: STAGING }
test('allowed only with flag on, staging marker, and a non-live Supabase address', () => { assert.equal(modulesAllowed(ok), true); assert.equal(modulesAllowed({ ...ok, supabase_url: STAGING + '/' }), true) })
test('fails closed: flag off or missing, marker missing or wrong, live project, odd addresses', () => {
  for (const bad of [{}, { ...ok, flag: undefined }, { ...ok, flag: 'false' }, { ...ok, flag: 'TRUE' }, { ...ok, psk_env: undefined }, { ...ok, psk_env: 'production' }, { ...ok, psk_env: 'Staging' },
    { ...ok, supabase_url: `https://${LIVE_PROJECT_REF}.supabase.co` }, { ...ok, supabase_url: `https://${LIVE_PROJECT_REF.toUpperCase()}.supabase.co` }, { ...ok, supabase_url: undefined }, { ...ok, supabase_url: '' },
    { ...ok, supabase_url: 'http://abcdefghijklmnopqrst.supabase.co' }, { ...ok, supabase_url: 'https://evil.invalid' }, { ...ok, supabase_url: 'http://localhost:54321' },
    { ...ok, supabase_url: `https://abcdefghijklmnopqrst.supabase.co.evil.invalid` }, { ...ok, supabase_url: `https://x.invalid/?${LIVE_PROJECT_REF}` }, { ...ok, supabase_url: 'https://api.psksafariskenya.com' }])
    assert.equal(modulesAllowed(bad), false, JSON.stringify(bad))
})
