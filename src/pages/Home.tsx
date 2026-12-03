import { useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { CalendarCheck, Users, Truck, HeartHandshake, Landmark, Globe, ArrowRight, Car, KeyRound, Wrench, CalendarDays, Repeat, ClipboardList, Smartphone, Bell, Monitor } from 'lucide-react'

export default function Home() {
  const navigate = useNavigate()
  const hour = new Date().getHours()
  const greetWord = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const storedUser = (() => { try { const s = localStorage.getItem('psk_user'); return s ? JSON.parse(s) : null } catch { return null } })()
  const firstName = storedUser?.name ? storedUser.name.split(' ')[0] : ''
  const greeting = firstName ? `${greetWord}, ${firstName}` : greetWord

  const [stats, setStats] = useState({ available:0, onHire:0, inService:0, pickups:0, returns:0, quotes:0, mpesa:0, reminders:0 })
  // Real count of new website enquiries. Only shown to staff the database allows to see it; otherwise the tile is simply absent.
  const [webEnq, setWebEnq] = useState<number | null>(null)
  useEffect(() => { supabase.rpc('website_dashboard').then(({ data, error }) => { if (!error && data?.enquiries) setWebEnq(Number(data.enquiries.new)) }) }, [])

  useEffect(() => {
    async function loadStats() {
      const [v, b, r, d, mp] = await Promise.all([
        supabase.from('vehicles').select('status'),
        supabase.from('bookings').select('pickup_date, return_date, status'),
        supabase.from('reminders').select('id').eq('resolved', false),
        supabase.from('psk_documents').select('id').eq('doc_type', 'quotation').eq('status', 'draft'),
        supabase.from('mpesa_transactions').select('id').eq('matched', false),
      ])
      const today = new Date().toISOString().split('T')[0]
      const vehicles = v.data || []
      const bookings = b.data || []
      setStats({
        available:  vehicles.filter((x:any) => x.status === 'available').length,
        onHire:     vehicles.filter((x:any) => ['chauffeured','safari','self-drive'].includes(x.status)).length,
        inService:  vehicles.filter((x:any) => x.status === 'service').length,
        pickups:    bookings.filter((x:any) => x.pickup_date?.startsWith(today)).length,
        returns:    bookings.filter((x:any) => x.return_date?.startsWith(today)).length,
        quotes:     (d.data || []).length,
        mpesa:      (mp.data || []).length,
        reminders:  (r.data || []).length,
      })
    }
    loadStats()
  }, [])

  const cats = [
    { id: 'operations', title: 'Operations', subtitle: 'Daily fleet & booking management', Icon: CalendarCheck, img: '/branding/ui/operations.jpg', chips: ['Bookings', 'Registry', 'Agreements', 'Reminders'], to: '/registry' },
    { id: 'clients', title: 'Clients', subtitle: 'Individual, corporate & government', Icon: Users, img: '/branding/ui/clients.jpg', chips: ['Individual', 'Corporate', 'Agency', 'Government'], to: '/clients/individual' },
    { id: 'fleet', title: 'PSK Fleet', subtitle: 'Vehicles, maintenance & compliance', Icon: Truck, img: '/branding/ui/fleet.jpg', chips: ['Vehicles', 'Maintenance', 'Fuel log', 'Compliance'], to: '/fleet/vehicles' },
    { id: 'partners', title: 'Partners', subtitle: 'Drivers, staff & vehicle owners', Icon: HeartHandshake, img: '/branding/ui/partners.jpg', chips: ['Drivers & Staff', 'Vehicle Owners', 'Payouts'], to: '/partners/drivers' },
    { id: 'finance', title: 'Finance', subtitle: 'P&L, invoices & reconciliation', Icon: Landmark, img: '/branding/ui/finance.jpg', chips: ['P&L reports', 'Invoices', 'M-Pesa', 'Reconciliation'], to: '/finance' },
    { id: 'website', title: 'Website Operations', subtitle: 'Enquiries, website bookings & PSK Studio', Icon: Globe, img: '/branding/ui/website.jpg', chips: ['Enquiries', 'Bookings', 'PSK Studio'], to: '/website-operations', gold: 'PSK Studio' },
  ]
  const strip = [
    { Icon: CalendarDays, label: 'Pickups today', value: stats.pickups },
    { Icon: Repeat, label: 'Returns today', value: stats.returns },
    { Icon: ClipboardList, label: 'Quotes pending', value: stats.quotes },
    { Icon: Smartphone, label: 'Unmatched M-Pesa', value: stats.mpesa },
    ...(webEnq !== null ? [{ Icon: Monitor, label: 'New website enquiries', value: webEnq }] : []),
    { Icon: Bell, label: 'Reminders', value: stats.reminders },
  ]
  const glass: React.CSSProperties = { background: 'linear-gradient(150deg, rgba(255,255,255,0.97), rgba(255,255,255,0.70))', backdropFilter: 'blur(14px) saturate(1.25)', border: '1px solid rgba(255,255,255,0.95)', boxShadow: '0 1px 0 rgba(255,255,255,1) inset, 0 12px 32px rgba(11,57,47,0.13), 0 2px 6px rgba(11,57,47,0.07)' }
  const goldIcon = (Ic: any, size = 32) => (<span style={{ width: size + 12, height: size + 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 14, background: 'linear-gradient(160deg, #FFF4D6, #F6D58B)', boxShadow: 'inset 0 1px 0 #fff, 0 3px 8px rgba(217,138,11,0.25)' }}><Ic size={size} color="#B5700A" strokeWidth={2} /></span>)
  return (
    <div className="page-enter" data-testid="home" style={{ maxWidth: 1400, margin: '0 auto' }}>
      {/* Welcome banner */}
      <section data-testid="welcome-banner" style={{ position: 'relative', height: 224, borderRadius: 28, overflow: 'hidden', marginBottom: 22, backgroundImage: 'url(/branding/ui/banner.jpg)', backgroundSize: 'cover', backgroundPosition: '80% center', boxShadow: '0 14px 40px rgba(11,57,47,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 34px' }}>
        <div style={{ position: 'relative', zIndex: 2, alignSelf: 'flex-start', marginTop: 40 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 34, fontWeight: 800, color: '#0B392F', letterSpacing: '-0.8px', lineHeight: 1.1, textShadow: '0 1px 0 rgba(255,255,255,0.55)' }}>{greeting}</div>
          <div style={{ fontSize: 16, color: '#1F3A32', marginTop: 8, fontWeight: 500, textShadow: '0 1px 0 rgba(255,255,255,0.5)' }}>{today} · Here&apos;s what&apos;s happening across both branches.</div>
        </div>
        <div style={{ position: 'relative', zIndex: 2, display: 'flex', gap: 14 }}>
          {[{ Icon: Car, label: 'Available', value: stats.available }, { Icon: KeyRound, label: 'Out on hire', value: stats.onHire }, { Icon: Wrench, label: 'In service', value: stats.inService }].map(t => (
            <div key={t.label} data-testid={'fleet-' + t.label.toLowerCase().replace(/ /g, '-')} style={{ ...glass, width: 132, height: 134, borderRadius: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
              <t.Icon size={26} color="#1B7A4B" strokeWidth={2.2} />
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 34, fontWeight: 800, color: '#0B392F', lineHeight: 1.1 }}>{t.value}</div>
              <div style={{ fontSize: 14, color: '#1F3A32', fontWeight: 500 }}>{t.label}</div>
            </div>))}
        </div>
        <svg viewBox="0 0 1440 40" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: 34, zIndex: 1 }} aria-hidden="true">
          <defs><linearGradient id="champ" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#F3D58C" /><stop offset=".5" stopColor="#D9A441" /><stop offset="1" stopColor="#F6E2A8" /></linearGradient></defs>
          <path d="M0 22 C220 4 520 36 820 22 C1120 6 1300 30 1440 8 L1440 40 L0 40Z" fill="#F8F7F3" />
          <path d="M0 22 C220 4 520 36 820 22 C1120 6 1300 30 1440 8" fill="none" stroke="url(#champ)" strokeWidth="4" />
        </svg>
      </section>

      {/* Six categories */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 20, marginBottom: 20 }}>
        {cats.map(c => (
          <article key={c.id} data-testid={'card-' + c.id} role="link" tabIndex={0} onClick={() => navigate(c.to)} onKeyDown={e => { if (e.key === 'Enter') navigate(c.to) }}
            style={{ ...glass, borderRadius: 26, padding: 16, cursor: 'pointer', transition: 'transform .18s, box-shadow .18s', outline: '2px solid transparent' }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(-3px)' }} onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = 'none' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              {goldIcon(c.Icon, 28)}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 800, color: '#0B392F', letterSpacing: '-0.4px' }}>{c.title}</div>
                <div style={{ fontSize: 13.5, color: '#4A5D55', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.subtitle}</div>
              </div>
              <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 19, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(160deg, #FFF4D6, #F4CC78)', boxShadow: 'inset 0 1px 0 #fff, 0 3px 8px rgba(217,138,11,0.3)' }}><ArrowRight size={20} color="#8A5200" /></span>
            </div>
            <div style={{ height: 90, borderRadius: 16, backgroundImage: `url(${c.img})`, backgroundSize: 'cover', backgroundPosition: 'center', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.5), 0 4px 10px rgba(11,57,47,0.14)', marginBottom: 12 }} />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {c.chips.map(t => (<span key={t} style={{ flex: '1 1 auto', textAlign: 'center', whiteSpace: 'nowrap', fontSize: 12.5, fontWeight: 600, padding: '7px 6px', borderRadius: 14, color: t === c.gold ? '#3A2400' : '#1F3A32', background: t === c.gold ? 'linear-gradient(180deg, #F7B84A, #F29A13 60%, #D9820A)' : 'linear-gradient(180deg, #FFFFFF, #F1EEE6)', boxShadow: '0 1px 0 #fff inset, 0 2px 6px rgba(11,57,47,0.12)', border: '1px solid rgba(11,57,47,0.07)' }}>{t}</span>))}
            </div>
          </article>))}
      </div>

      {/* Today strip — real counts only */}
      <div data-testid="today-strip" style={{ ...glass, borderRadius: 24, padding: '16px 10px', display: 'flex', alignItems: 'center' }}>
        {strip.map((x, i) => (
          <div key={x.label} style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 12, padding: '0 12px', minWidth: 0, borderLeft: i ? '1px solid rgba(11,57,47,0.12)' : 'none' }}>
            <x.Icon size={26} color="#C98A12" strokeWidth={1.9} />
            <div style={{ minWidth: 0 }}><div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: '#0B392F', lineHeight: 1.1 }}>{x.value}</div><div style={{ fontSize: 13, color: '#4A5D55', whiteSpace: 'nowrap' }}>{x.label}</div></div>
          </div>))}
      </div>
    </div>
  )
}
