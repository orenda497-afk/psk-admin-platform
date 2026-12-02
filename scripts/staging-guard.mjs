// Fail-closed settings check for the STAGING dashboard build (`npm run build:staging`). The repository's .env holds the LIVE project's public values, and
// Vite silently falls back to .env for any variable that is not set. This check therefore requires every staging value to be supplied explicitly in the
// build environment and refuses anything that could point at the live project or carry a secret. It never prints a value.
export const LIVE_DASHBOARD_REF='svijjousbophivmgsftm';
function jwtPayload(t){try{return JSON.parse(Buffer.from(t.split('.')[1],'base64url').toString('utf8'));}catch{return null;}}
export function stagingEnvProblems(env,liveRef=LIVE_DASHBOARD_REF){
 const p=[];
 const ref=env.VITE_STAGING_PROJECT_REF,url=env.VITE_SUPABASE_URL,key=env.VITE_SUPABASE_ANON_KEY;
 if(!ref||!/^[a-z]{20}$/.test(ref))p.push('VITE_STAGING_PROJECT_REF must be set to the 20-letter staging project code');
 if(!url)p.push('VITE_SUPABASE_URL must be set explicitly (it must not fall back to .env)');
 if(!key)p.push('VITE_SUPABASE_ANON_KEY must be set explicitly (it must not fall back to .env)');
 if(env.VITE_WEBSITE_OPERATIONS!=='true')p.push('VITE_WEBSITE_OPERATIONS must be "true" for the staging dashboard');
 if(ref===liveRef)p.push('VITE_STAGING_PROJECT_REF is the LIVE dashboard project');
 if(url){
  let host='';try{const u=new URL(url);host=u.hostname;if(u.protocol!=='https:')p.push('VITE_SUPABASE_URL must be https');}catch{p.push('VITE_SUPABASE_URL is not a valid address');}
  if(ref&&host&&host!==`${ref}.supabase.co`)p.push('VITE_SUPABASE_URL does not match VITE_STAGING_PROJECT_REF');
  if(host.includes(liveRef)||url.includes(liveRef))p.push('VITE_SUPABASE_URL points at the LIVE dashboard project');
 }
 if(key){
  if(/^sb_secret_/.test(key))p.push('VITE_SUPABASE_ANON_KEY is a secret key: only the public (anon/publishable) key may be used');
  const j=jwtPayload(key);
  if(key.split('.').length===3&&!j)p.push('VITE_SUPABASE_ANON_KEY is not a valid key');
  if(j&&j.role&&j.role!=='anon')p.push('VITE_SUPABASE_ANON_KEY is not the public anon key');
  if(j&&j.ref&&ref&&j.ref!==ref)p.push('VITE_SUPABASE_ANON_KEY belongs to a different project than VITE_STAGING_PROJECT_REF');
  if(j&&j.ref===liveRef)p.push('VITE_SUPABASE_ANON_KEY belongs to the LIVE dashboard project');
 }
 return p;
}
export function assertStagingEnv(env){
 const p=stagingEnvProblems(env);
 if(p.length)throw new Error('Refusing to build the staging dashboard:\n - '+p.join('\n - '));
}
