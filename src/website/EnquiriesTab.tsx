import {useCallback,useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {friendlyError} from './money'
import {Btn,Callout,Pill,labelStyle,panelStyle,statusTone} from './ui'
type Row={id:string;reference:string;kind:string;status:string;name:string;created_at:string;failed_notifications:number}
type Detail={id:string;reference:string;kind:string;status:string;name:string;email:string|null;phone:string|null;message:string|null;payload:Record<string,string|string[]>;whatsapp_consent:boolean;consent_version:string;created_at:string;
 events:{action:string;detail:string|null;at:string;by_staff:boolean}[];communications:{id:string;event:string;channel:string;audience:string;status:string;attempts:number;created_at:string;sent_at:string|null;error:string|null}[]}
const KIND:Record<string,string>={car_rental:'Car rental',safari:'Safari',movers:'Movers',cross_border:'Cross-border',service:'Service',contact:'Contact'}
const STATUS:Record<string,string>={new:'New',in_progress:'In progress',answered:'Answered',closed:'Closed',spam:'Spam'}
const STATUSES=['new','in_progress','answered','closed','spam']
const STATUS_BTN:Record<string,string>={new:'Mark as new',in_progress:'Mark in progress',answered:'Mark answered',closed:'Close',spam:'Mark as spam'}
const ERROR:Record<string,string>={no_recipient:'No address on file. Staff addresses are set by the owner.',no_consent:'Customer has not agreed to WhatsApp messages.',max_attempts:'Gave up after repeated attempts.',invalid_address:'The address was rejected.',unknown_event:'Unknown message type.',no_sender:'This channel is not connected yet.'}
const humanise=(k:string)=>k.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase())
const val=(v:string|string[])=>Array.isArray(v)?v.join(' · '):v
// Everything below renders as plain text (React escapes it): customer-supplied values are never interpreted as markup.
function EnquiryDetail({id,onClose,onChanged}:{id:string;onClose:()=>void;onChanged:()=>void}){
 const [d,setD]=useState<Detail|null>(null)
 const [err,setErr]=useState('')
 const [note,setNote]=useState('')
 const [busy,setBusy]=useState('')
 const [n,setN]=useState(0)
 useEffect(()=>{let alive=true;setD(null);supabase.rpc('website_enquiry_detail',{p_id:id}).then(({data,error})=>{if(!alive)return;if(error){setErr(friendlyError(error.message));return}setD(data)});return()=>{alive=false}},[id,n])
 const act=async(key:string,fn:()=>PromiseLike<{error:{message?:string}|null}>)=>{setBusy(key);setErr('');const {error}=await fn();setBusy('');if(error){setErr(friendlyError(error.message));return}setN(x=>x+1);onChanged()}
 if(!d)return <div style={panelStyle(8,18)}>{err?<Callout tone="bad" role="alert">{err}</Callout>:'Loading…'}<Btn onClick={onClose}>Close</Btn></div>
 return <div style={panelStyle(10,18)}>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><b>{d.reference} · {KIND[d.kind]||d.kind}</b><Btn onClick={onClose}>Close</Btn></div>
  <div>Status: <Pill tone={statusTone(d.status)}>{STATUS[d.status]||d.status}</Pill> · Received {new Date(d.created_at).toLocaleString()}</div>
  <div><span style={labelStyle}>Contact</span><div>{d.name}</div>{d.email&&<div>{d.email}</div>}{d.phone&&<div>{d.phone}</div>}<div style={{fontSize:'11px',color:'rgba(255,255,255,0.45)'}}>Agreed to be contacted · WhatsApp updates {d.whatsapp_consent?'allowed':'not requested'} · consent text {d.consent_version}</div></div>
  {d.message&&<div><span style={labelStyle}>Message</span><div style={{whiteSpace:'pre-wrap'}}>{d.message}</div></div>}
  {Object.keys(d.payload).length>0&&<div><span style={labelStyle}>Details</span>{Object.entries(d.payload).map(([k,v])=><div key={k}><span style={{color:'rgba(255,255,255,0.55)'}}>{humanise(k)}:</span> <span style={{whiteSpace:'pre-wrap'}}>{val(v)}</span></div>)}</div>}
  {err&&<Callout tone="bad" role="alert">{err}</Callout>}
  <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>{STATUSES.filter(s=>s!==d.status).map(s=><Btn key={s} disabled={!!busy} onClick={()=>act('s'+s,()=>supabase.rpc('website_enquiry_set_status',{p_id:d.id,p_status:s}))}>{STATUS_BTN[s]}</Btn>)}</div>
  <div><span style={labelStyle}>Messages queued</span>{d.communications.length===0&&<div>None.</div>}{d.communications.map(c=><div key={c.id} style={{fontSize:'12px',display:'flex',gap:'6px',alignItems:'center',flexWrap:'wrap'}}>
   {c.audience==='customer'?'To customer':'To staff'} · {c.channel} · <Pill tone={statusTone(c.status)}>{c.status==='pending'?'Queued':c.status==='sent'?'Sent':'Failed'}</Pill>{c.sent_at&&` ${new Date(c.sent_at).toLocaleString()}`}
   {c.status==='failed'&&<span role="alert" style={{color:'rgba(255,183,77,0.95)'}}> — {ERROR[c.error||'']||'Delivery failed.'} <Btn disabled={!!busy} onClick={()=>act('r'+c.id,()=>supabase.rpc('website_retry_notification',{p_id:c.id}))}>Try again</Btn></span>}
  </div>)}</div>
  <div><span style={labelStyle}>History</span>{d.events.map((e,i)=><div key={i} style={{fontSize:'12px'}}>{new Date(e.at).toLocaleString()} · {e.action==='received'?'Received from the website':e.action==='status'?`Status set to ${STATUS[e.detail||'']||e.detail}`:`Note${e.by_staff?' (staff)':''}: ${e.detail}`}</div>)}</div>
  <textarea aria-label="Internal note" rows={2} maxLength={2000} placeholder="Add an internal note (staff only)" value={note} onChange={e=>setNote(e.target.value)}/>
  <Btn disabled={!!busy||!note.trim()} onClick={()=>act('note',async()=>{const r=await supabase.rpc('website_enquiry_add_note',{p_id:d.id,p_note:note});if(!r.error)setNote('');return r})}>Add note</Btn>
 </div>
}
// Read: booking.read. Change: booking.manage. Both are enforced in the database (with MFA); the buttons here are convenience only.
export default function EnquiriesTab({onChanged}:{onChanged:()=>void}){
 const [rows,setRows]=useState<Row[]|null>(null)
 const [status,setStatus]=useState('')
 const [kind,setKind]=useState('')
 const [selected,setSelected]=useState<string|null>(null)
 const [denied,setDenied]=useState(false)
 const [tick,setTick]=useState(0)
 useEffect(()=>{let alive=true;supabase.rpc('website_enquiries',{p_status:status||null,p_kind:kind||null,p_limit:50,p_offset:0}).then(({data,error})=>{if(!alive)return;if(error){setDenied(true);return}setDenied(false);setRows(data||[])});return()=>{alive=false}},[status,kind,tick])
 const changed=useCallback(()=>{setTick(t=>t+1);onChanged()},[onChanged])
 if(denied)return <Callout tone="warn">Enquiries are unavailable to your account.</Callout>
 return <div style={{display:'grid',gap:'12px'}}>
  <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
   <select aria-label="Filter by status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{STATUSES.map(s=><option key={s} value={s}>{STATUS[s]}</option>)}</select>
   <select aria-label="Filter by type" value={kind} onChange={e=>setKind(e.target.value)}><option value="">All types</option>{Object.entries(KIND).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>
  </div>
  {selected&&<EnquiryDetail id={selected} onClose={()=>setSelected(null)} onChanged={changed}/>}
  {!rows?<p>Loading…</p>:rows.length===0?<p>No enquiries yet.</p>:
   <div style={{...panelStyle(0,18),overflowX:'auto'}}><table style={{width:'100%',textAlign:'left',borderCollapse:'collapse'}}><thead><tr style={{borderBottom:'1px solid rgba(255,255,255,0.08)'}}><th style={{padding:'0 12px 10px'}}>Reference</th><th style={{padding:'0 12px 10px'}}>Type</th><th style={{padding:'0 12px 10px'}}>From</th><th style={{padding:'0 12px 10px'}}>Status</th><th style={{padding:'0 12px 10px'}}>Received</th><th style={{padding:'0 12px 10px'}}>Alerts</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id} onClick={()=>setSelected(r.id)} style={{cursor:'pointer',borderBottom:'1px solid rgba(255,255,255,0.05)'}}><td style={{padding:'11px 12px',fontWeight:600,color:'rgba(255,215,0,0.80)'}}>{r.reference}</td><td style={{padding:'11px 12px'}}>{KIND[r.kind]||r.kind}</td><td style={{padding:'11px 12px'}}>{r.name}</td><td style={{padding:'11px 12px'}}><Pill tone={statusTone(r.status)}>{STATUS[r.status]||r.status}</Pill></td><td style={{padding:'11px 12px'}}>{new Date(r.created_at).toLocaleString()}</td><td style={{padding:'11px 12px'}}>{r.failed_notifications>0?<Pill tone="warn">{r.failed_notifications} failed</Pill>:''}</td></tr>)}</tbody></table></div>}
 </div>
}
