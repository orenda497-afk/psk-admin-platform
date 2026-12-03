import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {Btn,Callout,panelStyle} from './ui'
// Two-step verification step-up. Routine Website Operations and PSK Studio work needs no second factor; only sensitive areas (finance, pricing and
// staff administration, technical access) require an aal2 session, so a password-only sign-in can step up here. Nothing is stored in the browser by this screen; codes are sent only to the sign-in service.
// Shown only when the person is signed in but not at the aal2 level; otherwise the page says it is unavailable.
type Step='checking'|'none'|'verify'|'offer'|'enroll'
export default function MfaGate({area='this area'}:{area?:string}={}){
 const [step,setStep]=useState<Step>('checking')
 const [factor,setFactor]=useState('')
 const [qr,setQr]=useState('')
 const [secret,setSecret]=useState('')
 const [code,setCode]=useState('')
 const [msg,setMsg]=useState('')
 const [busy,setBusy]=useState(false)
 useEffect(()=>{let alive=true
  ;(async()=>{
   try{
    const {data,error}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if(!alive)return
    if(error||!data||data.currentLevel!=='aal1'){setStep('none');return}
    if(data.nextLevel==='aal2'){
     const f=await supabase.auth.mfa.listFactors()
     const id=f.data?.totp?.[0]?.id
     if(!alive)return
     if(f.error||!id){setStep('none');return}
     setFactor(id);setStep('verify')
    }else setStep('offer')
   }catch{if(alive)setStep('none')}
  })()
  return()=>{alive=false}
 },[])
 const startEnroll=async()=>{setMsg('');setBusy(true)
  try{
   const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp'})
   if(error||!data){setMsg('Could not start set-up. Please try again.');return}
   setFactor(data.id);setQr(data.totp.qr_code);setSecret(data.totp.secret);setStep('enroll')
  }catch{setMsg('Could not start set-up. Please try again.')}finally{setBusy(false)}
 }
 const submit=async()=>{setMsg('');setBusy(true)
  try{
   const {error}=await supabase.auth.mfa.challengeAndVerify({factorId:factor,code:code.trim()})
   if(error){setMsg('That code was not accepted. Check the code and try again.');setCode('');return}
   // The access check re-runs on the sign-in event and the page then opens.
  }catch{setMsg('That code could not be checked. Please try again.')}finally{setBusy(false)}
 }
 if(step==='checking')return <div className="p-8">Checking access…</div>
 if(step==='none')return <div className="p-8">This area is unavailable for your account.</div>
 const codeBox=<div style={{display:'grid',gap:'8px',maxWidth:'260px'}}>
  <label>6-digit code<input aria-label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} className="w-full border rounded p-2"/></label>
  <Btn tone="gold" disabled={busy||code.length!==6} onClick={submit}>Verify</Btn>
 </div>
 return <section style={{...panelStyle(10,18),margin:'8px 0',maxWidth:'560px'}}>
  <h2 style={{fontSize:'15px',fontWeight:700}}>Two-step verification</h2>
  {step==='verify'&&<><p>Enter the code from your authenticator app to open {area}.</p>{codeBox}</>}
  {step==='offer'&&<><p>{area} handles money and staff access, so it needs two-step verification. Set it up once with an authenticator app.</p><Btn tone="gold" disabled={busy} onClick={startEnroll}>Set up two-step verification</Btn></>}
  {step==='enroll'&&<><p>Scan this code with your authenticator app, then enter the 6-digit code it shows.</p>
   <img alt="Authenticator set-up code" src={qr} style={{width:'180px',height:'180px',background:'#fff',padding:'6px',borderRadius:'8px'}}/>
   <p className="text-sm">Cannot scan? Enter this key in the app: <code>{secret}</code></p>{codeBox}</>}
  {msg&&<Callout tone="bad" role="alert">{msg}</Callout>}
 </section>
}
