import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {websiteEnabled} from './WebsiteOperations'
import {Btn,Callout,labelStyle,metricStyle,pageStyle,panelStyle,subtitleStyle,titleStyle} from './ui'
// NEXORA8 technical workspace. Shows operational health (counts and times only) and two narrow maintenance actions.
// It never loads customers, messages, amounts or bookings, and the database refuses those calls to this role anyway.
export function useTechnicalAccess(){
 const [allowed,setAllowed]=useState(false)
 useEffect(()=>{
  if(!websiteEnabled)return
  let alive=true
  const check=async()=>{setAllowed(false);try{const {data,error}=await supabase.rpc('digital_can',{p_action:'system.health'});if(alive)setAllowed(!error&&data===true)}catch{if(alive)setAllowed(false)}}
  void check()
  const {data:sub}=supabase.auth.onAuthStateChange(()=>{setAllowed(false);setTimeout(()=>{if(alive)void check()},0)})
  return()=>{alive=false;sub.subscription.unsubscribe()}
 },[])
 return allowed
}
type H={checked_at:string;notifications_pending:number;notifications_failed:number;notifications_oldest_pending_seconds:number|null;last_payment_event_at:string|null;payment_events_last_hour:number;confirmations_needing_staff:number;expired_holds_unpurged:number;active_holds:number;technical_access_expires_at:string|null}
const age=(s:number|null)=>s===null?'—':s<120?`${s}s`:s<7200?`${Math.round(s/60)} min`:`${Math.round(s/3600)} h`
export default function TechnicalConsole(){
 const allowed=useTechnicalAccess()
 const [h,setH]=useState<H|null>(null)
 const [err,setErr]=useState('')
 const [msg,setMsg]=useState('')
 const [busy,setBusy]=useState(false)
 const [confirm,setConfirm]=useState<''|'holds'|'notes'>('')
 const [tick,setTick]=useState(0)
 useEffect(()=>{if(!allowed)return;let alive=true;supabase.rpc('system_health').then(({data,error})=>{if(!alive)return;if(error){setErr('Health data unavailable. Your access may have expired.');setH(null);return}setErr('');setH(data)});return()=>{alive=false}},[allowed,tick])
 const run=async(fn:string,what:string)=>{
  setBusy(true);setMsg('')
  const {data,error}=await supabase.rpc(fn)
  setBusy(false);setConfirm('')
  if(error){setMsg('That action was refused. Nothing was changed.');return}
  setMsg(`${what}: ${data} item(s).`);setTick(t=>t+1)
 }
 if(!allowed)return <div className="p-8">Technical console unavailable.</div>
 return <section style={{...pageStyle,display:"grid",gap:"16px"}}>
  <div style={titleStyle}>NEXORA8 technical console</div>
  <p style={subtitleStyle}>Operational health only. No customer, message or financial data is shown here. Every view and action is logged.</p>
  {err&&<Callout tone="bad" role="alert">{err}</Callout>}
  {h&&<>
   <div className="grid gap-3" style={{gridTemplateColumns:'repeat(auto-fill,minmax(220px,1fr))'}}>
    {[['Messages waiting',h.notifications_pending],['Messages failed',h.notifications_failed],['Oldest waiting message',age(h.notifications_oldest_pending_seconds)],['Payment events (last hour)',h.payment_events_last_hour],['Last payment event',h.last_payment_event_at?new Date(h.last_payment_event_at).toLocaleString():'none yet'],['Paid requests needing staff',h.confirmations_needing_staff],['Active holds',h.active_holds],['Expired holds not yet cleared',h.expired_holds_unpurged]].map(([k,v])=><div key={String(k)} style={metricStyle}><div style={labelStyle}>{k}</div><div style={{fontSize:String(v).length>8?"15px":"26px",fontWeight:800,color:"#17302A",marginTop:"6px",lineHeight:1.3}}>{String(v)}</div></div>)}
   </div>
   <p className="text-sm">Your technical access ends {h.technical_access_expires_at?new Date(h.technical_access_expires_at).toLocaleString():'(no end date)'}.</p>
   <Btn onClick={()=>setTick(t=>t+1)}>Refresh</Btn>
   <div style={panelStyle(10)}>
    <b>Maintenance</b>
    {confirm==='holds'
     ?<div>Clear expired vehicle holds now? Confirmed bookings are not affected. <Btn disabled={busy} onClick={()=>run('system_release_expired_holds','Holds cleared')}>Yes, clear</Btn> <Btn disabled={busy} onClick={()=>setConfirm('')}>Cancel</Btn></div>
     :<Btn disabled={busy} onClick={()=>setConfirm('holds')}>Clear expired holds…</Btn>}
    {confirm==='notes'
     ?<div>Re-queue messages that failed because of a system fault? Messages that failed for consent or a bad address are left alone. <Btn disabled={busy} onClick={()=>run('system_requeue_infrastructure_failures','Messages re-queued')}>Yes, re-queue</Btn> <Btn disabled={busy} onClick={()=>setConfirm('')}>Cancel</Btn></div>
     :<Btn disabled={busy} onClick={()=>setConfirm('notes')}>Re-queue system-fault failures…</Btn>}
    {msg&&<Callout tone="ok" role="status">{msg}</Callout>}
   </div>
  </>}
 </section>
}
