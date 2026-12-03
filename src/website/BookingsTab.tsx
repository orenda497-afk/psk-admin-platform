import {useCallback,useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import RequestDetail from './RequestDetail'
import {kes} from './money'
import {Btn,Callout,Pill,C,inputStyle,labelStyle,panelStyle,statusTone} from './ui'
export type BookingRow={id:string;reference:number;customer_name:string|null;customer_email:string|null;customer_phone:string|null;vehicle:string;pickup:string;return_at:string;request_status:string;booking_id:string|null;booking_status:string|null;display_status:string;quote_total:number|null;paid_minor:number;created_at:string;total_count:number}
export const STATUS_LABEL:Record<string,string>={pending:'Pending review',awaiting_payment:'Awaiting payment',needs_staff:'Needs staff decision',confirmed:'Confirmed',active:'In progress',completed:'Completed',cancelled:'Cancelled',rejected:'Rejected',expired:'Expired'}
const FILTERS=['pending','awaiting_payment','needs_staff','confirmed','active','completed','cancelled','rejected','expired']
const NEXT:Record<string,{to:string;label:string}[]>={confirmed:[{to:'active',label:'Mark trip started'},{to:'cancelled',label:'Cancel booking'}],active:[{to:'completed',label:'Mark completed'},{to:'cancelled',label:'Cancel booking'}]}
const PAGE=15
const when=(s:string)=>new Date(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
const th:React.CSSProperties={padding:'0 12px 10px',fontSize:'11px',fontWeight:700,letterSpacing:'0.6px',textTransform:'uppercase',color:C.muted}
const td:React.CSSProperties={padding:'12px',borderTop:`1px solid ${C.line}`,verticalAlign:'top'}
export default function BookingsTab({onChanged,initialStatus}:{onChanged?:()=>void;initialStatus?:string}){
 const [rows,setRows]=useState<BookingRow[]>([])
 const [search,setSearch]=useState('')
 const [q,setQ]=useState('')
 const [status,setStatus]=useState(initialStatus||'')
 const [page,setPage]=useState(0)
 const [sel,setSel]=useState<string|null>(null)
 const [err,setErr]=useState('')
 const [loading,setLoading]=useState(true)
 const [confirm,setConfirm]=useState<{id:string;to:string;label:string}|null>(null)
 const [note,setNote]=useState<{tone:'ok'|'bad';text:string}|null>(null)
 const load=useCallback(()=>{
  setLoading(true)
  supabase.rpc('website_bookings',{p_search:q||null,p_status:status||null,p_limit:PAGE,p_offset:page*PAGE}).then(({data,error})=>{setLoading(false);if(error){setErr('Bookings are unavailable right now.');setRows([]);return}setErr('');setRows(data||[])})
 },[q,status,page])
 useEffect(()=>{load()},[load])
 const total=rows[0]?.total_count??0
 const sr=rows.find(r=>r.id===sel)
 const change=async(r:BookingRow,to:string)=>{
  setNote(null);const {error}=await supabase.rpc('website_booking_set_status',{p_request:r.id,p_status:to})
  setConfirm(null)
  if(error){setNote({tone:'bad',text:error.message==='Forbidden'?'You do not have permission to change booking status.':'That change is not allowed for this booking.'});return}
  setNote({tone:'ok',text:`Booking #${r.reference} is now ${STATUS_LABEL[to]?.toLowerCase()||to}.`});load();onChanged?.()
 }
 return <div data-testid="bookings-tab">
  <div style={{...panelStyle(10,14),marginBottom:'14px'}}>
   <form onSubmit={e=>{e.preventDefault();setPage(0);setQ(search.trim())}} style={{display:'flex',gap:'10px',flexWrap:'wrap',alignItems:'end'}}>
    <label style={{...labelStyle,flex:'1 1 240px'}}>Search<input value={search} maxLength={100} onChange={e=>setSearch(e.target.value)} placeholder="Customer name, email, phone, vehicle or #reference" style={{...inputStyle,marginTop:'4px'}}/></label>
    <label style={{...labelStyle,flex:'0 0 200px'}}>Status<select value={status} onChange={e=>{setPage(0);setStatus(e.target.value)}} style={{...inputStyle,marginTop:'4px'}}><option value="">All statuses</option>{FILTERS.map(f=><option key={f} value={f}>{STATUS_LABEL[f]}</option>)}</select></label>
    <Btn tone="gold" type="submit">Search</Btn>
    {(q||status)&&<Btn onClick={()=>{setSearch('');setQ('');setStatus('');setPage(0)}}>Clear</Btn>}
   </form>
   <div style={{fontSize:'12px',color:C.muted}}>Only a booking with status <b>Confirmed</b>, <b>In progress</b> or <b>Completed</b> is a reservation. Pending, awaiting-payment and rejected rows are requests, not reservations.</div>
  </div>
  {err&&<Callout tone="bad">{err}</Callout>}
  {note&&<div style={{margin:'0 0 12px'}}><Callout tone={note.tone} role="status">{note.text}</Callout></div>}
  {sr&&<div style={{...panelStyle(10,16),marginBottom:'14px',borderLeft:`4px solid ${C.gold}`}} data-testid="booking-detail">
   <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'8px',flexWrap:'wrap'}}>
    <div style={{fontWeight:800,fontSize:'16px',color:C.forest}}>Booking #{sr.reference} <Pill tone={statusTone(sr.display_status)}>{STATUS_LABEL[sr.display_status]||sr.display_status}</Pill></div>
    <Btn onClick={()=>{setSel(null);setConfirm(null)}}>Close</Btn>
   </div>
   <div style={{display:'grid',gap:'12px',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))'}}>
    <div><div style={labelStyle}>Customer</div><div style={{fontWeight:600}}>{sr.customer_name||'No contact details'}</div><div>{sr.customer_email||''}</div><div>{sr.customer_phone||''}</div></div>
    <div><div style={labelStyle}>Booking</div><div>{sr.vehicle}</div><div>{when(sr.pickup)} → {when(sr.return_at)}</div></div>
    <div><div style={labelStyle}>Money (KES)</div><div>Quoted: {sr.quote_total!=null?kes(sr.quote_total):'No quotation yet'}</div><div>Received: {kes(sr.paid_minor)}</div></div>
   </div>
   {NEXT[sr.display_status]&&<div style={{display:'flex',gap:'8px',flexWrap:'wrap',alignItems:'center'}}>
    {NEXT[sr.display_status].map(n=><Btn key={n.to} tone={n.to==='cancelled'?'danger':'gold'} onClick={()=>setConfirm({id:sr.id,to:n.to,label:n.label})}>{n.label}</Btn>)}
    {confirm?.id===sr.id&&<span style={{display:'flex',gap:'8px',alignItems:'center'}}><b>{confirm.label}?</b><Btn tone={confirm.to==='cancelled'?'danger':'gold'} onClick={()=>void change(sr,confirm.to)}>Yes, {confirm.label.toLowerCase()}</Btn><Btn onClick={()=>setConfirm(null)}>No</Btn></span>}
   </div>}
   <RequestDetail id={sr.id} onClose={()=>setSel(null)} onChanged={()=>{load();onChanged?.()}}/>
  </div>}
  <div style={{...panelStyle(0,14),overflowX:'auto'}}>
   <table style={{width:'100%',textAlign:'left',borderCollapse:'collapse',minWidth:'760px'}}>
    <thead><tr><th style={th}>Ref</th><th style={th}>Customer</th><th style={th}>Vehicle</th><th style={th}>Dates</th><th style={th}>Status</th><th style={th}>Quoted</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id} data-testid="booking-row" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter')setSel(r.id)}} onClick={()=>setSel(r.id)} style={{cursor:'pointer',background:sel===r.id?C.sage:undefined}}>
     <td style={{...td,fontWeight:700,color:C.forest}}>#{r.reference}</td>
     <td style={td}><div style={{fontWeight:600}}>{r.customer_name||'—'}</div><div style={{fontSize:'12px',color:C.muted}}>{r.customer_email||r.customer_phone||''}</div></td>
     <td style={td}>{r.vehicle}</td>
     <td style={td}>{when(r.pickup)} → {when(r.return_at)}</td>
     <td style={td}><Pill tone={statusTone(r.display_status)}>{STATUS_LABEL[r.display_status]||r.display_status}</Pill></td>
     <td style={td}>{r.quote_total!=null?kes(r.quote_total):'—'}</td></tr>)}</tbody>
   </table>
   {!loading&&!err&&!rows.length&&<div style={{padding:'28px',textAlign:'center',color:C.muted}}>{q||status?'No bookings match these filters.':'No website booking requests yet.'}</div>}
   {loading&&<div style={{padding:'16px',color:C.muted}}>Loading…</div>}
   {total>PAGE&&<div style={{display:'flex',gap:'8px',alignItems:'center',paddingTop:'12px'}}><Btn disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</Btn><span style={{fontSize:'12px',color:C.muted}}>Page {page+1} of {Math.ceil(total/PAGE)} · {total} total</span><Btn disabled={(page+1)*PAGE>=total} onClick={()=>setPage(p=>p+1)}>Next</Btn></div>}
  </div>
 </div>
}
