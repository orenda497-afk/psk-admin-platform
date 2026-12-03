import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import RequestActions from './RequestActions'
import QuoteLink from './QuoteLink'
import PaymentsPanel from './PaymentsPanel'
import BookingPanel from './BookingPanel'
import CommunicationsPanel from './CommunicationsPanel'
import {kes} from './money'
import {Btn,Callout,Pill,panelStyle,statusTone} from './ui'
type Detail={id:string;reference:number;status:string;version:number;created_at:string;pickup:string;return:string;destination:string|null;rental_type:string|null;requirements:string|null;vehicle_status:string|null;quote:{subtotal:number;tax:number;deposit:number;security_deposit:number;total:number;expires_at:string}|null;link:{expires_at:string;used_at:string|null}|null;payment_order:{amount_minor:number;status:string;expires_at:string}|null;customer:{name:string;email:string;phone:string|null}|null;history:{at:string;type:string;detail:string|null}[]}
const REASONS:Record<string,string>={vehicle_not_available:'Vehicle is not available for hire',period_conflict:'Vehicle is already allocated for part of this period'}
export default function RequestDetail({id,onClose,onChanged}:{id:string;onClose:()=>void;onChanged:()=>void}){
 const [d,setD]=useState<Detail|null>(null)
 const [avail,setAvail]=useState<{available:boolean;reason:string|null}|null>(null)
 const [err,setErr]=useState('')
 const [reloads,setReloads]=useState(0)
 const [note,setNote]=useState('')
 const [noteMsg,setNoteMsg]=useState('')
 const load=()=>{setReloads(n=>n+1);supabase.rpc('website_request_detail',{p_id:id}).then(({data,error})=>{if(error){setErr('Request details unavailable.');return}setErr('');setD(data)})}
 useEffect(()=>{setD(null);setAvail(null);setErr('');setNote('');setNoteMsg('');load();supabase.rpc('website_check_availability',{p_id:id}).then(({data,error})=>{if(!error)setAvail(data)})},[id])
 const addNote=async()=>{setNoteMsg('');const {error}=await supabase.rpc('website_add_request_note',{p_id:id,p_body:note});if(error){setNoteMsg(error.message==='Forbidden'?'You do not have permission to add notes.':'Note could not be saved.');return}setNote('');setNoteMsg('Note added.');load()}
 return <div style={{...panelStyle(10,18),margin:'0 0 16px'}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><h2 style={{fontSize:'15px',fontWeight:700,color:'#1F3A32'}}>Request {d?'#'+d.reference:''}</h2><Btn onClick={onClose}>Close</Btn></div>
 {err&&<Callout tone="bad">{err}</Callout>}{!d&&!err&&<p style={{color:'#4A5D55'}}>Loading…</p>}
 {d&&<div style={{display:'grid',gap:'10px',marginTop:'8px'}}>
  <div>Status: <Pill tone={statusTone(d.status)}>{d.status}</Pill></div>
  <div>Customer: {d.customer?`${d.customer.name} · ${d.customer.email}${d.customer.phone?' · '+d.customer.phone:''}`:'No contact details on file'}</div>
  <div>Pickup: {new Date(d.pickup).toLocaleString()} · Return: {new Date(d.return).toLocaleString()}</div>
  <div>Destination: {d.destination||'Not provided'} · Rental type: {d.rental_type?d.rental_type.replace('_',' '):'Not provided'}</div>
  {d.requirements&&<div>Requirements: {d.requirements}</div>}
  {d.quote&&<div>Quotation: subtotal {kes(d.quote.subtotal)} · VAT {kes(d.quote.tax)} · total {kes(d.quote.total)} · booking deposit {kes(d.quote.deposit)} · refundable security deposit {kes(d.quote.security_deposit)} · held until {new Date(d.quote.expires_at).toLocaleString()}</div>}
  {d.status==='approved'&&d.quote&&<QuoteLink id={d.id} version={d.version} link={d.link} order={d.payment_order} onChanged={load}/>}
  {d.status==='requested'&&<RequestActions id={d.id} version={d.version} onChanged={()=>{load();onChanged()}}/>}
  {d.payment_order&&<PaymentsPanel id={d.id} refresh={reloads}/>}
  <CommunicationsPanel id={d.id} refresh={reloads}/>
  {d.payment_order&&<BookingPanel id={d.id} refresh={reloads} onChanged={()=>{load();onChanged()}}/>}
  <div>Availability: {avail?(avail.available?<Pill tone="ok">Vehicle is free for this period</Pill>:<Pill tone="bad">{REASONS[avail.reason||'']||'Not available'}</Pill>):'Checking…'}</div>
  <div><b>History</b>{d.history.length?d.history.map((h,i)=><div key={i} className="text-sm">{new Date(h.at).toLocaleString()} · {h.type}{h.detail?': '+h.detail:''}</div>):<div className="text-sm opacity-70">No activity yet.</div>}</div>
  <div><textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={2000} rows={2} className="w-full border rounded p-2" placeholder="Add an internal note (staff only)"/><Btn disabled={!note.trim()} onClick={addNote}>Add note</Btn> {noteMsg&&<span>{noteMsg}</span>}</div>
 </div>}</div>
}
