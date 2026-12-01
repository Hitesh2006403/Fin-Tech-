import React, { useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import {
  Bell,
  CheckCheck,
  Trash2,
  AlertTriangle,
  Clock,
  Info,
  ArrowRight,
  Settings,
  ShieldCheck,
  CheckCircle2
} from 'lucide-react';

export function NotificationsPage({ embedded = false, onNavigateClose = null }) {
  const {
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    setActiveRoute,
    preferences,
    setPreferences
  } = useApp();

  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'unread' | 'critical'
  const [showConfig, setShowConfig] = useState(false);

  const safeNotifications = Array.isArray(notifications) ? notifications : [];

  const filteredNotifications = safeNotifications.filter(n => {
    if (activeTab === 'unread') return !n.isRead;
    if (activeTab === 'critical') return n.severity === 'critical';
    return true;
  });

  const handleNotificationClick = (notif) => {
    markNotificationRead(notif.id);
    if (notif.actionPage) {
      setActiveRoute(notif.actionPage);
    }
    if (typeof onNavigateClose === 'function') {
      onNavigateClose();
    }
  };

  return (
    <div className={embedded ? 'embedded-panel-body' : 'page-container'}>
      
      {/* Header */}
      <div className="page-header-row" style={embedded ? { marginBottom: 16 } : undefined}>
        {!embedded ? (
          <div>
            <h1 className="page-title">Notification Center</h1>
            <p className="page-subtitle">
              Automated alerts for impending bills, projected balance shortfalls, and irregular income milestones.
            </p>
          </div>
        ) : (
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.45 }}>
            Automated alerts for bills, shortfalls, and income milestones.
          </p>
        )}

        <div className="page-actions-group" style={embedded ? { gap: 8 } : undefined}>
          <button
            type="button"
            className="btn-secondary"
            style={embedded ? { padding: '6px 10px', fontSize: 12 } : undefined}
            onClick={() => setShowConfig(!showConfig)}
          >
            <Settings size={14} />
            <span>Alert Rules</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            style={embedded ? { padding: '6px 10px', fontSize: 12 } : undefined}
            onClick={markAllNotificationsRead}
            disabled={safeNotifications.every(n => n.isRead)}
          >
            <CheckCheck size={14} />
            <span>Mark All Read</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            style={{ color: '#EF4444', ...(embedded ? { padding: '6px 10px', fontSize: 12 } : {}) }}
            onClick={clearNotifications}
            disabled={safeNotifications.length === 0}
          >
            <Trash2 size={14} />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Config Drawer (Expandable) */}
      {showConfig && (
        <div className="card" style={{ marginBottom: 24 }}>
          <h3 className="card-title-h3" style={{ marginBottom: 14 }}>Notification Configuration</h3>
          
          <div className="form-grid-2">
            <div className="form-group-item">
              <label className="form-label-title">Low Balance Alert Threshold (₹ INR)</label>
              <input
                type="number"
                step="2500"
                className="form-input-control"
                value={preferences.lowBalanceAlertThreshold}
                onChange={(e) => setPreferences({ ...preferences, lowBalanceAlertThreshold: Number(e.target.value) })}
              />
              <span style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>Triggers warning when projected balance falls below this number.</span>
            </div>

            <div className="form-group-item">
              <label className="form-label-title">Bill Due Reminder Lead Time</label>
              <select
                className="form-input-control"
                value={preferences.billReminderLeadDays}
                onChange={(e) => setPreferences({ ...preferences, billReminderLeadDays: Number(e.target.value) })}
              >
                <option value={1}>1 Day Before Due Date</option>
                <option value={3}>3 Days Before Due Date (Recommended)</option>
                <option value={7}>7 Days Before Due Date</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="filter-chips-row" style={{ display: 'flex', gap: 6, marginBottom: 20, background: '#E9EEF3', padding: 4, borderRadius: 11, border: '1px solid #DCE4EB', maxWidth: '100%', boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.28), inset -2px -2px 5px rgba(255, 255, 255, 0.85)' }}>
        {[
          { id: 'all', label: `All Alerts (${safeNotifications.length})` },
          { id: 'unread', label: `Unread (${safeNotifications.filter(n => !n.isRead).length})` },
          { id: 'critical', label: `Critical Risk (${safeNotifications.filter(n => n.severity === 'critical').length})` }
        ].map(tab => (
          <button
            key={tab.id}
            type="button"
            style={{
              border: 'none',
              background: activeTab === tab.id ? '#059669' : 'transparent',
              color: activeTab === tab.id ? '#FFFFFF' : '#64748B',
              fontWeight: activeTab === tab.id ? 700 : 600,
              fontSize: 12.5,
              padding: '7px 14px',
              borderRadius: 8,
              cursor: 'pointer',
              transition: 'all 0.18s ease',
              boxShadow: activeTab === tab.id ? '3px 3px 8px rgba(5, 150, 105, 0.25)' : 'none'
            }}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Notification List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {filteredNotifications.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
            <CheckCircle2 size={36} color="#10B981" style={{ margin: '0 auto 12px auto' }} />
            <h4 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>All Caught Up</h4>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>No notifications in this filter category.</p>
          </div>
        ) : (
          filteredNotifications.map(notif => {
            const isCritical = notif.severity === 'critical';
            return (
              <div
                key={notif.id}
                className="card"
                style={{
                  padding: '18px 22px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 16,
                  background: notif.isRead ? '#E9EEF3' : '#F1F5F9',
                  borderLeftWidth: 4,
                  borderLeftColor: isCritical ? '#EF4444' : '#059669',
                  boxShadow: notif.isRead ? 'var(--neu-raised-sm)' : 'var(--neu-raised)',
                  cursor: 'pointer'
                }}
                onClick={() => handleNotificationClick(notif)}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      background: isCritical ? 'rgba(239, 68, 68, 0.15)' : 'rgba(56, 189, 248, 0.15)',
                      color: isCritical ? '#EF4444' : 'var(--accent-primary)',
                      border: `1px solid ${isCritical ? 'rgba(239, 68, 68, 0.3)' : 'rgba(56, 189, 248, 0.3)'}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    {isCritical ? <AlertTriangle size={18} /> : <Bell size={18} />}
                  </div>

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <h4 style={{ fontSize: 14.5, fontWeight: notif.isRead ? 600 : 700, color: 'var(--text-primary)', margin: 0 }}>
                        {notif.title}
                      </h4>
                      {!notif.isRead && (
                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--accent-primary)', boxShadow: '0 0 6px var(--accent-primary)' }} />
                      )}
                    </div>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 6px 0', lineHeight: 1.45 }}>
                      {notif.description}
                    </p>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {notif.date}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span>Resolve</span>
                    <ArrowRight size={13} />
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

    </div>
  );
}
