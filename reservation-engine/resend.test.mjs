import test from 'node:test';
import assert from 'node:assert/strict';
import {createResendSender} from './edge/notifications/resend.mjs';
const KEY='re_test_0123456789abcdef';
const mk=(fn,o={})=>createResendSender({apiKey:KEY,from:'PSK Safaris <enquiries@example.invalid>',fetchImpl:fn,...o});
const ok=(body={id:'em_1'})=>async()=>new Response(JSON.stringify(body),{status:200});
const msg={to:'c@example.invalid',idempotencyKey:'11111111-2222-3333-4444-555555555555',subject:'Hello',text:'Body'};
test('sends the exact request and returns the provider id',async()=>{
 let seen;const s=mk(async(url,init)=>{seen={url,init};return new Response('{"id":"em_9"}',{status:200});});
 const r=await s(msg);assert.deepEqual(r,{ok:true,providerRef:'em_9'});
 assert.equal(seen.url,'https://api.resend.com/emails');assert.equal(seen.init.method,'POST');
 assert.equal(seen.init.headers['Idempotency-Key'],msg.idempotencyKey);assert.equal(seen.init.headers.Authorization,`Bearer ${KEY}`);
 assert.deepEqual(JSON.parse(seen.init.body),{from:'PSK Safaris <enquiries@example.invalid>',to:['c@example.invalid'],subject:'Hello',text:'Body'});
});
test('reply-to is only sent when configured',async()=>{
 let b;await mk(async(u,i)=>{b=JSON.parse(i.body);return new Response('{}',{status:200});},{replyTo:'info@example.invalid'})(msg);assert.equal(b.reply_to,'info@example.invalid');
});
test('refuses bad recipients and header-injection attempts without calling the provider',async()=>{
 let calls=0;const s=mk(async()=>{calls++;return new Response('{}',{status:200});});
 for(const to of ['','not-an-address','a@b.c,d@e.f','"x"@b.c','<a>@b.c','a@b.c, d@e.f','a@b.c\r\nBcc: x@y.z','<a@b.c>',null])assert.deepEqual(await s({...msg,to}),{ok:false,error:'bad_recipient',permanent:true});
 assert.deepEqual(await s({...msg,subject:'Hi\r\nBcc: x@y.z'}),{ok:false,error:'bad_message',permanent:true});
 assert.deepEqual(await s({...msg,text:''}),{ok:false,error:'bad_message',permanent:true});
 assert.equal(calls,0);
});
test('classifies failures: permanent only when the message itself can never succeed',async()=>{
 const code=st=>mk(async()=>new Response('{"message":"secret detail me@x.y"}',{status:st}))(msg);
 assert.deepEqual(await code(422),{ok:false,error:'rejected',permanent:true});
 assert.deepEqual(await code(400),{ok:false,error:'rejected',permanent:true});
 assert.deepEqual(await code(401),{ok:false,error:'provider_auth',permanent:false});
 assert.deepEqual(await code(403),{ok:false,error:'provider_auth',permanent:false});
 assert.deepEqual(await code(429),{ok:false,error:'rate_limited',permanent:false});
 assert.deepEqual(await code(500),{ok:false,error:'provider_error',permanent:false});
 assert.deepEqual(await mk(async()=>{throw new Error('boom me@x.y');})(msg),{ok:false,error:'network',permanent:false});
});
test('the key and provider text never appear in any result',async()=>{
 const rs=[await mk(async()=>new Response(`bad ${KEY}`,{status:401}))(msg),await mk(ok())(msg),await mk(async()=>{throw new Error(KEY);})(msg)];
 assert.ok(!JSON.stringify(rs).includes(KEY));
});
test('constructor rejects a missing key or a malformed from address',()=>{
 assert.throws(()=>createResendSender({apiKey:'',from:'a@b.c'}));assert.throws(()=>createResendSender({apiKey:KEY,from:'x\r\nBcc: a@b.c'}));assert.throws(()=>createResendSender({apiKey:KEY,from:''}));
});
