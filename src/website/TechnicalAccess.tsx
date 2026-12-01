import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {Btn,Callout,panelStyle} from './ui'
type M={user_id:string;active:boolean;expires_at:string}
type A={at:string;actor_role:string|null;action:string;detail:Record<string,unknown>}
const ERR:Record<string,string>={'Invalid grant':'Enter the user ID and a duration of 1 to 168 hours. You cannot grant yourself access.','Unknown user':'No user with that ID exists.','User already has a role':'That user already has another role. Technical access is only for separate technical accounts.'}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Owner only (database enforces owner + MFA). Technical access is always time-limited and every change is logged.
export default function TechnicalAccess(){
 const [members,setMembers]=useState<M[]>([])
 const [log,setLog]=useState<A[]>([])
 const [user,setUser]=useState('')
 const [hours,setHours]=useState('24')
 const [msg,setMsg]=useState('')
 const [tick,setTick]=useState(0)
 useEffect(()=>{let alive=true
  supabase.rpc('website_technical_members').then(({data,error})=>{if(alive&&!error)setMembers(data||[])})
  supabase.rpc('website_audit_log',{p_limit:20}).then(({data,error})=>{if(alive&&!error)setLog(data||[])})
  return()=>{alive=false}},[tick])
 const h=Number(hours)
 const valid=UUID.test(user.trim())&&Number.isInteger(h)&&h>=1&&h<=168
 const grant=async()=>{setMsg('');const {error}=await supabase.rpc('website_grant_technical_access',{p_user:user.trim(),p_hours:h});if(error){setMsg(ERR[error.message]||'Could not grant access. Nothing was changed.');return}setUser('');setTick(t=>t+1);setMsg('Access granted.')}
 const revoke=async(id:string)=>{setMsg('');const {error}=await supabase.rpc('website_revoke_technical_access',{p_user:id});if(error){setMsg('Could not revoke. Try again.');return}setTick(t=>t+1);setMsg('Access revoked.')}
 return <div style={panelStyle(10)}>
  <b>Technical access (NEXORA8)</b>
  <div className="text-sm opacity-70">Grants a separate technical account time-limited access to system health only. Copy the user ID from Supabase, Authentication, Users.</div>
  <div className="flex gap-2 flex-wrap items-end">
   <label className="text-sm flex-1">User ID<input value={user} onChange={e=>setUser(e.target.value)} className="block border rounded p-2 w-full" maxLength={36}/></label>
   <label className="text-sm">Hours (1–168)<input value={hours} onChange={e=>setHours(e.target.value)} inputMode="numeric" className="block border rounded p-2 w-28"/></label>
   <Btn disabled={!valid} onClick={grant}>Grant</Btn>
  </div>
  {members.map(m=><div key={m.user_id} className="text-sm">{m.user_id.slice(0,8)}… · {m.active?`active until ${new Date(m.expires_at).toLocaleString()}`:'ended'} {m.active&&<Btn onClick={()=>revoke(m.user_id)}>Revoke now</Btn>}</div>)}
  {msg&&<Callout tone="ok" role="status">{msg}</Callout>}
  {log.length>0&&<div><div className="text-sm font-bold">Recent activity (audit log)</div>{log.map((a,i)=><div key={i} className="text-xs">{new Date(a.at).toLocaleString()} · {a.actor_role||'—'} · {a.action}</div>)}</div>}
 </div>
}
