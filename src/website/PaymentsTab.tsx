import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {kes} from './money'
import {STATUS_LABEL,REVIEW_LABEL} from './paymentText'
import {Pill,panelStyle,statusTone} from './ui'
type Row={payment_id:string;reference:number;provider:string;gateway_ref:string;status:string;amount_minor:number;currency:string;counted_minor:number;review:string|null;occurred_at:string;order_amount_minor:number;outstanding_minor:number}
// Finance/owner only (finance.read + MFA, enforced in the database).
export default function PaymentsTab(){
 const [rows,setRows]=useState<Row[]|null>(null)
 const [denied,setDenied]=useState(false)
 useEffect(()=>{let alive=true;supabase.rpc('website_payments_list').then(({data,error})=>{if(!alive)return;if(error){setDenied(true);return}setRows(data||[])});return()=>{alive=false}},[])
 if(denied)return <p>Online payments are visible to finance and the owner only.</p>
 if(!rows)return <p>Loading…</p>
 if(!rows.length)return <p>No online payment events yet.</p>
 return <div style={{...panelStyle(0,18),overflowX:"auto"}}><table style={{width:"100%",textAlign:"left",borderCollapse:"collapse"}}><thead><tr><th>Date</th><th>Request</th><th>Provider</th><th>Gateway ref</th><th>Status</th><th>Amount</th><th>Counted</th><th>Outstanding</th><th>Review</th></tr></thead><tbody>
  {rows.map(r=><tr key={r.payment_id}><td>{new Date(r.occurred_at).toLocaleString()}</td><td>#{r.reference}</td><td>{r.provider}</td><td>{r.gateway_ref}</td><td><Pill tone={statusTone(r.status)}>{STATUS_LABEL[r.status]||r.status}</Pill></td><td>{r.currency} {(r.amount_minor/100).toLocaleString('en-KE',{minimumFractionDigits:2})}</td><td>{r.status==='succeeded'?kes(r.counted_minor):'—'}</td><td>{kes(r.outstanding_minor)}</td><td style={{color:"rgba(255,183,77,0.95)"}}>{r.review?REVIEW_LABEL[r.review]||r.review:''}</td></tr>)}
 </tbody></table></div>
}
