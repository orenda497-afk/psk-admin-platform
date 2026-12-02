// Environment gate shared by the edge functions. Fails CLOSED: any missing, malformed or inconsistent setting means "unavailable".
// Three independent facts must agree before a function serves traffic:
//   1. PSK_ENVIRONMENT ('staging' | 'production') and PSK_PROJECT_REF (the 20-letter project code) are set by the operator,
//   2. SUPABASE_URL, which the PLATFORM supplies to the function, is https://<PSK_PROJECT_REF>.supabase.co,
//   3. the marker row in the database (public.psk_environment) names the same environment and the same project code.
// A staging function can therefore never serve against the live project, and a production function never against staging, even if a secret is mis-pasted.
// Returns only fixed codes, never values.
export const LIVE_DASHBOARD_REF='svijjousbophivmgsftm';
const REF=/^[a-z]{20}$/;
export function checkEnvironment({environment,projectRef,supabaseUrl,marker,liveRef=LIVE_DASHBOARD_REF}){
 if(environment!=='staging'&&environment!=='production')return {ok:false,code:'environment_unset'};
 if(typeof projectRef!=='string'||!REF.test(projectRef))return {ok:false,code:'project_ref_invalid'};
 let host='';
 try{const u=new URL(supabaseUrl);if(u.protocol!=='https:')return {ok:false,code:'url_mismatch'};host=u.hostname;}catch{return {ok:false,code:'url_mismatch'};}
 if(host!==`${projectRef}.supabase.co`)return {ok:false,code:'url_mismatch'};
 if(environment==='staging'&&projectRef===liveRef)return {ok:false,code:'staging_is_live'};
 if(environment==='production'&&projectRef!==liveRef)return {ok:false,code:'production_not_live'};
 if(!marker||marker.name!==environment||marker.project_ref!==projectRef)return {ok:false,code:'marker_mismatch'};
 return {ok:true,code:'ok'};
}
// Caches a SUCCESS for five minutes and a failure for ten seconds, so a fixed setting recovers quickly and a broken one cannot hammer the database.
export function createEnvironmentGate({environment,projectRef,supabaseUrl,fetchMarker,now=()=>Date.now()}){
 let cached=null,until=0;
 return async function gate(){
  if(cached&&now()<until)return cached;
  let marker=null;
  try{marker=await fetchMarker();}catch{marker=null;}
  cached=checkEnvironment({environment,projectRef,supabaseUrl,marker});
  until=now()+(cached.ok?300000:10000);
  return cached;
 };
}
