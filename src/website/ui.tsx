// Visual primitives for Website Operations and PSK Studio — PSK Operations design foundation:
// forest green #0B392F, gold #F29A13, warm ivory #F8F7F3, white, soft sage #EAF2E7. Body text on white/ivory is #1F3A32 (contrast > 11:1);
// the gold is used for fills and borders, never for small text on ivory (small gold text uses the darker #8A5200, contrast > 5:1).
import React from 'react'
export const C={forest:'#0B392F',gold:'#F29A13',goldText:'#8A5200',ivory:'#F8F7F3',white:'#FFFFFF',sage:'#EAF2E7',ink:'#1F3A32',muted:'#4A5D55',line:'#DDE5DA',danger:'#9B2C2C',dangerBg:'#FBEAEA'}
export const panelStyle=(gap=8,pad=16):React.CSSProperties=>({background:C.white,border:`1px solid ${C.line}`,borderRadius:'14px',boxShadow:'0 1px 3px rgba(11,57,47,0.06)',padding:`${pad}px`,display:'grid',gap:`${gap}px`,color:C.ink})
export const metricStyle:React.CSSProperties={background:C.white,border:`1px solid ${C.line}`,borderTop:`3px solid ${C.gold}`,borderRadius:'12px',padding:'14px 16px',boxShadow:'0 1px 3px rgba(11,57,47,0.06)',color:C.ink}
export const labelStyle:React.CSSProperties={fontSize:'11px',fontWeight:600,letterSpacing:'0.8px',textTransform:'uppercase',color:C.muted}
export const pageStyle:React.CSSProperties={padding:'28px 32px 36px',background:C.ivory,color:C.ink,minHeight:'100%',fontSize:'14px',lineHeight:1.5}
export const titleStyle:React.CSSProperties={fontSize:'24px',fontWeight:800,letterSpacing:'-0.4px',color:C.forest,marginBottom:'4px'}
export const subtitleStyle:React.CSSProperties={fontSize:'13px',color:C.muted,marginBottom:'20px'}
export const inputStyle:React.CSSProperties={width:'100%',WebkitTextFillColor:'currentColor',border:`1px solid #B9C7BC`,borderRadius:'9px',padding:'8px 11px',fontSize:'13px',fontFamily:'inherit',color:C.ink,background:C.white}

export type Tone='gold'|'danger'|'ghost'
const BTN:Record<Tone,React.CSSProperties>={
 gold:{background:C.forest,border:`1.5px solid ${C.forest}`,color:C.white},
 danger:{background:C.dangerBg,border:`1.5px solid #E2B4B4`,color:C.danger},
 ghost:{background:C.white,border:`1.5px solid #B9C7BC`,color:C.forest}}
// Tone follows the action's wording unless given explicitly: constructive actions forest-green, destructive ones red, everything else neutral.
const GOLD=/^(Approve…|Yes, approve|Grant|Save|Download CSV|Yes, honour|Yes, clear|Yes, re-queue|Issue|Add note|Create|Publish|Upload)/
const DANGER=/^(Reject…|Yes, reject|Revoke|Delete|Yes, delete)/
export function Btn({tone,style,disabled,children,...rest}:React.ButtonHTMLAttributes<HTMLButtonElement>&{tone?:Tone}){
 const text=React.Children.toArray(children).filter(c=>typeof c==='string').join('')
 const t:Tone=tone||(DANGER.test(text)?'danger':GOLD.test(text)?'gold':'ghost')
 return <button {...rest} disabled={disabled} style={{padding:'8px 16px',borderRadius:'9px',fontSize:'13px',fontWeight:600,fontFamily:'inherit',justifySelf:'start',cursor:disabled?'not-allowed':'pointer',opacity:disabled?0.5:1,...BTN[t],...style}}>{children}</button>
}

export type PillTone='ok'|'info'|'warn'|'bad'|'gold'|'mute'
const PILL:Record<PillTone,{color:string;bg:string;border:string}>={
 ok:{color:'#14532D',bg:'#E3F3E6',border:'#B5DDBE'},
 info:{color:'#1E4E79',bg:'#E6F0FA',border:'#B7D2EC'},
 warn:{color:'#7A4A00',bg:'#FFF1D6',border:'#F2CE8A'},
 bad:{color:'#8C1D1D',bg:'#FBEAEA',border:'#E8B9B9'},
 gold:{color:'#7A4A00',bg:'#FFF1D6',border:'#F2CE8A'},
 mute:{color:'#3F5148',bg:'#EEF1EC',border:'#D3DBD1'}}
export function Pill({tone='mute',children}:{tone?:PillTone;children:React.ReactNode}){
 const p=PILL[tone]
 return <span style={{fontSize:'11px',fontWeight:700,padding:'3px 10px',borderRadius:'20px',color:p.color,background:p.bg,border:`1px solid ${p.border}`,whiteSpace:'nowrap'}}>{children}</span>
}
const STATUS_TONE:Record<string,PillTone>={requested:'warn',approved:'ok',rejected:'bad',expired:'mute',confirmed:'ok',needs_staff:'warn',succeeded:'ok',failed:'bad',pending:'warn',awaiting_payment:'info',active:'info',completed:'ok',cancelled:'mute',sent:'ok',refunded:'mute',disputed:'bad',new:'warn',in_progress:'info',answered:'ok',closed:'mute',spam:'bad'}
export const statusTone=(s:string):PillTone=>Object.prototype.hasOwnProperty.call(STATUS_TONE,s)?STATUS_TONE[s]:'mute'

export function Callout({tone='warn',children,...rest}:{tone?:'ok'|'warn'|'bad';children:React.ReactNode}&React.HTMLAttributes<HTMLDivElement>){
 const p=PILL[tone]
 return <div {...rest} style={{padding:'10px 14px',borderRadius:'9px',fontSize:'13px',color:C.ink,background:p.bg,border:`1px solid ${p.border}`,borderLeft:`4px solid ${p.color}`}}>{children}</div>
}
