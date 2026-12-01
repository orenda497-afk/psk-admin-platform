import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authorizeSection,visibleSections} from './hq-access.mjs';
test('technical user sees technical workspace only',async()=>{
 const auth={check:async a=>a==='system.health'};
 assert.deepEqual((await visibleSections(auth)).map(s=>s[0]),['technical']);
});
test('business owner cannot open technical console',async()=>{
 const auth={check:async a=>['dashboard.read','staff.manage','finance.read'].includes(a)};
 assert.equal(await authorizeSection(auth,'technical'),false);
 assert.equal(await authorizeSection(auth,'administration'),true);
});
test('unknown routes and failed authorization deny access',async()=>{
 assert.equal(await authorizeSection({check:async()=>true},'unknown'),false);
 assert.equal(await authorizeSection({check:async()=>{throw Error('offline')}},'technical'),false);
});
test('no permission means no navigation',async()=>{
 assert.deepEqual(await visibleSections({check:async()=>false}),[]);
});
