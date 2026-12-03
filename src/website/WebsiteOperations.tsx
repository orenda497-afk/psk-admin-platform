import {useEffect,useState} from 'react'
import {useSearchParams} from 'react-router-dom'
import {supabase} from '../lib/supabase'
import {modulesAllowed} from './guard'
import PricingSettings from './PricingSettings'
import StaffRecipients from './StaffRecipients'
import ReportsTab from './ReportsTab'
import TechnicalAccess from './TechnicalAccess'
import PaymentsTab from './PaymentsTab'
import EnquiriesTab from './EnquiriesTab'
import BookingsTab from './BookingsTab'
import OverviewTab from './OverviewTab'
import StudioPanel from './StudioPanel'
import MfaGate from './MfaGate'
import RequestDetail from './RequestDetail'
import {studioEnabled,useStudioAccess} from './StudioPage'
import {Callout,Pill,C,pageStyle,panelStyle,statusTone,titleStyle} from './ui'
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
// Sensitive areas (money, pricing, staff access) keep two-step verification. The database decides: digital_can(action) is true only for an authorised role at the verified (aal2) level.
function Sensitive({action,area,children}:{action:string;area:string;children:React.ReactNode}){
 const [ok,setOk]=useState<boolean|null>(null)
 useEffect(()=>{
  let alive=true
  const check=async()=>{try{const {data,error}=await supabase.rpc('digital_can',{p_action:action});if(alive)setOk(!error&&data===true)}catch{if(alive)setOk(false)}}
  void check()
  const {data:sub}=supabase.auth.onAuthStateChange(()=>{setTimeout(()=>{if(alive)void check()},0)})
  return()=>{alive=false;sub.subscription.unsubscribe()}
 },[action])
 if(ok===null)return <div style={{color:C.muted}}>Checking access…</div>
 return ok?<>{children}</>:<MfaGate area={area}/>
}
type Tab='overview'|'bookings'|'enquiries'|'studio'|'requests'|'payments'|'reports'|'pricing'
const TABS:{id:Tab;label:string;need:'any'|'bookings'|'studio'}[]=[
 {id:'overview',label:'Overview',need:'any'},{id:'bookings',label:'Bookings',need:'bookings'},{id:'enquiries',label:'Enquiries',need:'bookings'},
 {id:'studio',label:'PSK Studio',need:'studio'},{id:'requests',label:'Requests',need:'bookings'},{id:'payments',label:'Payments',need:'bookings'},{id:'reports',label:'Reports',need:'bookings'},{id:'pricing',label:'Pricing & access',need:'bookings'}]
function RequestsList({onChanged,tick}:{onChanged:()=>void;tick:number}){
 const [rows,setRows]=useState<{id:string;reference:number;status:string;created_at:string}[]>([])
 const [selected,setSelected]=useState<string|null>(null)
 const [message,setMessage]=useState('Loading website requests…')
 useEffect(()=>{let alive=true;supabase.rpc('website_request_list').then(({data,error})=>{if(!alive)return;setRows(error?[]:data||[]);setMessage(error?'Website records unavailable. Contact technical support.':'')});return()=>{alive=false}},[tick])
 const th:React.CSSProperties={padding:'0 12px 10px',fontSize:'11px',fontWeight:700,letterSpacing:'0.6px',textTransform:'uppercase',color:C.muted}
 return <>{message&&<Callout tone="warn">{message}</Callout>}{selected&&<RequestDetail id={selected} onClose={()=>setSelected(null)} onChanged={onChanged}/>}
  <div style={panelStyle(0,14)}><table style={{width:'100%',textAlign:'left',borderCollapse:'collapse'}}><thead><tr><th style={th}>Reference</th><th style={th}>Status</th><th style={th}>Received</th></tr></thead><tbody>{rows.map(r=><tr key={r.reference} onClick={()=>setSelected(r.id)} style={{cursor:'pointer',borderTop:`1px solid ${C.line}`}}><td style={{padding:'11px 12px',fontWeight:700,color:C.forest}}>{r.reference}</td><td style={{padding:'11px 12px'}}><Pill tone={statusTone(r.status)}>{r.status}</Pill></td><td style={{padding:'11px 12px'}}>{new Date(r.created_at).toLocaleString()}</td></tr>)}</tbody></table>{!message&&!rows.length&&<div style={{padding:'20px',textAlign:'center',color:C.muted}}>No online booking requests yet.</div>}</div></>
}
export default function WebsiteOperations(){
 const canBookings=useWebsiteAccess()
 const canStudio=useStudioAccess()
 const [params,setParams]=useSearchParams()
 const [tick,setTick]=useState(0)
 const [bookingStatus,setBookingStatus]=useState<string|undefined>()
 const requested=(params.get('tab')||'overview') as Tab
 const visible=TABS.filter(t=>t.need==='any'||(t.need==='bookings'&&canBookings)||(t.need==='studio'&&canStudio))
 const tab:Tab=visible.some(t=>t.id===requested)?requested:'overview'
 const go=(t:string,status?:string)=>{setBookingStatus(status);setParams({tab:t},{replace:false})}
 if(!websiteEnabled&&!studioEnabled)return <div style={{padding:'24px 28px',color:'rgba(255,255,255,0.8)'}}>This module is not available in this environment.</div>
 if(!canBookings&&!canStudio)return <section style={pageStyle}><div style={titleStyle}>Website Operations</div><Callout tone="warn">You do not have access to Website Operations. Ask the owner to grant your role access.</Callout></section>
 return <section style={pageStyle} data-testid="website-operations">
  <div style={{background:`linear-gradient(120deg,${C.forest} 0%,#14513F 100%)`,borderRadius:'16px',padding:'22px 26px',marginBottom:'18px',color:C.white,borderBottom:`4px solid ${C.gold}`,display:'flex',justifyContent:'space-between',alignItems:'center',gap:'16px',flexWrap:'wrap'}}>
   <div><div style={{fontSize:'26px',fontWeight:800,letterSpacing:'-0.5px'}}>Website Operations</div><div style={{fontSize:'13px',color:'#D6E6DA',marginTop:'2px'}}>Enquiries, website bookings and the photos &amp; videos on psksafariskenya.com</div></div>
   <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'1px',textTransform:'uppercase',color:C.gold}}>Staging</div>
  </div>
  <div role="tablist" style={{display:'flex',gap:'6px',margin:'0 0 18px',flexWrap:'wrap',borderBottom:`1px solid ${C.line}`,paddingBottom:'10px'}}>
   {visible.map(t=><button key={t.id} role="tab" aria-selected={tab===t.id} onClick={()=>go(t.id)} style={{padding:'8px 16px',borderRadius:'9px',fontSize:'13px',fontWeight:700,fontFamily:'inherit',cursor:'pointer',border:`1.5px solid ${tab===t.id?C.forest:'transparent'}`,background:tab===t.id?C.forest:'transparent',color:tab===t.id?C.white:C.forest}}>{t.label}</button>)}
  </div>
  {tab==='overview'&&<OverviewTab refresh={tick} go={go} canBookings={canBookings} canStudio={canStudio}/>}
  {tab==='bookings'&&<BookingsTab key={bookingStatus||'all'} initialStatus={bookingStatus} onChanged={()=>setTick(t=>t+1)}/>}
  {tab==='enquiries'&&<EnquiriesTab onChanged={()=>setTick(t=>t+1)}/>}
  {tab==='studio'&&<StudioPanel onChanged={()=>setTick(t=>t+1)}/>}
  {tab==='requests'&&<RequestsList tick={tick} onChanged={()=>setTick(t=>t+1)}/>}
  {tab==='payments'&&<Sensitive action="finance.read" area="Payments"><PaymentsTab/></Sensitive>}
  {tab==='reports'&&<Sensitive action="finance.read" area="Reports"><ReportsTab/></Sensitive>}
  {tab==='pricing'&&<Sensitive action="staff.manage" area="Pricing and staff access"><PricingSettings/><StaffRecipients/><TechnicalAccess/></Sensitive>}
 </section>
}
