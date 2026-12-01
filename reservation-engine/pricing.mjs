// Server-side quote arithmetic in integer minor units. No unapproved rate defaults.
export function quote({start,end,rate,policy,extras=[]}) {
 const a=Date.parse(start),b=Date.parse(end);
 if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a) throw Error('Invalid interval');
 const money=n=>Number.isSafeInteger(n)&&n>=0;
 const bp=n=>Number.isInteger(n)&&n>=0&&n<=10000;
 if(!rate?.approved||!money(rate.dailyMinor)||rate.dailyMinor===0||rate.currency!=='KES') throw Error('Unapproved rate');
 if(!policy?.approved||policy.billingUnit!=='24h-ceiling'||!['inclusive','exclusive'].includes(policy.taxMode)||!bp(policy.taxBps)||!bp(policy.depositBps)||!money(policy.securityMinor)) throw Error('Incomplete policy');
 if(!extras.every(e=>e.approved&&money(e.minor))) throw Error('Unapproved extra');
 const days=Math.ceil((b-a)/86400000);
 const base=days*rate.dailyMinor+extras.reduce((s,e)=>s+e.minor,0);
 if(!money(base)||base>Math.floor(Number.MAX_SAFE_INTEGER/20000)) throw Error('Amount out of range');
 const tax=policy.taxMode==='inclusive'?Math.round(base*policy.taxBps/(10000+policy.taxBps)):Math.round(base*policy.taxBps/10000);
 const total=policy.taxMode==='inclusive'?base:base+tax;
 const deposit=Math.round(total*policy.depositBps/10000);
 return {currency:'KES',days,subtotal:total-tax,tax,total,deposit,securityDeposit:policy.securityMinor,dueNow:deposit+policy.securityMinor};
}
