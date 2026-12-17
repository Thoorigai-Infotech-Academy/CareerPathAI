import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  LayoutDashboard,
  FileUp,
  BarChart3,
  Briefcase,
  Radio,
  Sparkles,
  Target,
  ClipboardList,
  LogOut,
} from 'lucide-react';
import BrandIcon from './BrandIcon';
import careerPathLogo from '../assets/careerpath-logo.png';

const MOBILE_LAYOUT_QUERY = '(max-width: 760px)';
const SIDEBAR_PREFERENCE_KEY = 'careerpathSidebarOpen';

const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, colors: ['#f59e0b', '#f97316'] },
  { to: '/resume', label: 'Resume Upload', icon: FileUp, colors: ['#10b981', '#34d399'] },
  { to: '/analysis', label: 'Resume Analysis', icon: BarChart3, colors: ['#8b5cf6', '#d946ef'] },
  { to: '/jobs', label: 'Job Discovery', icon: Briefcase, colors: ['#38bdf8', '#6366f1'] },
  { to: '/live-jobs', label: 'Live Jobs', icon: Radio, colors: ['#fb7185', '#f43f5e'] },
  { to: '/improve', label: 'Fix My Resume', icon: Sparkles, colors: ['#fbbf24', '#a855f7'] },
  { to: '/learning', label: 'Skill Gaps & Plan', icon: Target, colors: ['#22d3ee', '#14b8a6'] },
  { to: '/applications', label: 'Applications', icon: ClipboardList, colors: ['#fb923c', '#f59e0b'] },
];

const readDesktopSidebarPreference = () => {
  try {
    return window.sessionStorage.getItem(SIDEBAR_PREFERENCE_KEY) !== 'closed';
  } catch (error) {
    console.warn('Could not read the sidebar preference:', error);
    return true;
  }
};

const saveDesktopSidebarPreference = (open) => {
  try {
    window.sessionStorage.setItem(SIDEBAR_PREFERENCE_KEY, open ? 'open' : 'closed');
  } catch (error) {
    console.warn('Could not save the sidebar preference:', error);
  }
};

export default function Layout({ user, onLogout, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_LAYOUT_QUERY).matches);
  const [sidebarOpen, setSidebarOpen] = useState(() => (
    window.matchMedia(MOBILE_LAYOUT_QUERY).matches ? false : readDesktopSidebarPreference()
  ));
  const activeNavItem = navItems.find(({ to }) => (
    location.pathname === to || location.pathname.startsWith(`${to}/`)
  )) || navItems[0];
  const ActiveRouteIcon = activeNavItem.icon;

  useEffect(() => {
    const mobileLayout = window.matchMedia(MOBILE_LAYOUT_QUERY);
    const handleViewportChange = (event) => {
      setIsMobile(event.matches);
      setSidebarOpen(event.matches ? false : readDesktopSidebarPreference());
    };

    mobileLayout.addEventListener('change', handleViewportChange);
    return () => mobileLayout.removeEventListener('change', handleViewportChange);
  }, []);

  const handleToggleSidebar = () => {
    const nextOpen = !sidebarOpen;
    setSidebarOpen(nextOpen);
    if (!isMobile) saveDesktopSidebarPreference(nextOpen);
  };

  const handleLogout = () => {
    onLogout();
    navigate('/login');
  };

  return (
    <div className={`app-shell${sidebarOpen ? '' : ' is-sidebar-closed'}`}>
      <aside
        id="app-sidebar"
        className="app-sidebar"
        aria-hidden={isMobile && !sidebarOpen}
        inert={isMobile && !sidebarOpen}
        style={{
          background: 'rgba(12, 18, 31, 0.96)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        <div className="app-sidebar-content">
          <div className="app-sidebar-brand" style={{ alignItems: 'center', gap: '10px', padding: '0 10px 18px', borderBottom: '1px solid rgba(148, 163, 184, 0.12)', marginBottom: '16px' }}>
            <img
              src={careerPathLogo}
              alt="CareerPath AI logo"
              className="sidebar-logo-icon"
              style={{ width: '36px', height: '36px', objectFit: 'contain' }}
            />
            <span style={{ fontSize: '19px', fontWeight: '700', background: 'linear-gradient(90deg, #d946ef, #8b5cf6, #22d3ee)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              CareerPath AI
            </span>
          </div>

          <nav style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            {navItems.map(({ to, label, icon: Icon, colors }) => (
              <NavLink
                key={to}
                to={to}
                aria-label={label}
                title={label}
                className={({ isActive }) => to === '/resume'
                  ? `resume-upload-nav-link${isActive ? ' is-active' : ''}`
                  : undefined}
                style={({ isActive }) => ({
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  textDecoration: 'none',
                  fontSize: '16px',
                  fontWeight: isActive ? '600' : '400',
                  background: isActive ? 'linear-gradient(90deg, rgba(99, 102, 241, 0.28), rgba(34, 211, 238, 0.16))' : 'transparent',
                  border: isActive ? '1px solid rgba(34, 211, 238, 0.35)' : '1px solid transparent',
                  color: isActive ? '#67e8f9' : '#b0bdcf',
                })}
              >
                <BrandIcon Icon={Icon} colors={colors} size={23} className="app-nav-icon" />
                <span className="app-nav-label">{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="app-sidebar-footer" style={{ borderTop: '1px solid rgba(148, 163, 184, 0.12)', paddingTop: '14px' }}>
          <div style={{ fontSize: '14px', color: '#a8b5c7', padding: '0 10px 10px' }}>
            {user?.email || 'Google Account'}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Logout"
            title="Logout"
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 12px',
              background: 'rgba(239, 68, 68, 0.12)',
              color: '#fca5a5',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              borderRadius: '10px',
              fontSize: '16px',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            <BrandIcon Icon={LogOut} colors={['#f87171', '#ef4444']} size={22} className="app-nav-icon" /> <span className="app-nav-label">Logout</span>
          </button>
        </div>
      </aside>

      {isMobile && sidebarOpen && (
        <button
          type="button"
          className="app-sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation"
        />
      )}

      <button
        type="button"
        className={`app-sidebar-toggle${!sidebarOpen && isMobile ? ' is-mobile-collapsed' : ''}`}
        onClick={handleToggleSidebar}
        aria-label={sidebarOpen
          ? 'Collapse navigation'
          : `Expand navigation. Current page: ${activeNavItem.label}.`}
        aria-controls="app-sidebar"
        aria-expanded={sidebarOpen}
        title={sidebarOpen ? 'Collapse navigation' : `Current page: ${activeNavItem.label}. Expand navigation`}
      >
        {sidebarOpen
          ? <BrandIcon Icon={ChevronLeft} colors={['#22d3ee', '#6366f1']} size={18} />
          : isMobile
            ? <BrandIcon Icon={ActiveRouteIcon} colors={activeNavItem.colors} size={18} className="app-sidebar-toggle-route-icon" />
            : <BrandIcon Icon={ChevronRight} colors={['#22d3ee', '#6366f1']} size={18} />}
      </button>

      <main
        className="app-main"
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
        }}
      >
        <div className="app-content-container">
          {children}
        </div>
      </main>
    </div>
  );
}