import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quote} from './pricing.mjs';
// The same vectors are asserted against the SQL compute_quote in staging/website-pricing.test.sql.
const vectors=JSON.parse(readFileSync(new URL('./staging/pricing-vectors.json',import.meta.url)));
for(const v of vectors) test('pricing vector: '+v.name,()=>{
 const q=quote({start:v.start,end:v.end,rate:{approved:true,dailyMinor:v.daily,currency:'KES'},
  policy:{approved:true,billingUnit:'24h-ceiling',taxMode:'exclusive',taxBps:v.bps,depositBps:0,securityMinor:0},
  extras:v.extras.map(m=>({approved:true,minor:m}))});
 assert.deepEqual({days:q.days,subtotal:q.subtotal,tax:q.tax,total:q.total},v.expect);
});
