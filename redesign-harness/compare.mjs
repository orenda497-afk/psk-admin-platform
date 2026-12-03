// Compare two result folders (baseline vs candidate). Exit 1 if any behaviour differs.
// Usage: node compare.mjs <baseline dir> <candidate dir>
// Differences are reported as: "same as baseline" (pre-existing) vs "CHANGED" (needs explanation). Text differences are listed, never auto-accepted.
import fs from 'node:fs'
import path from 'node:path'
const [a, b] = process.argv.slice(2)
const load = (d, f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))
const key = (c) => `${c.role} ${c.route}`
const A = new Map(load(a, 'matrix-open.json').map(c => [key(c), c])), B = new Map(load(b, 'matrix-open.json').map(c => [key(c), c]))
const FIELDS = ['finalPath', 'financeBlockedScreen', 'pinPrompt', 'crashed', 'consoleErrors', 'externalRequests', 'writes', 'reads', 'rpc', 'moneyFigures', 'pageErrors']
let diffs = 0, textDiffs = 0, missing = 0
for (const [k, ca] of A) {
  const cb = B.get(k); if (!cb) { missing++; console.log('MISSING in candidate:', k); continue }
  for (const f of FIELDS) if (JSON.stringify(ca[f]) !== JSON.stringify(cb[f])) { diffs++; console.log(`CHANGED ${k} .${f}: ${JSON.stringify(ca[f])} -> ${JSON.stringify(cb[f])}`) }
  if (ca.textHash !== cb.textHash) { textDiffs++; if (textDiffs <= 40) console.log(`TEXT differs ${k} (${ca.textLen} -> ${cb.textLen} chars)`) }
}
for (const k of B.keys()) if (!A.has(k)) console.log('NEW in candidate:', k)
const pa = path.join(a, 'printed/printed-baseline.json'), pb = path.join(b, 'printed/printed-baseline.json')
let printed = 0
if (fs.existsSync(pa) && fs.existsSync(pb)) { const PA = load(a, 'printed/printed-baseline.json'), PB = new Map(load(b, 'printed/printed-baseline.json').map(x => [x.name, x])); for (const p of PA) if (PB.get(p.name)?.markupHash !== p.markupHash) { printed++; console.log('PRINTED TEMPLATE CHANGED:', p.name) } }
console.log(`\nbehaviour differences: ${diffs}, missing: ${missing}, text differences: ${textDiffs}, printed-template differences: ${printed}`)
process.exit(diffs + missing + printed ? 1 : 0)
