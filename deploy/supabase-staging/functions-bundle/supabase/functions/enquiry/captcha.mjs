// Server-side bot-challenge verification. Provider-neutral: Cloudflare Turnstile and hCaptcha share the same siteverify shape.
// Fails CLOSED: any network error, timeout, non-200, malformed answer or missing secret means "not verified".
// The choice of provider is a PSK/NEXORA8 decision; nothing here is tied to one.
const ENDPOINTS={turnstile:'https://challenges.cloudflare.com/turnstile/v0/siteverify',hcaptcha:'https://api.hcaptcha.com/siteverify'};
export function createCaptchaVerifier({provider,secret,fetchImpl=globalThis.fetch,timeoutMs=3000}){
 if(!Object.hasOwn(ENDPOINTS,provider))throw Error('unknown captcha provider');
 if(typeof secret!=='string'||secret.length<8)throw Error('captcha secret required');
 return async function verify(token,remoteIp){
  if(typeof token!=='string'||token.length<10||token.length>4096)return false;
  const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),timeoutMs);
  try{
   const body=new URLSearchParams({secret,response:token});
   if(typeof remoteIp==='string'&&remoteIp)body.set('remoteip',remoteIp);
   const res=await fetchImpl(ENDPOINTS[provider],{method:'POST',body,signal:ctl.signal});
   if(!res||res.status!==200)return false;
   const data=await res.json();
   return data?.success===true;
  }catch{return false;}
  finally{clearTimeout(timer);}
 };
}
