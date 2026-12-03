import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {friendlyError} from './money'
import {Btn,Callout,panelStyle} from './ui'
type S={channel:'email'|'whatsapp';configured:boolean}
const LABEL={email:'Staff email address',whatsapp:'Staff WhatsApp number'} as const
// Owner only (enforced in the database with MFA). Addresses are write-only here: they are never read back to the browser.
export default function StaffRecipients(){
 const [st,setSt]=useState<S[]>([])
 const [vals,setVals]=useState<Record<string,string>>({})
 const [msg,setMsg]=useState('')
 const [tick,setTick]=useState(0)
 useEffect(()=>{let alive=true;supabase.rpc('website_staff_recipients').then(({data,error})=>{if(alive&&!error)setSt(data||[])});return()=>{alive=false}},[tick])
 const save=async(ch:string)=>{
  setMsg('')
  const {error}=await supabase.rpc('website_set_staff_recipient',{p_channel:ch,p_address:(vals[ch]||'').trim()})
  if(error){setMsg(friendlyError(error.message));return}
  setVals(v=>({...v,[ch]:''}));setTick(t=>t+1);setMsg('Saved.')
 }
 if(!st.length)return null
 return <div style={panelStyle(6)}>
  <b>Where staff notifications go</b>
  {st.map(s=><label key={s.channel} className="block text-sm">{LABEL[s.channel]} — {s.configured?'set (enter a new one to replace it)':'not set'}
   <span className="flex gap-2"><input value={vals[s.channel]||''} onChange={e=>setVals(v=>({...v,[s.channel]:e.target.value}))} maxLength={254} className="border rounded p-2 flex-1"/><Btn disabled={(vals[s.channel]||'').trim().length<3} onClick={()=>save(s.channel)}>Save</Btn></span></label>)}
  {msg&&<Callout tone="ok" role="status">{msg}</Callout>}
 </div>
}
