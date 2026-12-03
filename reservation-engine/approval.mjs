import {quote} from './pricing.mjs';
// Domain contract: trusted server inputs only; persist transitions atomically with version checks.
export function approve(request, terms, actor, now, hold) {
 if(actor?.bookingManage!==true || !actor.id) throw Error('Forbidden');
 if(request.status!=='requested') throw Error('Invalid state');
 if(!hold?.id || hold.requestId!==request.id || hold.vehicleId!==request.vehicleId || hold.start!==request.start || hold.end!==request.end || !(Date.parse(hold.expiresAt)>now)) throw Error('Valid allocation required');
 if(terms.policy?.taxMode!=='exclusive') throw Error('VAT exclusive required');
 if(terms.policy?.depositBps===undefined || terms.policy?.securityMinor===undefined) throw Error('Deposit agreement required');
 const amounts=quote({start:request.start,end:request.end,rate:terms.rate,policy:terms.policy,extras:terms.extras});
 if(!Number.isSafeInteger(terms.agreedDepositMinor)||terms.agreedDepositMinor<0||terms.agreedDepositMinor>amounts.total) throw Error('Invalid agreed deposit');
 if(!terms.conditionsVersion) throw Error('Approved conditions required');
 return {...request,status:'approved',approvedBy:actor.id,approvedAt:new Date(now).toISOString(),holdId:hold.id,expiresAt:hold.expiresAt,conditionsVersion:terms.conditionsVersion,amounts:{...amounts,deposit:terms.agreedDepositMinor,dueNow:terms.agreedDepositMinor+amounts.securityDeposit}};
}
export function paymentEligibility(record,now,hold){
 return record?.status==='approved' && Date.parse(record.expiresAt)>now && hold?.id===record.holdId && hold.requestId===record.id && Date.parse(hold.expiresAt)>now && Number.isSafeInteger(record.amounts?.dueNow) && record.amounts.dueNow>0;
}
export function reject(request,actor,reason){
 if(actor?.bookingManage!==true||!actor.id)throw Error('Forbidden');
 if(request.status!=='requested'||typeof reason!=='string'||!reason.trim())throw Error('Invalid rejection');
 return {...request,status:'rejected',rejectedBy:actor.id,reason:reason.trim()};
}
