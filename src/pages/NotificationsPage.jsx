import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext.jsx';
import { TtsReadButton } from '../components/common/TtsReadButton.jsx';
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
  CheckCircle2,
  BellOff,
  Moon
} from 'lucide-react';

export function NotificationsPage({ embedded = false, onNavigateClose = null }) {
  const { t } = useTranslation();
  const {
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    setActiveRoute,
    preferences,
    setPreferences,
    language
  } = useApp();

  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'unread' | 'critical'
  const [showConfig, setShowConfig] = useState(false);

  const safeNotifications = Array.isArray(notifications) ? notifications : [];

  const isQuietHoursActive = useMemo(() => {
    const start = preferences?.quietHoursStart;
    const end = preferences?.quietHoursEnd;
    if (!start || !end) return false;
    const parseMins = (v) => {
      const m = String(v).trim().match(/^(\d{1,2}):(\d{2})$/);
      if (!m) return null;
      return Number(m[1]) * 60 + Number(m[2]);
    };
    const s = parseMins(start);
    const e = parseMins(end);
    if (s === null || e === null || s === e) return false;
    const now = new Date();
    const cur = now.getHours() * 60 + now.getMinutes();
    return s < e ? (cur >= s && cur < e) : (cur >= s || cur < e);
  }, [preferences?.quietHoursStart, preferences?.quietHoursEnd]);

  const alertsSpeechText = useMemo(() => {
    const unread = safeNotifications.filter(n => !n.isRead);
    const topItems = (unread.length > 0 ? unread : safeNotifications).slice(0, 3);
    if (topItems.length === 0) return t('notifications.emptyDesc');
    const intro = t('notifications.alertsSpeechIntro', { count: unread.length });
    return `${intro} ${topItems.map(n => `${n.title}. ${n.description || ''}`.trim()).join(' ')}`;
  }, [safeNotifications, t]);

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
            <h1 className="page-title">{t('notifications.title')}</h1>
            <p className="page-subtitle">
              {t('notifications.subtitle')}
            </p>
          </div>
        ) : (
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.45 }}>
            {t('notifications.embeddedSubtitle')}
          </p>
        )}

        <div className="page-actions-group" style={embedded ? { gap: 8 } : undefined}>
          <TtsReadButton
            text={alertsSpeechText}
            language={language}
            label={t('notifications.listenAlerts')}
            compact={embedded}
          />

          <button
            type="button"
            className="btn-secondary"
            style={embedded ? { padding: '6px 10px', fontSize: 12 } : undefined}
            onClick={() => setShowConfig(!showConfig)}
          >
            <Settings size={14} />
            <span>{t('notifications.alertRules')}</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            style={embedded ? { padding: '6px 10px', fontSize: 12 } : undefined}
            onClick={markAllNotificationsRead}
            disabled={safeNotifications.every(n => n.isRead)}
          >
            <CheckCheck size={14} />
            <span>{t('notifications.markAllRead')}</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            style={{ color: '#EF4444', ...(embedded ? { padding: '6px 10px', fontSize: 12 } : {}) }}
            onClick={clearNotifications}
            disabled={safeNotifications.length === 0}
          >
            <Trash2 size={14} />
            <span>{t('notifications.clearShort')}</span>
          </button>
        </div>
      </div>

      {/* Paused / Quiet Hours Status Notices */}
      {preferences?.notificationsEnabled === false && (
        <div
          role="status"
          style={{
            marginBottom: 16,
            padding: '10px 14px',
            borderRadius: 10,
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            color: '#92400E',
            fontSize: 12.5,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}
        >
          <BellOff size={15} />
          <span>{t('notifications.notificationsPaused')}</span>
        </div>
      )}

      {isQuietHoursActive && (
        <div
          role="status"
          style={{
            marginBottom: 16,
            padding: '10px 14px',
            borderRadius: 10,
            background: 'rgba(56, 189, 248, 0.12)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            color: '#0369A1',
            fontSize: 12.5,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}
        >
          <Moon size={15} />
          <span>{t('notifications.quietHoursActive')}</span>
        </div>
      )}

      {/* Config Drawer (Expandable) */}
      {showConfig && (
        <div className="card" style={{ marginBottom: 24 }}>
          <h3 className="card-title-h3" style={{ marginBottom: 14 }}>{t('notifications.configTitle')}</h3>
          
          <div className="form-grid-2">
            <div className="form-group-item">
              <label className="form-label-title">{t('settings.lowBalanceThreshold')}</label>
              <input
                type="number"
                step="2500"
                className="form-input-control"
                value={preferences.lowBalanceAlertThreshold}
                onChange={(e) => setPreferences({ ...preferences, lowBalanceAlertThreshold: Number(e.target.value) })}
              />
              <span style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>{t('notifications.lowBalanceHint')}</span>
            </div>

            <div className="form-group-item">
              <label className="form-label-title">{t('notifications.leadTimeLabel')}</label>
              <select
                className="form-input-control"
                value={preferences.billReminderLeadDays}
                onChange={(e) => setPreferences({ ...preferences, billReminderLeadDays: Number(e.target.value) })}
              >
                <option value={1}>{t('notifications.lead1Day')}</option>
                <option value={3}>{t('notifications.lead3Days')}</option>
                <option value={7}>{t('notifications.lead7Days')}</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="filter-chips-row" style={{ display: 'flex', gap: 6, marginBottom: 20, background: '#E9EEF3', padding: 4, borderRadius: 11, border: '1px solid #DCE4EB', maxWidth: '100%', boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.28), inset -2px -2px 5px rgba(255, 255, 255, 0.85)' }}>
        {[
          { id: 'all', label: `${t('notifications.allAlerts')} (${safeNotifications.length})` },
          { id: 'unread', label: `${t('notifications.unreadStatus')} (${safeNotifications.filter(n => !n.isRead).length})` },
          { id: 'critical', label: `${t('notifications.criticalFilter')} (${safeNotifications.filter(n => n.severity === 'critical').length})` }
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
            <h4 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>{t('notifications.emptyFilterTitle')}</h4>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>{t('notifications.emptyFilterDesc')}</p>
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
                    <span>{t('notifications.resolveAction')}</span>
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
