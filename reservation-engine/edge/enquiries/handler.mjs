// Public enquiry intake. Transport-independent so it can be tested without Deno or Supabase.
// Security rules: exact-origin allow list; bounded body; unknown fields rejected; honeypot, minimum fill time and a server-verified
// bot challenge (fail closed); the caller's IP is never stored or logged (only a keyed hash reaches the database); every failure
// response is generic; nothing the customer typed is ever logged or echoed; the database re-validates everything.
import {createHmac} from 'node:crypto';
const MAX_BODY=16384;
const KINDS=new Set(['car_rental','safari','movers','cross_border','service','contact']);
const TOP=new Set(['key','kind','name','email','phone','message','payload','consent','whatsapp','consentVersion','hp','startedAt','captchaToken']);
const KEY=/^[A-Za-z0-9_-]{16,64}$/;
const MIN_FILL_MS=1500, MAX_FILL_MS=24*3600*1000;
export function createHandler({rpc,captcha=null,allowNoCaptcha=false,allowedOrigins=[],ipHashKey,now=()=>Date.now(),log=()=>{}}){
 if(typeof rpc!=='function')throw Error('rpc required');
 if(typeof ipHashKey!=='string'||ipHashKey.length<32)throw Error('ipHashKey (32+ chars) required');
 const origins=new Set(allowedOrigins.filter(o=>typeof o==='string'&&o.length>0&&o!=='*'));
 const hashIp=ip=>createHmac('sha256',ipHashKey).update(String(ip||'unknown')).digest('hex');
 return async function handle({method,pathname,origin,ip,bodyText}){
  const base={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  const okOrigin=origin&&origins.has(origin);
  const cors=okOrigin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type','Access-Control-Max-Age':'600'}:{'Vary':'Origin'};
  const headers={...base,...cors};
  const out=(status,body,extra={},kind)=>{log({status,...(kind?{kind}:{})});return {status,headers:{...headers,...extra},body:body===undefined?'':JSON.stringify(body)};};
  const route=typeof pathname==='string'?pathname.replace(/\/+$/,'').split('/').pop():'';
  if(route!=='enquiry')return out(404,{error:'not_found'});
  if(method==='OPTIONS')return okOrigin?out(204):out(403,{error:'forbidden'});
  if(method!=='POST')return out(405,{error:'method_not_allowed'});
  if(!okOrigin)return out(403,{error:'forbidden'});
  if(typeof bodyText!=='string'||bodyText.length===0||bodyText.length>MAX_BODY)return out(400,{error:'bad_request'});
  let b;
  try{b=JSON.parse(bodyText);}catch{return out(400,{error:'bad_request'});}
  if(b===null||typeof b!=='object'||Array.isArray(b))return out(400,{error:'bad_request'});
  for(const k of Object.keys(b))if(!TOP.has(k))return out(400,{error:'bad_request'});
  const str=(v,max)=>typeof v==='string'&&v.length<=max;
  if(!str(b.key,64)||!KEY.test(b.key)||!KINDS.has(b.kind)||!str(b.name,120)||b.name.trim().length===0||!str(b.consentVersion,40)||b.consentVersion.length===0||typeof b.consent!=='boolean')return out(400,{error:'bad_request'});
  for(const [k,max] of [['email',254],['phone',30],['message',4000]])if(b[k]!==undefined&&b[k]!==null&&!str(b[k],max))return out(400,{error:'bad_request'});
  if(b.whatsapp!==undefined&&typeof b.whatsapp!=='boolean')return out(400,{error:'bad_request'});
  const payload=b.payload===undefined?{}:b.payload;
  if(payload===null||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).length>40)return out(400,{error:'bad_request'});
  for(const v of Object.values(payload)){
   const ok=typeof v==='string'?v.length<=1000:Array.isArray(v)&&v.length<=12&&v.every(x=>typeof x==='string'&&x.length<=80);
   if(!ok)return out(400,{error:'bad_request'});
  }
  // Bot defences. Humans who trip these get a generic, retryable error that never reveals which check failed.
  if(b.hp!==undefined&&b.hp!==''&&b.hp!==null)return out(400,{error:'try_again'});
  const t=now()-Number(b.startedAt);
  if(!Number.isFinite(t)||t<MIN_FILL_MS||t>MAX_FILL_MS)return out(400,{error:'try_again'});
  if(captcha){
   let ok=false;
   try{ok=(await captcha(b.captchaToken,ip))===true;}catch{ok=false;}
   if(!ok)return out(400,{error:'try_again'});
  }else if(!allowNoCaptcha)return out(503,{error:'unavailable'});
  let res;
  try{
   res=await rpc('enquiry_submit',{p_key:b.key,p_kind:b.kind,p_name:b.name,p_email:b.email??null,p_phone:b.phone??null,p_message:b.message??null,p_payload:payload,
    p_contact_consent:b.consent,p_whatsapp_consent:b.whatsapp===true,p_consent_version:b.consentVersion,p_ip_hash:hashIp(ip),p_origin:origin});
  }catch{return out(503,{error:'unavailable'});}
  if(res?.error||res?.data===null||typeof res?.data!=='object')return out(503,{error:'unavailable'});
  const d=res.data;
  if(d.ok===true&&typeof d.reference==='string'&&/^ENQ-[0-9]{4}-[0-9]{6}$/.test(d.reference))return out(200,{ok:true,reference:d.reference,duplicate:d.duplicate===true},{},b.kind);
  if(d.error==='rate_limited')return out(429,{error:'rate_limited'},{'Retry-After':'3600'});
  if(d.error==='consent_required')return out(422,{error:'consent_required'});
  if(d.error==='invalid')return out(422,{error:'invalid'});
  return out(503,{error:'unavailable'});
 };
}
