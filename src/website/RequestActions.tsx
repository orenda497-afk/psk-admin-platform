import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {kes,toMinor,friendlyError} from './money'
import {Btn,Callout,panelStyle} from './ui'
type Extra={code:string;label:string;minor:number}
// Staff approval. The server calculates every amount; this form only sends the agreed deposit and extra codes.
export default function RequestActions({id,version,onChanged}:{id:string;version:number;onChanged:()=>void}){
 const [extras,setExtras]=useState<Extra[]>([])
 const [picked,setPicked]=useState<string[]>([])
 const [deposit,setDeposit]=useState('')
 const [reason,setReason]=useState('')
 const [step,setStep]=useState<''|'approve'|'reject'>('')
 const [busy,setBusy]=useState(false)
 const [msg,setMsg]=useState('')
 useEffect(()=>{let alive=true;supabase.rpc('website_list_extras').then(({data,error})=>{if(alive&&!error)setExtras(data||[])});return()=>{alive=false}},[id])
 const depositMinor=toMinor(deposit)
 const run=async(fn:string,args:Record<string,unknown>)=>{
  setBusy(true);setMsg('')
  const {error}=await supabase.rpc(fn,args)
  setBusy(false)
  if(error){setMsg(friendlyError(error.message));return}
  setStep('');onChanged()
 }
 const toggle=(c:string)=>setPicked(p=>p.includes(c)?p.filter(x=>x!==c):[...p,c])
 return <div style={panelStyle(10)}>
  <b>Staff decision</b>
  {extras.length>0&&<div><div className="text-sm">Extras</div>{extras.map(e=><label key={e.code} className="block"><input type="checkbox" checked={picked.includes(e.code)} onChange={()=>toggle(e.code)}/> {e.label} ({kes(e.minor)})</label>)}</div>}
  <label className="block text-sm">Agreed booking deposit (KES, agreed with the customer)<input value={deposit} onChange={e=>{setDeposit(e.target.value);setStep('')}} inputMode="decimal" className="block border rounded p-2 w-full" placeholder="e.g. 5000"/></label>
  {step==='approve'
   ?<div>Approve this request with a deposit of <b>{depositMinor===null?'':kes(depositMinor)}</b>? The total and security deposit are calculated automatically, and the vehicle is held for the customer. <Btn disabled={busy||depositMinor===null} onClick={()=>run('website_approve_request',{p_id:id,p_version:version,p_agreed_deposit:depositMinor,p_extra_codes:picked})}>Yes, approve</Btn> <Btn disabled={busy} onClick={()=>setStep('')}>Cancel</Btn></div>
   :<Btn disabled={busy||depositMinor===null} onClick={()=>setStep('approve')}>Approve…</Btn>}
  <label className="block text-sm">Reason for rejecting<textarea value={reason} onChange={e=>{setReason(e.target.value);setStep(s=>s==='reject'?'':s)}} maxLength={500} rows={2} className="block border rounded p-2 w-full"/></label>
  {step==='reject'
   ?<div>Reject this request? The customer will not be offered a quotation. <Btn disabled={busy||!reason.trim()} onClick={()=>run('website_reject_request',{p_id:id,p_version:version,p_reason:reason.trim()})}>Yes, reject</Btn> <Btn disabled={busy} onClick={()=>setStep('')}>Cancel</Btn></div>
   :<Btn disabled={busy||!reason.trim()} onClick={()=>setStep('reject')}>Reject…</Btn>}
  {msg&&<Callout tone="bad" role="alert">{msg}</Callout>}
 </div>
}
