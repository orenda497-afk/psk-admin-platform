// Adapter for a dedicated, configured Supabase Auth client. No service keys in browser.
// Routine Website Operations and PSK Studio work needs only a signed-in, authorised session. Sensitive actions (staff administration, finance,
// refunds, system access) additionally need two-step verification (aal2). The browser check below is a convenience; the database (digital_can) is the authority.
export const SENSITIVE_ACTIONS = Object.freeze(['staff.manage', 'finance.read', 'refund.approve', 'refund.request', 'system.health', 'system.maintain'])
export function staffAuth(client) {
 async function check(action) {
  if (SENSITIVE_ACTIONS.includes(action)) {
   const {data,error}=await client.auth.mfa.getAuthenticatorAssuranceLevel();
   if(error||data?.currentLevel!=='aal2') return false;
  }
  const r=await client.rpc('digital_can',{p_action:action});
  return !r.error&&r.data===true;
 }
 return {
  async signIn(email,password){const r=await client.auth.signInWithPassword({email,password});if(r.error) throw Error('Sign-in failed');return r.data;},
  async factors(){const r=await client.auth.mfa.listFactors();if(r.error) throw Error('Unable to list factors');return r.data.totp;},
  async enroll(){const r=await client.auth.mfa.enroll({factorType:'totp'});if(r.error) throw Error('Enrollment failed');return r.data;},
  async verify(factorId,code){const r=await client.auth.mfa.challengeAndVerify({factorId,code});if(r.error) throw Error('Verification failed');return r.data;},
  check,
  async signOut(){const r=await client.auth.signOut();if(r.error) throw Error('Sign-out failed');}
 };
}
