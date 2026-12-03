// PSK Operations 2.0 UI primitives. NOT used by any current screen. They render only inside an .ops2 root (VITE_OPS2 on).
// No data access, no money logic: presentation only. Props carry values supplied by the caller (never hard-coded statistics).
import React from 'react'
import { t } from './tokens'

type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'gold'
const toneColor: Record<Tone, string> = { neutral: t.muted, ok: t.ok, warn: t.warn, danger: t.danger, info: t.info, gold: t.gold }

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <header style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 'var(--ops2-space-4)', flexWrap: 'wrap', marginBottom: 'var(--ops2-space-5)' }}>
      <div>
        <h1 style={{ margin: 0, fontFamily: t.font, fontSize: 26, fontWeight: 700, color: t.forest }}>{title}</h1>
        {subtitle && <p style={{ margin: '4px 0 0', color: t.muted, fontSize: 14 }}>{subtitle}</p>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 'var(--ops2-space-2)' }}>{actions}</div>}
    </header>
  )
}

export function Card({ children, tone = 'white', padded = true }: { children: React.ReactNode; tone?: 'white' | 'sage' | 'forest'; padded?: boolean }) {
  const bg = tone === 'forest' ? t.forest : tone === 'sage' ? t.sage : t.white
  return <section style={{ background: bg, color: tone === 'forest' ? t.onForest : t.text, border: `1px solid ${t.line}`, borderRadius: t.radius, boxShadow: t.shadow, padding: padded ? 'var(--ops2-space-5)' : 0 }}>{children}</section>
}

/** A statistic tile. `value` must be supplied by the caller from real data; pass `null` to show an honest "not available" state. */
export function StatTile({ label, value, hint, tone = 'neutral' }: { label: string; value: string | number | null; hint?: string; tone?: Tone }) {
  return (
    <Card>
      <div style={{ fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: t.muted }}>{label}</div>
      <div style={{ marginTop: 6, fontSize: 28, fontWeight: 700, color: value === null ? t.muted : toneColor[tone] === t.muted ? t.forest : toneColor[tone] }}>{value === null ? 'Not available' : value}</div>
      {hint && <div style={{ marginTop: 4, fontSize: 12, color: t.muted }}>{hint}</div>}
    </Card>
  )
}

export function Button({ children, variant = 'primary', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  const styles: Record<string, React.CSSProperties> = {
    primary: { background: t.forest, color: t.onForest, border: `1px solid ${t.forest}` },
    secondary: { background: t.white, color: t.forest, border: `1px solid ${t.lineStrong}` },
    danger: { background: t.danger, color: '#fff', border: `1px solid ${t.danger}` },
  }
  return <button {...rest} style={{ fontFamily: t.font, fontSize: 14, fontWeight: 600, padding: '10px 16px', borderRadius: t.radiusSm, cursor: rest.disabled ? 'not-allowed' : 'pointer', opacity: rest.disabled ? 0.55 : 1, minHeight: 40, ...styles[variant], ...rest.style }}>{children}</button>
}

export function Field({ label, htmlFor, error, children }: { label: string; htmlFor: string; error?: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <label htmlFor={htmlFor} style={{ fontSize: 13, fontWeight: 600, color: t.text }}>{label}</label>
      {children}
      {error && <span role="alert" style={{ fontSize: 12, color: t.danger }}>{error}</span>}
    </div>
  )
}
const controlStyle: React.CSSProperties = { fontFamily: t.font, fontSize: 14, padding: '10px 12px', minHeight: 40, borderRadius: t.radiusSm, border: `1px solid ${t.lineStrong}`, background: t.white, color: t.text, width: '100%', boxSizing: 'border-box' }
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} style={{ ...controlStyle, ...p.style }} />
export const Select = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} style={{ ...controlStyle, ...p.style }} />

export function Badge({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: Tone }) {
  return <span style={{ display: 'inline-block', fontSize: 12, fontWeight: 600, padding: '2px 10px', borderRadius: 999, color: toneColor[tone], border: `1px solid ${toneColor[tone]}`, background: t.white }}>{children}</span>
}

export function Tabs({ tabs, active, onChange }: { tabs: { id: string; label: string }[]; active: string; onChange: (id: string) => void }) {
  return (
    <div role="tablist" style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${t.line}`, overflowX: 'auto' }}>
      {tabs.map(x => (
        <button key={x.id} role="tab" aria-selected={x.id === active} onClick={() => onChange(x.id)}
          style={{ fontFamily: t.font, fontSize: 14, fontWeight: 600, padding: '10px 14px', border: 'none', background: 'transparent', cursor: 'pointer', color: x.id === active ? t.forest : t.muted, borderBottom: `3px solid ${x.id === active ? t.gold : 'transparent'}` }}>{x.label}</button>
      ))}
    </div>
  )
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div style={{ textAlign: 'center', padding: 'var(--ops2-space-6)', color: t.muted }}>
      <div style={{ fontSize: 16, fontWeight: 600, color: t.text }}>{title}</div>
      {body && <p style={{ margin: '6px 0 12px' }}>{body}</p>}
      {action}
    </div>
  )
}

export function Banner({ tone = 'info', children }: { tone?: Tone; children: React.ReactNode }) {
  return <div role="status" style={{ padding: '12px 16px', borderRadius: t.radiusSm, background: t.sage, borderLeft: `4px solid ${toneColor[tone]}`, color: t.text, fontSize: 14 }}>{children}</div>
}

export function DataTable<Row>({ columns, rows, rowKey, empty }: { columns: { key: string; header: string; render: (r: Row) => React.ReactNode; align?: 'left' | 'right' }[]; rows: Row[]; rowKey: (r: Row) => string; empty?: React.ReactNode }) {
  if (rows.length === 0) return <>{empty ?? <EmptyState title="Nothing to show" />}</>
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: t.font, fontSize: 14 }}>
        <thead><tr>{columns.map(c => <th key={c.key} style={{ textAlign: c.align ?? 'left', padding: '10px 12px', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5, color: t.muted, borderBottom: `1px solid ${t.lineStrong}` }}>{c.header}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={rowKey(r)}>{columns.map(c => <td key={c.key} style={{ textAlign: c.align ?? 'left', padding: '10px 12px', borderBottom: `1px solid ${t.line}`, color: t.text }}>{c.render(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}
