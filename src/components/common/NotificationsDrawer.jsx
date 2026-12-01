import React, { useEffect } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { NotificationsPage } from '../../pages/NotificationsPage.jsx';
import { Bell, X } from 'lucide-react';

export function NotificationsDrawer() {
  const { notificationsDrawerOpen, setNotificationsDrawerOpen, unreadNotificationCount } = useApp();

  useEffect(() => {
    if (!notificationsDrawerOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setNotificationsDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [notificationsDrawerOpen, setNotificationsDrawerOpen]);

  if (!notificationsDrawerOpen) return null;

  return (
    <div
      className="notifications-drawer-backdrop"
      onClick={() => setNotificationsDrawerOpen(false)}
      role="presentation"
    >
      <aside
        className="notifications-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Notification Center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="notifications-drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="drawer-title-icon">
              <Bell size={18} color="#059669" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#172033' }}>
                  Notifications
                </h2>
                {unreadNotificationCount > 0 && (
                  <span className="drawer-unread-pill" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {unreadNotificationCount} unread
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: '#64748B', fontWeight: 500, marginTop: 1 }}>
                Real-time treasury alerts & due-date reminders
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn-header-action"
            style={{ width: 34, height: 34 }}
            onClick={() => setNotificationsDrawerOpen(false)}
            aria-label="Close notifications drawer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="notifications-drawer-body">
          <NotificationsPage
            embedded
            onNavigateClose={() => setNotificationsDrawerOpen(false)}
          />
        </div>
      </aside>
    </div>
  );
}
