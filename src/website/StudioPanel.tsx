import {useCallback,useEffect,useRef,useState} from 'react'
import {supabase} from '../lib/supabase'
import {Btn,Callout,Pill,C,inputStyle,labelStyle,panelStyle} from './ui'
import {checkFile,cleanImage,formatBytes,mediaKind,moveItem,newFileName,planBatch,studioError,type MediaType,type StudioItem} from './studioApi'
import {call,canDo,uploadPrivate,type CallResult} from './studioClient'
type Q={key:string;file:File;kind:MediaType;preview:string;caption:string;status:'ready'|'uploading'|'done'|'failed';progress:number;error:string}
function Thumb({item}:{item:StudioItem}){
 const [url,setUrl]=useState('')
 useEffect(()=>{let alive=true;supabase.storage.from('studio-private').createSignedUrl(item.file_name,600).then(({data})=>{if(alive&&data?.signedUrl)setUrl(data.signedUrl)});return()=>{alive=false}},[item.file_name])
 const box:React.CSSProperties={width:'100%',height:'160px',borderRadius:'10px',objectFit:'cover',background:C.sage}
 if(!url)return <div style={box}/>
 return item.media_type==='video'?<video src={url} controls preload="metadata" style={{...box,background:'#000'}} aria-label={item.caption||'Video preview'}/>:<img src={url} alt="" loading="lazy" style={box}/>
}
const Bar=({v}:{v:number})=><div role="progressbar" aria-valuenow={Math.round(v*100)} aria-valuemin={0} aria-valuemax={100} style={{height:'6px',borderRadius:'6px',background:C.sage,overflow:'hidden'}}><div style={{height:'100%',width:`${Math.round(v*100)}%`,background:C.gold,transition:'width .2s'}}/></div>
export default function StudioPanel({onChanged}:{onChanged?:()=>void}){
 const [items,setItems]=useState<StudioItem[]>([])
 const [msg,setMsg]=useState<{tone:'ok'|'bad'|'warn';text:string}|null>(null)
 const [busy,setBusy]=useState('')
 const [edit,setEdit]=useState<{id:string;caption:string;alt:string}|null>(null)
 const [del,setDel]=useState<{id:string;reason:string}|null>(null)
 const [canDelete,setCanDelete]=useState(false)
 const [canWrite,setCanWrite]=useState(false)
 const [canPublish,setCanPublish]=useState(false)
 const [order,setOrder]=useState<string[]|null>(null)
 const [preview,setPreview]=useState(false)
 const [queue,setQueue]=useState<Q[]>([])
 const [rejected,setRejected]=useState<string[]>([])
 const [running,setRunning]=useState(false)
 const fileRef=useRef<HTMLInputElement>(null)
 const changed=useRef(onChanged)
 changed.current=onChanged
 const load=useCallback(async()=>{const {data,error}=await supabase.rpc('studio_list');if(error){setMsg({tone:'bad',text:'The library is unavailable right now.'});return}setItems(data||[]);setOrder(null);changed.current?.()},[])
 useEffect(()=>{void load();void canDo('studio.delete').then(setCanDelete);void canDo('studio.write').then(setCanWrite);void canDo('studio.publish').then(setCanPublish)},[load])
 useEffect(()=>()=>{queue.forEach(q=>URL.revokeObjectURL(q.preview))},[])// eslint-disable-line react-hooks/exhaustive-deps
 const ids=order||items.map(i=>i.id), byId=new Map(items.map(i=>[i.id,i])), shown=ids.map(i=>byId.get(i)!).filter(Boolean)
 const photos=items.filter(i=>(i.media_type||'image')==='image'), videos=items.filter(i=>i.media_type==='video')
 const run=async(key:string,fn:()=>Promise<CallResult|{error:{message?:string}|null}>,okText:string)=>{
  setBusy(key);setMsg(null)
  const r:any=await fn(); setBusy('')
  const err=r.error?(typeof r.error==='string'?r.error:r.error.message):(r.ok===false?'failed':'')
  if(err){setMsg({tone:'bad',text:studioError(err)});await load();return false}
  setMsg(r.cleanup==='pending'?{tone:'warn',text:'Unpublished. The public file is still being removed and will be cleaned up shortly.'}:{tone:'ok',text:okText});await load();return true
 }
 const choose=(list:FileList|null)=>{
  if(!list||!list.length)return
  const files=Array.from(list), plan=planBatch(files)
  const room=Math.max(0,20-queue.filter(q=>q.status!=='done').length)
  const add:Q[]=plan.ok.slice(0,room).map(i=>({key:crypto.randomUUID(),file:files[i],kind:mediaKind(files[i].type)!,preview:URL.createObjectURL(files[i]),caption:'',status:'ready',progress:0,error:''}))
  setQueue(q=>[...q.filter(x=>x.status!=='done'),...add])
  setRejected(plan.rejected.map(r=>`${files[r.index].name}: ${r.reason}`).concat(plan.ok.length>room?[`${plan.ok.length-room} file(s) not added: a batch holds at most 20.`]:[]))
  if(fileRef.current)fileRef.current.value=''
 }
 const patch=(key:string,p:Partial<Q>)=>setQueue(q=>q.map(x=>x.key===key?{...x,...p}:x))
 // Files upload one after another. A failure marks only that file; everything that already uploaded stays registered as a draft.
 const startUpload=async()=>{
  if(running)return;setRunning(true);setMsg(null)
  let ok=0,bad=0
  for(const q of queue.filter(x=>x.status==='ready'||x.status==='failed')){
   patch(q.key,{status:'uploading',progress:0,error:''})
   const reject=checkFile(q.file);if(reject){patch(q.key,{status:'failed',error:reject});bad++;continue}
   let body:Blob=q.file,type=q.file.type,name=''
   try{
    if(q.kind==='image'){body=await cleanImage(q.file);type='image/jpeg'}
    name=newFileName(crypto.randomUUID(),q.kind,type)
    const up=await uploadPrivate(name,body,type,f=>patch(q.key,{progress:f}))
    if(!up.ok){patch(q.key,{status:'failed',error:up.error==='too_large'?'The server refused this file as too large.':up.error==='forbidden'?'You do not have permission to upload.':'The upload did not finish. Check the connection and retry.'});bad++;continue}
    const reg=await supabase.rpc('studio_register',{p_file:name,p_caption:q.caption.trim(),p_alt:q.caption.trim(),p_size:body.size})
    if(reg.error){await supabase.storage.from('studio-private').remove([name]);patch(q.key,{status:'failed',error:reg.error.message==='Forbidden'?'You do not have permission to upload.':'Could not be saved. Retry.'});bad++;continue}
    patch(q.key,{status:'done',progress:1});ok++
   }catch{patch(q.key,{status:'failed',error:q.kind==='image'?'This file could not be read as a photo.':'The upload failed.'});bad++}
  }
  setRunning(false)
  setMsg({tone:bad?'warn':'ok',text:`${ok} uploaded as draft${bad?`, ${bad} failed (kept below so you can retry — the ${ok} that worked are safe)`:'. Add captions, then publish.'}`});await load()
 }
 const total=queue.length, finished=queue.filter(q=>q.status==='done'||q.status==='failed').length
 const overall=total?queue.reduce((a,q)=>a+(q.status==='done'||q.status==='failed'?1:q.status==='uploading'?q.progress:0),0)/total:0
 const saveOrder=()=>run('order',async()=>supabase.rpc('studio_reorder',{p_ids:ids}),'Order saved. Published items now appear in this order on the website.')
 const pubCount=items.filter(i=>i.status==='published').length
 return <div data-testid="studio-panel">
  {msg&&<Callout tone={msg.tone} role="status">{msg.text}</Callout>}
  <div style={{display:'grid',gap:'12px',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',margin:'12px 0'}}>
   {[['Photos',photos.length],['Videos',videos.length],['Published',pubCount],['Drafts',items.filter(i=>i.status==='draft').length]].map(([l,v])=><div key={l as string} style={{background:C.sage,borderRadius:'10px',padding:'10px 14px'}}><div style={labelStyle}>{l}</div><div style={{fontSize:'22px',fontWeight:800,color:C.forest}}>{v}</div></div>)}
  </div>
  <div style={{...panelStyle(10,16),marginBottom:'16px'}}>
   <div style={{fontWeight:700,color:C.forest}}>Upload photos and videos</div>
   <div style={{fontSize:'12px',color:C.muted}}>Select several files at once — photos (JPEG, PNG, WebP up to 8 MB) and videos (MP4 or WebM up to 40 MB) together. Everything uploads as a private draft; nothing reaches the website until you publish it.</div>
   <input ref={fileRef} type="file" multiple hidden accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={e=>choose(e.target.files)} aria-label="Choose photos and videos"/>
   <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
    <Btn tone="ghost" disabled={!canWrite||running} onClick={()=>fileRef.current?.click()}>Choose files…</Btn>
    <Btn tone="gold" disabled={!canWrite||running||!queue.some(q=>q.status==='ready'||q.status==='failed')} onClick={()=>void startUpload()}>{running?`Uploading ${finished+1} of ${total}…`:queue.some(q=>q.status==='failed')?'Upload / retry failed':'Upload all'}</Btn>
    {queue.length>0&&!running&&<Btn onClick={()=>{queue.forEach(q=>URL.revokeObjectURL(q.preview));setQueue([]);setRejected([])}}>Clear list</Btn>}
   </div>
   {!canWrite&&<Callout tone="warn">Your role can view the library but not upload.</Callout>}
   {rejected.length>0&&<Callout tone="warn" role="alert"><b>Not added:</b><ul style={{margin:'4px 0 0 18px'}}>{rejected.map((r,i)=><li key={i}>{r}</li>)}</ul></Callout>}
   {total>0&&<div><div style={{fontSize:'12px',color:C.muted,marginBottom:'4px'}}>{finished} of {total} finished</div><Bar v={overall}/></div>}
   {total>0&&<div style={{display:'grid',gap:'10px',gridTemplateColumns:'repeat(auto-fill,minmax(210px,1fr))'}}>
    {queue.map(q=><div key={q.key} data-testid="queue-item" style={{border:`1px solid ${C.line}`,borderRadius:'10px',padding:'8px',display:'grid',gap:'6px',background:q.status==='failed'?C.dangerBg:C.white}}>
     {q.kind==='image'?<img src={q.preview} alt="" style={{width:'100%',height:'110px',objectFit:'cover',borderRadius:'8px'}}/>:<video src={q.preview} muted preload="metadata" style={{width:'100%',height:'110px',objectFit:'cover',borderRadius:'8px',background:'#000'}}/>}
     <div style={{fontSize:'12px',fontWeight:600,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={q.file.name}>{q.kind==='video'?'🎬 ':''}{q.file.name}</div>
     <div style={{fontSize:'11px',color:C.muted}}>{formatBytes(q.file.size)} · {q.kind==='video'?'video':'photo'}</div>
     <input value={q.caption} maxLength={300} disabled={q.status==='uploading'||q.status==='done'} placeholder="Caption (optional)" aria-label={`Caption for ${q.file.name}`} onChange={e=>patch(q.key,{caption:e.target.value})} style={{...inputStyle,background:q.status==='ready'||q.status==='failed'?C.white:C.sage,opacity:1}}/>
     {q.status==='uploading'&&<Bar v={q.progress}/>}
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
      <Pill tone={q.status==='done'?'ok':q.status==='failed'?'bad':q.status==='uploading'?'info':'mute'}>{q.status==='done'?'Uploaded':q.status==='failed'?'Failed':q.status==='uploading'?`${Math.round(q.progress*100)}%`:'Ready'}</Pill>
      {(q.status==='ready'||q.status==='failed')&&!running&&<Btn onClick={()=>{URL.revokeObjectURL(q.preview);setQueue(x=>x.filter(y=>y.key!==q.key))}} aria-label={`Remove ${q.file.name}`}>Remove</Btn>}
     </div>
     {q.error&&<div style={{fontSize:'11px',color:C.danger}}>{q.error}</div>}
    </div>)}
   </div>}
  </div>
  <div style={{display:'flex',gap:'8px',flexWrap:'wrap',margin:'0 0 12px',alignItems:'center'}}>
   <Btn tone={preview?'gold':'ghost'} onClick={()=>setPreview(p=>!p)}>{preview?'Back to manage':'Preview published gallery'}</Btn>
   {order&&<><Btn tone="gold" disabled={!!busy} onClick={()=>void saveOrder()}>Save order</Btn><Btn onClick={()=>setOrder(null)}>Cancel reorder</Btn></>}
   <span style={{fontSize:'12px',color:C.muted}}>Published items appear on the public website automatically — no redeploy.</span>
  </div>
  {preview?<div style={{display:'grid',gap:'12px',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))'}}>{shown.filter(i=>i.status==='published').map(i=><figure key={i.id} style={{margin:0}}><Thumb item={i}/><figcaption style={{fontSize:'12px',marginTop:'6px'}}>{i.caption||'(no caption)'}</figcaption></figure>)}{!pubCount&&<p style={{color:C.muted}}>Nothing is published yet. The website shows its built-in gallery.</p>}</div>
  :<div style={{display:'grid',gap:'14px',gridTemplateColumns:'repeat(auto-fill,minmax(250px,1fr))'}}>
   {shown.map((i,idx)=><div key={i.id} data-testid="library-item" style={panelStyle(8,12)}>
    <Thumb item={i}/>
    <div style={{display:'flex',gap:'6px',alignItems:'center',flexWrap:'wrap'}}><Pill tone={i.status==='published'?'ok':'mute'}>{i.status==='published'?'Published':'Draft'}</Pill><Pill tone="info">{i.media_type==='video'?'Video':'Photo'}</Pill>{i.public_copy&&i.status!=='published'&&<Pill tone="warn">Removing public file…</Pill>}<span style={labelStyle}>#{idx+1}{i.size_bytes?` · ${formatBytes(i.size_bytes)}`:''}</span></div>
    {edit?.id===i.id?<div style={{display:'grid',gap:'6px'}}>
      <label style={labelStyle}>Caption<input value={edit.caption} maxLength={300} onChange={e=>setEdit({...edit,caption:e.target.value})} style={inputStyle}/></label>
      <label style={labelStyle}>Description for screen readers<input value={edit.alt} maxLength={300} onChange={e=>setEdit({...edit,alt:e.target.value})} style={inputStyle}/></label>
      <div style={{display:'flex',gap:'6px'}}><Btn tone="gold" disabled={!!busy} onClick={async()=>{if(await run('cap'+i.id,async()=>supabase.rpc('studio_update_caption',{p_id:i.id,p_caption:edit.caption,p_alt:edit.alt}),'Caption saved.'))setEdit(null)}}>Save caption</Btn><Btn onClick={()=>setEdit(null)}>Cancel</Btn></div></div>
     :<div style={{fontSize:'13px'}}>{i.caption||<i style={{color:C.muted}}>No caption</i>}</div>}
    <div style={{display:'flex',gap:'6px',flexWrap:'wrap'}}>
     <Btn disabled={idx===0||!!busy} aria-label="Move earlier" onClick={()=>setOrder(moveItem(ids,i.id,-1))}>↑</Btn>
     <Btn disabled={idx===shown.length-1||!!busy} aria-label="Move later" onClick={()=>setOrder(moveItem(ids,i.id,1))}>↓</Btn>
     <Btn onClick={()=>setEdit({id:i.id,caption:i.caption,alt:i.alt_text})}>Edit caption</Btn>
     {canPublish&&(i.status==='published'?<Btn disabled={!!busy} onClick={()=>void run('un'+i.id,()=>call({action:'unpublish',id:i.id}),'Unpublished. It is no longer on the website.')}>Unpublish</Btn>
      :<Btn tone="gold" disabled={!!busy||!!order} onClick={()=>void run('pub'+i.id,()=>call({action:'publish',id:i.id}),'Published. It will appear on the website shortly.')}>Publish</Btn>)}
     {canDelete&&i.status!=='published'&&<Btn tone="danger" onClick={()=>setDel({id:i.id,reason:''})}>Delete…</Btn>}
    </div>
    {del?.id===i.id&&<div style={{display:'grid',gap:'6px'}}><Callout tone="warn">Deleting removes it permanently. The deletion and your reason are recorded.</Callout>
     <input value={del.reason} maxLength={200} placeholder="Reason (required)" onChange={e=>setDel({...del,reason:e.target.value})} style={inputStyle}/>
     <div style={{display:'flex',gap:'6px'}}><Btn tone="danger" disabled={!!busy||del.reason.trim().length<5} onClick={async()=>{if(await run('del'+i.id,()=>call({action:'delete',id:i.id,reason:del.reason}),'Deleted.'))setDel(null)}}>Yes, delete permanently</Btn><Btn onClick={()=>setDel(null)}>Cancel</Btn></div></div>}
   </div>)}
   {!shown.length&&<p style={{color:C.muted}}>Nothing uploaded yet. Until you publish something, the website keeps showing its built-in gallery.</p>}
  </div>}
 </div>
}
