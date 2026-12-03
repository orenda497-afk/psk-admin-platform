import fs from 'node:fs'
// Reads the route table from App.tsx so the harness always matches the code under test.
export function routesFrom(appTsx) {
  const s = fs.readFileSync(appTsx, 'utf8')
  const r = [...s.matchAll(/<Route path="([^"]+)"/g)].map(m => m[1]).filter(p => p !== '*')
  return [...new Set(r)].concat(['/help'])
}
