import React from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext.jsx';
import {
  LayoutDashboard,
  Wallet,
  LineChart,
  Sparkles,
  X,
  ShieldAlert,
  ChevronRight
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';

export function Sidebar() {
  const { t } = useTranslation();
  const {
    setActiveRoute,
    mobileMenuOpen,
    setMobileMenuOpen,
    setSettingsModalOpen,
    user
  } = useApp();

  const navigate = useNavigate();
  const location = useLocation();

  const isAdminUser = Boolean(
    user?.isAdmin ||
    user?.role === 'Super Administrator' ||
    ['hiteshav2006@gmail.com', 'dishankbs04@gmail.com'].includes((user?.email || '').toLowerCase().trim())
  );

  const navItems = [
    { id: 'dashboard', path: '/dashboard', label: t('nav.dashboardShort'), icon: LayoutDashboard },
    { id: 'ledger', path: '/ledger', label: t('nav.ledger'), icon: Wallet },
    { id: 'forecast', path: '/forecast', label: t('nav.forecast'), icon: LineChart },
    { id: 'analyzer', path: '/analyzer', label: t('nav.analyzerShort'), icon: Sparkles, badge: 'AI' }
  ];

  const isItemActive = (item) => {
    const p = location.pathname;
    if (item.id === 'dashboard') return p === '/dashboard' || p === '/';
    if (item.id === 'ledger') {
      return p.startsWith('/ledger') || ['/income', '/expenses', '/transactions', '/prioritization'].includes(p);
    }
    if (item.id === 'forecast') {
      return p.startsWith('/forecast') || ['/simulator', '/safe-to-spend', '/savings'].includes(p);
    }
    if (item.id === 'analyzer') {
      return p.startsWith('/analyzer') || p.startsWith('/advisor');
    }
    return p === item.path;
  };

  const handleNavClick = (item) => {
    navigate(item.path);
    if (setActiveRoute) setActiveRoute(item.id);
    setMobileMenuOpen(false);
  };

  return (
    <>
      {mobileMenuOpen && (
        <div
          className="sidebar-backdrop active"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside className={`app-sidebar ${mobileMenuOpen ? 'open' : ''}`}>
        {/* Brand Header */}
        <div className="sidebar-brand-wrapper">
          <div className="sidebar-logo">
            <div className="logo-badge">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
                <polyline points="16 7 22 7 22 13" />
              </svg>
            </div>
            <div>
              <div className="logo-text-title">{t('common.appName')}</div>
              <div className="logo-text-sub">{t('common.tagline')}</div>
            </div>
          </div>

          <button
            type="button"
            className="sidebar-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label={t('nav.closeMenu')}
          >
            <X size={20} />
          </button>
        </div>

        {/* Consolidated 4 Core Workspaces */}
        <nav className="sidebar-nav-container" aria-label={t('nav.navigation')}>
          <div className="sidebar-section-label">{t('nav.navigation')}</div>

          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item);

            return (
              <button
                key={item.id}
                type="button"
                className={`nav-link-btn ${active ? 'active' : ''}`}
                onClick={() => handleNavClick(item)}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={18} />
                <span>{item.label}</span>

                {item.badge && (
                  <span className="sidebar-ai-pill">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Pinned Footer: Clickable User Profile Card + Status Indicator */}
        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-profile-trigger"
            onClick={() => {
              setSettingsModalOpen(true);
              setMobileMenuOpen(false);
            }}
            title={t('nav.settings')}
            aria-label={t('nav.settings')}
          >
            <div className="user-avatar-circle" style={{ width: 34, height: 34, flexShrink: 0 }}>
              {user?.avatarInitials || 'AV'}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#172033', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.name || 'User'}
              </div>
              <div style={{ fontSize: 11, color: '#64748B', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {t('nav.treasuryPlanner')}
              </div>
            </div>
            <ChevronRight size={14} color="#64748B" style={{ flexShrink: 0 }} />
          </button>

          <div className="environment-status-pill">
            <span className="env-label">{user?.isGuest ? t('common.guestMode') : t('common.liveSync')}</span>
            <span className="env-status-dot" />
          </div>

          {isAdminUser && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                navigate('/admin');
                setMobileMenuOpen(false);
              }}
              style={{
                marginTop: 10,
                width: '100%',
                fontSize: 12,
                padding: '8px 12px'
              }}
            >
              <ShieldAlert size={14} color="#059669" />
              <span>{t('nav.adminPortal')}</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
