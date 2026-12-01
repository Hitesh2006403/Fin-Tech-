import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext.jsx';
import { LanguageSwitcher } from '../common/LanguageSwitcher.jsx';
import {
  Menu,
  Bell,
  Plus,
  Calendar,
  LogOut,
  Settings,
  RefreshCw,
  ShieldAlert,
  ArrowLeft
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { navigationTracker } from '../../services/navigationTracker.js';

export function Header() {
  const { t, i18n } = useTranslation();
  const {
    user,
    setMobileMenuOpen,
    unreadNotificationCount,
    openQuickAdd,
    setQuickAddModalOpen,
    setNotificationsDrawerOpen,
    setSettingsModalOpen,
    refreshData,
    isSyncing,
    logout
  } = useApp();

  const navigate = useNavigate();
  const location = useLocation();
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  const isSubpage = location.pathname !== '/dashboard' && location.pathname !== '/';

  const routeTitleMap = {
    '/': t('nav.dashboardShort'),
    '/dashboard': t('nav.dashboardShort'),
    '/ledger': t('nav.ledger'),
    '/forecast': t('nav.forecast'),
    '/analyzer': t('nav.analyzerShort'),
    '/advisor': t('nav.analyzerShort'),
    '/income': t('nav.ledger'),
    '/expenses': t('nav.ledger'),
    '/transactions': t('nav.ledger'),
    '/prioritization': t('nav.ledger'),
    '/safe-to-spend': t('nav.forecast'),
    '/simulator': t('nav.forecast'),
    '/savings': t('nav.forecast'),
    '/notifications': t('nav.notificationsShort'),
    '/settings': t('nav.settingsShort'),
    '/bank/callback': t('bank.callbackTitle')
  };
  const currentPageTitle = routeTitleMap[location.pathname] || t('common.appName');

  const handleHeaderBack = () => {
    navigationTracker.goBack(navigate, '/dashboard');
  };

  const isAdminUser = Boolean(
    user?.isAdmin ||
    user?.role === 'Super Administrator' ||
    ['hiteshav2006@gmail.com', 'dishankbs04@gmail.com'].includes((user?.email || '').toLowerCase().trim())
  );

  const todayStr = new Intl.DateTimeFormat(i18n.language === 'kn' ? 'kn-IN' : 'en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(new Date());

  return (
    <header className="app-header">
      {/* Left: Back Button (on subpages), Mobile Toggle, Workspace Title & Date */}
      <div className="header-left-col">
        {isSubpage && (
          <button
            type="button"
            className="header-back-btn"
            onClick={handleHeaderBack}
            aria-label={t('common.back')}
            title={t('common.back')}
            id="header-back-button"
          >
            <ArrowLeft size={16} />
            <span className="header-back-btn-text">{t('common.back')}</span>
          </button>
        )}

        <button
          type="button"
          className="mobile-menu-toggle"
          onClick={() => setMobileMenuOpen(true)}
          aria-label={t('nav.openMenu')}
        >
          <Menu size={22} />
        </button>

        <span className="header-page-title">{currentPageTitle}</span>

        <div className="header-date-badge">
          <Calendar size={14} color="#059669" />
          <span>{todayStr}</span>
        </div>

        {user?.isGuest && (
          <div className="badge badge-info header-guest-badge">
            <span>{t('common.guestMode')}</span>
          </div>
        )}
      </div>

      {/* Right: Language Switcher, Quick Add, Top Utility Triggers, Profile Menu */}
      <div className="header-actions-col">
        <LanguageSwitcher showIcon={false} />

        <button
          type="button"
          className="btn-quick-add"
          onClick={() => (openQuickAdd ? openQuickAdd('income') : setQuickAddModalOpen(true))}
          title={t('nav.quickAdd')}
          aria-label={t('nav.quickAdd')}
        >
          <Plus size={16} />
          <span className="btn-quick-add-text">{t('nav.quickAdd')}</span>
        </button>

        {/* Notifications Drawer Trigger with numeric unread badge */}
        <button
          type="button"
          id="header-notifications-btn"
          className="btn-header-action"
          onClick={() => setNotificationsDrawerOpen(true)}
          title={t('nav.notifications')}
          aria-label={unreadNotificationCount > 0 ? `${t('nav.notificationsShort')} (${unreadNotificationCount})` : t('nav.notificationsShort')}
        >
          <Bell size={18} />
          {unreadNotificationCount > 0 && (
            <span className="header-notification-count-badge">
              {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
            </span>
          )}
        </button>

        {/* Settings Modal Trigger */}
        <button
          type="button"
          id="header-settings-btn"
          className="btn-header-action"
          onClick={() => setSettingsModalOpen(true)}
          title={t('nav.settings')}
          aria-label={t('nav.settings')}
        >
          <Settings size={18} />
        </button>

        {/* User Profile & Menu */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className="user-profile-btn"
            onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
            aria-label={t('nav.settings')}
          >
            <div className="user-avatar-circle">
              {user?.avatarInitials || 'AV'}
            </div>
            <div className="user-meta-text">
              <div className="user-name-title">{user?.name || 'User'}</div>
              <div className="user-role-sub">{t('nav.treasuryPlanner')}</div>
            </div>
          </button>

          {profileDropdownOpen && (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 190 }}
                onClick={() => setProfileDropdownOpen(false)}
              />
              <div className="profile-dropdown-menu">
                <div style={{ padding: '10px 16px', borderBottom: '1px solid #DCE4EB' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#172033' }}>{user?.name || 'User'}</div>
                  <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>{user?.email || ''}</div>
                </div>

                <button
                  type="button"
                  className="profile-dropdown-item"
                  onClick={() => {
                    setSettingsModalOpen(true);
                    setProfileDropdownOpen(false);
                  }}
                >
                  <Settings size={15} />
                  <span>{t('nav.settings')}</span>
                </button>

                {isAdminUser && (
                  <button
                    type="button"
                    className="profile-dropdown-item"
                    style={{ color: '#059669', fontWeight: 700 }}
                    onClick={() => {
                      navigate('/admin');
                      setProfileDropdownOpen(false);
                    }}
                  >
                    <ShieldAlert size={15} color="#059669" />
                    <span>{t('nav.adminPortal')}</span>
                  </button>
                )}

                <button
                  type="button"
                  className="profile-dropdown-item"
                  onClick={async () => {
                    setProfileDropdownOpen(false);
                    await refreshData();
                  }}
                >
                  <RefreshCw size={15} style={{ animation: isSyncing ? 'spin 1s linear infinite' : 'none' }} />
                  <span>{isSyncing ? t('common.loading') : t('common.liveSync')}</span>
                </button>

                <div style={{ height: 1, background: '#DCE4EB', margin: '4px 0' }} />

                <button
                  type="button"
                  className="profile-dropdown-item danger"
                  onClick={() => {
                    logout();
                    setProfileDropdownOpen(false);
                  }}
                >
                  <LogOut size={15} />
                  <span>{t('nav.signOut')}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
