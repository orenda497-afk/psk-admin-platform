import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {modulesAllowed} from './guard'
import RequestActions from './RequestActions'
import PricingSettings from './PricingSettings'
import QuoteLink from './QuoteLink'
import PaymentsPanel from './PaymentsPanel'
import BookingPanel from './BookingPanel'
import CommunicationsPanel from './CommunicationsPanel'
import StaffRecipients from './StaffRecipients'
import ReportsTab from './ReportsTab'
import TechnicalAccess from './TechnicalAccess'
import PaymentsTab from './PaymentsTab'
import EnquiriesTab from './EnquiriesTab'
import MfaGate from './MfaGate'
import {kes} from './money'
import {Btn,Callout,Pill,labelStyle,metricStyle,pageStyle,panelStyle,statusTone,subtitleStyle,titleStyle} from './ui'
export const websiteEnabled=modulesAllowed({flag:import.meta.env.VITE_WEBSITE_OPERATIONS,psk_env:import.meta.env.VITE_PSK_ENV,supabase_url:import.meta.env.VITE_SUPABASE_URL})
export function useWebsiteAccess(){
 const [allowed,setAllowed]=useState(false)
 useEffect(()=>{
 if(!websiteEnabled)return
 let alive=true
 const check=async()=>{setAllowed(false);try{const {data,error}=await supabase.rpc('digital_can',{p_action:'booking.read'});if(alive)setAllowed(!error&&data===true)}catch{if(alive)setAllowed(false)}}
 void check()
 const {data:sub}=supabase.auth.onAuthStateChange(()=>{setAllowed(false);setTimeout(()=>{if(alive)void check()},0)})
 return()=>{alive=false;sub.subscription.unsubscribe()}
 },[])
 return allowed
}
const METRIC_LABELS:Record<string,string>={new_enquiries:'New enquiries',pending_booking_requests:'Pending booking requests',quotations_awaiting_approval:'Quotations awaiting approval',approved_quotations:'Approved quotations',confirmed_online_reservations:'Confirmed online reservations',verified_online_payments:'Verified online payments',outstanding_payments:'Outstanding payments',failed_payments:'Failed payments',notification_failures:'Notification delivery failures'}
type Detail={id:string;reference:number;status:string;version:number;created_at:string;pickup:string;return:string;destination:string|null;rental_type:string|null;requirements:string|null;vehicle_status:string|null;quote:{subtotal:number;tax:number;deposit:number;security_deposit:number;total:number;expires_at:string}|null;link:{expires_at:string;used_at:string|null}|null;payment_order:{amount_minor:number;status:string;expires_at:string}|null;customer:{name:string;email:string;phone:string|null}|null;history:{at:string;type:string;detail:string|null}[]}
const REASONS:Record<string,string>={vehicle_not_available:'Vehicle is not available for hire',period_conflict:'Vehicle is already allocated for part of this period'}
function RequestDetail({id,onClose,onChanged}:{id:string;onClose:()=>void;onChanged:()=>void}){
 const [d,setD]=useState<Detail|null>(null)
 const [avail,setAvail]=useState<{available:boolean;reason:string|null}|null>(null)
 const [err,setErr]=useState('')
 const [reloads,setReloads]=useState(0)
 const [note,setNote]=useState('')
 const [noteMsg,setNoteMsg]=useState('')
 const load=()=>{setReloads(n=>n+1);supabase.rpc('website_request_detail',{p_id:id}).then(({data,error})=>{if(error){setErr('Request details unavailable.');return}setErr('');setD(data)})}
 useEffect(()=>{setD(null);setAvail(null);setErr('');setNote('');setNoteMsg('');load();supabase.rpc('website_check_availability',{p_id:id}).then(({data,error})=>{if(!error)setAvail(data)})},[id])
 const addNote=async()=>{setNoteMsg('');const {error}=await supabase.rpc('website_add_request_note',{p_id:id,p_body:note});if(error){setNoteMsg(error.message==='Forbidden'?'You do not have permission to add notes.':'Note could not be saved.');return}setNote('');setNoteMsg('Note added.');load()}
 return <div style={{...panelStyle(10,18),margin:'0 0 16px'}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><h2 style={{fontSize:'15px',fontWeight:700,color:'rgba(255,255,255,0.92)'}}>Request {d?'#'+d.reference:''}</h2><Btn onClick={onClose}>Close</Btn></div>
 {err&&<Callout tone="bad">{err}</Callout>}{!d&&!err&&<p style={{color:'rgba(255,255,255,0.55)'}}>Loading…</p>}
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
type Metric={metric:string;value:number|null;available:boolean}
export default function WebsiteOperations(){
 const allowed=useWebsiteAccess()
 const [rows,setRows]=useState<{id:string;reference:number;status:string;created_at:string}[]>([])
 const [metrics,setMetrics]=useState<Metric[]>([])
 const [selected,setSelected]=useState<string|null>(null)
 const [tick,setTick]=useState(0)
 const [tab,setTab]=useState<'requests'|'enquiries'|'payments'|'reports'|'pricing'>('requests')
 const [metricsError,setMetricsError]=useState(false)
 const [message,setMessage]=useState('Loading website requests…')
 useEffect(()=>{if(!allowed){setRows([]);return}let alive=true;supabase.rpc('website_request_list').then(({data,error})=>{if(!alive)return;setRows(error?[]:data||[]);setMessage(error?'Website records unavailable. Contact technical support.':'')});return()=>{alive=false}},[allowed,tick])
 useEffect(()=>{if(!allowed){setMetrics([]);return}let alive=true;supabase.rpc('website_overview_metrics').then(({data,error})=>{if(!alive)return;setMetricsError(!!error);setMetrics(error?[]:data||[])});return()=>{alive=false}},[allowed,tick])
 if(!websiteEnabled)return <div style={{padding:'24px 28px',color:'rgba(255,255,255,0.7)'}}>This module is not available in this environment.</div>
 if(!allowed)return <MfaGate/>
 return <section style={pageStyle}>
  <div style={titleStyle}>Website Operations</div>
  <div style={subtitleStyle}>Online reservation requests · staging</div>
  {metricsError&&<Callout tone="warn">Overview metrics unavailable. Contact technical support.</Callout>}
  <div style={{display:'grid',gap:'12px',margin:'16px 0',gridTemplateColumns:'repeat(auto-fill,minmax(210px,1fr))'}}>{metrics.map(m=><div key={m.metric} style={metricStyle}><div style={labelStyle}>{METRIC_LABELS[m.metric]||m.metric}</div>{m.available&&m.value!==null?<div style={{fontSize:'28px',fontWeight:800,color:'#F1F5F9',marginTop:'6px'}}>{m.value}</div>:<div style={{fontSize:'12px',fontStyle:'italic',color:'rgba(255,255,255,0.40)',marginTop:'10px'}}>Not available yet</div>}</div>)}</div>
  <div style={{display:'flex',gap:'8px',margin:'4px 0 16px',flexWrap:'wrap'}}><Btn tone={tab==='requests'?'gold':'ghost'} onClick={()=>setTab('requests')}>Requests</Btn><Btn tone={tab==='enquiries'?'gold':'ghost'} onClick={()=>setTab('enquiries')}>Enquiries</Btn><Btn tone={tab==='payments'?'gold':'ghost'} onClick={()=>setTab('payments')}>Payments</Btn><Btn tone={tab==='reports'?'gold':'ghost'} onClick={()=>setTab('reports')}>Reports</Btn><Btn tone={tab==='pricing'?'gold':'ghost'} onClick={()=>setTab('pricing')}>Pricing (owner)</Btn></div>
  {tab==='pricing'?<><PricingSettings/><StaffRecipients/><TechnicalAccess/></>:tab==='enquiries'?<EnquiriesTab onChanged={()=>setTick(t=>t+1)}/>:tab==='payments'?<PaymentsTab/>:tab==='reports'?<ReportsTab/>:<>{message&&<Callout tone="warn">{message}</Callout>}{selected&&<RequestDetail id={selected} onClose={()=>setSelected(null)} onChanged={()=>setTick(t=>t+1)}/>}
   <div style={panelStyle(0,18)}><table style={{width:'100%',textAlign:'left',borderCollapse:'collapse'}}><thead><tr style={{borderBottom:'1px solid rgba(255,255,255,0.08)'}}><th style={{padding:'0 12px 10px'}}>Reference</th><th style={{padding:'0 12px 10px'}}>Status</th><th style={{padding:'0 12px 10px'}}>Received</th></tr></thead><tbody>{rows.map(r=><tr key={r.reference} onClick={()=>setSelected(r.id)} style={{cursor:'pointer',borderBottom:'1px solid rgba(255,255,255,0.05)'}}><td style={{padding:'11px 12px',fontWeight:600,color:'rgba(255,215,0,0.80)'}}>{r.reference}</td><td style={{padding:'11px 12px'}}><Pill tone={statusTone(r.status)}>{r.status}</Pill></td><td style={{padding:'11px 12px'}}>{new Date(r.created_at).toLocaleString()}</td></tr>)}</tbody></table>{!message&&!rows.length&&<div style={{padding:'20px',textAlign:'center',color:'rgba(255,255,255,0.40)',fontSize:'12px'}}>No online requests.</div>}</div></>}
 </section>
}
