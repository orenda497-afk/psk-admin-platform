// Notification worker. Transport-independent and unit tested. Delivery is at-least-once; the provider idempotency key is the notification id.
// Never logs addresses, names or message text: only ids' counts and outcome codes.
import {render} from './templates.mjs';
const CODE=/^[a-z_]{1,40}$/;
export function createWorker({rpc,senders,log=()=>{},batch=10,leaseSeconds=120,recipientPolicy=null}){
 if(typeof rpc!=='function'||!senders)throw Error('rpc and senders required');
 return async function runOnce(){
  const claimed=await rpc('notification_claim',{p_limit:batch,p_lease_seconds:leaseSeconds});
  if(claimed?.error)throw Error('claim_failed');
  const stats={claimed:0,sent:0,retry:0,failed:0,stale:0,unreported:0};
  for(const n of claimed.data||[]){
   stats.claimed++;
   let ok=false,permanent=false,error='sender_exception',ref=null;
   const msg=render({event:n.event,audience:n.audience,channel:n.channel,customerName:n.customer_name,reference:n.reference,pickup:n.pickup,returnAt:n.return_at,enquiryReference:n.enquiry_reference,enquiryKind:n.enquiry_kind});
   const sender=Object.hasOwn(senders,n.channel)?senders[n.channel]:undefined;
   if(!msg){error='unknown_event';permanent=true;}
   else if(typeof sender!=='function'){error='no_sender';permanent=true;}
   else if(recipientPolicy&&!recipientPolicy.allows(n.recipient)){error='recipient_blocked';permanent=true;} // never contacted; the message is not sent
   else{
    try{
     const r=await sender({to:n.recipient,idempotencyKey:n.id,...msg});
     if(r&&r.ok===true){ok=true;ref=typeof r.providerRef==='string'?r.providerRef.slice(0,200):null;}
     else{error=CODE.test(r?.error||'')?r.error:'sender_error';permanent=r?.permanent===true;}
    }catch{error='sender_exception';}
   }
   let res;
   try{res=await rpc('notification_complete',{p_id:n.id,p_attempt:n.attempt,p_ok:ok,p_error:ok?null:error,p_permanent:ok?null:permanent,p_provider_ref:ref});}
   catch{res={error:{message:'rpc'}};}
   if(res?.error||typeof res?.data!=='string'){stats.unreported++;continue;} // lease expiry will retry it
   if(Object.hasOwn(stats,res.data))stats[res.data]++;
  }
  log(stats);
  return stats;
 };
}
// Deterministic sandbox sender for tests and staging. Records nothing outside memory.
export function createSandboxSender({fail=()=>null}={}){
 const sent=[];const seen=new Set();
 const send=async({to,idempotencyKey,subject,text})=>{
  const f=fail({to,idempotencyKey});
  if(f)return f;
  if(!seen.has(idempotencyKey)){seen.add(idempotencyKey);sent.push({to,subject,text,idempotencyKey});}
  return {ok:true,providerRef:`sbx_${idempotencyKey}`};
 };
 send.sent=sent;
 return send;
}
