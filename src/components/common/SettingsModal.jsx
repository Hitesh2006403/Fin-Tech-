import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext.jsx';
import { ProfileSettings } from '../../pages/ProfileSettings.jsx';
import { Settings, X, RefreshCw } from 'lucide-react';

export function SettingsModal() {
  const { t } = useTranslation();
  const { settingsModalOpen, setSettingsModalOpen, refreshData, isSyncing } = useApp();

  useEffect(() => {
    if (!settingsModalOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSettingsModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [settingsModalOpen, setSettingsModalOpen]);

  if (!settingsModalOpen) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={() => setSettingsModalOpen(false)}
      role="presentation"
    >
      <div
        className="modal-content-card settings-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={t('nav.settings')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="drawer-title-icon">
              <Settings size={18} color="#059669" />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#172033' }}>
                {t('settings.modalTitle')}
              </h2>
              <div style={{ fontSize: 11.5, color: '#64748B', fontWeight: 500 }}>
                {t('settings.subtitle')}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12, padding: '6px 12px', color: 'var(--accent-primary)' }}
              onClick={() => refreshData({ syncBank: true, forceBank: true })}
              disabled={isSyncing}
            >
              <RefreshCw size={14} style={{ animation: isSyncing ? 'spin 1s linear infinite' : 'none' }} />
              <span>{isSyncing ? t('common.loading') : t('common.liveSync')}</span>
            </button>

            <button
              type="button"
              className="btn-header-action"
              style={{ width: 34, height: 34 }}
              onClick={() => setSettingsModalOpen(false)}
              aria-label={t('common.close')}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="settings-modal-body">
          <ProfileSettings embedded />
        </div>
      </div>
    </div>
  );
}
