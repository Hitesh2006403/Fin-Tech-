import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdmin } from '../../context/AdminContext.jsx';
import { useApp } from '../../context/AppContext.jsx';
import {
  Send,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

export function AdminNotificationsView() {
  const { t } = useTranslation();
  const { language } = useApp();
  const {
    broadcastAnnouncement,
    usersList,
    notifications,
    notificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    clearAdminNotifications
  } = useAdmin();
  const safeNotifications = Array.isArray(notifications) ? notifications : [];

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState('info'); // 'info' | 'warning' | 'critical'
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!title || !description) return;

    setSending(true);
    setFeedback(null);

    try {
      const res = await broadcastAnnouncement({
        title,
        description,
        severity
      });
      const count = res?.deliveredCount || (Array.isArray(usersList) ? usersList.length : 0);
      setFeedback({
        type: 'success',
        message: `${t('admin.sendBroadcast')}: ${count}`
      });
      setTitle('');
      setDescription('');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: t('errors.failedSave')
      });
    } finally {
      setSending(false);
    }
  };

  const dateLocale = language === 'kn' ? 'kn-IN' : 'en-IN';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Title Header */}
      <div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: '#F8FAFC', margin: '0 0 4px 0' }}>
          {t('admin.broadcastPageTitle')}
        </h2>
        <p style={{ fontSize: 13, color: '#94A3B8', margin: 0 }}>
          {t('admin.broadcastPageDesc')}
        </p>
      </div>

      {feedback && (
        <div style={{
          background: feedback.type === 'success' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
          border: `1px solid ${feedback.type === 'success' ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`,
          borderRadius: 12,
          padding: '12px 16px',
          color: feedback.type === 'success' ? '#34D399' : '#FCA5A5',
          fontSize: 13,
          display: 'flex',
          alignItems: 'center',
          gap: 10
        }}>
          {feedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Broadcast Form Card */}
      <div style={{
        background: 'rgba(14, 21, 34, 0.78)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.07)',
        borderRadius: 16,
        padding: '24px',
        boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.4)'
      }}>
        <form onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94A3B8', marginBottom: 6 }}>
              {t('admin.announcementTitle')}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('admin.broadcastTitle')}
              required
              style={{
                width: '100%',
                padding: '10px 14px',
                background: 'rgba(10, 15, 25, 0.85)',
                border: '1px solid rgba(255, 255, 255, 0.09)',
                borderRadius: 8,
                color: '#F8FAFC',
                fontSize: 13.5,
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94A3B8', marginBottom: 6 }}>
              {t('admin.announcementMsg')}
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('admin.broadcastMsg')}
              rows={4}
              required
              style={{
                width: '100%',
                padding: '10px 14px',
                background: 'rgba(10, 15, 25, 0.85)',
                border: '1px solid rgba(255, 255, 255, 0.09)',
                borderRadius: 8,
                color: '#F8FAFC',
                fontSize: 13.5,
                outline: 'none',
                boxSizing: 'border-box',
                fontFamily: 'inherit',
                resize: 'vertical'
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94A3B8', marginBottom: 6 }}>
              {t('admin.urgencyLevel')}
            </label>
            <div style={{ display: 'flex', gap: 10 }}>
              {[
                { id: 'info', label: t('admin.levelInfo'), color: '#818CF8' },
                { id: 'warning', label: t('admin.levelWarning'), color: '#F59E0B' },
                { id: 'critical', label: t('admin.levelCritical'), color: '#EF4444' }
              ].map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSeverity(opt.id)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 8,
                    border: `1px solid ${severity === opt.id ? opt.color : 'rgba(255, 255, 255, 0.1)'}`,
                    background: severity === opt.id ? `${opt.color}22` : 'rgba(10, 15, 25, 0.85)',
                    color: severity === opt.id ? opt.color : '#94A3B8',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={sending}
            style={{
              padding: '12px 20px',
              marginTop: 8,
              background: 'linear-gradient(135deg, #4F46E5 0%, #6366F1 100%)',
              border: '1px solid rgba(129, 140, 248, 0.3)',
              borderRadius: 10,
              color: '#FFFFFF',
              fontSize: 13.5,
              fontWeight: 700,
              cursor: sending ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              boxShadow: '0 4px 18px rgba(99, 102, 241, 0.25)',
              alignSelf: 'flex-start',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={(e) => { if (!sending) e.currentTarget.style.background = 'linear-gradient(135deg, #4338CA 0%, #4F46E5 100%)'; }}
            onMouseLeave={(e) => { if (!sending) e.currentTarget.style.background = 'linear-gradient(135deg, #4F46E5 0%, #6366F1 100%)'; }}
          >
            <Send size={16} />
            <span>{sending ? t('admin.broadcastingBtn') : t('admin.broadcastAllBtn')}</span>
          </button>
        </form>
      </div>

      {/* Real Admin Notification & Broadcast Feed */}
      <div style={{
        background: 'rgba(14, 21, 34, 0.78)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.07)',
        borderRadius: 16,
        padding: '22px 24px',
        boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.4)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: '#F8FAFC', margin: '0 0 2px 0' }}>
              {t('admin.notificationHistory', { count: safeNotifications.length })}
            </h3>
            <p style={{ fontSize: 12, color: '#94A3B8', margin: 0 }}>
              {notificationCount > 0 ? t('admin.unreadAlertCount', { count: notificationCount }) : t('admin.allCaughtUp')}
            </p>
          </div>
          {safeNotifications.length > 0 && (
            <div style={{ display: 'flex', gap: 8 }}>
              {notificationCount > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    background: 'rgba(99, 102, 241, 0.14)',
                    border: '1px solid rgba(129, 140, 248, 0.35)',
                    color: '#A5B4FC',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {t('admin.markAllRead')}
                </button>
              )}
              <button
                type="button"
                onClick={clearAdminNotifications}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  color: '#FCA5A5',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {t('admin.clearHistory')}
              </button>
            </div>
          )}
        </div>

        {safeNotifications.length === 0 ? (
          <div style={{
            padding: '28px 16px',
            textAlign: 'center',
            color: '#94A3B8',
            fontSize: 13,
            background: 'rgba(10, 15, 25, 0.5)',
            borderRadius: 12,
            border: '1px dashed rgba(255, 255, 255, 0.08)'
          }}>
            {t('admin.noNotificationsFeed')}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {safeNotifications.map((item) => (
              <div
                key={item.id}
                onClick={() => !item.isRead && markNotificationRead(item.id)}
                style={{
                  padding: '12px 16px',
                  borderRadius: 12,
                  background: item.isRead ? 'rgba(10, 15, 25, 0.65)' : 'rgba(99, 102, 241, 0.12)',
                  border: item.isRead ? '1px solid rgba(255, 255, 255, 0.06)' : '1px solid rgba(129, 140, 248, 0.35)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 12,
                  cursor: item.isRead ? 'default' : 'pointer'
                }}
              >
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: item.isRead ? 600 : 700, color: '#F8FAFC' }}>
                    {item.title}
                  </div>
                  {item.description && (
                    <div style={{ fontSize: 12.5, color: '#94A3B8', marginTop: 4 }}>
                      {item.description}
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: '#64748B', marginTop: 6 }}>
                    {item.createdAt ? new Date(item.createdAt).toLocaleString(dateLocale, { dateStyle: 'medium', timeStyle: 'short' }) : t('common.today')}
                  </div>
                </div>
                <span style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: item.isRead ? 'rgba(148, 163, 184, 0.12)' : 'rgba(99, 102, 241, 0.25)',
                  color: item.isRead ? '#94A3B8' : '#C7D2FE',
                  whiteSpace: 'nowrap'
                }}>
                  {item.isRead ? t('notifications.readStatus') : t('notifications.unreadStatus')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
