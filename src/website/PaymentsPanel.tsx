import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {kes} from './money'
import {STATUS_LABEL,REVIEW_LABEL} from './paymentText'
import {Callout,Pill,panelStyle,statusTone} from './ui'
type Pay={at:string;provider:string;status:string;amount_minor:number;currency:string;counted_minor:number;review:string|null}
type Summary={amount_due_minor:number;paid_minor:number;outstanding_minor:number;order_expires_at:string;payments:Pay[]}|null
// Read-only. Payments appear here only after the server has verified them with the provider.
export default function PaymentsPanel({id,refresh}:{id:string;refresh:number}){
 const [s,setS]=useState<Summary|undefined>(undefined)
 const [err,setErr]=useState(false)
 useEffect(()=>{let alive=true;supabase.rpc('website_request_payments',{p_id:id}).then(({data,error})=>{if(!alive)return;setErr(!!error);setS(error?undefined:data)});return()=>{alive=false}},[id,refresh])
 if(err)return <div>Payment details unavailable.</div>
 if(s===undefined)return <div>Loading payments…</div>
 if(s===null)return null
 return <div style={panelStyle(4)}>
  <b>Payments</b>
  <div>Due now {kes(s.amount_due_minor)} · verified paid <b>{kes(s.paid_minor)}</b> · outstanding <b>{kes(s.outstanding_minor)}</b></div>
  {s.payments.length===0&&<div className="text-sm opacity-70">No verified payment events yet. Payments are confirmed by the payment provider, not by the customer's screen.</div>}
  {s.payments.map((p,i)=><div key={i} className="text-sm">{new Date(p.at).toLocaleString()} · <Pill tone={statusTone(p.status)}>{STATUS_LABEL[p.status]||p.status}</Pill> · {p.currency} {(p.amount_minor/100).toLocaleString('en-KE',{minimumFractionDigits:2})}{p.status==='succeeded'?` (counted ${kes(p.counted_minor)})`:''}{p.review&&<Callout tone="warn" role="alert"><b>Needs review:</b> {REVIEW_LABEL[p.review]||p.review}</Callout>}</div>)}
 </div>
}
