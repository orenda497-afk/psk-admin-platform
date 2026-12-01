import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {kes} from './money'
import {toCsv,minorText} from './csv'
type Funnel={received:number;approved:number;rejected:number;expired:number;accepted_by_customer:number;confirmed:number;needs_staff:number;conversion_bps:number|null}
type Money={received_minor:number;refunded_minor:number;disputed_count:number;unreconciled_minor:number;flagged_payments:number;outstanding_count:number;outstanding_minor:number;confirmed_quoted_tax_minor:number;daily:{day:string;received_minor:number}[];by_vehicle:{vehicle_id:string;confirmed:number;quoted_total_minor:number;received_minor:number}[]}
const nairobi=(offsetDays:number)=>{const d=new Date(Date.now()+offsetDays*86400000);return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi'}).format(d)}
const validDay=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))
function download(name:string,text:string){
 const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url)
}
// Funnel needs dashboard access; money needs finance access. Each is enforced in the database; this screen only shows what it is allowed to load.
export default function ReportsTab(){
 const [from,setFrom]=useState(nairobi(-30))
 const [to,setTo]=useState(nairobi(0))
 const [f,setF]=useState<Funnel|null>(null)
 const [m,setM]=useState<Money|null>(null)
 const [moneyDenied,setMoneyDenied]=useState(false)
 const [err,setErr]=useState('')
 const ok=validDay(from)&&validDay(to)&&from<=to
 useEffect(()=>{
  if(!ok){setErr('Choose a valid date range (start on or before end).');return}
  setErr('');let alive=true
  supabase.rpc('website_funnel_report',{p_from:from,p_to:to}).then(({data,error})=>{if(!alive)return;if(error){setF(null);setErr('Report unavailable. Ranges are limited to one year.');return}setF(data)})
  supabase.rpc('website_money_report',{p_from:from,p_to:to}).then(({data,error})=>{if(!alive)return;setMoneyDenied(!!error);setM(error?null:data)})
  return()=>{alive=false}
 },[from,to,ok])
 const pct=(bps:number|null)=>bps===null?'—':`${(bps/100).toFixed(1)}%`
 return <div className="grid gap-4">
  <div className="flex gap-3 items-end flex-wrap">
   <label className="text-sm">From<input type="date" value={from} onChange={e=>setFrom(e.target.value)} className="block border rounded p-2"/></label>
   <label className="text-sm">To<input type="date" value={to} onChange={e=>setTo(e.target.value)} className="block border rounded p-2"/></label>
   <span className="text-sm opacity-70">Days are Nairobi time.</span>
  </div>
  {err&&<p role="alert">{err}</p>}
  {f&&<div className="rounded border p-3 grid gap-1">
   <b>Requests received in this period</b>
   <div>Received {f.received} · accepted by customer {f.accepted_by_customer} · approved {f.approved} · rejected {f.rejected} · expired {f.expired}</div>
   <div>Confirmed bookings <b>{f.confirmed}</b> ({pct(f.conversion_bps)} of received) · needs staff <b>{f.needs_staff}</b></div>
  </div>}
  {moneyDenied&&<p>Money reports are visible to finance and the owner only.</p>}
  {m&&<>
   <div className="rounded border p-3 grid gap-1">
    <b>Money (verified payments only)</b>
    <div>Received <b>{kes(m.received_minor)}</b> · refunded {kes(m.refunded_minor)} · disputed payments {m.disputed_count}</div>
    <div>Held but not counted (overpayments etc., needs review) <b>{kes(m.unreconciled_minor)}</b> across {m.flagged_payments} payment(s)</div>
    <div>Outstanding balances right now {kes(m.outstanding_minor)} across {m.outstanding_count} order(s)</div>
    <div className="text-sm opacity-70">Quoted tax on confirmed bookings {kes(m.confirmed_quoted_tax_minor)}. This is the quoted amount, not tax collected, and is not a tax return.</div>
   </div>
   <div className="rounded border p-3 grid gap-1">
    <div className="flex justify-between"><b>Received per day</b><button disabled={!m.daily.length} onClick={()=>download(`online-receipts_${from}_${to}.csv`,toCsv(['Day','Received (KES)'],m.daily.map(d=>[d.day,minorText(d.received_minor)])))}>Download CSV</button></div>
    {m.daily.length===0?<div className="text-sm opacity-70">No verified payments in this period.</div>:m.daily.map(d=><div key={d.day} className="text-sm">{d.day} · {kes(d.received_minor)}</div>)}
   </div>
   <div className="rounded border p-3 grid gap-1">
    <div className="flex justify-between"><b>Confirmed bookings by vehicle</b><button disabled={!m.by_vehicle.length} onClick={()=>download(`online-bookings-by-vehicle_${from}_${to}.csv`,toCsv(['Vehicle','Confirmed bookings','Quoted total (KES)','Received (KES)'],m.by_vehicle.map(v=>[v.vehicle_id,v.confirmed,minorText(v.quoted_total_minor),minorText(v.received_minor)])))}>Download CSV</button></div>
    {m.by_vehicle.length===0?<div className="text-sm opacity-70">No confirmed bookings in this period.</div>:m.by_vehicle.map(v=><div key={v.vehicle_id} className="text-sm">{v.vehicle_id.slice(0,8)} · {v.confirmed} booking(s) · quoted {kes(v.quoted_total_minor)} · received {kes(v.received_minor)}</div>)}
   </div>
  </>}
 </div>
}
