import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,UNIFORM_ERROR} from './edge/customer-quote/handler.mjs';
import {createToken} from './customer-links.mjs';
const ORIGIN='https://www.example-psk.invalid';
const {token}=createToken();
const mk=(rpc,extra={})=>createHandler({rpc,allowedOrigin:ORIGIN,...extra});
const post=(h,path,body,origin=ORIGIN)=>h({method:'POST',pathname:path,origin,bodyText:typeof body==='string'?body:JSON.stringify(body)});
test('view and accept call the matching function with the token only',async()=>{
 const calls=[];const h=mk(async(fn,args)=>{calls.push([fn,args]);return {data:{ok:true},error:null};});
 assert.equal((await post(h,'/functions/v1/customer-quote/view',{token})).status,200);
 assert.equal((await post(h,'/customer-quote/accept/',{token})).status,200);
 assert.deepEqual(calls,[['customer_quote_view',{p_token:token}],['customer_accept_quote',{p_token:token}]]);
});
test('every customer-facing failure is the same 404',async()=>{
 const h=mk(async()=>({data:null,error:{message:UNIFORM_ERROR}}));
 const bad=await Promise.all([post(h,'/view',{token}),post(h,'/view',{token:'short'}),post(h,'/view',{token:'!'.repeat(43)}),post(h,'/accept',{token:'a'.repeat(44)})]);
 for(const r of bad){assert.equal(r.status,404);assert.deepEqual(JSON.parse(r.body),{error:UNIFORM_ERROR});}
 assert.equal(new Set(bad.map(r=>r.body)).size,1);
});
test('database or transport failures are 503 with no detail',async()=>{
 for(const rpc of [async()=>({data:null,error:{message:'relation "reservation_private.x" does not exist'}}),async()=>{throw Error('connect ECONNREFUSED 10.0.0.5');},async()=>({data:null,error:null})]){
  const r=await post(mk(rpc),'/view',{token});
  assert.equal(r.status,503);assert.deepEqual(JSON.parse(r.body),{error:'Service unavailable'});
 }
});
test('malformed requests are rejected before any database call',async()=>{
 let n=0;const h=mk(async()=>{n++;return {data:{},error:null};});
 const cases=[['not json'],['null'],['[]'],[JSON.stringify({token,extra:1})],[JSON.stringify({token:5})],[''],['x'.repeat(2000)]];
 for(const [b] of cases)assert.equal((await post(h,'/view',b)).status,400);
 assert.equal((await h({method:'GET',pathname:'/view',origin:ORIGIN,bodyText:''})).status,405);
 assert.equal((await post(h,'/nope',{token})).status,404);
 assert.equal((await post(h,'/__proto__',{token})).status,404);
 assert.equal((await post(h,'/constructor',{token})).status,404);
 assert.equal(n,0);
});
test('origin handling fails closed',async()=>{
 const h=mk(async()=>({data:{ok:1},error:null}));
 const wrong=await post(h,'/view',{token},'https://evil.invalid');
 assert.equal(wrong.status,403);assert.equal(wrong.headers['Access-Control-Allow-Origin'],undefined);
 const ok=await post(h,'/view',{token});
 assert.equal(ok.headers['Access-Control-Allow-Origin'],ORIGIN);
 const pre=await h({method:'OPTIONS',pathname:'/view',origin:ORIGIN,bodyText:''});
 assert.equal(pre.status,204);assert.equal(pre.headers['Access-Control-Allow-Methods'],'POST, OPTIONS');
 const noCfg=createHandler({rpc:async()=>({data:{ok:1},error:null})});
 const r=await noCfg({method:'POST',pathname:'/view',origin:ORIGIN,bodyText:JSON.stringify({token})});
 assert.equal(r.status,403);
 const server=await noCfg({method:'POST',pathname:'/view',origin:'',bodyText:JSON.stringify({token})});
 assert.equal(server.status,200);assert.equal(server.headers['Access-Control-Allow-Origin'],undefined);
});
test('responses are never cached and logs never contain the token',async()=>{
 const logs=[];const h=mk(async()=>({data:{ok:1,customer_name:'Asha Test'},error:null}),{log:e=>logs.push(JSON.stringify(e))});
 const r=await post(h,'/view',{token});
 assert.equal(r.headers['Cache-Control'],'no-store');assert.equal(r.headers['Referrer-Policy'],'no-referrer');
 await post(h,'/view',{token:'bad'});
 assert.ok(logs.length>=2);assert.ok(logs.every(l=>!l.includes(token)&&!l.includes('bad')&&!l.includes('Asha')));
 assert.ok(logs.every(l=>Object.keys(JSON.parse(l)).join()==='status'));
 assert.ok(!r.body.includes(token));
});
