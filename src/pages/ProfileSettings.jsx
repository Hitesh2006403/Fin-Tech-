import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext.jsx';
import { apiService } from '../services/apiService.js';
import { exportTransactionsCSV, exportForecastCSV } from '../services/exportService.js';
import ConnectedBankCard from '../components/common/ConnectedBankCard.jsx';
import { LanguageSwitcher } from '../components/common/LanguageSwitcher.jsx';
import {
  Settings,
  User,
  Shield,
  Download,
  FileText,
  RotateCcw,
  RefreshCw,
  LogOut,
  CheckCircle2,
  Lock,
  Wallet,
  DollarSign,
  Trash2,
  AlertCircle,
  Landmark,
  Languages
} from 'lucide-react';

export function ProfileSettings({ embedded = false }) {
  const { t } = useTranslation();
  const {
    user,
    setUser,
    preferences,
    setPreferences,
    incomes,
    expenses,
    leanSavings,
    bankConnection,
    recentBankTransactions,
    language,
    standardForecast,
    refreshData,
    isSyncing,
    clearUserData,
    logout
  } = useApp();

  const [activeTab, setActiveTab] = useState('personal'); // 'personal' | 'financial' | 'bank' | 'security' | 'data'

  // Personal form
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [role, setRole] = useState(user?.role || t('nav.treasuryPlanner'));
  const [timezone, setTimezone] = useState(user?.timezone || 'Asia/Kolkata (IST)');

  // Financial form
  const [startingBalance, setStartingBalance] = useState(preferences?.startingBalance ?? 0);
  const [safetyBuffer, setSafetyBuffer] = useState(preferences?.safetyBuffer ?? 0);
  const [defaultHorizon, setDefaultHorizon] = useState(preferences?.defaultHorizonDays ?? 30);
  const [defaultScenario, setDefaultScenario] = useState(preferences?.defaultScenario || 'expected');
  const [dailySpendingLimit, setDailySpendingLimit] = useState(preferences?.dailySpendingLimit ?? 0);
  const [monthlyBudgetLimit, setMonthlyBudgetLimit] = useState(preferences?.monthlyBudgetLimit ?? 0);
  const [lowBalanceAlertThreshold, setLowBalanceAlertThreshold] = useState(preferences?.lowBalanceAlertThreshold ?? 10000);
  const [billReminderLeadDays, setBillReminderLeadDays] = useState(preferences?.billReminderLeadDays ?? 3);
  const [notificationsEnabled, setNotificationsEnabled] = useState(preferences?.notificationsEnabled !== false);
  const [quietHoursStart, setQuietHoursStart] = useState(preferences?.quietHoursStart || '');
  const [quietHoursEnd, setQuietHoursEnd] = useState(preferences?.quietHoursEnd || '');

  React.useEffect(() => {
    if (user?.name !== undefined) setName(user.name || '');
    if (user?.email !== undefined) setEmail(user.email || '');
    if (user?.role !== undefined) setRole(user.role || t('nav.treasuryPlanner'));
    if (user?.timezone !== undefined) setTimezone(user.timezone || 'Asia/Kolkata (IST)');
  }, [user?.name, user?.email, user?.role, user?.timezone, t]);

  React.useEffect(() => {
    if (preferences?.startingBalance !== undefined) setStartingBalance(Number(preferences.startingBalance));
    if (preferences?.safetyBuffer !== undefined) setSafetyBuffer(Number(preferences.safetyBuffer));
    if (preferences?.defaultHorizonDays !== undefined) setDefaultHorizon(Number(preferences.defaultHorizonDays));
    if (preferences?.defaultScenario) setDefaultScenario(preferences.defaultScenario);
    if (preferences?.dailySpendingLimit !== undefined) setDailySpendingLimit(Number(preferences.dailySpendingLimit));
    if (preferences?.monthlyBudgetLimit !== undefined) setMonthlyBudgetLimit(Number(preferences.monthlyBudgetLimit));
    if (preferences?.lowBalanceAlertThreshold !== undefined) setLowBalanceAlertThreshold(Number(preferences.lowBalanceAlertThreshold));
    if (preferences?.billReminderLeadDays !== undefined) setBillReminderLeadDays(Number(preferences.billReminderLeadDays));
    if (preferences?.notificationsEnabled !== undefined) setNotificationsEnabled(preferences.notificationsEnabled !== false);
    setQuietHoursStart(preferences?.quietHoursStart || '');
    setQuietHoursEnd(preferences?.quietHoursEnd || '');
  }, [
    preferences?.startingBalance,
    preferences?.safetyBuffer,
    preferences?.defaultHorizonDays,
    preferences?.defaultScenario,
    preferences?.dailySpendingLimit,
    preferences?.monthlyBudgetLimit,
    preferences?.lowBalanceAlertThreshold,
    preferences?.billReminderLeadDays,
    preferences?.notificationsEnabled,
    preferences?.quietHoursStart,
    preferences?.quietHoursEnd
  ]);

  // Security form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);

  const [toastMsg, setToastMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const showToast = (msg) => {
    setErrorMsg('');
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  };

  const handleSavePersonal = (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      setErrorMsg(t('settings.personalError'));
      return;
    }
    setUser({
      ...user,
      name: name.trim(),
      email: email.trim(),
      role,
      timezone,
      avatarInitials: name.trim().split(/\s+/).map(n => n[0]).join('').slice(0, 2).toUpperCase() || 'U'
    });
    showToast(t('settings.personalSaved'));
  };

  const handleSaveFinancial = (e) => {
    e.preventDefault();
    if (
      Number(startingBalance) < 0 ||
      Number(safetyBuffer) < 0 ||
      Number(dailySpendingLimit) < 0 ||
      Number(monthlyBudgetLimit) < 0 ||
      Number(lowBalanceAlertThreshold) < 0
    ) {
      setErrorMsg(t('settings.financialNegativeError'));
      return;
    }
    setPreferences({
      ...preferences,
      startingBalance: Number(startingBalance),
      safetyBuffer: Number(safetyBuffer),
      defaultHorizonDays: Number(defaultHorizon),
      defaultScenario,
      dailySpendingLimit: Number(dailySpendingLimit) || 0,
      monthlyBudgetLimit: Number(monthlyBudgetLimit) || 0,
      lowBalanceAlertThreshold: Number(lowBalanceAlertThreshold) || 0,
      billReminderLeadDays: Number(billReminderLeadDays) || 3,
      notificationsEnabled: Boolean(notificationsEnabled),
      quietHoursStart: String(quietHoursStart || '').trim(),
      quietHoursEnd: String(quietHoursEnd || '').trim()
    });
    showToast(t('settings.financialUpdatedToast'));
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (newPassword.length < 8) {
      setErrorMsg(t('settings.passwordLengthError'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg(t('settings.passwordMismatchError'));
      return;
    }
    setPasswordSaving(true);
    try {
      await apiService.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast(t('settings.passwordUpdatedToast'));
    } catch (err) {
      setErrorMsg(err.message || t('settings.passwordUpdateFailed'));
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleDownloadFinalPdf = async () => {
    setPdfExporting(true);
    setErrorMsg('');
    try {
      await apiService.downloadFinalFinancialPdf({
        language,
        fallbackFinancialData: {
          preferences: preferences || {},
          incomes: incomes || [],
          expenses: expenses || [],
          leanSavings: leanSavings || {},
          bankConnection: bankConnection || null,
          bankAuditTransactions: recentBankTransactions || []
        },
        userProfile: user
      });
    } catch (err) {
      setErrorMsg(err.message || t('errors.generic'));
    } finally {
      setPdfExporting(false);
    }
  };

  return (
    <div className={embedded ? 'embedded-settings-root' : 'page-container'}>
      
      {/* Header */}
      {!embedded && (
        <div className="page-header-row">
          <div>
            <h1 className="page-title">{t('settings.title')}</h1>
            <p className="page-subtitle">
              {t('settings.subtitle')}
            </p>
          </div>

          <button
            type="button"
            className="btn-secondary"
            style={{ color: 'var(--accent-primary)', borderColor: 'rgba(56, 189, 248, 0.4)', background: 'rgba(56, 189, 248, 0.08)' }}
            onClick={async () => {
              const res = await refreshData({ syncBank: true, forceBank: true });
              if (res?.bankSyncMeta?.warning) {
                setErrorMsg(res.bankSyncMeta.warning);
              } else {
                showToast(t('settings.syncSuccessToast'));
              }
            }}
          >
            <RefreshCw size={15} style={{ animation: isSyncing ? 'spin 1s linear infinite' : 'none' }} />
            <span>{isSyncing ? t('settings.syncingServer') : t('settings.syncCloudData')}</span>
          </button>
        </div>
      )}

      {errorMsg && (
        <div role="alert" style={{ background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.30)', color: '#B91C1C', padding: '12px 18px', borderRadius: 12, marginBottom: 20, fontSize: 13, display: 'flex', alignItems: 'center', gap: 10 }}>
          <AlertCircle size={16} />
          <span style={{ fontWeight: 600 }}>{errorMsg}</span>
        </div>
      )}

      {toastMsg && (
        <div role="status" style={{ background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.30)', color: '#047857', padding: '12px 18px', borderRadius: 12, marginBottom: 20, fontSize: 13, display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={16} />
          <span style={{ fontWeight: 600 }}>{toastMsg}</span>
        </div>
      )}

      {/* Settings Grid with Tabs */}
      <div className="settings-layout-grid">
        
        {/* Navigation Tabs List */}
        <div className="card settings-tabs-list">
          {[
            { id: 'personal', label: t('settings.tabs.personal'), icon: User },
            { id: 'financial', label: t('settings.tabs.financial'), icon: Wallet },
            { id: 'bank', label: t('settings.tabs.bank'), icon: Landmark },
            { id: 'security', label: t('settings.tabs.security'), icon: Lock },
            { id: 'data', label: t('settings.tabs.data'), icon: Download }
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={`nav-link-btn ${isActive ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Content Cards */}
        <div>
          {/* Tab 1: Personal */}
          {activeTab === 'personal' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Application Language Switcher Card */}
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
                  <div style={{ maxWidth: 520 }}>
                    <h3 className="card-title-h3" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <Languages size={18} color="#059669" />
                      <span>{t('settings.languageSectionTitle')}</span>
                    </h3>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                      {t('settings.languageSectionDesc')}
                    </p>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                    <LanguageSwitcher showIcon />
                    <span style={{ fontSize: 11, color: '#059669', fontWeight: 600 }}>
                      {user?.isAuthenticated ? t('settings.savedToProfile') : ''}
                    </span>
                  </div>
                </div>
              </div>

              <div className="card">
                <h3 className="card-title-h3" style={{ marginBottom: 18 }}>{t('settings.profileInfoTitle')}</h3>
                <form onSubmit={handleSavePersonal}>
                  <div className="form-grid-2">
                    <div className="form-group-item">
                      <label className="form-label-title">{t('settings.fullName')}</label>
                      <input
                        type="text"
                        className="form-input-control"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group-item">
                      <label className="form-label-title">{t('settings.verifiedEmail')}</label>
                      <input
                        type="email"
                        className="form-input-control"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-grid-2">
                    <div className="form-group-item">
                      <label className="form-label-title">{t('settings.professionalRole')}</label>
                      <input
                        type="text"
                        className="form-input-control"
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                      />
                    </div>

                    <div className="form-group-item">
                      <label className="form-label-title">{t('settings.preferredCurrency')}</label>
                      <input
                        type="text"
                        className="form-input-control"
                        value={t('settings.currencyINRLabel')}
                        disabled
                        style={{ background: '#E2E8F0', color: 'var(--text-secondary)', cursor: 'not-allowed' }}
                      />
                    </div>
                  </div>

                  <div className="form-group-item">
                    <label className="form-label-title">{t('settings.timezone')}</label>
                    <select
                      className="form-input-control"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                    >
                      <option value="Asia/Kolkata (IST)">Asia/Kolkata (IST - UTC+5:30)</option>
                      <option value="America/New_York (EST)">America/New_York (EST - UTC-5:00)</option>
                      <option value="Europe/London (GMT)">Europe/London (GMT - UTC+0:00)</option>
                      <option value="Asia/Singapore (SGT)">Asia/Singapore (SGT - UTC+8:00)</option>
                    </select>
                  </div>

                  <button type="submit" className="btn-primary" style={{ marginTop: 10 }}>
                    {t('settings.savePersonalBtn')}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Tab 2: Financial Rules */}
          {activeTab === 'financial' && (
            <div className="card">
              <h3 className="card-title-h3" style={{ marginBottom: 18 }}>{t('settings.financialControlsTitle')}</h3>
              <form onSubmit={handleSaveFinancial}>
                <div className="form-grid-2">
                  <div className="form-group-item">
                    <label className="form-label-title">{t('settings.startingBalance')}</label>
                    <input
                      type="number"
                      step="1000"
                      className="form-input-control"
                      value={startingBalance}
                      onChange={(e) => setStartingBalance(e.target.value)}
                      required
                    />
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>{t('settings.startingBalanceHint')}</span>
                  </div>

                  <div className="form-group-item">
                    <label className="form-label-title">{t('settings.safetyBuffer')}</label>
                    <input
                      type="number"
                      step="2500"
                      className="form-input-control"
                      value={safetyBuffer}
                      onChange={(e) => setSafetyBuffer(e.target.value)}
                      required
                    />
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>{t('settings.safetyBufferHint')}</span>
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="form-group-item">
                    <label className="form-label-title">{t('settings.dailySpendingLimit')}</label>
                    <input
                      type="number"
                      step="100"
                      min="0"
                      className="form-input-control"
                      value={dailySpendingLimit}
                      onChange={(e) => setDailySpendingLimit(e.target.value)}
                    />
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>{t('settings.dailyLimitHint')}</span>
                  </div>

                  <div className="form-group-item">
                    <label className="form-label-title">{t('settings.monthlyBudgetLimit')}</label>
                    <input
                      type="number"
                      step="500"
                      min="0"
                      className="form-input-control"
                      value={monthlyBudgetLimit}
                      onChange={(e) => setMonthlyBudgetLimit(e.target.value)}
                    />
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>{t('settings.monthlyLimitHint')}</span>
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="form-group-item">
                    <label className="form-label-title">{t('settings.defaultHorizon')}</label>
                    <select
                      className="form-input-control"
                      value={defaultHorizon}
                      onChange={(e) => setDefaultHorizon(Number(e.target.value))}
                    >
                      <option value={7}>{t('settings.horizon7')}</option>
                      <option value={14}>{t('settings.horizon14')}</option>
                      <option value={30}>{t('settings.horizon30')}</option>
                      <option value={60}>{t('settings.horizon60')}</option>
                    </select>
                  </div>

                  <div className="form-group-item">
                    <label className="form-label-title">{t('settings.defaultScenario')}</label>
                    <select
                      className="form-input-control"
                      value={defaultScenario}
                      onChange={(e) => setDefaultScenario(e.target.value)}
                    >
                      <option value="conservative">{t('settings.scenarioConservative')}</option>
                      <option value="expected">{t('settings.scenarioExpected')}</option>
                      <option value="optimistic">{t('settings.scenarioOptimistic')}</option>
                    </select>
                  </div>
                </div>

                <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid #DCE4EB' }}>
                  <h4 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: 'var(--text-primary)' }}>
                    {t('settings.notificationsSectionTitle')}
                  </h4>

                  <div style={{ marginBottom: 14 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={notificationsEnabled}
                        onChange={(e) => setNotificationsEnabled(e.target.checked)}
                      />
                      <span>{t('settings.enableNotifications')}</span>
                    </label>
                  </div>

                  <div className="form-grid-2">
                    <div className="form-group-item">
                      <label className="form-label-title">{t('settings.lowBalanceThreshold')}</label>
                      <input
                        type="number"
                        step="500"
                        min="0"
                        className="form-input-control"
                        value={lowBalanceAlertThreshold}
                        onChange={(e) => setLowBalanceAlertThreshold(e.target.value)}
                      />
                    </div>

                    <div className="form-group-item">
                      <label className="form-label-title">{t('settings.billReminderLeadDays')}</label>
                      <select
                        className="form-input-control"
                        value={billReminderLeadDays}
                        onChange={(e) => setBillReminderLeadDays(Number(e.target.value))}
                      >
                        <option value={1}>{t('notifications.lead1Day')}</option>
                        <option value={3}>{t('notifications.lead3Days')}</option>
                        <option value={7}>{t('notifications.lead7Days')}</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-grid-2">
                    <div className="form-group-item">
                      <label className="form-label-title">{t('settings.quietHoursStart')}</label>
                      <input
                        type="time"
                        className="form-input-control"
                        value={quietHoursStart}
                        onChange={(e) => setQuietHoursStart(e.target.value)}
                      />
                    </div>

                    <div className="form-group-item">
                      <label className="form-label-title">{t('settings.quietHoursEnd')}</label>
                      <input
                        type="time"
                        className="form-input-control"
                        value={quietHoursEnd}
                        onChange={(e) => setQuietHoursEnd(e.target.value)}
                      />
                    </div>
                  </div>
                  <p style={{ fontSize: 11.5, color: 'var(--text-secondary)', margin: '0 0 12px 0' }}>
                    {t('settings.quietHoursHelp')}
                  </p>
                </div>

                <button type="submit" className="btn-primary" style={{ marginTop: 10 }}>
                  {t('settings.applyRecalculateBtn')}
                </button>
              </form>
            </div>
          )}

          {/* Tab 2.5: Connected Mock Bank */}
          {activeTab === 'bank' && (
            <ConnectedBankCard detailed />
          )}

          {/* Tab 3: Security */}
          {activeTab === 'security' && (
            <div className="card">
              <h3 className="card-title-h3" style={{ marginBottom: 18 }}>{t('settings.securityTitle')}</h3>
              <form onSubmit={handlePasswordChange}>
                <div className="form-group-item">
                  <label className="form-label-title">{t('settings.currentPassword')}</label>
                  <input
                    type="password"
                    className="form-input-control"
                    placeholder="••••••••••••"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </div>

                <div className="form-grid-2">
                  <div className="form-group-item">
                    <label className="form-label-title">{t('settings.newPassword')}</label>
                    <input
                      type="password"
                      className="form-input-control"
                      placeholder={t('settings.min8Chars')}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group-item">
                    <label className="form-label-title">{t('settings.confirmNewPassword')}</label>
                    <input
                      type="password"
                      className="form-input-control"
                      placeholder={t('settings.repeatPassword')}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
                  <button type="submit" className="btn-primary" disabled={passwordSaving}>
                    {passwordSaving ? t('settings.updatingPassword') : t('settings.updatePasswordBtn')}
                  </button>
                  <button type="button" className="btn-secondary" style={{ color: '#EF4444', borderColor: 'rgba(239, 68, 68, 0.4)' }} onClick={logout}>
                    {t('settings.signOutAllBtn')}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Tab 4: Data & CSV Export */}
          {activeTab === 'data' && (
            <div className="card">
              <h3 className="card-title-h3" style={{ marginBottom: 12 }}>{t('settings.dataTitle')}</h3>
              <p className="card-subtitle-p" style={{ marginBottom: 24 }}>
                {t('settings.dataSubtitle')}
              </p>

              <div className="form-grid-2">
                <div className="card-inset" style={{ padding: '20px' }}>
                  <h4 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 6px 0', color: 'var(--text-primary)' }}>{t('settings.txLedgerCardTitle')}</h4>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 16px 0', lineHeight: 1.45 }}>
                    {t('settings.txLedgerCardDesc')}
                  </p>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => exportTransactionsCSV(incomes, expenses)}
                  >
                    <Download size={14} />
                    <span>{t('settings.downloadLedgerBtn')}</span>
                  </button>
                </div>

                <div className="card-inset" style={{ padding: '20px' }}>
                  <h4 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 6px 0', color: 'var(--text-primary)' }}>{t('settings.forecastModelCardTitle')}</h4>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 16px 0', lineHeight: 1.45 }}>
                    {t('settings.forecastModelCardDesc')}
                  </p>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => exportForecastCSV(standardForecast.forecast)}
                  >
                    <Download size={14} />
                    <span>{t('settings.downloadForecastBtn')}</span>
                  </button>
                </div>

                <div className="card-inset" style={{ padding: '20px', gridColumn: '1 / -1', borderColor: 'rgba(5, 150, 105, 0.3)', background: 'rgba(5, 150, 105, 0.04)' }}>
                  <h4 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 6px 0', color: 'var(--text-primary)' }}>{t('settings.finalPdfCardTitle')}</h4>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 16px 0', lineHeight: 1.45 }}>
                    {t('settings.finalPdfCardDesc')}
                  </p>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={pdfExporting}
                    onClick={handleDownloadFinalPdf}
                  >
                    <FileText size={14} />
                    <span>{pdfExporting ? t('analyzer.exportingPdf') : t('settings.downloadFinalPdfBtn')}</span>
                  </button>
                </div>
              </div>

              {/* Cloud Synchronization & Ledger Controls */}
              <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid #DCE4EB' }}>
                <h4 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 6px 0', color: 'var(--text-primary)' }}>
                  {t('settings.cloudSyncTitle')}
                </h4>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 16px 0', lineHeight: 1.45 }}>
                  {t('settings.cloudSyncDesc')}
                </p>

                <div style={{ display: 'flex', gap: 12 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ color: 'var(--accent-primary)', borderColor: 'rgba(56, 189, 248, 0.4)', background: 'rgba(56, 189, 248, 0.08)' }}
                    onClick={async () => {
                      const res = await refreshData({ syncBank: true, forceBank: true });
                      if (res?.bankSyncMeta?.warning) {
                        setErrorMsg(res.bankSyncMeta.warning);
                      } else {
                        showToast(t('settings.syncLiveToast'));
                      }
                    }}
                  >
                    <RefreshCw size={14} style={{ animation: isSyncing ? 'spin 1s linear infinite' : 'none' }} />
                    <span>{isSyncing ? t('settings.syncingDots') : t('settings.syncLiveData')}</span>
                  </button>

                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ color: '#EF4444', borderColor: 'rgba(239, 68, 68, 0.4)', background: 'rgba(239, 68, 68, 0.08)' }}
                    onClick={() => {
                      if (window.confirm(t('settings.startFreshConfirm'))) {
                        clearUserData();
                        showToast(t('settings.startFreshToast'));
                      }
                    }}
                  >
                    <Trash2 size={14} />
                    <span>{t('settings.startFreshBtn')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

      </div>

    </div>
  );
}
