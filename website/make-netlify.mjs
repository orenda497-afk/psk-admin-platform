#!/usr/bin/env node
// Builds the Netlify publish folder for the integrated page: index.html + _headers (security headers and a hash-based Content-Security-Policy).
// Usage: node make-netlify.mjs <integrated.html> <outdir> <config.json> [--report-only]
//   config.json: { "functionOrigin": "https://<project-ref>.supabase.co", "turnstile": true }      (public values only; no secrets)
// Every inline <script>, and every inline on*="" handler, is allowed by its SHA-256 hash, so the page needs no 'unsafe-inline' for scripts.
// If any inline script changes (for example Netlify "post processing" minifies it), the hash stops matching and the browser blocks it:
// switch that Netlify setting OFF, and re-run this tool whenever the HTML changes.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ENT = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" }
const unent = s => s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e] ?? m))
const h = s => `'sha256-${crypto.createHash('sha256').update(s, 'utf8').digest('base64')}'`

export function inlineCodeHashes(html) {
  const scripts = new Set(), attrs = new Set()
  const scan = doc => {
    for (const m of doc.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) if (!/\bsrc\s*=/.test(m[1]) && m[2].trim() !== '') scripts.add(h(m[2]))
    for (const m of doc.matchAll(/\s(on[a-z]+)="([^"]*)"/gi)) attrs.add(h(unent(m[2])))
  }
  const frames = [...html.matchAll(/\ssrcdoc="([^"]*)"/g)].map(m => unent(m[1]))
  scan(html.replace(/\ssrcdoc="[^"]*"/g, ' srcdoc=""')); frames.forEach(scan)
  return { scripts: [...scripts].sort(), attrs: [...attrs].sort(), frames: frames.length }
}
export function buildHeaders(html, { functionOrigin, turnstile = false, reportOnly = false, allowLocalHttp = false, studio = false, cspMeta = false }) {
  if (!(allowLocalHttp ? /^https?:\/\/[a-z0-9.:-]+$/ : /^https:\/\/[a-z0-9.-]+$/).test(functionOrigin || '')) throw new Error('functionOrigin must be an https origin such as https://<project-ref>.supabase.co (no path, no trailing slash)')
  const { scripts, attrs } = inlineCodeHashes(html), cf = turnstile ? ' https://challenges.cloudflare.com' : ''
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${scripts.join(' ')}${attrs.length ? " 'unsafe-hashes' " + attrs.join(' ') : ''}${cf}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${studio ? ' ' + functionOrigin : ''}`, "font-src 'self' data:", "media-src 'self' data: blob:",
    `connect-src 'self' ${functionOrigin}${cf}`,
    `frame-src 'self'${cf}`,
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'", 'upgrade-insecure-requests',
  ].join('; ')
  // cspMeta: hosts with a per-header size limit (Cloudflare Pages: 2,000 characters) get the full policy from a <meta> tag instead; frame-ancestors is not
  // honoured in a meta tag, so the header carries that one directive on its own (two policies are intersected, so both must allow).
  const meta = csp.split('; ').filter((d) => !d.startsWith('frame-ancestors')).join('; ')
  const lines = [
    '/*',
    `  ${reportOnly ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy'}: ${cspMeta ? "frame-ancestors 'none'" : csp}`,
    '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
    '  Cross-Origin-Opener-Policy: same-origin',
    '  X-Frame-Options: DENY',
    '/index.html',
    '  Cache-Control: public, max-age=0, must-revalidate',
    '',
  ]
  return { text: lines.join('\n'), csp, meta }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , inFile, outDir, cfgFile, flag] = process.argv
  if (!inFile || !outDir || !cfgFile) { console.error('usage: make-netlify.mjs <integrated.html> <outdir> <config.json> [--report-only]'); process.exit(2) }
  const html = fs.readFileSync(inFile, 'utf8'), cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'))
  const { text, meta } = buildHeaders(html, { ...cfg, reportOnly: flag === '--report-only' })
  let page = html
  if (cfg.cspMeta) {
    const anchor = '<meta charset="utf-8"/>'
    if (html.split(anchor).length !== 2) throw new Error('cspMeta needs the charset meta tag exactly once')
    const attr = meta.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    page = html.replace(anchor, () => anchor + `<meta http-equiv="${flag === '--report-only' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy'}" content="${attr}"/>`)
  }
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, 'index.html'), page); fs.writeFileSync(path.join(outDir, '_headers'), text)
  const { scripts, attrs, frames } = inlineCodeHashes(html)
  console.log(JSON.stringify({ outDir, inline_scripts: scripts.length, inline_handlers_hashed: attrs.length, iframes_scanned: frames, functionOrigin: cfg.functionOrigin, turnstile: !!cfg.turnstile, mode: flag === '--report-only' ? 'report-only' : 'enforcing' }, null, 1))
}
