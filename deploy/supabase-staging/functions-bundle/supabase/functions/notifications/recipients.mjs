// Recipient policy for outgoing email. On STAGING the worker may only send to an explicit list of controlled test addresses, so a test can never notify
// PSK staff or a real customer by accident. An empty list on staging blocks everything (fail closed). Production may leave the list empty (unrestricted).
// Entries: an exact address (tester@example.com) or a whole domain written as @example.com. Matching is case-insensitive. Never logs addresses.
export function createRecipientPolicy({environment,allowList}){
 const entries=(Array.isArray(allowList)?allowList:String(allowList??'').split(',')).map(s=>String(s).trim().toLowerCase()).filter(Boolean);
 const valid=entries.filter(e=>/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(e)||/^@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(e));
 const restricted=environment!=='production'||valid.length>0;
 return {
  restricted,
  allows(address){
   if(!restricted)return true;
   if(typeof address!=='string')return false;
   const a=address.trim().toLowerCase();
   if(!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(a))return false;
   return valid.some(e=>e.startsWith('@')?a.endsWith(e):a===e);
  }
 };
}
