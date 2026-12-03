// Visual primitives for Website Operations, copied from the dashboard's own look (src/pages/AuditLog.tsx, Bookings.tsx, Finance.tsx):
// dark glass panels, gold primary buttons, tinted status pills. No new colours are introduced.
import React from 'react'
export const panelStyle=(gap=8,pad=16):React.CSSProperties=>({background:'rgba(10,22,34,0.70)',border:'1.5px solid rgba(255,255,255,0.09)',borderRadius:'14px',backdropFilter:'blur(14px)',boxShadow:'0 4px 24px rgba(0,0,0,0.22)',padding:`${pad}px`,display:'grid',gap:`${gap}px`})
export const metricStyle:React.CSSProperties={background:'rgba(10,22,34,0.70)',border:'1.5px solid rgba(255,255,255,0.09)',borderRadius:'12px',padding:'14px 16px',boxShadow:'0 4px 24px rgba(0,0,0,0.22)'}
export const labelStyle:React.CSSProperties={fontSize:'9px',fontWeight:600,letterSpacing:'1.2px',textTransform:'uppercase',color:'rgba(255,255,255,0.32)'}
export const pageStyle:React.CSSProperties={padding:'24px 28px 28px'}
export const titleStyle:React.CSSProperties={fontSize:'17px',fontWeight:700,color:'rgba(255,255,255,0.92)',marginBottom:'4px'}
export const subtitleStyle:React.CSSProperties={fontSize:'11px',color:'rgba(255,255,255,0.35)',marginBottom:'20px'}

export type Tone='gold'|'danger'|'ghost'
const BTN:Record<Tone,React.CSSProperties>={
 gold:{background:'linear-gradient(135deg,rgba(255,215,0,0.16),rgba(255,149,0,0.09))',border:'1.5px solid rgba(255,215,0,0.32)',color:'rgba(255,215,0,0.95)'},
 danger:{background:'rgba(231,76,60,0.08)',border:'1.5px solid rgba(231,76,60,0.30)',color:'rgba(239,154,154,0.95)'},
 ghost:{background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.12)',color:'rgba(255,255,255,0.75)'}}
// Tone follows the action's wording unless given explicitly: constructive actions gold, destructive ones red, everything else neutral.
const GOLD=/^(Approve…|Yes, approve|Grant|Save|Download CSV|Yes, honour|Yes, clear|Yes, re-queue|Issue|Add note|Create)/
const DANGER=/^(Reject…|Yes, reject|Revoke)/
export function Btn({tone,style,disabled,children,...rest}:React.ButtonHTMLAttributes<HTMLButtonElement>&{tone?:Tone}){
 const text=React.Children.toArray(children).filter(c=>typeof c==='string').join('')
 const t:Tone=tone||(DANGER.test(text)?'danger':GOLD.test(text)?'gold':'ghost')
 return <button {...rest} disabled={disabled} style={{padding:'7px 16px',borderRadius:'9px',fontSize:'12px',fontWeight:600,fontFamily:'inherit',justifySelf:'start',cursor:disabled?'not-allowed':'pointer',opacity:disabled?0.45:1,...BTN[t],...style}}>{children}</button>
}

export type PillTone='ok'|'info'|'warn'|'bad'|'gold'|'mute'
const PILL:Record<PillTone,{color:string;bg:string;border:string}>={
 ok:{color:'rgba(129,199,132,0.95)',bg:'rgba(129,199,132,0.09)',border:'rgba(129,199,132,0.25)'},
 info:{color:'rgba(100,181,246,0.95)',bg:'rgba(100,181,246,0.08)',border:'rgba(100,181,246,0.25)'},
 warn:{color:'rgba(255,183,77,0.95)',bg:'rgba(255,183,77,0.08)',border:'rgba(255,183,77,0.25)'},
 bad:{color:'rgba(239,154,154,0.95)',bg:'rgba(231,76,60,0.07)',border:'rgba(231,76,60,0.22)'},
 gold:{color:'rgba(255,215,0,0.90)',bg:'rgba(255,215,0,0.08)',border:'rgba(255,215,0,0.25)'},
 mute:{color:'rgba(255,255,255,0.55)',bg:'rgba(255,255,255,0.05)',border:'rgba(255,255,255,0.14)'}}
export function Pill({tone='mute',children}:{tone?:PillTone;children:React.ReactNode}){
 const p=PILL[tone]
 return <span style={{fontSize:'10px',fontWeight:600,padding:'2px 9px',borderRadius:'20px',color:p.color,background:p.bg,border:`1px solid ${p.border}`,whiteSpace:'nowrap'}}>{children}</span>
}
const STATUS_TONE:Record<string,PillTone>={requested:'warn',approved:'ok',rejected:'bad',expired:'mute',confirmed:'ok',needs_staff:'warn',succeeded:'ok',failed:'bad',pending:'warn',sent:'ok',refunded:'mute',disputed:'bad',new:'warn',in_progress:'info',answered:'ok',closed:'mute',spam:'bad'}
export const statusTone=(s:string):PillTone=>Object.prototype.hasOwnProperty.call(STATUS_TONE,s)?STATUS_TONE[s]:'mute'

export function Callout({tone='warn',children,...rest}:{tone?:'ok'|'warn'|'bad';children:React.ReactNode}&React.HTMLAttributes<HTMLDivElement>){
 const p=PILL[tone]
 return <div {...rest} style={{padding:'9px 13px',borderRadius:'9px',fontSize:'12px',color:'rgba(255,255,255,0.88)',background:p.bg,borderLeft:`3px solid ${p.color}`,border:`1px solid ${p.border}`,borderLeftWidth:'3px',borderLeftColor:p.color}}>{children}</div>
}
