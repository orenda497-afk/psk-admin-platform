import {supabase} from '../lib/supabase'
const FN=import.meta.env.VITE_STUDIO_FUNCTION_URL as string|undefined
export type CallResult={ok:boolean;error?:string;cleanup?:string}
export async function canDo(a:string){const {data,error}=await supabase.rpc('digital_can',{p_action:a});return !error&&data===true}
// Publish / unpublish / delete go through the Studio edge function with the signed-in user's token; the function re-checks the role.
export async function call(body:Record<string,unknown>):Promise<CallResult>{
 if(!FN)return {ok:false,error:'failed'}
 const {data:{session}}=await supabase.auth.getSession(); if(!session)return {ok:false,error:'unauthorised'}
 try{const r=await fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify(body)});return await r.json()}catch{return {ok:false,error:'failed'}}
}
// Uploads one file to the PRIVATE bucket with real byte progress (supabase-js does not report progress). The user's own token is used, so
// the storage policy (digital_can('studio.write')) decides; nothing public is written here.
export async function uploadPrivate(name:string,body:Blob,contentType:string,onProgress:(fraction:number)=>void):Promise<{ok:boolean;error?:string}>{
 const {data:{session}}=await supabase.auth.getSession(); if(!session)return {ok:false,error:'unauthorised'}
 const base=String(import.meta.env.VITE_SUPABASE_URL||'').replace(/\/+$/,'')
 return await new Promise(resolve=>{
  const x=new XMLHttpRequest()
  x.open('POST',`${base}/storage/v1/object/studio-private/${encodeURIComponent(name)}`)
  x.setRequestHeader('Authorization',`Bearer ${session.access_token}`)
  x.setRequestHeader('apikey',String(import.meta.env.VITE_SUPABASE_ANON_KEY||''))
  x.setRequestHeader('Content-Type',contentType)
  x.setRequestHeader('x-upsert','false')
  x.upload.onprogress=e=>{if(e.lengthComputable)onProgress(e.loaded/e.total)}
  x.onload=()=>resolve(x.status>=200&&x.status<300?{ok:true}:{ok:false,error:x.status===413?'too_large':x.status===403||x.status===401?'forbidden':'failed'})
  x.onerror=()=>resolve({ok:false,error:'network'})
  x.ontimeout=()=>resolve({ok:false,error:'network'})
  x.timeout=10*60*1000
  x.send(body)
 })
}
