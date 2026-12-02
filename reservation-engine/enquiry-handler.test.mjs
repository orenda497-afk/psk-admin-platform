import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from './edge/enquiries/handler.mjs';
import {createCaptchaVerifier} from './edge/enquiries/captcha.mjs';
const ORIGIN='https://www.example.invalid';
const KEY='k'.repeat(40);
const T0=1_800_000_000_000;
const good=(o={})=>({key:'enq-0123456789abcdef',kind:'safari',name:'Asha Test',email:'asha@example.invalid',phone:'+254700000001',message:'Hello',payload:{adults:'2',destinations:['Amboseli']},consent:true,whatsapp:true,consentVersion:'v1',hp:'',startedAt:T0-5000,captchaToken:'tok-0123456789',...o});
function mk(over={}){
 const calls=[],logs=[];
 const rpc=over.rpc||(async(fn,a)=>{calls.push([fn,a]);return {data:{ok:true,reference:'ENQ-2026-000001',duplicate:false},error:null};});
 const wrapped=async(fn,a)=>{if(over.rpc)calls.push([fn,a]);return rpc(fn,a);};
 const h=createHandler({rpc:over.rpc?wrapped:rpc,captcha:over.captcha===undefined?async()=>true:over.captcha,allowNoCaptcha:over.allowNoCaptcha,allowedOrigins:over.allowedOrigins||[ORIGIN],ipHashKey:over.ipHashKey||KEY,now:()=>T0,log:e=>logs.push(JSON.stringify(e))});
 return {h,calls,logs};
}
const req=(o={})=>({method:'POST',pathname:'/functions/v1/enquiry',origin:ORIGIN,ip:'203.0.113.9',bodyText:JSON.stringify(good()),...o});
test('happy path: every kind reaches the database function with the right parameters',async()=>{
 for(const kind of ['car_rental','safari','movers','cross_border','service','contact']){
  const {h,calls}=mk();
  const r=await h(req({bodyText:JSON.stringify(good({kind}))}));
  assert.equal(r.status,200);assert.deepEqual(JSON.parse(r.body),{ok:true,reference:'ENQ-2026-000001',duplicate:false});
  assert.equal(calls.length,1);assert.equal(calls[0][0],'enquiry_submit');
  const a=calls[0][1];assert.equal(a.p_kind,kind);assert.equal(a.p_name,'Asha Test');assert.equal(a.p_contact_consent,true);assert.equal(a.p_whatsapp_consent,true);assert.equal(a.p_origin,ORIGIN);
  assert.match(a.p_ip_hash,/^[0-9a-f]{64}$/);assert.equal(a.p_key,'enq-0123456789abcdef');
  assert.equal(r.headers['Access-Control-Allow-Origin'],ORIGIN);assert.equal(r.headers['Cache-Control'],'no-store');
 }
});
test('origin: only exact configured origins; wildcard config is ignored; preflight needs an allowed origin',async()=>{
 const {h,calls}=mk();
 for(const origin of ['','https://evil.invalid','https://www.example.invalid.evil.invalid','http://www.example.invalid','null','*']){
  const r=await h(req({origin}));assert.equal(r.status,403,origin);assert.ok(!r.headers['Access-Control-Allow-Origin']);
 }
 assert.equal(calls.length,0);
 assert.equal((await h(req({method:'OPTIONS',bodyText:''}))).status,204);
 assert.equal((await h(req({method:'OPTIONS',origin:'https://evil.invalid',bodyText:''}))).status,403);
 const star=mk({allowedOrigins:['*']});assert.equal((await star.h(req({origin:'*'}))).status,403);assert.equal((await star.h(req())).status,403);
});
test('routing: only POST /enquiry; other methods and paths are refused without touching the database',async()=>{
 const {h,calls}=mk();
 assert.equal((await h(req({method:'GET'}))).status,405);assert.equal((await h(req({method:'PUT'}))).status,405);
 assert.equal((await h(req({pathname:'/functions/v1/other'}))).status,404);assert.equal((await h(req({pathname:''}))).status,404);
 assert.equal((await h(req({pathname:'/functions/v1/enquiry/'}))).status,200);
 assert.equal(calls.length,1);
});
test('body: oversize, empty, malformed, array, null and unknown fields are all rejected before anything else runs',async()=>{
 const {h,calls}=mk();
 for(const bodyText of ['','{',JSON.stringify([good()]),'null','"x"',JSON.stringify(good({extra:1})),JSON.stringify({...good(),__proto__x:1}),'x'.repeat(16385),JSON.stringify(good({message:'x'.repeat(20000)}))]){
  assert.equal((await h(req({bodyText}))).status,400,bodyText.slice(0,40));
 }
 assert.equal(calls.length,0);
});
test('field shapes: wrong types, bad keys, bad kinds and nested payloads are rejected',async()=>{
 const {h,calls}=mk();
 const bad=[{key:'short'},{key:'has space has space'},{key:42},{kind:'nope'},{kind:'__proto__'},{name:''},{name:7},{name:'n'.repeat(121)},{email:5},{phone:{}},{message:['x']},{consent:'yes'},{consent:undefined},{whatsapp:'true'},{consentVersion:''},
  {payload:null},{payload:[]},{payload:{a:{b:1}}},{payload:{a:1}},{payload:{a:[1]}},{payload:{a:['x'.repeat(81)]}},{payload:{a:'x'.repeat(1001)}},{payload:Object.fromEntries(Array.from({length:41},(_,i)=>['k'+i,'v']))},{payload:{a:Array.from({length:13},()=>'x')}}];
 for(const o of bad){const r=await h(req({bodyText:JSON.stringify(good(o))}));assert.equal(r.status,400,JSON.stringify(o).slice(0,60));}
 assert.equal(calls.length,0);
});
test('bot defences: honeypot, too fast, too old, bad timestamp, missing or failed challenge all get the same generic retryable error',async()=>{
 const cases=[{hp:'http://spam.invalid'},{startedAt:T0-200},{startedAt:T0-25*3600*1000},{startedAt:'x'},{startedAt:undefined},{startedAt:T0+60000}];
 const {h,calls}=mk();
 const bodies=new Set();
 for(const o of cases){const r=await h(req({bodyText:JSON.stringify(good(o))}));assert.equal(r.status,400,JSON.stringify(o));bodies.add(r.body);}
 assert.equal(bodies.size,1,'responses must not reveal which check failed');assert.equal(JSON.parse([...bodies][0]).error,'try_again');
 for(const captcha of [async()=>false,async()=>{throw Error('down');},async()=>undefined,async()=>'true']){
  const m=mk({captcha});const r=await m.h(req());assert.equal(r.status,400);assert.equal(JSON.parse(r.body).error,'try_again');assert.equal(m.calls.length,0);
 }
 assert.equal(calls.length,0);
});
test('challenge is mandatory: no verifier configured means unavailable, unless staging explicitly allows it',async()=>{
 const prod=mk({captcha:null});const r=await prod.h(req());assert.equal(r.status,503);assert.equal(prod.calls.length,0);
 const stg=mk({captcha:null,allowNoCaptcha:true});assert.equal((await stg.h(req())).status,200);
});
test('challenge receives the token and the caller address, never the form',async()=>{
 let seen;const m=mk({captcha:async(t,ip)=>{seen=[t,ip];return true;}});await m.h(req());
 assert.deepEqual(seen,['tok-0123456789','203.0.113.9']);
});
test('database answers map to safe public responses; nothing from the database is echoed',async()=>{
 const run=async(data,error)=>{const m=mk({rpc:async()=>({data,error})});return m.h(req());};
 let r=await run({ok:false,error:'rate_limited'});assert.equal(r.status,429);assert.equal(r.headers['Retry-After'],'3600');
 r=await run({ok:false,error:'consent_required'});assert.equal(r.status,422);assert.equal(JSON.parse(r.body).error,'consent_required');
 r=await run({ok:false,error:'invalid'});assert.equal(r.status,422);assert.equal(JSON.parse(r.body).error,'invalid');
 r=await run({ok:false,error:'something internal: password=hunter2'});assert.equal(r.status,503);assert.ok(!r.body.includes('hunter2'));
 r=await run(null,{message:'relation "reservation_private.enquiries" does not exist'});assert.equal(r.status,503);assert.ok(!r.body.includes('reservation_private'));
 r=await run({ok:true,reference:'<script>',duplicate:false});assert.equal(r.status,503);
 r=await run({ok:true,reference:'ENQ-2026-000009',duplicate:true});assert.equal(r.status,200);assert.equal(JSON.parse(r.body).duplicate,true);
 const m=mk({rpc:async()=>{throw Error('connect ECONNREFUSED 10.0.0.1');}});r=await m.h(req());assert.equal(r.status,503);assert.ok(!r.body.includes('ECONN'));
});
test('IP address: only a keyed hash reaches the database; stable per address and per key; never logged',async()=>{
 const a=mk(),b=mk(),c=mk({ipHashKey:'z'.repeat(40)});
 await a.h(req({ip:'203.0.113.9'}));await b.h(req({ip:'203.0.113.10'}));await c.h(req({ip:'203.0.113.9'}));
 const ha=a.calls[0][1].p_ip_hash,hb=b.calls[0][1].p_ip_hash,hc=c.calls[0][1].p_ip_hash;
 assert.notEqual(ha,hb);assert.notEqual(ha,hc);assert.equal(ha,(await (async()=>{const m=mk();await m.h(req({ip:'203.0.113.9'}));return m.calls[0][1].p_ip_hash;})()));
 assert.ok(!JSON.stringify(a.calls).includes('203.0.113'));assert.ok(a.logs.every(l=>!l.includes('203.0.113')));
 const u=mk();await u.h(req({ip:''}));assert.match(u.calls[0][1].p_ip_hash,/^[0-9a-f]{64}$/);
});
test('logs hold only status and kind: no names, addresses, messages or tokens',async()=>{
 const m=mk();await m.h(req());await m.h(req({origin:'https://evil.invalid'}));await m.h(req({bodyText:'{'}));
 assert.ok(m.logs.length>=3);
 for(const l of m.logs){assert.deepEqual(Object.keys(JSON.parse(l)).filter(k=>!['status','kind'].includes(k)),[]);for(const secret of ['Asha','example.invalid','+254','Hello','tok-0123'])assert.ok(!l.includes(secret),secret);}
});
test('construction fails closed: no rpc or a short hash key is a programming error',()=>{
 assert.throws(()=>createHandler({ipHashKey:KEY}));
 assert.throws(()=>createHandler({rpc:async()=>{},ipHashKey:'short'}));
 assert.throws(()=>createHandler({rpc:async()=>{}}));
});
test('captcha verifier: success only on HTTP 200 with success:true; everything else (and every failure) is unverified',async()=>{
 const mkf=(res)=>async(url,init)=>{mkf.last={url,init};if(res instanceof Error)throw res;return res;};
 const ok=createCaptchaVerifier({provider:'turnstile',secret:'secret-0123',fetchImpl:mkf({status:200,json:async()=>({success:true})})});
 assert.equal(await ok('token-0123456789','1.2.3.4'),true);
 assert.match(mkf.last.url,/challenges\.cloudflare\.com/);assert.equal(mkf.last.init.body.get('response'),'token-0123456789');assert.equal(mkf.last.init.body.get('remoteip'),'1.2.3.4');
 const h=createCaptchaVerifier({provider:'hcaptcha',secret:'secret-0123',fetchImpl:mkf({status:200,json:async()=>({success:true})})});
 assert.equal(await h('token-0123456789'),true);assert.match(mkf.last.url,/hcaptcha\.com/);assert.equal(mkf.last.init.body.has('remoteip'),false);
 for(const res of [{status:200,json:async()=>({success:false})},{status:200,json:async()=>({success:'true'})},{status:200,json:async()=>null},{status:200,json:async()=>{throw Error('bad json');}},{status:500,json:async()=>({success:true})},new Error('network'),null]){
  const v=createCaptchaVerifier({provider:'turnstile',secret:'secret-0123',fetchImpl:mkf(res)});assert.equal(await v('token-0123456789'),false);
 }
 const v=createCaptchaVerifier({provider:'turnstile',secret:'secret-0123',fetchImpl:mkf({status:200,json:async()=>({success:true})})});
 for(const t of [undefined,null,'',123,'short','x'.repeat(5000)])assert.equal(await v(t),false);
 const slow=createCaptchaVerifier({provider:'turnstile',secret:'secret-0123',timeoutMs:20,fetchImpl:(u,i)=>new Promise((_,rej)=>i.signal.addEventListener('abort',()=>rej(Error('aborted'))))});
 assert.equal(await slow('token-0123456789'),false);
 assert.throws(()=>createCaptchaVerifier({provider:'nope',secret:'secret-0123'}));assert.throws(()=>createCaptchaVerifier({provider:'turnstile',secret:''}));assert.throws(()=>createCaptchaVerifier({provider:'__proto__',secret:'secret-0123'}));
});
