import { useLocation, useNavigate } from 'react-router-dom'
import { format } from 'date-fns'
import { MapPin, CalendarDays, Bell } from 'lucide-react'

interface TopBarProps {
  currentBranch?: 'eldoret' | 'kisumu'
}

export default function TopBar({ currentBranch = 'eldoret' }: TopBarProps) {
  const location = useLocation()
  const navigate = useNavigate()

  const getPageInfo = () => {
    const route = location.pathname
    const pages: Record<string, { title: string; subtitle: string }> = {
      '/':                      { title: 'Home',                subtitle: format(new Date(), 'EEEE, d MMMM yyyy') },
      '/registry':              { title: 'Registry Board',      subtitle: 'Live fleet status' },
      '/operations/registry':   { title: 'Registry Board',      subtitle: 'Live fleet status' },
      '/bookings':              { title: 'Bookings',            subtitle: 'All branches' },
      '/operations/bookings':   { title: 'Bookings',            subtitle: 'All branches' },
      '/clients':               { title: 'Clients',             subtitle: 'Client management' },
      '/clients/individual':    { title: 'Clients',             subtitle: 'Individual clients' },
      '/clients/corporate':     { title: 'Clients',             subtitle: 'Corporate clients' },
      '/clients/agency':        { title: 'Clients',             subtitle: 'Agencies' },
      '/clients/government':    { title: 'Clients',             subtitle: 'Government' },
      '/drivers':               { title: 'Drivers & Staff',     subtitle: 'Driver management' },
      '/partners/drivers':      { title: 'Drivers & Staff',     subtitle: 'Driver management' },
      '/partners':              { title: 'Partners',            subtitle: 'Drivers & vehicle owners' },
      '/partners/owners':       { title: 'Vehicle Owners',      subtitle: 'Partner management' },
      '/partners/payouts':      { title: 'Owner Payouts',       subtitle: 'Payout tracking' },
      '/fleet/vehicles':        { title: 'PSK Fleet',           subtitle: 'Vehicle management' },
      '/fleet/maintenance':     { title: 'Maintenance',         subtitle: 'Service scheduler' },
      '/fleet/fuel':            { title: 'Fuel Log',            subtitle: 'Consumption tracker' },
      '/fleet/compliance':      { title: 'Compliance Calendar', subtitle: 'NTSA & document tracking' },
      '/finance':               { title: 'Finance',             subtitle: 'Financial command centre' },
      '/finance/documents':     { title: 'Documents',           subtitle: 'Invoices & quotations' },
      '/finance/mpesa':         { title: 'M-Pesa Recon',        subtitle: 'Payment matching' },
      '/finance/expenses':      { title: 'Expenses',            subtitle: 'Expense management' },
      '/finance/pl':            { title: 'P&L by Vehicle',      subtitle: '70/30 profit split' },
      '/finance/payouts':       { title: 'Owner Payouts',       subtitle: 'Payout management' },
      '/finance/receivables':   { title: 'Receivables',         subtitle: 'Outstanding balances' },
      '/finance/reports':       { title: 'Reports',             subtitle: 'Financial exports' },
      '/analytics':             { title: 'Analytics',           subtitle: 'Business intelligence' },
      '/audit':                 { title: 'Audit Log',           subtitle: 'System activity' },
      '/settings':              { title: 'Settings',            subtitle: 'System configuration' },
      '/reminders':             { title: 'Reminders',           subtitle: 'Action items' },
      '/quotations':            { title: 'Quotations',          subtitle: 'Client quotes' },
    }
    return pages[route] || { title: 'PSK Safaris', subtitle: format(new Date(), 'EEEE, d MMMM yyyy') }
  }

  const pageInfo = getPageInfo()
  const branchLabel = currentBranch === 'eldoret' ? 'Eldoret HQ' : 'Kisumu Branch'

  // New Booking button: go to bookings page and trigger the modal via URL state
  const handleNewBooking = () => {
    navigate('/bookings', { state: { openAdd: true } })
  }

  const pill: React.CSSProperties = { background: 'linear-gradient(180deg, rgba(255,255,255,0.98), rgba(255,255,255,0.72))', border: '1px solid rgba(255,255,255,0.95)', boxShadow: '0 1px 0 #fff inset, 0 6px 16px rgba(11,57,47,0.12)', borderRadius: 16, display: 'flex', alignItems: 'center', gap: 8, height: 46, padding: '0 18px', fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 700, color: '#0B392F' }
  return (
    <header style={{
      minHeight: '80px', padding: '0 32px',
      background: 'transparent',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      flexShrink: 0,
    }}>
      <div>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: '26px', fontWeight: 800, color: '#0B392F', letterSpacing: '-0.6px' }}>
          {pageInfo.title}
        </div>
        <div style={{ fontSize: '15px', color: '#4A5D55', marginTop: '1px' }}>
          {pageInfo.subtitle}
        </div>
      </div>
      <div style={{ display:'flex', alignItems:'center', gap:'14px' }}>
        <div style={pill}><MapPin size={18} color="#D98A0B" />{branchLabel}</div>
        <div style={pill}><CalendarDays size={18} color="#0B392F" />{format(new Date(), 'd MMM')}</div>
        <div aria-label="Notifications" style={{ ...pill, width: 46, padding: 0, justifyContent: 'center', cursor: 'default' }}><Bell size={20} color="#0B392F" /></div>
        <button onClick={handleNewBooking} className="gold-btn" style={{ height: 48, padding: '0 24px', borderRadius: 16, fontSize: 16, fontWeight: 800, cursor: 'pointer', fontFamily: 'var(--font-display)', whiteSpace: 'nowrap' }}>
          + New Booking
        </button>
      </div>
    </header>
  )
}
