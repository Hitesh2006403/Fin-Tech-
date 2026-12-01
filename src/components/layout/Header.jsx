import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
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
  const {
    user,
    setMobileMenuOpen,
    unreadNotificationCount,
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
    '/': 'Overview',
    '/dashboard': 'Overview',
    '/ledger': 'Cash & Ledger',
    '/forecast': 'Forecast & Simulator',
    '/analyzer': 'AI Advisor',
    '/advisor': 'AI Advisor',
    '/income': 'Cash & Ledger',
    '/expenses': 'Cash & Ledger',
    '/transactions': 'Cash & Ledger',
    '/prioritization': 'Cash & Ledger',
    '/safe-to-spend': 'Forecast & Simulator',
    '/simulator': 'Forecast & Simulator',
    '/savings': 'Forecast & Simulator',
    '/notifications': 'Notifications',
    '/settings': 'Settings'
  };
  const currentPageTitle = routeTitleMap[location.pathname] || 'FinSight';

  const handleHeaderBack = () => {
    navigationTracker.goBack(navigate, '/dashboard');
  };

  const isAdminUser = Boolean(
    user?.isAdmin ||
    user?.role === 'Super Administrator' ||
    ['hiteshav2006@gmail.com', 'dishankbs04@gmail.com'].includes((user?.email || '').toLowerCase().trim())
  );

  const todayStr = new Intl.DateTimeFormat('en-IN', {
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
            aria-label="Back to previous page"
            title="Back to previous page"
            id="header-back-button"
          >
            <ArrowLeft size={16} />
            <span className="header-back-btn-text">Back</span>
          </button>
        )}

        <button
          type="button"
          className="mobile-menu-toggle"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open sidebar menu"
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
            <span>Guest Demo Mode</span>
          </div>
        )}
      </div>

      {/* Right: Quick Add, Top Utility Triggers (Notifications Drawer & Settings Modal), Profile Menu */}
      <div className="header-actions-col">
        <button
          type="button"
          className="btn-quick-add"
          onClick={() => setQuickAddModalOpen(true)}
          title="Add Record"
          aria-label="Add Record"
        >
          <Plus size={16} />
          <span className="btn-quick-add-text">Add Record</span>
        </button>

        {/* Notifications Drawer Trigger with numeric unread badge */}
        <button
          type="button"
          id="header-notifications-btn"
          className="btn-header-action"
          onClick={() => setNotificationsDrawerOpen(true)}
          title="Open notifications"
          aria-label={unreadNotificationCount > 0 ? `Notifications (${unreadNotificationCount} unread)` : 'Notifications'}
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
          title="Settings & Preferences"
          aria-label="Open settings"
        >
          <Settings size={18} />
        </button>

        {/* User Profile & Menu */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className="user-profile-btn"
            onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
            aria-label="Open user profile menu"
          >
            <div className="user-avatar-circle">
              {user?.avatarInitials || 'AV'}
            </div>
            <div className="user-meta-text">
              <div className="user-name-title">{user?.name || 'User'}</div>
              <div className="user-role-sub">{user?.role || 'Freelance Product Architect'}</div>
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
                  <span>Settings &amp; Preferences</span>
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
                    <span>Admin Console</span>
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
                  <span>{isSyncing ? 'Syncing Server Data...' : 'Sync Live Data'}</span>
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
                  <span>Sign Out</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
