import { useState } from 'react'
import { useWebsiteAccess, websiteEnabled } from '../website/WebsiteOperations'
import { useTechnicalAccess } from '../website/TechnicalConsole'
import { useStudioAccess } from '../website/StudioPage'
import ProfilePanel from './ProfilePanel'
import { useNavigate, useLocation } from 'react-router-dom'
import { NAVIGATION_STRUCTURE } from '../data/navigation'
import { Home as HomeIcon, CalendarCheck, Users, Truck, HeartHandshake, Landmark, Globe, ChevronDown, ChevronRight, MapPin } from 'lucide-react'
const NAV_ICON: Record<string, any> = { operations: CalendarCheck, clients: Users, fleet: Truck, 'psk-fleet': Truck, partners: HeartHandshake, finance: Landmark }
const GOLD = '#E9C46A'
const ACTIVE_GOLD = 'linear-gradient(180deg, #F7B84A 0%, #F29A13 55%, #D9820A 100%)'

interface SidebarProps {
  userRole?: string
  onLogout: () => void
  currentUser?: string
  userName?: string
  userEmail?: string
  userTitle?: string
  userBranch?: string
}

export default function Sidebar({ userRole = 'owner', onLogout, userName = '', userEmail = '', userTitle = '', userBranch = 'eldoret' }: SidebarProps) {
  const websiteAccess = useWebsiteAccess()
  const technicalAccess = useTechnicalAccess()
  const studioAccess = useStudioAccess()
  const navigate = useNavigate()
  const location = useLocation()
  const [openCategory, setOpenCategory] = useState<string | null>('operations')

  const [currentBranch, setCurrentBranch] = useState<'eldoret' | 'kisumu'>('eldoret')
  const [profileOpen, setProfileOpen] = useState(false)
  const [popoverOpen, setPopoverOpen] = useState(false)
  const [branchOpen, setBranchOpen] = useState(false)

  const handleCategoryClick = (categoryId: string) => {
    if (categoryId === 'home') {
      navigate('/')
      setOpenCategory(null)
      return
    }
    setOpenCategory(openCategory === categoryId ? null : categoryId)
  }

  const handleSubcategoryClick = (route: string) => {
    navigate(route)
  }

  const isSubcategoryActive = (route: string) => {
    return location.pathname === route
  }

  const getCategoryActive = (categoryId: string) => {
    const category = NAVIGATION_STRUCTURE.find(c => c.id === categoryId)
    if (!category) return false
    return category.subcategories.some(sub => isSubcategoryActive(sub.route))
  }

  const branchNames: Record<string, string> = {
    eldoret: 'Eldoret HQ',
    kisumu: 'Kisumu Branch',
    all: 'All Branches'
  }

  return (
    <>
      
      {/* Sidebar — 232px fixed width */}
      <aside
        data-sidebar="true"
        className="h-screen flex flex-col flex-shrink-0 overflow-hidden"
        style={{
          width: '232px',
          minWidth: '232px',
          background: 'radial-gradient(120% 60% at 0% 0%, rgba(255,255,255,0.10) 0%, transparent 55%), linear-gradient(165deg, #12604A 0%, #0B392F 42%, #072A22 100%)',
          borderRadius: '0 30px 30px 0',
          boxShadow: '6px 0 28px rgba(7,42,34,0.28), inset -1px 0 0 rgba(255,255,255,0.10), inset 0 1px 0 rgba(255,255,255,0.14)',
        }}
      >
        {/* Logo Zone */}
        <div
          className="flex items-center gap-[13px] flex-shrink-0"
          style={{
            padding: '24px 18px 20px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          {/* Logo with glow */}
          <div className="relative flex-shrink-0">
            {/* Glow aura */}
            <div
              className="absolute inset-[-10px] rounded-full pointer-events-none"
              style={{
                background: 'radial-gradient(circle, rgba(242,154,19,0.28) 0%, rgba(242,154,19,0.10) 50%, transparent 70%)',
                animation: 'logoPulse 3s ease-in-out infinite',
              }}
            />
            
            {/* Logo image */}
            <img
              src="/branding/psk-logo.png"
              alt="PSK Safaris"
              className="w-12 h-12 rounded-full relative z-10"
              style={{
                border: '2px solid rgba(242,154,19,0.55)',
                boxShadow: '0 0 22px rgba(242,154,19,0.28), 0 2px 8px rgba(0,0,0,0.35)',
              }}
            />
          </div>

          {/* Logo text */}
          <div className="flex-1 min-w-0">
            <div className="text-[17px] font-extrabold" style={{ color: '#FFFFFF', fontFamily: 'var(--font-display)' }}>
              PSK Safaris
            </div>
            <div className="text-[13px] mt-[2px] font-semibold" style={{ color: GOLD }}>
              Admin Platform
            </div>
          </div>
        </div>

        {/* Branch Selector */}
        <div
          className="relative flex items-center justify-between rounded-[9px] px-[13px] py-2 cursor-pointer group"
          style={{
            margin: '12px 14px 14px',
            background: 'linear-gradient(180deg, rgba(255,255,255,0.14), rgba(255,255,255,0.05))',
            border: '1px solid rgba(255,255,255,0.18)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 4px 12px rgba(0,0,0,0.18)',
            borderRadius: '14px', padding: '10px 14px',
          }}
        onClick={() => setBranchOpen(o => !o)}
        >
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <MapPin size={16} color={GOLD} />
            <span className="text-[14px] font-semibold truncate" style={{ color: '#FFFFFF' }}>
              {branchNames[currentBranch]}
            </span>
          </div>
          <ChevronDown size={16} color="#FFFFFF" style={{ flexShrink: 0, transform: branchOpen ? 'rotate(180deg)' : 'none' }} />

          {/* Dropdown menu */}
          {branchOpen && (
          <div
            style={{
              position:'absolute', top:'100%', left:0, right:0, marginTop:'4px',
              borderRadius:'9px', overflow:'hidden', zIndex:50,
              background: '#0B392F',
              border: '1px solid rgba(255,255,255,0.16)',
              boxShadow: '0 12px 28px rgba(0,0,0,0.35)',
            }}
          >
            {Object.entries(branchNames).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setCurrentBranch(id as 'eldoret' | 'kisumu')}
                className="w-full text-left px-3 py-2 text-[11px] transition"
                style={{
                  color: currentBranch === id ? 'rgba(242,154,19,0.95)' : 'rgba(255,255,255,0.55)',
                  background: currentBranch === id ? 'rgba(242,154,19,0.13)' : 'transparent',
                }}
              >
                {label}
              </button>
            ))}
          </div>
          )}
        </div>

        {/* Navigation - scrollable */}
        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-[2px]">
          {/* Home */}
          <button
            onClick={() => {
              navigate('/')
              setOpenCategory(null)
            }}
            className="w-full flex items-center gap-[12px] px-3 py-[11px] rounded-[14px] border border-transparent transition-all relative"
            style={{
              color: location.pathname === '/' ? '#3A2400' : '#FFFFFF',
              background: location.pathname === '/' ? ACTIVE_GOLD : 'transparent',
              boxShadow: location.pathname === '/' ? '0 8px 18px rgba(217,130,10,0.38), inset 0 1px 0 rgba(255,255,255,0.55)' : 'none',
              fontSize: '16px', fontWeight: 700, fontFamily: 'var(--font-display)',
            }}
          >
            <HomeIcon size={20} color={location.pathname === '/' ? '#3A2400' : GOLD} />
            <span className="flex-1 text-left">Home</span>
          </button>

          {technicalAccess && <button className="w-full text-left px-3 py-2 text-white" onClick={()=>navigate('/technical-console')}>Technical console</button>}
          {/* Categories */}
          {NAVIGATION_STRUCTURE.filter(c => c.id !== 'home' && c.id !== 'intelligence' && !(c.id === 'finance' && ['manager','intern','social_media'].includes(userRole))).map(category => {
            const isOpen = openCategory === category.id
            const isCategoryActive = getCategoryActive(category.id)

            return (
              <div key={category.id}>
                {/* Category button */}
                <button
                  onClick={() => handleCategoryClick(category.id)}
                  className="w-full flex items-center gap-[12px] px-3 py-[10px] rounded-[14px] border border-transparent transition-all relative"
            style={{
              color: '#FFFFFF',
                    background: isCategoryActive ? 'linear-gradient(180deg, rgba(255,255,255,0.16), rgba(255,255,255,0.06))' : 'transparent',
                    borderColor: isCategoryActive ? 'rgba(255,255,255,0.18)' : 'transparent',
                  }}
                >
                  {(() => { const Ic = NAV_ICON[category.id] || Globe; return <Ic size={20} color={GOLD} /> })()}
                  <span className="flex-1 text-left" style={{ fontSize:'16px', fontWeight:700, color:'#FFFFFF', fontFamily:'var(--font-display)' }}>{category.label}</span>
                  
                  {category.subcategories.length > 0 && (
                    <ChevronRight size={16} color="#FFFFFF" style={{ transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform .2s' }} />
                  )}
                </button>

                {/* Subcategories */}
                {category.subcategories.length > 0 && (
                  <div
                    className="overflow-hidden transition-all"
                    style={{
                      maxHeight: isOpen ? '500px' : '0px',
                      transitionDuration: '240ms',
                      transitionTimingFunction: 'cubic-bezier(0.4,0,0.2,1)',
                    }}
                  >
                    <div style={{ paddingLeft: '22px', marginLeft: '10px', borderLeft: '1px solid rgba(255,255,255,0.20)' }}>
                      {category.subcategories.map(sub => (
                        <button
                          key={sub.id}
                          onClick={() => handleSubcategoryClick(sub.route)}
                          className="w-full flex items-center gap-2 px-[11px] py-[8px] rounded-[10px] text-[15px] mb-[1px] transition-all"
            style={{
              color: isSubcategoryActive(sub.route) ? '#FFE3A3' : 'rgba(255,255,255,0.92)',
              background: isSubcategoryActive(sub.route) ? 'rgba(242,154,19,0.22)' : 'transparent',
                            fontWeight: isSubcategoryActive(sub.route) ? 700 : 500,
                          }}
                        >
                          <span className="flex-1 text-left">{sub.label}</span>
                          {!!sub.badge && (
                            <span
                              className="text-[12px] font-bold px-[8px] py-[1px] rounded-[10px]"
                              style={{
                                background: ACTIVE_GOLD,
                                color: '#3A2400',
                              }}
                            >
                              {sub.badge}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
          {(websiteAccess || studioAccess || websiteEnabled) && (
            <button
              data-testid="nav-website-operations"
              onClick={() => navigate('/website-operations')}
              className="w-full flex items-center gap-[12px] px-3 py-[11px] rounded-[14px] border border-transparent transition-all relative"
              style={{
                fontSize: '15px', fontWeight: 700, fontFamily: 'var(--font-display)', whiteSpace: 'nowrap',
                color: location.pathname.startsWith('/website-operations') || location.pathname === '/studio' ? '#3A2400' : '#FFFFFF',
                background: location.pathname.startsWith('/website-operations') || location.pathname === '/studio' ? ACTIVE_GOLD : 'transparent',
                boxShadow: location.pathname.startsWith('/website-operations') || location.pathname === '/studio' ? '0 8px 18px rgba(217,130,10,0.38), inset 0 1px 0 rgba(255,255,255,0.55)' : 'none',
              }}
            >
              <Globe size={20} color={location.pathname.startsWith('/website-operations') || location.pathname === '/studio' ? '#3A2400' : GOLD} />
              <span className="flex-1 text-left">Website Operations</span>
            </button>
          )}
        </nav>



        {/* Bottom user zone — single clean row, popover on click */}
        <div style={{ padding:'10px 12px 12px', borderTop:'1px solid rgba(255,255,255,0.07)', position:'relative' }}>

          {/* Popover menu */}
          {popoverOpen && (
            <>
              {/* Backdrop */}
              <div onClick={()=>setPopoverOpen(false)} style={{ position:'fixed', inset:0, zIndex:49 }} />
              {/* Menu */}
              <div style={{ position:'absolute', bottom:'calc(100% + 6px)', left:'12px', right:'12px', zIndex:50, background:'#072A22', border:'1px solid rgba(255,255,255,0.12)', borderRadius:'12px', boxShadow:'0 8px 32px rgba(0,0,0,0.50)', overflow:'hidden' }}>
                <button onClick={()=>{ setPopoverOpen(false); setProfileOpen(true) }}
                  style={{ width:'100%', display:'flex', alignItems:'center', gap:'10px', padding:'11px 14px', background:'transparent', border:'none', cursor:'pointer', fontFamily:'inherit', color:'rgba(255,255,255,0.80)', fontSize:'13px', fontWeight:500, textAlign:'left', borderBottom:'1px solid rgba(255,255,255,0.07)' }}
                  onMouseEnter={e=>(e.currentTarget as HTMLElement).style.background='rgba(255,255,255,0.05)'}
                  onMouseLeave={e=>(e.currentTarget as HTMLElement).style.background='transparent'}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{opacity:0.6}}><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
                  Profile & settings
                </button>
                <button onClick={()=>{ setPopoverOpen(false); if(window.confirm('Sign out of PSK Admin?')) onLogout() }}
                  style={{ width:'100%', display:'flex', alignItems:'center', gap:'10px', padding:'11px 14px', background:'transparent', border:'none', cursor:'pointer', fontFamily:'inherit', color:'rgba(239,154,154,0.80)', fontSize:'13px', fontWeight:500, textAlign:'left' }}
                  onMouseEnter={e=>(e.currentTarget as HTMLElement).style.background='rgba(231,76,60,0.08)'}
                  onMouseLeave={e=>(e.currentTarget as HTMLElement).style.background='transparent'}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{opacity:0.7}}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                  Sign out
                </button>
              </div>
            </>
          )}

          {/* Avatar row */}
          <button
            onClick={() => setPopoverOpen(o => !o)}
            style={{ width:'100%', display:'flex', alignItems:'center', gap:'10px', padding:'8px 10px', borderRadius:'10px', background: 'linear-gradient(180deg, rgba(255,255,255,0.14), rgba(255,255,255,0.05))', border:'1px solid rgba(255,255,255,0.18)', cursor:'pointer', fontFamily:'inherit', transition:'all 0.15s' }}
            onMouseEnter={e=>{ if(!popoverOpen){ const el=e.currentTarget; el.style.background='rgba(255,255,255,0.07)'; el.style.borderColor='rgba(255,255,255,0.14)' }}}
            onMouseLeave={e=>{ if(!popoverOpen){ const el=e.currentTarget; el.style.background='rgba(255,255,255,0.04)'; el.style.borderColor='rgba(255,255,255,0.08)' }}}
          >
            <div style={{ width:'38px', height:'38px', borderRadius:'50%', flexShrink:0, background: ACTIVE_GOLD, border:'2px solid rgba(255,255,255,0.7)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'13px', fontWeight:800, color:'#3A2400' }}>
              {(userName || 'U').split(' ').map((w:string) => w[0]).join('').toUpperCase().slice(0,2)}
            </div>
            <div style={{ flex:1, textAlign:'left', overflow:'hidden' }}>
              <div style={{ fontSize:'15px', fontWeight:700, color:'#FFFFFF', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{userName || 'Staff'}</div>
              <div style={{ fontSize:'13px', color:'rgba(255,255,255,0.78)', textTransform:'capitalize' }}>{userRole}</div>
            </div>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color:'rgba(255,255,255,0.25)', flexShrink:0, transform: popoverOpen ? 'rotate(180deg)' : 'none', transition:'transform 0.2s' }}><polyline points="6 9 12 15 18 9"/></svg>
          </button>
        </div>

        <ProfilePanel
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
          onLogout={onLogout}
          userRole={userRole}
          userName={userName}
          userEmail={userEmail}
          userTitle={userTitle}
          userBranch={userBranch}
        />

        <style>{`
          @keyframes logoPulse {
            0%, 100% {
              opacity: 0.55;
              transform: scale(1);
            }
            50% {
              opacity: 1;
              transform: scale(1.10);
            }
          }
        `}</style>
      </aside>
    </>
  )
}
