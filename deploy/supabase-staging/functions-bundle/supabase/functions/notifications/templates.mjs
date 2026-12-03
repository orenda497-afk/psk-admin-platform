// Message text is rendered at send time from database fields; it is never stored.
// Plain text only. Customer-supplied values are stripped of control characters so they cannot inject email headers or break lines.
const clean=(v,max=80)=>String(v??'').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const day=iso=>{const d=new Date(iso);return Number.isNaN(d.getTime())?'':d.toISOString().slice(0,10);};
const LABEL={accepted:{customer:'quotation accepted',staff:'Customer accepted quotation'},booking_confirmed:{customer:'booking confirmed',staff:'Online booking confirmed'},enquiry_received:{customer:'enquiry received',staff:'New website enquiry'}};
// Customer-facing names of enquiry kinds. Descriptive only: no promises about response times or prices.
const KIND={car_rental:'car rental enquiry',safari:'safari enquiry',movers:'moving enquiry',cross_border:'cross-border travel enquiry',service:'service enquiry',contact:'enquiry'};
const ENQ_REF=/^ENQ-[0-9]{4}-[0-9]{6}$/;
export const KNOWN_EVENTS=Object.keys(LABEL);
export function render({event,audience,channel,customerName,reference,pickup,returnAt,enquiryReference,enquiryKind}){
 if(!Object.hasOwn(LABEL,event)||!Object.hasOwn(LABEL[event],audience))return null;
 if(event==='enquiry_received')return renderEnquiry({audience,channel,customerName,enquiryReference,enquiryKind});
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

function renderEnquiry({audience,channel,customerName,enquiryReference,enquiryKind}){
 // The reference is only ever printed if it has the exact server-issued shape, so nothing customer-controlled can reach a subject line through it.
 if(typeof enquiryReference!=='string'||!ENQ_REF.test(enquiryReference))return null;
 const kind=Object.hasOwn(KIND,enquiryKind)?KIND[enquiryKind]:'enquiry';
 const name=clean(customerName)||'Customer';
 let subject,text;
 if(audience==='customer'){
  subject=`PSK Safaris: we received your ${kind} (${enquiryReference})`;
  text=`Hello ${name},\n\nThank you for contacting PSK Safaris & Car Rentals. We have received your ${kind}, reference ${enquiryReference}. A member of our team will be in touch.\n\nThis is an enquiry only: it is not a booking confirmation and no payment is due.\n\nPlease quote ${enquiryReference} if you contact us.`;
 }else{
  subject=`New website enquiry ${enquiryReference} (${kind})`;
  text=`New website enquiry ${enquiryReference} (${kind}) from ${name}.\nOpen Website Operations > Enquiries in the dashboard to read it.`;
 }
 return channel==='email'?{subject,text}:{text:`${subject}\n${text}`};
}
