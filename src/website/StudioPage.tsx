import {useEffect,useState} from 'react'
import {Navigate} from 'react-router-dom'
import {supabase} from '../lib/supabase'
import {modulesAllowed} from './guard'
export const studioEnabled=modulesAllowed({flag:import.meta.env.VITE_PSK_STUDIO,psk_env:import.meta.env.VITE_PSK_ENV,supabase_url:import.meta.env.VITE_SUPABASE_URL})
// Studio access is decided by the database (digital_can('studio.read')): an active, authorised staff member with a signed-in session. The page never trusts the browser for permissions.
export function useStudioAccess(){
 const [allowed,setAllowed]=useState(false)
 useEffect(()=>{
  if(!studioEnabled)return
  let alive=true
  const check=async()=>{setAllowed(false);try{const {data,error}=await supabase.rpc('digital_can',{p_action:'studio.read'});if(alive)setAllowed(!error&&data===true)}catch{if(alive)setAllowed(false)}}
  void check()
  const {data:sub}=supabase.auth.onAuthStateChange(()=>{setAllowed(false);setTimeout(()=>{if(alive)void check()},0)})
  return()=>{alive=false;sub.subscription.unsubscribe()}
 },[])
 return allowed
}
// PSK Studio now lives inside Website Operations. The old /studio address keeps working and lands on the Studio tab.
export default function StudioPage(){return <Navigate to="/website-operations?tab=studio" replace/>}
