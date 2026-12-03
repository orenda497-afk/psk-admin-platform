// Resend email sender for the notification worker. Transport-independent (fetch is injected) so it is unit tested without network.
// The API key is passed in by the caller from a platform secret; it is never logged, returned or placed in an error code.
// The notification id is sent as the Idempotency-Key, so a retried delivery cannot produce a second email.
// Outcome codes returned to the worker are fixed words only: never provider response text, addresses or message content.
const EMAIL=/^[^\s@<>",;]{1,64}@[^\s@<>",;]{1,255}$/;
export function createResendSender({apiKey,from,replyTo=null,fetchImpl=fetch,timeoutMs=10000}){
 if(typeof apiKey!=='string'||apiKey.length<10)throw Error('apiKey required');
 if(typeof from!=='string'||!/^[^<>\r\n]{1,80} <[^\s@<>]+@[^\s@<>]+>$|^[^\s@<>\r\n]+@[^\s@<>\r\n]+$/.test(from))throw Error('from must be an address or "Name <address>"');
 return async function send({to,idempotencyKey,subject,text}){
  if(typeof to!=='string'||!EMAIL.test(to))return {ok:false,error:'bad_recipient',permanent:true};
  if(typeof subject!=='string'||typeof text!=='string'||!subject||!text||/[\r\n]/.test(subject))return {ok:false,error:'bad_message',permanent:true};
  let res;
  try{
   res=await fetchImpl('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(timeoutMs),
    headers:{'Authorization':`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':String(idempotencyKey||'').slice(0,256)},
    body:JSON.stringify({from,to:[to],subject,text,...(replyTo?{reply_to:replyTo}:{})})});
  }catch{return {ok:false,error:'network',permanent:false};}
  if(res.status>=200&&res.status<300){
   let id=null;try{const j=await res.json();if(typeof j?.id==='string')id=j.id;}catch{}
   return {ok:true,providerRef:id};
  }
  // 400/422: this message can never succeed. 401/403 (bad key, unverified domain), 429 and 5xx are fixable or temporary: keep retrying.
  if(res.status===400||res.status===422)return {ok:false,error:'rejected',permanent:true};
  if(res.status===401||res.status===403)return {ok:false,error:'provider_auth',permanent:false};
  if(res.status===429)return {ok:false,error:'rate_limited',permanent:false};
  return {ok:false,error:'provider_error',permanent:false};
 };
}
