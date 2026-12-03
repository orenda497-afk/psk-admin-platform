import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {Btn,Callout,Pill,C,labelStyle,panelStyle,statusTone} from './ui'
export type Dash={enquiries:{total:number;new:number;in_progress:number;answered:number;closed:number;spam:number;recent:{id:string;reference:string;kind:string;status:string;name:string;created_at:string}[]};requests:{awaiting_review:number;awaiting_customer_payment:number;rejected:number;expired:number};reservations:{confirmed:number;active:number;completed:number;cancelled:number;needs_staff:number};studio:{published_photos:number;published_videos:number;drafts:number}}
const KIND:Record<string,string>={car_rental:'Car rental',safari:'Safari',movers:'Movers',cross_border:'Cross-border',service:'Service',contact:'General'}
function Stat({label,value,tone,onClick}:{label:string;value:number|string;tone?:string;onClick?:()=>void}){
 const inner=<><div style={labelStyle}>{label}</div><div style={{fontSize:'30px',fontWeight:800,color:tone||C.forest,lineHeight:1.15,marginTop:'4px'}}>{value}</div></>
 const st:React.CSSProperties={background:C.white,border:`1px solid ${C.line}`,borderRadius:'12px',padding:'14px 16px',textAlign:'left',fontFamily:'inherit',cursor:onClick?'pointer':'default'}
 return onClick?<button onClick={onClick} style={st}>{inner}</button>:<div style={st}>{inner}</div>
}
const Group=({title,note,accent,children}:{title:string;note:string;accent:string;children:React.ReactNode})=><section style={{...panelStyle(10,16),borderTop:`4px solid ${accent}`}}><div><div style={{fontWeight:800,fontSize:'16px',color:C.forest}}>{title}</div><div style={{fontSize:'12px',color:C.muted}}>{note}</div></div><div style={{display:'grid',gap:'10px',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))'}}>{children}</div></section>
export default function OverviewTab({refresh,go,canBookings,canStudio}:{refresh:number;go:(tab:string,status?:string)=>void;canBookings:boolean;canStudio:boolean}){
 const [d,setD]=useState<Dash|null>(null)
 const [err,setErr]=useState(false)
 useEffect(()=>{if(!canBookings)return;let alive=true;supabase.rpc('website_dashboard').then(({data,error})=>{if(!alive)return;setErr(!!error);setD(error?null:data)});return()=>{alive=false}},[refresh,canBookings])
 const [sd,setSd]=useState<{photos:number;videos:number;pp:number;pv:number;drafts:number}|null>(null)
 useEffect(()=>{if(!canStudio||canBookings)return;let alive=true;supabase.rpc('studio_usage').then(({data,error})=>{const r=Array.isArray(data)?data[0]:null;if(alive&&!error&&r)setSd({photos:+r.photos,videos:+r.videos,pp:+r.published_photos,pv:+r.published_videos,drafts:+r.drafts})});return()=>{alive=false}},[refresh,canStudio,canBookings])
 return <div style={{display:'grid',gap:'16px'}}>
  {err&&<Callout tone="bad">The dashboard figures are unavailable right now. Nothing is shown rather than a guess.</Callout>}
  {canBookings&&!d&&!err&&<div style={{color:C.muted}}>Loading real figures…</div>}
  {d&&<>
   <div style={{display:'grid',gap:'16px',gridTemplateColumns:'repeat(auto-fit,minmax(340px,1fr))'}}>
    <Group title="Enquiries" note="People who asked a question. An enquiry is not a reservation." accent={C.gold}>
     <Stat label="Total enquiries" value={d.enquiries.total} onClick={()=>go('enquiries')}/>
     <Stat label="New" value={d.enquiries.new} tone="#8A5200" onClick={()=>go('enquiries')}/>
     <Stat label="In progress" value={d.enquiries.in_progress}/>
     <Stat label="Answered / closed" value={d.enquiries.answered+d.enquiries.closed}/>
    </Group>
    <Group title="Reservations" note="Bookings that are actually confirmed in the system." accent={C.forest}>
     <Stat label="Confirmed" value={d.reservations.confirmed} onClick={()=>go('bookings','confirmed')}/>
     <Stat label="In progress" value={d.reservations.active} onClick={()=>go('bookings','active')}/>
     <Stat label="Completed" value={d.reservations.completed} onClick={()=>go('bookings','completed')}/>
     <Stat label="Cancelled" value={d.reservations.cancelled} onClick={()=>go('bookings','cancelled')}/>
    </Group>
   </div>
   <Group title="Booking requests — not yet reservations" note="Waiting on PSK staff or on the customer. These become reservations only after payment is confirmed." accent="#B9C7BC">
    <Stat label="Pending review" value={d.requests.awaiting_review} tone="#8A5200" onClick={()=>go('bookings','pending')}/>
    <Stat label="Awaiting payment" value={d.requests.awaiting_customer_payment} onClick={()=>go('bookings','awaiting_payment')}/>
    <Stat label="Needs staff decision" value={d.reservations.needs_staff} tone={d.reservations.needs_staff?'#8C1D1D':undefined} onClick={()=>go('bookings','needs_staff')}/>
    <Stat label="Rejected / expired" value={d.requests.rejected+d.requests.expired}/>
   </Group>
   <div style={{display:'grid',gap:'16px',gridTemplateColumns:'repeat(auto-fit,minmax(340px,1fr))'}}>
    <section style={panelStyle(8,16)}>
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><div style={{fontWeight:800,fontSize:'16px',color:C.forest}}>Recent customer enquiries</div><Btn onClick={()=>go('enquiries')}>View all</Btn></div>
     {d.enquiries.recent.length?<div>{d.enquiries.recent.map(e=><div key={e.id} data-testid="recent-enquiry" style={{display:'flex',justifyContent:'space-between',gap:'10px',padding:'9px 0',borderTop:`1px solid ${C.line}`}}>
      <div><div style={{fontWeight:600}}>{e.name}</div><div style={{fontSize:'12px',color:C.muted}}>{e.reference} · {KIND[e.kind]||e.kind} · {new Date(e.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</div></div>
      <Pill tone={statusTone(e.status)}>{e.status.replace('_',' ')}</Pill></div>)}</div>
     :<div style={{color:C.muted,padding:'12px 0'}}>No enquiries have been received yet.</div>}
    </section>
    <StudioCard s={{photos:d.studio.published_photos,videos:d.studio.published_videos,drafts:d.studio.drafts}} go={go} canStudio={canStudio}/>
   </div>
  </>}
  {!canBookings&&canStudio&&sd&&<StudioCard s={{photos:sd.pp,videos:sd.pv,drafts:sd.drafts}} go={go} canStudio/>}
 </div>
}
function StudioCard({s,go,canStudio}:{s:{photos:number;videos:number;drafts:number};go:(t:string)=>void;canStudio:boolean}){
 return <section style={{...panelStyle(10,16),background:C.sage}}>
  <div style={{fontWeight:800,fontSize:'16px',color:C.forest}}>PSK Studio</div>
  <div style={{fontSize:'12px',color:C.muted}}>Photos and videos on the public website.</div>
  <div style={{display:'grid',gap:'10px',gridTemplateColumns:'repeat(3,1fr)'}}>
   <Stat label="Published photos" value={s.photos}/><Stat label="Published videos" value={s.videos}/><Stat label="Drafts" value={s.drafts}/>
  </div>
  {canStudio?<div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}><Btn tone="gold" onClick={()=>go('studio')}>Upload &amp; publish</Btn></div>:<div style={{fontSize:'12px',color:C.muted}}>Your role does not include Studio.</div>}
 </section>
}
