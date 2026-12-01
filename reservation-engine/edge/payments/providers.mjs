// Provider adapters verify that a webhook really came from the provider, then normalise it.
// Only a verified event may reach the database. A browser redirect or customer screenshot is never evidence of payment.
import {createHmac,timingSafeEqual} from 'node:crypto';
export const SIGNATURE_TOLERANCE_SECONDS=300;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS={'payment.succeeded':'succeeded','payment.failed':'failed','payment.expired':'expired','payment.refunded':'refunded','payment.disputed':'disputed'};
const hmac=(secret,t,rawBody)=>createHmac('sha256',secret).update(`${t}.${rawBody}`).digest('hex');
export function signSandbox(secret,rawBody,t){return `t=${t},v1=${hmac(secret,t,rawBody)}`;}
function safeEqualHex(a,b){
 if(!/^[0-9a-f]{64}$/.test(a)||!/^[0-9a-f]{64}$/.test(b))return false;
 return timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
}
// Sandbox provider: HMAC-SHA256 over "<timestamp>.<raw body>". Several v1 values are accepted so secrets can be rotated.
export const sandbox={
 name:'sandbox',
 verify({headers,rawBody,secret,nowSeconds}){
  const h=headers['x-sandbox-signature'];
  if(typeof h!=='string'||h.length>600)return {ok:false};
  const parts=h.split(',').map(p=>p.trim());
  const t=parts.find(p=>p.startsWith('t='))?.slice(2);
  const sigs=parts.filter(p=>p.startsWith('v1=')).map(p=>p.slice(3));
  if(!t||!/^\d{1,12}$/.test(t)||sigs.length===0||sigs.length>3)return {ok:false};
  if(Math.abs(nowSeconds-Number(t))>SIGNATURE_TOLERANCE_SECONDS)return {ok:false};
  const expected=hmac(secret,t,rawBody);
  return {ok:sigs.some(s=>safeEqualHex(s,expected))};
 },
 parse(rawBody){
  let b;try{b=JSON.parse(rawBody);}catch{return {ok:false};}
  if(b===null||typeof b!=='object'||Array.isArray(b))return {ok:false};
  const status=Object.hasOwn(STATUS,b.type)?STATUS[b.type]:undefined;
  const okStr=(v,max)=>typeof v==='string'&&v.length>=1&&v.length<=max;
  if(!status||!okStr(b.id,200)||!UUID.test(b.order_id??'')||!okStr(b.reference,200))return {ok:false};
  if(!Number.isSafeInteger(b.amount_minor)||b.amount_minor<=0||typeof b.currency!=='string'||!/^[A-Z]{3}$/.test(b.currency))return {ok:false};
  const at=Date.parse(b.occurred_at);
  if(!Number.isFinite(at))return {ok:false};
  return {ok:true,event:{eventId:b.id,orderId:b.order_id.toLowerCase(),providerRef:b.reference,amountMinor:b.amount_minor,currency:b.currency,status,occurredAt:new Date(at).toISOString()}};
 },
 // A real adapter MUST also re-query the provider's API (or use its verified notification) before this returns true.
 // The sandbox has no remote system, so it trusts the signed event unless a confirm function is injected.
 confirm:undefined
};
