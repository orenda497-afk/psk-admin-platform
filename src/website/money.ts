// Amounts are stored as integer minor units (cents of KES). Never use floating point for stored values.
export const kes=(minor:number)=>'KES '+(minor/100).toLocaleString('en-KE',{minimumFractionDigits:2,maximumFractionDigits:2})
export function toMinor(input:string):number|null{
 const t=input.trim()
 if(!/^\d+(\.\d{1,2})?$/.test(t))return null
 const [w,f='']=t.split('.')
 const n=Number(w)*100+Number((f+'00').slice(0,2))
 return Number.isSafeInteger(n)?n:null
}
const ERRORS:Record<string,string>={
 'Forbidden':'You do not have permission to do this.',
 'No approved pricing policy':'Pricing has not been set up yet. Ask the owner to configure it first.',
 'No approved rate':'This vehicle has no approved daily rate yet. Ask the owner to set one.',
 'Invalid agreed deposit':'The deposit must be between 0 and the total.',
 'Unknown extra':'One of the selected extras is no longer approved. Reload and try again.',
 'Stale request':'This request has changed since you opened it. Reload and try again.',
 'Reason required':'Please enter a reason.',
 'Invalid rate':'Enter a valid daily rate.',
 'Invalid extra':'Enter a valid extra.'}
export const friendlyError=(m?:string)=>(m&&ERRORS[m])||'Something went wrong. Nothing was changed.'
