import test from 'node:test';import assert from 'node:assert/strict';
import {checkEnvironment,createEnvironmentGate,LIVE_DASHBOARD_REF} from './edge/shared/environment.mjs';
import {createRecipientPolicy} from './edge/notifications/recipients.mjs';
import {createWorker,createSandboxSender} from './edge/notifications/worker.mjs';
const REF='abcdefghijklmnopqrst';const url=`https://${REF}.supabase.co`;
const ok={environment:'staging',projectRef:REF,supabaseUrl:url,marker:{name:'staging',project_ref:REF}};
test('environment: consistent staging passes',()=>assert.equal(checkEnvironment(ok).ok,true));
for(const [name,patch,code] of [
 ['unset environment',{environment:undefined},'environment_unset'],['bad environment word',{environment:'prod'},'environment_unset'],
 ['no project ref',{projectRef:''},'project_ref_invalid'],['ref wrong shape',{projectRef:'ABC'},'project_ref_invalid'],
 ['url is another project',{supabaseUrl:'https://zzzzzzzzzzzzzzzzzzzz.supabase.co'},'url_mismatch'],['http url',{supabaseUrl:`http://${REF}.supabase.co`},'url_mismatch'],
 ['missing url',{supabaseUrl:undefined},'url_mismatch'],['lookalike host',{supabaseUrl:`https://${REF}.supabase.co.evil.example`},'url_mismatch'],
 ['no marker',{marker:null},'marker_mismatch'],['marker says production',{marker:{name:'production',project_ref:REF}},'marker_mismatch'],['marker other ref',{marker:{name:'staging',project_ref:'zzzzzzzzzzzzzzzzzzzz'}},'marker_mismatch'],
 ['staging pointing at the live project',{projectRef:LIVE_DASHBOARD_REF,supabaseUrl:`https://${LIVE_DASHBOARD_REF}.supabase.co`,marker:{name:'staging',project_ref:LIVE_DASHBOARD_REF}},'staging_is_live'],
 ['production on a non-live project',{environment:'production',marker:{name:'production',project_ref:REF}},'production_not_live']]){
 test('environment refuses: '+name,()=>{const r=checkEnvironment({...ok,...patch});assert.equal(r.ok,false);assert.equal(r.code,code);assert.ok(!JSON.stringify(r).includes(REF));});
}
test('environment: production on the live project with a production marker passes',()=>assert.equal(checkEnvironment({environment:'production',projectRef:LIVE_DASHBOARD_REF,supabaseUrl:`https://${LIVE_DASHBOARD_REF}.supabase.co`,marker:{name:'production',project_ref:LIVE_DASHBOARD_REF}}).ok,true));
test('gate: marker read failure fails closed, recovers after the short failure window, caches success',async()=>{
 let t=0,calls=0,fail=true;
 const gate=createEnvironmentGate({environment:'staging',projectRef:REF,supabaseUrl:url,now:()=>t,fetchMarker:async()=>{calls++;if(fail)throw Error('db down');return {name:'staging',project_ref:REF};}});
 assert.equal((await gate()).ok,false);assert.equal((await gate()).ok,false);assert.equal(calls,1);
 fail=false;t+=11000;assert.equal((await gate()).ok,true);assert.equal(calls,2);
 t+=200000;assert.equal((await gate()).ok,true);assert.equal(calls,2);
 t+=200000;assert.equal((await gate()).ok,true);assert.equal(calls,3);
});
test('recipient policy: staging with no list blocks everything',()=>{const p=createRecipientPolicy({environment:'staging',allowList:''});assert.equal(p.allows('info@psksafaris.com'),false);assert.equal(p.allows('tester@example.com'),false);});
test('recipient policy: staging allows only listed addresses and @domains, case-insensitive',()=>{
 const p=createRecipientPolicy({environment:'staging',allowList:'Tester@Example.com, @mailinator.test'});
 assert.equal(p.allows('tester@example.com'),true);assert.equal(p.allows('anyone@mailinator.test'),true);
 assert.equal(p.allows('info@psksafaris.com'),false);assert.equal(p.allows('x@evil-mailinator.test'),false);assert.equal(p.allows('a@mailinator.test.evil.com'),false);
 assert.equal(p.allows('tester@example.com, info@psksafaris.com'),false);assert.equal(p.allows(null),false);assert.equal(p.allows('not-an-address'),false);
});
test('recipient policy: unknown environment is treated as staging; garbage entries never widen access',()=>{
 assert.equal(createRecipientPolicy({environment:undefined,allowList:''}).allows('a@b.co'),false);
 const p=createRecipientPolicy({environment:'staging',allowList:'*, @, .com, x'});assert.equal(p.allows('a@b.co'),false);
});
test('recipient policy: production without a list is unrestricted; with a list it is restricted',()=>{
 assert.equal(createRecipientPolicy({environment:'production',allowList:''}).allows('customer@example.org'),true);
 assert.equal(createRecipientPolicy({environment:'production',allowList:'a@b.co'}).allows('customer@example.org'),false);
});
test('worker: blocked recipients are never sent to and are failed permanently with a fixed code; allowed ones are sent',async()=>{
 const done=[];const sender=createSandboxSender();
 const rows=[{id:'11111111-1111-1111-1111-111111111111',event:'enquiry_received',audience:'staff',channel:'email',attempt:1,recipient:'info@psksafaris.com',enquiry_reference:'ENQ-2026-000001',enquiry_kind:'contact'},
  {id:'22222222-2222-2222-2222-222222222222',event:'enquiry_received',audience:'customer',channel:'email',attempt:1,recipient:'tester@example.com',customer_name:'T',enquiry_reference:'ENQ-2026-000002',enquiry_kind:'contact'}];
 const rpc=async(fn,a)=>fn==='notification_claim'?{data:rows}:(done.push(a),{data:'sent'});
 const run=createWorker({rpc,senders:{email:sender},recipientPolicy:createRecipientPolicy({environment:'staging',allowList:'tester@example.com'})});
 await run();
 assert.deepEqual(sender.sent.map(m=>m.to),['tester@example.com']);
 const blocked=done.find(d=>d.p_id.startsWith('1111'));assert.equal(blocked.p_ok,false);assert.equal(blocked.p_error,'recipient_blocked');assert.equal(blocked.p_permanent,true);
});
