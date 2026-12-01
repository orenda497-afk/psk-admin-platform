// CSV export for reports. Cells that a spreadsheet could read as a formula are neutralised (CSV injection), and quoting follows RFC 4180.
export function csvCell(v:unknown):string{
 let s=v===null||v===undefined?'':String(v)
 if(/^[=+\-@\t\r]/.test(s))s="'"+s
 return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s
}
export function toCsv(header:string[],rows:unknown[][]):string{
 return [header,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n'
}
// Whole shillings with two decimals from integer minor units, as text (no floating point).
export function minorText(n:number):string{
 const neg=n<0,a=Math.abs(n),w=Math.floor(a/100),f=String(a%100).padStart(2,'0')
 return `${neg?'-':''}${w}.${f}`
}
