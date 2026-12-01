import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {friendlyError} from './money'
type C={id:string;event:string;channel:string;audience:string;status:string;attempts:number;created_at:string;sent_at:string|null;error:string|null}
const EVENT:Record<string,string>={accepted:'Quotation accepted',booking_confirmed:'Booking confirmed'}
const STATUS:Record<string,string>={pending:'Queued',sent:'Sent',failed:'Failed'}
const ERROR:Record<string,string>={
 no_recipient:'No address on file. Staff addresses are set by the owner.',
 no_consent:'Customer has not agreed to WhatsApp messages.',
 max_attempts:'Gave up after repeated attempts.',
 invalid_address:'The address was rejected.',
 unknown_event:'Unknown message type.',
 no_sender:'This channel is not connected yet.'}
// Read-only history of messages queued for a request (no addresses, no message text). Failed messages can be re-queued by staff.
export default function CommunicationsPanel({id,refresh}:{id:string;refresh:number}){
 const [rows,setRows]=useState<C[]|undefined>(undefined)
 const [err,setErr]=useState(false)
 const [busy,setBusy]=useState('')
 const [msg,setMsg]=useState('')
 const [n,setN]=useState(0)
 useEffect(()=>{let alive=true;supabase.rpc('website_request_communications',{p_id:id}).then(({data,error})=>{if(!alive)return;setErr(!!error);setRows(error?undefined:data)});return()=>{alive=false}},[id,refresh,n])
 const retry=async(nid:string)=>{
  setBusy(nid);setMsg('')
  const {error}=await supabase.rpc('website_retry_notification',{p_id:nid})
  setBusy('')
  if(error){setMsg(friendlyError(error.message));return}
  setN(x=>x+1)
 }
 if(err)return <div>Communications unavailable.</div>
 if(rows===undefined||rows.length===0)return null
 return <div className="rounded border p-3 grid gap-1">
  <b>Communications</b>
  {rows.map(r=><div key={r.id} className="text-sm">
   {EVENT[r.event]||r.event} · {r.audience==='customer'?'to customer':'to staff'} · {r.channel} · <b>{STATUS[r.status]||r.status}</b>
   {r.sent_at&&` ${new Date(r.sent_at).toLocaleString()}`}
   {r.status==='failed'&&<span role="alert"> — {ERROR[r.error||'']||'Delivery failed.'} <button disabled={busy===r.id} onClick={()=>retry(r.id)}>Try again</button></span>}
   {r.status==='pending'&&r.error&&' (retrying)'}
  </div>)}
  {msg&&<p role="alert">{msg}</p>}
 </div>
}
