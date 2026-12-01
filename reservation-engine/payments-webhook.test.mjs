import test from 'node:test';
import assert from 'node:assert/strict';
import {sandbox,signSandbox} from './edge/payments/providers.mjs';
import {createWebhookHandler} from './edge/payments/webhook-handler.mjs';
const SECRET='test-secret-not-real-0123456789';
const NOW=1_900_000_000_000;
const t=Math.floor(NOW/1000);
const ORDER='aaaaaaaa-1111-2222-3333-444444444444';
const body=(o={})=>JSON.stringify({id:'evt_1',type:'payment.succeeded',order_id:ORDER,reference:'REF-1',amount_minor:150000,currency:'KES',occurred_at:'2099-01-01T10:00:00Z',...o});
const ok=async()=>({data:'recorded_succeeded',error:null});
const mk=(rpc=ok,extra={})=>createWebhookHandler({providers:{sandbox:{...sandbox,...(extra.adapter||{})}},secrets:{sandbox:SECRET,...(extra.secrets||{})},rpc,now:()=>NOW,log:extra.log});
const send=(h,rawBody,sig=signSandbox(SECRET,rawBody,t),over={})=>h({method:'POST',pathname:'/functions/v1/payments/sandbox',headers:sig===null?{}:{'X-Sandbox-Signature':sig},rawBody,...over});
test('a correctly signed event is mapped and recorded',async()=>{
 const calls=[];const h=mk(async(fn,a)=>{calls.push([fn,a]);return {data:'recorded_succeeded',error:null};});
 const r=await send(h,body());
 assert.equal(r.status,200);assert.deepEqual(JSON.parse(r.body),{received:true,outcome:'recorded_succeeded'});
 assert.deepEqual(calls,[['payment_record_event',{p_provider:'sandbox',p_event_id:'evt_1',p_order:ORDER,p_ref:'REF-1',p_amount:150000,p_currency:'KES',p_status:'succeeded',p_occurred:'2099-01-01T10:00:00.000Z'}]]);
});
test('every event type maps to its status',async()=>{
 for(const [type,status] of [['payment.failed','failed'],['payment.expired','expired'],['payment.refunded','refunded'],['payment.disputed','disputed']]){
  let seen;const h=mk(async(fn,a)=>{seen=a.p_status;return {data:'x',error:null};});
  await send(h,body({type}));assert.equal(seen,status);
 }
});
test('bad, missing, tampered, wrong-secret and stale signatures never reach the database',async()=>{
 let n=0;const h=mk(async()=>{n++;return {data:'x',error:null};});
 const b=body();
 const cases=[null,'garbage','t=,v1=','v1='+'0'.repeat(64),signSandbox('another-secret-0123456789',b,t),signSandbox(SECRET,b,t-301),signSandbox(SECRET,b,t+301),signSandbox(SECRET,body({amount_minor:1}),t),`t=${t},v1=${'z'.repeat(64)}`,`t=${t},v1=short`,'t=1e9,v1='+'a'.repeat(64)];
 for(const sig of cases){const r=await send(h,b,sig);assert.equal(r.status,401,String(sig));assert.deepEqual(JSON.parse(r.body),{error:'Invalid signature'});}
 assert.equal(n,0);
});
test('replay inside the window is accepted by the signature check but is the database idempotency job; outside the window it is rejected',async()=>{
 const b=body();
 assert.equal((await send(mk(),b,signSandbox(SECRET,b,t-299))).status,200);
 assert.equal((await send(mk(),b,signSandbox(SECRET,b,t-301))).status,401);
});
test('secret rotation: any valid v1 signature is accepted',async()=>{
 const b=body();const old=signSandbox('old-secret-0123456789ab',b,t).split(',')[1];
 const good=signSandbox(SECRET,b,t).split(',')[1];
 assert.equal((await send(mk(),b,`t=${t},${old},${good}`)).status,200);
 assert.equal((await send(mk(),b,`t=${t},${old}`)).status,401);
 assert.equal((await send(mk(),b,`t=${t},${good},${good},${good},${good}`)).status,401);
});
test('validly signed but malformed payloads are rejected with 400',async()=>{
 let n=0;const h=mk(async()=>{n++;return {data:'x',error:null};});
 const bad=['not json','[]','null',body({type:'payment.paid'}),body({type:'__proto__'}),body({order_id:'nope'}),body({id:''}),body({id:'x'.repeat(201)}),body({reference:5}),body({amount_minor:0}),body({amount_minor:-5}),body({amount_minor:10.5}),body({amount_minor:'150000'}),body({amount_minor:Number.MAX_SAFE_INTEGER+2}),body({currency:'kes'}),body({currency:'KESS'}),body({occurred_at:'yesterday'})];
 for(const b of bad)assert.equal((await send(h,b)).status,400,b.slice(0,60));
 assert.equal(n,0);
});
test('routing, size and configuration guards',async()=>{
 const h=mk();
 assert.equal((await h({method:'GET',pathname:'/sandbox',headers:{},rawBody:''})).status,405);
 assert.equal((await send(h,body(),undefined,{pathname:'/mpesa'})).status,404);
 assert.equal((await send(h,body(),undefined,{pathname:'/__proto__'})).status,404);
 assert.equal((await send(h,body(),undefined,{pathname:'/constructor'})).status,404);
 assert.equal((await send(h,'',undefined)).status,400);
 const big=body({reference:'x'.repeat(9000)});assert.equal((await send(h,big)).status,413);
 assert.equal((await send(mk(ok,{secrets:{sandbox:''}}),body())).status,503);
 assert.equal((await send(mk(ok,{secrets:{sandbox:'short'}}),body())).status,503);
});
test('provider confirmation is required when an adapter defines it',async()=>{
 let n=0;const rpc=async()=>{n++;return {data:'recorded_succeeded',error:null};};
 assert.equal((await send(mk(rpc,{adapter:{confirm:async()=>false}}),body())).status,400);
 assert.equal((await send(mk(rpc,{adapter:{confirm:async()=>{throw Error('provider down');}}}),body())).status,503);
 assert.equal((await send(mk(rpc,{adapter:{confirm:async()=>'yes'}}),body())).status,400);
 assert.equal(n,0);
 assert.equal((await send(mk(rpc,{adapter:{confirm:async()=>true}}),body())).status,200);assert.equal(n,1);
});
test('database results map to provider-friendly statuses',async()=>{
 const err=m=>async()=>({data:null,error:{message:m}});
 assert.equal((await send(mk(err('Unknown order')),body())).status,200);
 assert.equal((await send(mk(err('Invalid event')),body())).status,400);
 for(const rpc of [err('deadlock detected'),async()=>{throw Error('ECONNREFUSED 10.0.0.9');},async()=>({data:null,error:null}),async()=>({data:{x:1},error:null})]){
  const r=await send(mk(rpc),body());assert.equal(r.status,503);assert.deepEqual(JSON.parse(r.body),{error:'Service unavailable'});
 }
 const dup=await send(mk(async()=>({data:'duplicate_event',error:null})),body());
 assert.equal(dup.status,200);assert.equal(JSON.parse(dup.body).outcome,'duplicate_event');
});
test('logs carry status, provider and outcome only; responses are never cached',async()=>{
 const logs=[];const h=mk(ok,{log:e=>logs.push(JSON.stringify(e))});
 const r=await send(h,body({reference:'SECRET-REF-123'}));
 await send(h,body(),'t=1,v1='+'0'.repeat(64));
 assert.equal(r.headers['Cache-Control'],'no-store');
 assert.ok(logs.length>=2);
 assert.ok(logs.every(l=>!l.includes('SECRET-REF-123')&&!l.includes(ORDER)&&!l.includes(SECRET)&&!l.includes('150000')));
 assert.ok(logs.every(l=>Object.keys(JSON.parse(l)).every(k=>['status','provider','outcome','reason'].includes(k))));
});
