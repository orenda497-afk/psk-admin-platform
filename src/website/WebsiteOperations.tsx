import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
export const websiteEnabled = import.meta.env.VITE_WEBSITE_OPERATIONS === 'true'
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
export default function WebsiteOperations(){
 const allowed=useWebsiteAccess()
 const [rows,setRows]=useState<{reference:number;status:string;created_at:string}[]>([])
 const [message,setMessage]=useState('Loading website requests…')
 useEffect(()=>{if(!allowed){setRows([]);return}let alive=true;supabase.rpc('website_request_overview').then(({data,error})=>{if(!alive)return;setRows(error?[]:data||[]);setMessage(error?'Website records unavailable. Contact technical support.':'')});return()=>{alive=false}},[allowed])
 if(!allowed)return <div className="p-8">Website Operations unavailable.</div>
 return <section className="p-6"><h1 className="text-2xl font-bold">Website Operations</h1><p className="my-3">Online reservation requests · read-only staging view</p>{message&&<p>{message}</p>}<table className="w-full text-left"><thead><tr><th>Reference</th><th>Status</th><th>Received</th></tr></thead><tbody>{rows.map(r=><tr key={r.reference}><td>{r.reference}</td><td>{r.status}</td><td>{new Date(r.created_at).toLocaleString()}</td></tr>)}</tbody></table>{!message&&!rows.length&&<p>No online requests.</p>}</section>
}
