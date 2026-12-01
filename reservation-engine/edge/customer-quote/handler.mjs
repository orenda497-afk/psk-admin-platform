// Trusted customer quotation endpoint logic. Transport-independent so it can be tested without Deno or Supabase.
// Security rules: the token is the only credential; every customer-facing failure looks identical (404);
// nothing sensitive is logged or echoed; CORS fails closed unless an exact origin is configured.
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const MAX_BODY=1024;
const ROUTES={view:'customer_quote_view',accept:'customer_accept_quote'};
export const UNIFORM_ERROR='Invalid or expired link';
export function createHandler({rpc,allowedOrigin='',log=()=>{}}){
 if(typeof rpc!=='function')throw Error('rpc required');
 return async function handle({method,pathname,origin,bodyText}){
  const base={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  const cors=allowedOrigin&&origin===allowedOrigin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type','Access-Control-Max-Age':'600'}:{'Vary':'Origin'};
  const headers={...base,...cors};
  const out=(status,body)=>{log({status});return {status,headers,body:body===undefined?'':JSON.stringify(body)};};
  if(method==='OPTIONS')return out(204);
  if(method!=='POST')return out(405,{error:'Method not allowed'});
  if(origin&&origin!==allowedOrigin)return out(403,{error:'Forbidden origin'});
  const route=typeof pathname==='string'?pathname.replace(/\/+$/,'').split('/').pop():'';
  const fn=Object.hasOwn(ROUTES,route)?ROUTES[route]:undefined;
  if(!fn)return out(404,{error:'Not found'});
  if(typeof bodyText!=='string'||bodyText.length===0||bodyText.length>MAX_BODY)return out(400,{error:'Bad request'});
  let parsed;
  try{parsed=JSON.parse(bodyText);}catch{return out(400,{error:'Bad request'});}
  if(parsed===null||typeof parsed!=='object'||Array.isArray(parsed)||Object.keys(parsed).length!==1||typeof parsed.token!=='string')return out(400,{error:'Bad request'});
  if(!TOKEN.test(parsed.token))return out(404,{error:UNIFORM_ERROR});
  let res;
  try{res=await rpc(fn,{p_token:parsed.token});}catch{return out(503,{error:'Service unavailable'});}
  if(res?.error){return res.error.message===UNIFORM_ERROR?out(404,{error:UNIFORM_ERROR}):out(503,{error:'Service unavailable'});}
  if(res?.data===null||res?.data===undefined)return out(503,{error:'Service unavailable'});
  return out(200,res.data);
 };
}
