import {useCallback,useEffect,useRef,useState} from 'react'
import {supabase} from '../lib/supabase'
import MfaGate from './MfaGate'
import {modulesAllowed} from './guard'
import {Btn,Callout,Pill,labelStyle,pageStyle,panelStyle,subtitleStyle,titleStyle} from './ui'
import {checkFile,cleanImage,moveItem,newFileName,studioError,type StudioItem} from './studioApi'
export const studioEnabled=modulesAllowed({flag:import.meta.env.VITE_PSK_STUDIO,psk_env:import.meta.env.VITE_PSK_ENV,supabase_url:import.meta.env.VITE_SUPABASE_URL})
const FN=import.meta.env.VITE_STUDIO_FUNCTION_URL as string|undefined
// Studio access is decided by the database (digital_can('studio.read'), MFA required). The page never trusts the browser for permissions.
export function useStudioAccess(){
 const [allowed,setAllowed]=useState(false)
 useEffect(()=>{
  if(!studioEnabled)return
  let alive=true
  const check=async()=>{setAllowed(false);try{const {data,error}=await supabase.rpc('digital_can',{p_action:'studio.read'});if(alive)setAllowed(!error&&data===true)}catch{if(alive)setAllowed(false)}}
  void check()
  const {data:sub}=supabase.auth.onAuthStateChange(()=>{setAllowed(false);setTimeout(()=>{if(alive)void check()},0)})
  return()=>{alive=false;sub.subscription.unsubscribe()}
 },[])
 return allowed
}
async function canDo(a:string){const {data,error}=await supabase.rpc('digital_can',{p_action:a});return !error&&data===true}
async function call(body:Record<string,unknown>):Promise<{ok:boolean;error?:string;cleanup?:string}>{
 if(!FN)return {ok:false,error:'failed'}
 const {data:{session}}=await supabase.auth.getSession(); if(!session)return {ok:false,error:'unauthorised'}
 try{const r=await fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify(body)});return await r.json()}catch{return {ok:false,error:'failed'}}
}
function Thumb({file}:{file:string}){
 const [url,setUrl]=useState('')
 useEffect(()=>{let alive=true;supabase.storage.from('studio-private').createSignedUrl(file,300).then(({data})=>{if(alive&&data?.signedUrl)setUrl(data.signedUrl)});return()=>{alive=false}},[file])
 return url?<img src={url} alt="" loading="lazy" style={{width:'100%',height:'150px',objectFit:'cover',borderRadius:'10px'}}/>:<div style={{height:'150px',borderRadius:'10px',background:'rgba(255,255,255,0.05)'}}/>
}
export default function StudioPage(){
 const allowed=useStudioAccess()
 const [items,setItems]=useState<StudioItem[]>([])
 const [msg,setMsg]=useState<{tone:'ok'|'bad'|'warn';text:string}|null>(null)
 const [busy,setBusy]=useState('')
 const [edit,setEdit]=useState<{id:string;caption:string;alt:string}|null>(null)
 const [del,setDel]=useState<{id:string;reason:string}|null>(null)
 const [canDelete,setCanDelete]=useState(false)
 const [order,setOrder]=useState<string[]|null>(null)
 const [preview,setPreview]=useState(false)
 const fileRef=useRef<HTMLInputElement>(null)
 const load=useCallback(async()=>{const {data,error}=await supabase.rpc('studio_list');if(error){setMsg({tone:'bad',text:'Photos are unavailable right now.'});return}setItems(data||[]);setOrder(null)},[])
 useEffect(()=>{if(!allowed)return;void load();void canDo('studio.delete').then(setCanDelete)},[allowed,load])
 if(!studioEnabled)return <div style={{padding:'24px 28px',color:'rgba(255,255,255,0.7)'}}>This module is not available in this environment.</div>
 if(!allowed)return <MfaGate/>
 const ids=order||items.map(i=>i.id), byId=new Map(items.map(i=>[i.id,i])), shown=ids.map(i=>byId.get(i)!).filter(Boolean)
 const run=async(key:string,fn:()=>Promise<{ok:boolean;error?:string;cleanup?:string}|{error:{message?:string}|null}>,okText:string)=>{
  setBusy(key);setMsg(null)
  const r:any=await fn(); setBusy('')
  const err=r.error?(typeof r.error==='string'?r.error:r.error.message):(r.ok===false?'failed':'')
  if(err){setMsg({tone:'bad',text:studioError(err)});await load();return false}
  setMsg(r.cleanup==='pending'?{tone:'warn',text:'Unpublished. The public file is still being removed and will be cleaned up shortly.'}:{tone:'ok',text:okText});await load();return true
 }
 const upload=async(files:FileList|null)=>{
  if(!files||!files.length)return
  setBusy('upload');setMsg(null);let done=0,fail=''
  for(const f of Array.from(files)){
   const bad=checkFile(f);if(bad){fail=`${f.name}: ${bad}`;break}
   try{
    const blob=await cleanImage(f),name=newFileName(crypto.randomUUID())
    const up=await supabase.storage.from('studio-private').upload(name,blob,{contentType:'image/jpeg',upsert:false});if(up.error){fail=`${f.name}: upload failed.`;break}
    const reg=await supabase.rpc('studio_register',{p_file:name,p_caption:'',p_alt:''})
    if(reg.error){await supabase.storage.from('studio-private').remove([name]);fail=`${f.name}: ${reg.error.message==='Forbidden'?'you do not have permission to upload.':'could not be saved.'}`;break}
    done++
   }catch{fail=`${f.name}: this file could not be read as a photo.`;break}
  }
  setBusy('');if(fileRef.current)fileRef.current.value=''
  setMsg(fail?{tone:'bad',text:`${done} uploaded. ${fail}`}:{tone:'ok',text:`${done} photo${done===1?'':'s'} uploaded as draft. Add captions, then publish.`});await load()
 }
 const saveOrder=()=>run('order',async()=>supabase.rpc('studio_reorder',{p_ids:ids}),'Order saved. Published photos now appear in this order on the website.')
 return <section style={pageStyle}>
  <div style={titleStyle}>PSK Studio</div>
  <div style={subtitleStyle}>Website gallery · photos you publish appear on the public website automatically · staging</div>
  {msg&&<Callout tone={msg.tone} role="status">{msg.text}</Callout>}
  <div style={{display:'flex',gap:'8px',flexWrap:'wrap',margin:'12px 0 16px',alignItems:'center'}}>
   <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e=>void upload(e.target.files)} aria-label="Choose photos"/>
   <Btn tone="gold" disabled={!!busy} onClick={()=>fileRef.current?.click()}>{busy==='upload'?'Uploading…':'Upload photos'}</Btn>
   <Btn tone={preview?'gold':'ghost'} onClick={()=>setPreview(p=>!p)}>{preview?'Back to manage':'Preview published gallery'}</Btn>
   {order&&<><Btn tone="gold" disabled={!!busy} onClick={()=>void saveOrder()}>Save order</Btn><Btn onClick={()=>setOrder(null)}>Cancel reorder</Btn></>}
  </div>
  {preview?<div style={{display:'grid',gap:'12px',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))'}}>{shown.filter(i=>i.status==='published').map(i=><figure key={i.id} style={{margin:0}}><Thumb file={i.file_name}/><figcaption style={{fontSize:'12px',marginTop:'6px',color:'rgba(255,255,255,0.8)'}}>{i.caption||'(no caption)'}</figcaption></figure>)}{!shown.some(i=>i.status==='published')&&<p style={{color:'rgba(255,255,255,0.55)'}}>No photos are published. The website shows its built-in gallery.</p>}</div>
  :<div style={{display:'grid',gap:'14px',gridTemplateColumns:'repeat(auto-fill,minmax(250px,1fr))'}}>
   {shown.map((i,idx)=><div key={i.id} style={panelStyle(8,12)}>
    <Thumb file={i.file_name}/>
    <div style={{display:'flex',gap:'6px',alignItems:'center'}}><Pill tone={i.status==='published'?'ok':'mute'}>{i.status==='published'?'Published':'Draft'}</Pill>{i.public_copy&&i.status!=='published'&&<Pill tone="warn">Removing public file…</Pill>}<span style={labelStyle}>#{idx+1}</span></div>
    {edit?.id===i.id?<div style={{display:'grid',gap:'6px'}}>
      <label style={labelStyle}>Caption<input value={edit.caption} maxLength={300} onChange={e=>setEdit({...edit,caption:e.target.value})} className="w-full border rounded p-2" style={{color:'#111'}}/></label>
      <label style={labelStyle}>Description for screen readers<input value={edit.alt} maxLength={300} onChange={e=>setEdit({...edit,alt:e.target.value})} className="w-full border rounded p-2" style={{color:'#111'}}/></label>
      <div style={{display:'flex',gap:'6px'}}><Btn tone="gold" disabled={!!busy} onClick={async()=>{if(await run('cap'+i.id,async()=>supabase.rpc('studio_update_caption',{p_id:i.id,p_caption:edit.caption,p_alt:edit.alt}),'Caption saved.'))setEdit(null)}}>Save caption</Btn><Btn onClick={()=>setEdit(null)}>Cancel</Btn></div></div>
     :<div style={{fontSize:'12px',color:'rgba(255,255,255,0.85)'}}>{i.caption||<i style={{opacity:.5}}>No caption</i>}</div>}
    <div style={{display:'flex',gap:'6px',flexWrap:'wrap'}}>
     <Btn disabled={idx===0||!!busy} aria-label="Move earlier" onClick={()=>setOrder(moveItem(ids,i.id,-1))}>↑</Btn>
     <Btn disabled={idx===shown.length-1||!!busy} aria-label="Move later" onClick={()=>setOrder(moveItem(ids,i.id,1))}>↓</Btn>
     <Btn onClick={()=>setEdit({id:i.id,caption:i.caption,alt:i.alt_text})}>Edit caption</Btn>
     {i.status==='published'?<Btn disabled={!!busy} onClick={()=>void run('un'+i.id,()=>call({action:'unpublish',id:i.id}),'Unpublished. It is no longer on the website.')}>Unpublish</Btn>
      :<Btn tone="gold" disabled={!!busy||!!order} onClick={()=>void run('pub'+i.id,()=>call({action:'publish',id:i.id}),'Published. It will appear on the website shortly.')}>Publish</Btn>}
     {canDelete&&i.status!=='published'&&<Btn tone="danger" onClick={()=>setDel({id:i.id,reason:''})}>Delete…</Btn>}
    </div>
    {del?.id===i.id&&<div style={{display:'grid',gap:'6px'}}><Callout tone="warn">Deleting removes the photo permanently. The deletion and your reason are recorded.</Callout>
     <input value={del.reason} maxLength={200} placeholder="Reason (required)" onChange={e=>setDel({...del,reason:e.target.value})} className="w-full border rounded p-2" style={{color:'#111'}}/>
     <div style={{display:'flex',gap:'6px'}}><Btn tone="danger" disabled={!!busy||del.reason.trim().length<5} onClick={async()=>{if(await run('del'+i.id,()=>call({action:'delete',id:i.id,reason:del.reason}),'Photo deleted.'))setDel(null)}}>Yes, delete permanently</Btn><Btn onClick={()=>setDel(null)}>Cancel</Btn></div></div>}
   </div>)}
   {!shown.length&&<p style={{color:'rgba(255,255,255,0.55)'}}>No photos yet. Upload photos to start. Until you publish some, the website keeps showing its built-in gallery.</p>}
  </div>}
 </section>
}
