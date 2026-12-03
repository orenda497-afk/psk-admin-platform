import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {friendlyError} from './money'
import {Btn,Callout,Pill,panelStyle} from './ui'
type B={state:'confirmed'|'needs_staff';booking_id:string|null;reason:string|null;review:string|null;confirmed_at:string|null}|null
const REASON:Record<string,string>={
 vehicle_unavailable:'Paid in full, but the vehicle can no longer be allocated for these dates. Contact the customer: offer another vehicle or a refund.',
 late_payment:'Paid in full, but after the order expired. Decide whether to honour the booking or refund the customer.',
 error:'Paid in full, but the booking could not be created automatically. Technical support has been flagged; do not ask the customer to pay again.'}
// A booking is confirmed by the system only when verified payments cover the full amount. Staff can re-run the check or accept a verified late payment; they cannot mark a request paid.
export default function BookingPanel({id,refresh,onChanged}:{id:string;refresh:number;onChanged:()=>void}){
 const [b,setB]=useState<B|undefined>(undefined)
 const [err,setErr]=useState(false)
 const [step,setStep]=useState(false)
 const [busy,setBusy]=useState(false)
 const [msg,setMsg]=useState('')
 useEffect(()=>{let alive=true;supabase.rpc('website_request_booking',{p_id:id}).then(({data,error})=>{if(!alive)return;setErr(!!error);setB(error?undefined:data)});return()=>{alive=false}},[id,refresh])
 const run=async(honor:boolean)=>{
  setBusy(true);setMsg('')
  const {data,error}=await supabase.rpc('website_confirm_booking',{p_id:id,p_honor_late:honor})
  setBusy(false);setStep(false)
  if(error){setMsg(friendlyError(error.message));return}
  setMsg(data==='confirmed'?'Booking confirmed.':data==='not_paid'?'The verified payments do not yet cover the full amount.':data==='needs_staff'?'Still cannot be confirmed automatically.':'')
  onChanged()
 }
 if(err)return <div>Booking status unavailable.</div>
 if(b===undefined)return null
 if(b===null)return <div style={{...panelStyle(4),fontSize:"12px",opacity:0.8}}>Booking: not confirmed yet. It is confirmed automatically once verified payments cover the full amount.</div>
 return <div style={panelStyle(6)}>
  <b>Booking</b>
  {b.state==='confirmed'
   ?<div><Pill tone="ok">Confirmed</Pill>{b.confirmed_at?` on ${new Date(b.confirmed_at).toLocaleString()}`:''}.{b.review==='payment_reversed'&&<Callout tone="warn" role="alert"><b>Needs review:</b> a payment was refunded or disputed after confirmation. The booking has not been cancelled. Decide with finance.</Callout>}</div>
   :<Callout tone="warn" role="alert"><b>Needs staff:</b> {REASON[b.reason||'']||'Needs attention.'}
    <div style={{marginTop:"8px",display:"flex",gap:"8px",alignItems:"center",flexWrap:"wrap"}}>
     {b.reason==='late_payment'
      ?(step?<span>Honour this booking despite the late payment? <Btn disabled={busy} onClick={()=>run(true)}>Yes, honour</Btn> <Btn disabled={busy} onClick={()=>setStep(false)}>Cancel</Btn></span>:<Btn disabled={busy} onClick={()=>setStep(true)}>Honour late payment…</Btn>)
      :<Btn disabled={busy} onClick={()=>run(false)}>Try again</Btn>}
    </div></Callout>}
  {msg&&<Callout tone="ok" role="status">{msg}</Callout>}
 </div>
}
