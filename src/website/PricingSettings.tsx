import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {kes,toMinor,friendlyError} from './money'
import {Btn,Callout,panelStyle} from './ui'
type Config={policy:{tax_bps:number;security_minor:number;conditions_version:string}|null;extras:{code:string;label:string;minor:number;active:boolean}[];vehicles:{id:string;label:string;status:string;daily_minor:number|null}[]}
// Owner-only. Nothing is pre-filled: every rate, tax percentage and security deposit must be entered by the owner.
export default function PricingSettings(){
 const [cfg,setCfg]=useState<Config|null>(null)
 const [denied,setDenied]=useState(false)
 const [msg,setMsg]=useState('')
 const [rate,setRate]=useState<Record<string,string>>({})
 const [pct,setPct]=useState('');const [sec,setSec]=useState('');const [cond,setCond]=useState('')
 const [xc,setXc]=useState('');const [xl,setXl]=useState('');const [xm,setXm]=useState('')
 const load=()=>{supabase.rpc('website_pricing_config').then(({data,error})=>{if(error){setDenied(true);return}setCfg(data)})}
 useEffect(load,[])
 const run=async(fn:string,args:Record<string,unknown>,ok:string)=>{setMsg('');const {error}=await supabase.rpc(fn,args);if(error){setMsg(friendlyError(error.message));return}setMsg(ok);load()}
 if(denied)return <p>Pricing settings are available to the owner only.</p>
 if(!cfg)return <p>Loading…</p>
 const bps=(()=>{const t=pct.trim();if(!/^\d+(\.\d{1,2})?$/.test(t))return null;const n=Math.round(Number(t)*100);return n<=10000?n:null})()
 const secMinor=toMinor(sec);const xMinor=toMinor(xm)
 return <div className="grid gap-6">
  {msg&&<Callout tone="bad" role="alert">{msg}</Callout>}
  <section style={panelStyle(10,18)}><h2 style={{fontSize:'14px',fontWeight:700,color:'rgba(255,255,255,0.92)'}}>VAT, security deposit and conditions</h2>
   <p className="text-sm opacity-70">Current: {cfg.policy?`VAT ${(cfg.policy.tax_bps/100).toFixed(2)}% · security deposit ${kes(cfg.policy.security_minor)} · conditions ${cfg.policy.conditions_version}`:'Not set. Approvals are blocked until this is set.'}</p>
   <div className="grid gap-2" style={{maxWidth:420}}>
    <input className="border rounded p-2" placeholder="VAT % (as confirmed by PSK)" value={pct} onChange={e=>setPct(e.target.value)} inputMode="decimal"/>
    <input className="border rounded p-2" placeholder="Security deposit KES" value={sec} onChange={e=>setSec(e.target.value)} inputMode="decimal"/>
    <input className="border rounded p-2" placeholder="Conditions version (e.g. 2026-01)" value={cond} onChange={e=>setCond(e.target.value)}/>
    <Btn disabled={bps===null||secMinor===null||!cond.trim()} onClick={()=>{if(window.confirm('Activate these terms for all new approvals?'))run('website_activate_policy',{p_tax_bps:bps,p_security_minor:secMinor,p_conditions:cond.trim()},'Pricing policy activated.')}}>Activate policy</Btn>
   </div></section>
  <section style={panelStyle(10,18)}><h2 style={{fontSize:'14px',fontWeight:700,color:'rgba(255,255,255,0.92)'}}>Daily rates (VAT exclusive)</h2>
   {cfg.vehicles.map(v=>{const m=toMinor(rate[v.id]||'');return <div key={v.id} className="flex gap-2 items-center my-1 flex-wrap"><span style={{minWidth:200}}>{v.label}</span><span style={{minWidth:130}}>{v.daily_minor?kes(v.daily_minor):'No rate set'}</span><input className="border rounded p-1" placeholder="New daily rate KES" value={rate[v.id]||''} onChange={e=>setRate(r=>({...r,[v.id]:e.target.value}))} inputMode="decimal"/><Btn disabled={m===null||m===0} onClick={()=>run('website_set_vehicle_rate',{p_vehicle:v.id,p_daily_minor:m},'Rate saved.')}>Save</Btn></div>})}
  </section>
  <section style={panelStyle(10,18)}><h2 style={{fontSize:'14px',fontWeight:700,color:'rgba(255,255,255,0.92)'}}>Approved extras</h2>
   {cfg.extras.map(e=><div key={e.code} className="text-sm">{e.label} · {kes(e.minor)} · {e.active?'active':'inactive'} <Btn onClick={()=>run('website_set_extra',{p_code:e.code,p_label:e.label,p_minor:e.minor,p_active:!e.active},e.active?'Extra switched off.':'Extra switched on.')}>{e.active?'Switch off':'Switch on'}</Btn></div>)}
   <div className="grid gap-2 mt-2" style={{maxWidth:420}}>
    <input className="border rounded p-2" placeholder="Code (letters, numbers, underscore)" value={xc} onChange={e=>setXc(e.target.value)}/>
    <input className="border rounded p-2" placeholder="Label" value={xl} onChange={e=>setXl(e.target.value)}/>
    <input className="border rounded p-2" placeholder="Price KES" value={xm} onChange={e=>setXm(e.target.value)} inputMode="decimal"/>
    <Btn disabled={!/^[a-z0-9_]{1,40}$/.test(xc)||!xl.trim()||xMinor===null} onClick={()=>run('website_set_extra',{p_code:xc,p_label:xl.trim(),p_minor:xMinor,p_active:true},'Extra saved.')}>Add or update extra</Btn>
   </div></section>
 </div>
}
