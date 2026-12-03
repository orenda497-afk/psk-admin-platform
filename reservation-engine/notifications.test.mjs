import test from 'node:test';
import assert from 'node:assert/strict';
import {render} from './edge/notifications/templates.mjs';
import {createWorker,createSandboxSender} from './edge/notifications/worker.mjs';
const row=(o={})=>({id:'n1',event:'booking_confirmed',channel:'email',audience:'customer',attempt:1,recipient:'a@example.invalid',customer_name:'Asha',reference:42,pickup:'2099-01-01T08:00:00Z',return_at:'2099-01-03T08:00:00Z',...o});
const mkrpc=(rows,completeResult)=>{const calls=[];const rpc=async(fn,a)=>{calls.push([fn,a]);if(fn==='notification_claim')return {data:rows,error:null};return completeResult?completeResult(a):{data:'sent',error:null};};rpc.calls=calls;return rpc;};
test('templates: known events render, unknown return null',()=>{
 const m=render({event:'booking_confirmed',audience:'customer',channel:'email',customerName:'Asha',reference:42,pickup:'2099-01-01T08:00:00Z',returnAt:'2099-01-03T08:00:00Z'});
 assert.match(m.subject,/booking confirmed \(request #42\)/);assert.match(m.text,/2099-01-01 to 2099-01-03/);assert.match(m.text,/verified your payment/);
 assert.equal(render({event:'nope',audience:'customer',channel:'email'}),null);
 assert.equal(render({event:'__proto__',audience:'customer',channel:'email'}),null);
 assert.equal(render({event:'accepted',audience:'admin',channel:'email'}),null);
 assert.ok(!render({event:'accepted',audience:'customer',channel:'whatsapp',customerName:'A',reference:1,pickup:'2099-01-01',returnAt:'2099-01-02'}).subject);
});
test('templates: customer-supplied values cannot inject headers or lines',()=>{
 const m=render({event:'accepted',audience:'customer',channel:'email',customerName:'Evil\r\nBcc: x@evil.invalid\u2028Cc: y',reference:'7; drop',pickup:'x',returnAt:'y'});
 assert.ok(!/[\r\n]/.test(m.subject));assert.ok(!m.text.split('\n').some(l=>l.startsWith('Bcc:')||l.startsWith('Cc:')));
 assert.match(m.subject,/request #\)/);
 const long=render({event:'accepted',audience:'staff',channel:'email',customerName:'x'.repeat(500),reference:1,pickup:'2099-01-01',returnAt:'2099-01-02'});
 assert.ok(long.text.length<300);
});
test('worker sends, reports success with idempotency key',async()=>{
 const s=createSandboxSender();const rpc=mkrpc([row()]);
 const st=await createWorker({rpc,senders:{email:s}})();
 assert.equal(st.sent,1);assert.equal(s.sent.length,1);assert.equal(s.sent[0].idempotencyKey,'n1');assert.equal(s.sent[0].to,'a@example.invalid');
 assert.deepEqual(rpc.calls[1],['notification_complete',{p_id:'n1',p_attempt:1,p_ok:true,p_error:null,p_permanent:null,p_provider_ref:'sbx_n1'}]);
});
test('worker maps sender failures: transient retry, permanent, exception, junk codes',async()=>{
 const cases=[[{ok:false,error:'smtp_down'},'smtp_down',false],[{ok:false,error:'invalid_address',permanent:true},'invalid_address',true],[{ok:false,error:'Bad Free Text!'},'sender_error',false],[undefined,'sender_error',false],['boom','sender_exception',false]];
 for(const [res,code,perm] of cases){
  const rpc=mkrpc([row()],()=>({data:'retry',error:null}));
  const sender=res==='boom'?async()=>{throw Error('SMTP password hunter2 rejected for a@example.invalid');}:async()=>res;
  await createWorker({rpc,senders:{email:sender}})();
  const a=rpc.calls[1][1];assert.equal(a.p_ok,false);assert.equal(a.p_error,code);assert.equal(a.p_permanent,perm);
  assert.ok(!JSON.stringify(rpc.calls).includes('hunter2'));
 }
});
test('worker: unknown event or missing sender is a permanent failure and never sends',async()=>{
 const s=createSandboxSender();
 let rpc=mkrpc([row({event:'mystery'})],()=>({data:'failed',error:null}));
 await createWorker({rpc,senders:{email:s}})();
 assert.equal(rpc.calls[1][1].p_error,'unknown_event');assert.equal(rpc.calls[1][1].p_permanent,true);
 rpc=mkrpc([row({channel:'whatsapp'})],()=>({data:'failed',error:null}));
 await createWorker({rpc,senders:{email:s}})();
 assert.equal(rpc.calls[1][1].p_error,'no_sender');assert.equal(s.sent.length,0);
 rpc=mkrpc([row({channel:'__proto__'})],()=>({data:'failed',error:null}));
 await createWorker({rpc,senders:{email:s}})();assert.equal(rpc.calls[1][1].p_error,'no_sender');
});
test('worker: a failed completion report is not counted as done, stale is counted, claim failure throws',async()=>{
 const s=createSandboxSender();
 let st=await createWorker({rpc:mkrpc([row()],()=>({data:null,error:{message:'x'}})),senders:{email:s}})();
 assert.equal(st.unreported,1);assert.equal(st.sent,0);
 st=await createWorker({rpc:mkrpc([row()],()=>({data:'stale',error:null})),senders:{email:s}})();assert.equal(st.stale,1);
 st=await createWorker({rpc:async(fn)=>{if(fn==='notification_claim')return {data:[row()],error:null};throw Error('net');},senders:{email:s}})();assert.equal(st.unreported,1);
 await assert.rejects(()=>createWorker({rpc:async()=>({data:null,error:{message:'x'}}),senders:{email:s}})(),/claim_failed/);
});
test('worker: redelivery of the same notification does not send twice (provider idempotency)',async()=>{
 const s=createSandboxSender();const w=createWorker({rpc:mkrpc([row()]),senders:{email:s}});
 await w();await w();assert.equal(s.sent.length,1);
});
test('worker logs counts only',async()=>{
 const logs=[];const s=createSandboxSender();
 await createWorker({rpc:mkrpc([row()]),senders:{email:s},log:e=>logs.push(JSON.stringify(e))})();
 assert.ok(logs.every(l=>!l.includes('example.invalid')&&!l.includes('Asha')));
 assert.deepEqual(Object.keys(JSON.parse(logs[0])).sort(),['claimed','failed','retry','sent','stale','unreported']);
});
test('templates strip control characters from customer names',()=>{
 const m=render({event:'accepted',audience:'customer',channel:'email',customerName:'A\u0000\u0007\u001bB',reference:1,pickup:'2099-01-01',returnAt:'2099-01-02'});
 assert.ok(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(m.text));assert.match(m.text,/A\s+B|A B/);
});
test('worker: channel names that collide with object prototype members have no sender',async()=>{
 const s=createSandboxSender();
 for(const channel of ['constructor','toString','hasOwnProperty']){
  const rpc=mkrpc([row({channel})],()=>({data:'failed',error:null}));
  await createWorker({rpc,senders:{email:s}})();
  assert.equal(rpc.calls[1][1].p_error,'no_sender',channel);
 }
 assert.equal(s.sent.length,0);
});
test('worker: sender exceptions never reach the logs',async()=>{
 const logs=[];
 const sender=async()=>{throw Error('auth failed for a@example.invalid password=hunter2');};
 await createWorker({rpc:mkrpc([row()],()=>({data:'retry',error:null})),senders:{email:sender},log:e=>logs.push(JSON.stringify(e))})();
 assert.ok(logs.length>0);assert.ok(logs.every(l=>!l.includes('hunter2')&&!l.includes('example.invalid')));
 assert.ok(logs.every(l=>Object.keys(JSON.parse(l)).every(k=>['claimed','sent','retry','failed','stale','unreported'].includes(k))));
});
test('worker: empty or malformed completion results are unreported, not counted as done',async()=>{
 const s=createSandboxSender();
 for(const bad of [{data:null,error:null},{data:{x:1},error:null},{data:undefined,error:undefined}]){
  const st=await createWorker({rpc:mkrpc([row()],()=>bad),senders:{email:s}})();
  assert.equal(st.unreported,1);assert.equal(st.sent+st.retry+st.failed+st.stale,0);
 }
});
test('enquiry templates: customer and staff text for every kind, no promises, no personal data beyond the name',()=>{
 for(const kind of ['car_rental','safari','movers','cross_border','service','contact']){
  const c=render({event:'enquiry_received',audience:'customer',channel:'email',customerName:'Asha',enquiryReference:'ENQ-2026-000042',enquiryKind:kind});
  assert.match(c.subject,/ENQ-2026-000042/);assert.match(c.text,/not a booking confirmation/);assert.match(c.text,/no payment is due/);
  assert.ok(!/within|hours|days|price|KES/i.test(c.text),'no response-time or price promises');
  const s=render({event:'enquiry_received',audience:'staff',channel:'email',customerName:'Asha',enquiryReference:'ENQ-2026-000042',enquiryKind:kind});
  assert.match(s.subject,/ENQ-2026-000042/);assert.match(s.text,/Enquiries/);
 }
 const w=render({event:'enquiry_received',audience:'customer',channel:'whatsapp',customerName:'Asha',enquiryReference:'ENQ-2026-000042',enquiryKind:'safari'});
 assert.ok(!w.subject);assert.match(w.text,/safari enquiry/);
});
test('enquiry templates: only a server-shaped reference is ever printed; unknown kinds are generic',()=>{
 for(const bad of ['ENQ-2026-42','enq-2026-000042','ENQ-2026-000042\r\nBcc: x@evil.invalid','<script>',null,undefined,42,'ENQ-2026-000042 '])
  assert.equal(render({event:'enquiry_received',audience:'customer',channel:'email',customerName:'A',enquiryReference:bad,enquiryKind:'safari'}),null,String(bad));
 const m=render({event:'enquiry_received',audience:'customer',channel:'email',customerName:'A',enquiryReference:'ENQ-2026-000001',enquiryKind:'__proto__'});
 assert.match(m.text,/your enquiry,/);
 const n=render({event:'enquiry_received',audience:'staff',channel:'email',customerName:'Evil\r\nBcc: x@evil.invalid\u2028Cc: y',enquiryReference:'ENQ-2026-000001',enquiryKind:'safari'});
 assert.ok(!/[\r\u2028]/.test(n.subject)&&!/[\r\u2028]/.test(n.text));assert.ok(!n.subject.includes('Evil'));
});
test('worker: an enquiry row is rendered from its enquiry fields and sent once',async()=>{
 const s=createSandboxSender();
 const r=row({event:'enquiry_received',enquiry_reference:'ENQ-2026-000007',enquiry_kind:'movers',reference:null,pickup:null,return_at:null});
 const rpc=mkrpc([r],()=>({data:'sent',error:null}));
 const st=await createWorker({rpc,senders:{email:s}})();
 assert.equal(st.sent,1);assert.match(s.sent[0].subject,/ENQ-2026-000007/);assert.match(s.sent[0].text,/moving enquiry/);
});
test('worker: an enquiry row with a malformed reference is a permanent failure and never sends',async()=>{
 const s=createSandboxSender();
 const rpc=mkrpc([row({event:'enquiry_received',enquiry_reference:'bad',enquiry_kind:'safari'})],()=>({data:'failed',error:null}));
 await createWorker({rpc,senders:{email:s}})();
 assert.equal(rpc.calls[1][1].p_error,'unknown_event');assert.equal(rpc.calls[1][1].p_permanent,true);assert.equal(s.sent.length,0);
});
