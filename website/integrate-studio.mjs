#!/usr/bin/env node
// Adds the PSK Studio gallery sync to an already-integrated website page without touching its design.
// Usage: node integrate-studio.mjs <in.html> <out.html> <config.json>      config.json: { "url": "https://<ref>.supabase.co", "anonKey": "<public anon key>" }
// Safety: the config must be public values only (the key's role claim must be "anon"; service-role or unknown keys are refused);
// the script is inserted exactly once, immediately after the vision-board script; the tool then removes its own edit from the output and
// requires the result to equal the input byte for byte, proving nothing else changed.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
export const ANCHOR = 'd.onclick=e=>{if(e.target===d)d.close()};})();</script>'
export function anonRole(key) { try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')).role } catch { return null } }
export function checkConfig(cfg) {
  if (!cfg || !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(cfg.url || '')) throw new Error('url must be a Supabase project origin such as https://<20-letter-ref>.supabase.co')
  if (typeof cfg.anonKey !== 'string' || anonRole(cfg.anonKey) !== 'anon') throw new Error('anonKey must be the public anon key (role "anon"). Refusing anything else.')
}
export function integrate(html, cfg, client) {
  checkConfig(cfg)
  if (html.split(ANCHOR).length !== 2) throw new Error('vision-board anchor must match exactly once')
  if (html.includes('PSK_STUDIO')) throw new Error('already integrated')
  const block = `<script>window.PSK_STUDIO=${JSON.stringify({ url: cfg.url, anonKey: cfg.anonKey })}</script><script>${client}</script>`
  const out = html.replace(ANCHOR, () => ANCHOR + block)
  if (out.replace(block, '') !== html) throw new Error('reversal check failed')
  return out
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , inFile, outFile, cfgFile] = process.argv
  if (!inFile || !outFile || !cfgFile) { console.error('usage: integrate-studio.mjs <in.html> <out.html> <config.json>'); process.exit(2) }
  const out = integrate(fs.readFileSync(inFile, 'utf8'), JSON.parse(fs.readFileSync(cfgFile, 'utf8')), fs.readFileSync(path.join(here, 'psk-studio-gallery.js'), 'utf8'))
  fs.writeFileSync(outFile, out); console.log(JSON.stringify({ outFile, bytes_added: out.length - fs.statSync(inFile).size, reversal: 'verified' }))
}
