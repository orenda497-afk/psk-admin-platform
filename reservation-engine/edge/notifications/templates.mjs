// Message text is rendered at send time from database fields; it is never stored.
// Plain text only. Customer-supplied values are stripped of control characters so they cannot inject email headers or break lines.
const clean=(v,max=80)=>String(v??'').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const day=iso=>{const d=new Date(iso);return Number.isNaN(d.getTime())?'':d.toISOString().slice(0,10);};
const LABEL={accepted:{customer:'quotation accepted',staff:'Customer accepted quotation'},booking_confirmed:{customer:'booking confirmed',staff:'Online booking confirmed'}};
export const KNOWN_EVENTS=Object.keys(LABEL);
export function render({event,audience,channel,customerName,reference,pickup,returnAt}){
 if(!Object.hasOwn(LABEL,event)||!Object.hasOwn(LABEL[event],audience))return null;
 const ref=`#${Number.isSafeInteger(Number(reference))?Number(reference):''}`;
 const period=`${day(pickup)} to ${day(returnAt)}`;
 const name=clean(customerName)||'Customer';
 let subject,text;
 if(audience==='customer'){
  subject=`PSK Safaris: ${LABEL[event].customer} (request ${ref})`;
  text=event==='accepted'
   ?`Hello ${name},\n\nThank you for accepting our quotation for request ${ref} (${period}). Please complete your payment to secure the vehicle. Your booking is confirmed only after we receive and verify your payment.\n\nPSK Safaris & Car Rentals`
   :`Hello ${name},\n\nYour booking for request ${ref} (${period}) is confirmed. We have received and verified your payment. Thank you for choosing PSK Safaris & Car Rentals.`;
 }else{
  subject=`${LABEL[event].staff}: request ${ref}`;
  text=`${LABEL[event].staff}.\nRequest ${ref}, ${name}, ${period}.\nOpen Website Operations in the dashboard for details.`;
 }
 return channel==='email'?{subject,text}:{text:`${subject}\n${text}`};
}
