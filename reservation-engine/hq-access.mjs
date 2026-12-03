// UI routing only; all data endpoints must independently enforce digital_can.
export const sections = Object.freeze([
 ['overview','Executive overview','dashboard.read'],
 ['reservations','Reservations','booking.read'],
 ['payments','Payments & receipts','finance.read'],
 ['website','Website studio','content.write'],
 ['fleet','Fleet listings','content.write'],
 ['enquiries','Customer enquiries','booking.read'],
 ['seo','SEO & Google','content.write'],
 ['reports','Reports','finance.read'],
 ['administration','Staff administration','staff.manage'],
 ['technical','Technical console','system.health']
].map(Object.freeze));
export async function authorizeSection(auth,id){
 const section=sections.find(s=>s[0]===id);
 if(!section)return false;
 try{return (await auth.check(section[2]))===true;}catch{return false;}
}
export async function visibleSections(auth){
 const allowed=await Promise.all(sections.map(s=>authorizeSection(auth,s[0])));
 return sections.filter((_,i)=>allowed[i]);
}
