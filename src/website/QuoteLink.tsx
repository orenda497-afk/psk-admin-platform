import {useState} from 'react'
import {supabase} from '../lib/supabase'
import {kes,friendlyError} from './money'
import {Btn,Callout,panelStyle} from './ui'
type LinkState={expires_at:string;used_at:string|null}|null
type Order={amount_minor:number;status:string;expires_at:string}|null
const BASE=(import.meta.env.VITE_PUBLIC_QUOTE_BASE_URL as string|undefined)?.replace(/\/+$/,'')
// Staff creates the customer's secure quotation link. The raw token is shown once and never stored or reloaded.
export default function QuoteLink({id,version,link,order,onChanged}:{id:string;version:number;link:LinkState;order:Order;onChanged:()=>void}){
 const [issued,setIssued]=useState<{token:string;expires_at:string}|null>(null)
 const [busy,setBusy]=useState(false)
 const [msg,setMsg]=useState('')
 const [copied,setCopied]=useState(false)
 const create=async()=>{
  if(link&&!link.used_at&&!window.confirm('Creating a new link stops the previous link from working. Continue?'))return
  setBusy(true);setMsg('');setCopied(false)
  const {data,error}=await supabase.rpc('website_issue_quote_link',{p_id:id,p_version:version})
  setBusy(false)
  if(error){setMsg(friendlyError(error.message));return}
  setIssued(data);onChanged()
 }
 const url=issued?(BASE?`${BASE}/quote/${issued.token}`:issued.token):''
 const copy=async()=>{try{await navigator.clipboard.writeText(url);setCopied(true)}catch{setMsg('Copy failed. Select the text and copy it manually.')}}
 return <div style={panelStyle(6)}>
  <b>Customer quotation link</b>
  {order?<div>Customer accepted. Payment order for <b>{kes(order.amount_minor)}</b> prepared (payment not started) · valid until {new Date(order.expires_at).toLocaleString()}</div>
   :<>
    <div>{link?(link.used_at?'Link used.':`A link is active until ${new Date(link.expires_at).toLocaleString()}.`):'No link has been created yet.'} The customer cannot pay before this approved quotation is accepted.</div>
    <Btn disabled={busy} onClick={create}>{link?'Create replacement link':'Create customer link'}</Btn>
   </>}
  {issued&&<div>
   <div className="text-sm">{BASE?'Send this link to the customer. It is shown only once, works once, and stops working at '+new Date(issued.expires_at).toLocaleString()+'.':'Public quote page address is not configured. This is the one-time token; it works once and stops at '+new Date(issued.expires_at).toLocaleString()+'.'}</div>
   <input readOnly value={url} onFocus={e=>e.currentTarget.select()} className="border rounded p-2 w-full"/>
   <Btn onClick={copy}>{copied?'Copied':'Copy'}</Btn>
  </div>}
  {msg&&<Callout tone="bad" role="alert">{msg}</Callout>}
 </div>
}
