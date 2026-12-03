// Pure availability rules; advisory only until database allocation is enforced.
export function availableVehicles({vehicles,bookings,holds=[],branch,vehicleClass,start,end,now=Date.now()}) {
 const a=Date.parse(start), b=Date.parse(end);
 if (!Number.isFinite(a)||!Number.isFinite(b)||a>=b||a<now) throw new Error('Invalid rental interval');
 if (!['eldoret','kisumu'].includes(branch)||!vehicleClass) throw new Error('Invalid inventory selection');
 const overlap=(x,y)=>Date.parse(x)<b && Date.parse(y)>a;
 return vehicles.filter(v=>v.branch===branch&&v.vehicle_class===vehicleClass&&v.online_enabled===true&&v.status==='available'&&
 !bookings.some(r=>r.vehicle_id===v.id&&['confirmed','active','overdue'].includes(r.status)&&(r.status==='overdue'||overlap(r.pickup_date,r.return_date)))&&
 !holds.some(r=>r.vehicle_id===v.id&&r.status==='held'&&Date.parse(r.expires_at)>now&&overlap(r.pickup_date,r.return_date)));
}
