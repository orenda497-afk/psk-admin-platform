// Trusted payment webhook logic. Transport-independent and unit tested; the Deno wrapper is not deployed.
// Order: size check -> verify signature (before parsing) -> strict validation -> optional provider confirmation -> idempotent database record.
const MAX_BODY=8192;
export function createWebhookHandler({providers,secrets,rpc,now=()=>Date.now(),log=()=>{}}){
 if(typeof rpc!=='function'||!providers||!secrets)throw Error('providers, secrets and rpc required');
 return async function handle({method,pathname,headers,rawBody}){
  const respond=(status,body,extra={})=>{log({status,...extra});return {status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},body:JSON.stringify(body)};};
  if(method!=='POST')return respond(405,{error:'Method not allowed'});
  const name=typeof pathname==='string'?pathname.replace(/\/+$/,'').split('/').pop():'';
  const adapter=Object.hasOwn(providers,name)?providers[name]:undefined;
  if(!adapter)return respond(404,{error:'Not found'});
  if(typeof rawBody!=='string'||rawBody.length===0)return respond(400,{error:'Bad request'},{provider:name});
  if(rawBody.length>MAX_BODY)return respond(413,{error:'Payload too large'},{provider:name});
  const secret=Object.hasOwn(secrets,name)?secrets[name]:undefined;
  if(typeof secret!=='string'||secret.length<16)return respond(503,{error:'Service unavailable'},{provider:name,reason:'not_configured'});
  const lower={};for(const k of Object.keys(headers||{}))lower[k.toLowerCase()]=headers[k];
  if(!adapter.verify({headers:lower,rawBody,secret,nowSeconds:Math.floor(now()/1000)}).ok)return respond(401,{error:'Invalid signature'},{provider:name});
  const parsed=adapter.parse(rawBody);
  if(!parsed.ok)return respond(400,{error:'Bad request'},{provider:name});
  const e=parsed.event;
  if(typeof adapter.confirm==='function'){
   let confirmed;try{confirmed=await adapter.confirm(e);}catch{return respond(503,{error:'Service unavailable'},{provider:name,reason:'confirm_failed'});}
   if(confirmed!==true)return respond(400,{error:'Event not confirmed'},{provider:name,reason:'not_confirmed'});
  }
  let res;
  try{res=await rpc('payment_record_event',{p_provider:name,p_event_id:e.eventId,p_order:e.orderId,p_ref:e.providerRef,p_amount:e.amountMinor,p_currency:e.currency,p_status:e.status,p_occurred:e.occurredAt});}
  catch{return respond(503,{error:'Service unavailable'},{provider:name,reason:'rpc_failed'});}
  if(res?.error){
   // Permanent problems return 2xx/4xx so the provider stops retrying; transient ones return 503 so it retries.
   if(res.error.message==='Unknown order')return respond(200,{received:true,outcome:'unknown_order'},{provider:name,outcome:'unknown_order'});
   if(res.error.message==='Invalid event')return respond(400,{error:'Bad request'},{provider:name});
   return respond(503,{error:'Service unavailable'},{provider:name,reason:'rpc_error'});
  }
  if(typeof res?.data!=='string')return respond(503,{error:'Service unavailable'},{provider:name,reason:'bad_rpc_result'});
  return respond(200,{received:true,outcome:res.data},{provider:name,outcome:res.data});
 };
}
