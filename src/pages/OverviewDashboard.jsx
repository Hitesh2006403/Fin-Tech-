import React from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext.jsx';
import { formatINR } from '../services/financialEngine.js';
import { CashFlowChart } from '../components/charts/CashFlowChart.jsx';
import ConnectedBankCard from '../components/common/ConnectedBankCard.jsx';
import { TtsReadButton } from '../components/common/TtsReadButton.jsx';
import { localizeCategory, localizeStatus } from '../i18n/helpers.js';
import {
  Wallet,
  ShieldCheck,
  TrendingUp,
  Receipt,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Sparkles,
  Plus,
  Mic,
  PiggyBank,
  Sliders,
  Landmark,
  RefreshCw
} from 'lucide-react';

export function OverviewDashboard() {
  const { t, i18n } = useTranslation();
  const {
    user,
    language,
    currentDateStr,
    balanceDetails,
    safeToSpend,
    confirmedUpcomingIncome,
    upcomingBillsNext7Days,
    upcomingBills: contextUpcomingBills,
    overdueBills: contextOverdueBills,
    standardForecast,
    dashboardInsights,
    leanSavings,
    leanWeekCalculations,
    expenses,
    incomes,
    setActiveRoute,
    setQuickAddModalOpen,
    openQuickAdd,
    setNotificationsDrawerOpen,
    preferences,
    dismissAlert,
    bankConnection,
    bankSyncLoading,
    startBankConnect,
    syncConnectedBank
  } = useApp();

  const safeIncomes = Array.isArray(incomes) ? incomes : [];
  const safeExpenses = Array.isArray(expenses) ? expenses : [];
  const safeBalance = balanceDetails || { availableCash: 0 };
  const safeSpend = safeToSpend || { safeToSpendToday: 0, projectedShortfall: 0, totalObligationsProtected: 0 };
  const safeForecast = standardForecast?.forecast || [];
  const safePrefs = preferences || { startingBalance: 0, safetyBuffer: 0 };
  const safeInsights = dashboardInsights || { alerts: [], primaryInsight: null };
  const safeLeanCalc = leanWeekCalculations || {
    targetReserve: 0,
    currentDesignatedReserve: leanSavings?.currentDesignatedReserve ?? 0,
    progressPct: 0,
    numWeeks: leanSavings?.weeks ?? 4,
    weeklyContribution: leanSavings?.weeklyContribution ?? 0
  };
  const fundedPct = Math.min(100, Math.max(0, Math.round(safeLeanCalc.progressPct ?? safeLeanCalc.percentageFunded ?? 0)));

  const hasRecords =
    safeIncomes.length > 0 ||
    safeExpenses.length > 0 ||
    bankConnection?.status === 'connected' ||
    Number(safePrefs.startingBalance || 0) > 0;

  // Strictly non-overdue unpaid bills only (overdue bills NEVER appear in upcomingBills)
  const upcomingBills = (Array.isArray(contextUpcomingBills) ? contextUpcomingBills : safeExpenses.filter(e => e && e.status !== 'paid' && !e.isOverdue && (!currentDateStr || e.dueDate >= currentDateStr)))
    .slice(0, 5);
  const overdueBills = Array.isArray(contextOverdueBills)
    ? contextOverdueBills
    : safeExpenses.filter(e => e && e.status !== 'paid' && (e.isOverdue || (currentDateStr && e.dueDate < currentDateStr)));

  // Combined recent activity (last 5 transactions)
  const recentTransactions = [
    ...safeIncomes.filter(i => i && i.status === 'received').map(i => ({
      id: i.id || `inc_${Math.random()}`,
      title: i.title || t('statuses.received'),
      category: i.source || t('nav.income'),
      date: i.actualDate || i.expectedDate || '—',
      amount: i.amount || 0,
      type: 'income',
      status: 'received'
    })),
    ...safeExpenses.map(e => ({
      id: e.id || `exp_${Math.random()}`,
      title: e.title || t('nav.bills'),
      category: e.category || 'General',
      date: e.paidDate || e.dueDate || '—',
      amount: e.amount || 0,
      type: 'expense',
      status: e.status === 'paid' ? 'paid' : 'unpaid'
    }))
  ]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 5);

  // Income Reliability totals
  const totalReceived = safeIncomes
    .filter(i => i && i.status === 'received')
    .reduce((s, i) => s + Number(i.amount || 0), 0);
  const totalConfirmed = safeIncomes
    .filter(i => i && i.status === 'confirmed')
    .reduce((s, i) => s + Number(i.amount || 0), 0);
  const totalUncertain = safeIncomes
    .filter(i => i && i.status === 'uncertain')
    .reduce((s, i) => s + Number(i.amount || 0), 0);
  const grandTotalPipeline = totalReceived + totalConfirmed + totalUncertain || 1;

  if (!hasRecords) {
    return (
      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', textAlign: 'center' }}>
        <div style={{ width: 68, height: 68, borderRadius: 18, background: '#E9EEF3', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20, border: '1px solid #DCE4EB', boxShadow: '6px 6px 14px rgba(163, 177, 198, 0.35), -6px -6px 14px rgba(255, 255, 255, 0.85)' }}>
          <Sparkles size={34} />
        </div>
        <h2 style={{ fontSize: 26, fontWeight: 700, color: '#172033', marginBottom: 8, letterSpacing: -0.4 }}>
          {t('dashboard.emptyTitle')}
        </h2>
        <p style={{ color: '#64748B', maxWidth: 480, marginBottom: 28, fontSize: 15, lineHeight: 1.6 }}>
          {t('dashboard.emptyDesc')}
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            className="btn-primary"
            onClick={() => { openQuickAdd('income'); }}
          >
            <Plus size={16} />
            <span>{t('dashboard.addIncomeBtn')}</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => { openQuickAdd('expense'); }}
          >
            <Receipt size={16} />
            <span>{t('dashboard.addExpenseBtn')}</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => { openQuickAdd('voice'); }}
            data-testid="dashboard-voice-entry-btn"
          >
            <Mic size={16} />
            <span>{t('dashboard.voiceAddBtn')}</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={bankSyncLoading}
            onClick={() => startBankConnect({ redirect: true }).catch(() => {})}
          >
            <Landmark size={16} />
            <span>{bankSyncLoading ? t('bank.openingPortal') : t('bank.connectBtn')}</span>
          </button>
        </div>
      </div>
    );
  }

  const speechSummaryText = String(language || i18n.language).startsWith('kn')
    ? `ನಿಮ್ಮ ಲಭ್ಯ ನಗದು ₹${Math.round(safeBalance.availableCash || 0)}, ಇಂದು ಖರ್ಚು ಮಾಡಲು ಸುರಕ್ಷಿತ ಮೊತ್ತ ₹${Math.round(safeSpend.safeToSpendToday || 0)}, ಮತ್ತು ಮುಂದಿನ 7 ದಿನಗಳ ಬಾಕಿ ಬಿಲ್‌ಗಳು ₹${Math.round(upcomingBillsNext7Days || 0)} ಆಗಿವೆ.`
    : `Available cash is ₹${Math.round(safeBalance.availableCash || 0)}. Safe to spend today is ₹${Math.round(safeSpend.safeToSpendToday || 0)}, with ₹${Math.round(upcomingBillsNext7Days || 0)} in bills due over the next 7 days.`;

  return (
    <div className="page-container">
      
      {/* A. Header Row */}
      <div className="page-header-row">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span className="badge badge-success" style={{ fontSize: 11, letterSpacing: 0.6 }}>
              {t('common.tagline')}
            </span>
          </div>
          <h1 className="page-title">{t('dashboard.welcomeBack', { name: user?.name || t('nav.treasuryPlanner') })}</h1>
          <p className="page-subtitle">
            {t('dashboard.overviewSubtitle')}
          </p>
        </div>

        <div className="page-actions-group" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <TtsReadButton
            text={speechSummaryText}
            language={language || i18n.language}
            label={t('dashboard.listenBrief')}
            stopLabel={t('dashboard.stopBrief')}
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => openQuickAdd('voice')}
            data-testid="dashboard-voice-entry-btn"
          >
            <Mic size={15} />
            <span>{t('dashboard.voiceAddBtn')}</span>
          </button>
          {bankConnection?.status === 'connected' ? (
            <button
              type="button"
              className="btn-secondary"
              disabled={bankSyncLoading}
              onClick={() => syncConnectedBank().catch(() => {})}
            >
              <RefreshCw size={15} className={bankSyncLoading ? 'spin-animation' : ''} />
              <span>{bankSyncLoading ? t('bank.syncing') : t('bank.syncNowBtn')}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn-secondary"
              disabled={bankSyncLoading}
              onClick={() => startBankConnect({ redirect: true }).catch(() => {})}
            >
              <Landmark size={15} />
              <span>{bankSyncLoading ? t('bank.openingPortal') : t('bank.connectBtn')}</span>
            </button>
          )}
          <button
            type="button"
            className="btn-primary"
            onClick={() => setQuickAddModalOpen(true)}
          >
            <Plus size={16} />
            <span>{t('nav.quickAdd')}</span>
          </button>
        </div>
      </div>

      {/* Prominent Data-Driven Financial Insight Bar */}
      {safeInsights?.primaryInsight && (
        <div
          className="dashboard-insight-banner"
          style={{
            background: '#F1F5F9',
            border: '1px solid #DCE4EB',
            borderLeft: `4px solid ${
              safeInsights.primaryInsight.type === 'danger'
                ? '#EF4444'
                : safeInsights.primaryInsight.type === 'warning'
                ? '#F59E0B'
                : '#059669'
            }`,
            borderRadius: 14,
            padding: '14px 20px',
            marginBottom: 24,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            boxShadow: '4px 4px 10px rgba(163, 177, 198, 0.28), -4px -4px 10px rgba(255, 255, 255, 0.85)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {safeInsights.primaryInsight.type === 'danger' ? (
              <AlertTriangle size={18} color="#EF4444" />
            ) : safeInsights.primaryInsight.type === 'warning' ? (
              <Clock size={18} color="#F59E0B" />
            ) : (
              <Sparkles size={18} color="#059669" />
            )}
            <div>
              <strong style={{ fontSize: 13.5, color: '#172033', marginRight: 8 }}>
                {safeInsights.primaryInsight.title}:
              </strong>
              <span style={{ fontSize: 13.5, color: '#64748B', lineHeight: 1.45 }}>
                {safeInsights.primaryInsight.message}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn-secondary"
            style={{ fontSize: 12.5, padding: '7px 14px' }}
            onClick={() => setActiveRoute('simulator')}
          >
            <span>{t('nav.delaySimulator')}</span>
            <ArrowRight size={13} />
          </button>
        </div>
      )}

      {/* B. Exactly Four Primary KPI Cards */}
      <div className="kpi-cards-grid-4">
        {/* Card 1: Available Balance */}
        <div className="kpi-card" onClick={() => setActiveRoute('/ledger?tab=income')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top-row">
            <span className="kpi-label">{t('dashboard.availableCash')}</span>
            <div className="kpi-icon-container blue">
              <Wallet size={18} />
            </div>
          </div>
          <div className="kpi-amount-val">
            {formatINR(safeBalance.availableCash)}
          </div>
          <div className="kpi-subtitle-meta">
            <span>
              {bankConnection?.status === 'connected'
                ? `${bankConnection.bankName || 'Demo Bank'} (${bankConnection.accountNumberMasked || ''}) · ${formatINR(bankConnection.reportedBalance ?? 0)}`
                : t('common.actual')}
            </span>
            <span className="kpi-status-badge positive">
              {bankConnection?.status === 'connected' ? t('statuses.connected') : t('common.verified')}
            </span>
          </div>
        </div>

        {/* Card 2: Safe-to-Spend Today */}
        <div
          className="kpi-card"
          onClick={() => setActiveRoute('/forecast?tab=safe-to-spend')}
          style={{ cursor: 'pointer' }}
        >
          <div className="kpi-top-row">
            <span className="kpi-label">{t('dashboard.safeToSpendToday')}</span>
            <div className={`kpi-icon-container ${(safeSpend.safeToSpendToday || 0) > 0 ? 'emerald' : 'red'}`}>
              <ShieldCheck size={18} />
            </div>
          </div>
          <div className="kpi-amount-val" style={{ color: (safeSpend.safeToSpendToday || 0) > 0 ? '#059669' : '#EF4444' }}>
            {formatINR(safeSpend.safeToSpendToday)}
          </div>
          <div className="kpi-subtitle-meta">
            <span>{t('dashboard.protectedBuffer')}: {formatINR(safePrefs.safetyBuffer ?? 0)}</span>
            {(safeSpend.projectedShortfall || 0) > 0 ? (
              <span className="kpi-status-badge warning">{t('dashboard.protectedBuffer')}</span>
            ) : (
              <span className="kpi-status-badge positive">{t('safeToSpend.statusHealthy', { defaultValue: t('common.active') })}</span>
            )}
          </div>
        </div>

        {/* Card 3: Confirmed Upcoming Income */}
        <div className="kpi-card" onClick={() => setActiveRoute('/ledger?tab=income')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top-row">
            <span className="kpi-label">{t('income.confirmedTotal')}</span>
            <div className="kpi-icon-container emerald">
              <TrendingUp size={18} />
            </div>
          </div>
          <div className="kpi-amount-val" style={{ color: '#047857' }}>
            +{formatINR(confirmedUpcomingIncome)}
          </div>
          <div className="kpi-subtitle-meta">
            <span>{t('common.estimated')}</span>
            <span className="kpi-status-badge neutral">{t('statuses.confirmed')}</span>
          </div>
        </div>

        {/* Card 4: Upcoming Bills */}
        <div className="kpi-card" onClick={() => setActiveRoute('/ledger?tab=bills')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top-row">
            <span className="kpi-label">{t('dashboard.upcomingEssentialBills')}</span>
            <div className="kpi-icon-container amber">
              <Receipt size={18} />
            </div>
          </div>
          <div className="kpi-amount-val" style={{ color: '#B45309' }}>
            {formatINR(upcomingBillsNext7Days)}
          </div>
          <div className="kpi-subtitle-meta">
            <span>7 {t('common.daysShort')}</span>
            <span className="kpi-status-badge warning">{t('statuses.upcoming')}</span>
          </div>
        </div>
      </div>

      {/* B2. Compact Quick-Action Summary Widgets (Safe-to-Spend & Lean-Week Savings) */}
      <div className="overview-quick-widgets-grid">
        {/* Quick Widget 1: Safe-to-Spend Summary */}
        <div className="card quick-summary-widget">
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className={`kpi-icon-container ${(safeSpend.safeToSpendToday || 0) > 0 ? 'emerald' : 'red'}`}>
                <ShieldCheck size={18} />
              </div>
              <div>
                <h3 className="card-title-h3" style={{ fontSize: 15 }}>{t('safeToSpend.title')}</h3>
                <p className="card-subtitle-p">{t('safeToSpend.subtitle')}</p>
              </div>
            </div>
            <strong style={{ fontSize: 20, fontWeight: 800, color: (safeSpend.safeToSpendToday || 0) > 0 ? '#059669' : '#EF4444', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
              {formatINR(safeSpend.safeToSpendToday)}
            </strong>
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', padding: '10px 14px', borderRadius: 12, background: '#F1F5F9', border: '1px solid #DCE4EB', fontSize: 12.5, color: '#64748B' }}>
            <span>{t('safeToSpend.protectedSafetyBuffer')}: <strong style={{ color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{formatINR(safePrefs.safetyBuffer ?? 0)}</strong></span>
            <span>•</span>
            <span>{t('safeToSpend.upcomingEssentialBills')}: <strong style={{ color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{formatINR(safeSpend.totalObligationsProtected ?? 0)}</strong></span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12.5, padding: '7px 14px' }}
              onClick={() => setActiveRoute('/forecast?tab=delay-simulator')}
            >
              <Sliders size={13} />
              <span>{t('nav.delaySimulator')}</span>
            </button>
            <button
              type="button"
              className="btn-primary"
              style={{ fontSize: 12.5, padding: '7px 14px' }}
              onClick={() => setActiveRoute('/forecast?tab=safe-to-spend')}
            >
              <span>{t('nav.safeToSpend')}</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>

        {/* Quick Widget 2: Lean-Week Savings Summary */}
        <div className="card quick-summary-widget">
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="kpi-icon-container blue">
                <PiggyBank size={18} />
              </div>
              <div>
                <h3 className="card-title-h3" style={{ fontSize: 15 }}>{t('savings.title')}</h3>
                <p className="card-subtitle-p">{t('savings.progressLabel', { pct: fundedPct })}</p>
              </div>
            </div>
            <strong style={{ fontSize: 20, fontWeight: 800, color: '#047857', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
              {formatINR(safeLeanCalc.currentDesignatedReserve ?? 0)}
            </strong>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748B', marginBottom: 6 }}>
              <span>{t('savings.designatedReserve')}: <strong style={{ color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{fundedPct}%</strong></span>
              <span>{t('savings.targetReserve')}: <strong style={{ color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{formatINR(safeLeanCalc.targetReserve ?? 0)}</strong></span>
            </div>
            <div style={{ height: 8, borderRadius: 9999, background: '#E9EEF3', boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.35), inset -2px -2px 4px rgba(255, 255, 255, 0.85)', overflow: 'hidden' }}>
              <div style={{ width: `${fundedPct}%`, height: '100%', background: 'linear-gradient(90deg, #059669 0%, #10B981 100%)', borderRadius: 9999, transition: 'width 0.3s ease' }} />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: '#64748B' }}>
              {t('savings.weeklyContribution')}: <strong style={{ color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{formatINR(safeLeanCalc.weeklyContribution ?? 0)}</strong>
            </span>
            <button
              type="button"
              className="btn-primary"
              style={{ fontSize: 12.5, padding: '7px 14px' }}
              onClick={() => setActiveRoute('/forecast?tab=lean-week-savings')}
            >
              <span>{t('nav.savings')}</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* C. Main Content Layout (Two Columns) */}
      <div className="dashboard-grid-2col">
        {/* Left Column: 30-Day Cash Flow Forecast Chart */}
        <div className="card">
          <div className="card-header-flex">
            <div>
              <h3 className="card-title-h3">{t('dashboard.chartTitle')}</h3>
              <p className="card-subtitle-p">
                {t('dashboard.actualVsEstimated')} ({formatINR(safePrefs.safetyBuffer)})
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12, padding: '5px 12px' }}
              onClick={() => setActiveRoute('forecast')}
            >
              <span>{t('nav.forecast')}</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <CashFlowChart
            forecastData={safeForecast}
            safetyBuffer={safePrefs.safetyBuffer ?? 0}
            startingBalance={safeBalance.availableCash ?? 0}
            height={260}
            showControls={false}
          />
        </div>

        {/* Right Column: Overdue Bills, Upcoming Bills & High Priority Alerts */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {overdueBills.length > 0 && (
            <div className="card" style={{ borderLeft: '4px solid #EF4444' }}>
              <div className="card-header-flex" style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h3 className="card-title-h3" style={{ fontSize: 15, color: '#B91C1C' }}>{t('statuses.overdue')}</h3>
                  <span className="badge badge-danger" style={{ fontSize: 10.5, padding: '2px 8px' }}>{overdueBills.length}</span>
                </div>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: '#B91C1C', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                  onClick={() => setActiveRoute('expenses')}
                >
                  {t('common.viewAll')}
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {overdueBills.slice(0, 3).map(bill => (
                  <div
                    key={bill.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      background: 'rgba(239, 68, 68, 0.07)',
                      borderRadius: 12,
                      border: '1px solid rgba(239, 68, 68, 0.25)'
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1, paddingRight: 8 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#172033', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{bill.title}</div>
                      <div style={{ fontSize: 11.5, color: '#B91C1C', fontWeight: 600, marginTop: 2 }}>{bill.dueDate} • {t('statuses.overdue')}</div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#B91C1C', fontVariantNumeric: 'tabular-nums' }}>{formatINR(bill.amount)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Upcoming Bills (Max 5 — strictly non-overdue) */}
          <div className="card">
            <div className="card-header-flex" style={{ marginBottom: 14 }}>
              <h3 className="card-title-h3" style={{ fontSize: 15 }}>{t('dashboard.upcomingBillsTitle')}</h3>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: '#059669', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                onClick={() => setActiveRoute('expenses')}
              >
                {t('common.viewAll')} ({upcomingBills.length})
              </button>
            </div>

            {upcomingBills.length === 0 ? (
              <p style={{ color: '#64748B', fontSize: 13, margin: '14px 0' }}>{t('dashboard.noBills')}</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {upcomingBills.map(bill => (
                  <div
                    key={bill.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '11px 14px',
                      background: '#F1F5F9',
                      borderRadius: 12,
                      border: '1px solid #DCE4EB',
                      boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.22), inset -2px -2px 5px rgba(255, 255, 255, 0.85)'
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1, paddingRight: 8 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#172033', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{bill.title}</div>
                      <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>{bill.dueDate} • {localizeCategory(t, bill.category)}</div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{formatINR(bill.amount)}</div>
                      {bill.isEssential ? (
                        <span className="badge badge-danger" style={{ fontSize: 10, padding: '1px 7px', marginTop: 3 }}>{t('common.essential')}</span>
                      ) : (
                        <span className="badge badge-neutral" style={{ fontSize: 10, padding: '1px 7px', marginTop: 3 }}>{t('common.discretionary')}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Financial Alerts (Max 3) */}
          <div className="card">
            <div className="card-header-flex" style={{ marginBottom: 14 }}>
              <h3 className="card-title-h3" style={{ fontSize: 15 }}>{t('dashboard.alertsTitle')}</h3>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: '#059669', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                onClick={() => setNotificationsDrawerOpen(true)}
              >
                {t('common.viewAll')}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(safeInsights.alerts || []).length === 0 ? (
                <div style={{ fontSize: 12.5, color: '#64748B', textAlign: 'center', padding: '16px 8px' }}>
                  {t('dashboard.noAlerts')}
                </div>
              ) : (
                safeInsights.alerts.map(alert => (
                  <div
                    key={alert.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: alert.severity === 'critical'
                        ? 'rgba(239, 68, 68, 0.08)'
                        : alert.severity === 'warning'
                        ? 'rgba(245, 158, 11, 0.09)'
                        : '#F1F5F9',
                      border: `1px solid ${
                        alert.severity === 'critical'
                          ? 'rgba(239, 68, 68, 0.28)'
                          : alert.severity === 'warning'
                          ? 'rgba(245, 158, 11, 0.28)'
                          : '#DCE4EB'
                      }`,
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: 10,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                    onClick={() => alert.actionPage && setActiveRoute(alert.actionPage)}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 0 }}>
                      {alert.severity === 'critical' ? (
                        <AlertTriangle size={15} color="#EF4444" style={{ flexShrink: 0, marginTop: 2 }} />
                      ) : alert.severity === 'warning' ? (
                        <Clock size={15} color="#F59E0B" style={{ flexShrink: 0, marginTop: 2 }} />
                      ) : (
                        <CheckCircle2 size={15} color="#10B981" style={{ flexShrink: 0, marginTop: 2 }} />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: '#172033', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{alert.title}</div>
                        <div style={{ fontSize: 11.5, color: '#64748B', lineHeight: 1.4, marginTop: 2, wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{alert.description}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      title={t('common.dismiss')}
                      onClick={(e) => {
                        e.stopPropagation();
                        dismissAlert(alert.id);
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#64748B',
                        cursor: 'pointer',
                        padding: '0 4px',
                        fontSize: 16,
                        lineHeight: 1,
                        borderRadius: 4
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>
      </div>

      {/* D. Bottom Row: Recent Activity & Income Reliability Breakdown */}
      <div className="dashboard-bottom-grid">
        
        {/* Recent Activity Table (Max 5) */}
        <div className="card">
          <div className="card-header-flex">
            <div>
              <h3 className="card-title-h3">{t('expenses.title')}</h3>
              <p className="card-subtitle-p">{t('dashboard.actualVsEstimated')}</p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12, padding: '5px 12px' }}
              onClick={() => setActiveRoute('expenses')}
            >
              <span>{t('common.viewAll')}</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="table-responsive">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>{t('common.description')}</th>
                  <th>{t('common.date')}</th>
                  <th>{t('common.category')}</th>
                  <th>{t('common.amount')}</th>
                  <th>{t('common.status')}</th>
                </tr>
              </thead>
              <tbody>
                {recentTransactions.map(tx => (
                  <tr key={tx.id}>
                    <td style={{ fontWeight: 600, color: '#172033' }}>{tx.title}</td>
                    <td style={{ color: '#64748B', fontSize: 12.5 }}>{tx.date}</td>
                    <td style={{ color: '#64748B', fontSize: 12.5 }}>{localizeCategory(t, tx.category)}</td>
                    <td className="num-val" style={{ color: tx.type === 'income' ? '#047857' : '#172033' }}>
                      {tx.type === 'income' ? '+' : '-'}{formatINR(tx.amount)}
                    </td>
                    <td>
                      <span className={`badge ${tx.status === 'received' || tx.status === 'paid' ? 'badge-success' : 'badge-warning'}`}>
                        {localizeStatus(t, tx.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Income Reliability Breakdown */}
        <div className="card">
          <div className="card-header-flex">
            <div>
              <h3 className="card-title-h3">{t('income.title')}</h3>
              <p className="card-subtitle-p">{t('income.confidenceHelp')}</p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12, padding: '5px 12px' }}
              onClick={() => setActiveRoute('income')}
            >
              <span>{t('common.edit')}</span>
            </button>
          </div>

          {/* Segmented Progress Bar */}
          <div style={{ height: 10, borderRadius: 6, background: '#E9EEF3', boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.35), inset -2px -2px 4px rgba(255, 255, 255, 0.85)', overflow: 'hidden', display: 'flex', marginBottom: 20 }}>
            <div style={{ width: `${(totalReceived / grandTotalPipeline) * 100}%`, background: '#10B981' }} title={t('statuses.received')} />
            <div style={{ width: `${(totalConfirmed / grandTotalPipeline) * 100}%`, background: '#3B82F6' }} title={t('statuses.confirmed')} />
            <div style={{ width: `${(totalUncertain / grandTotalPipeline) * 100}%`, background: '#F59E0B' }} title={t('statuses.uncertain')} />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 12px', background: '#F1F5F9', borderRadius: 12, border: '1px solid #DCE4EB' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 160px' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#10B981', flexShrink: 0 }}></span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ color: '#172033', fontWeight: 700, fontSize: 13 }}>{t('statuses.received')}</div>
                  <div style={{ color: '#64748B', fontSize: 11.5 }}>{t('common.actual')}</div>
                </div>
              </div>
              <strong style={{ color: '#047857', fontVariantNumeric: 'tabular-nums', fontSize: 13.5, flexShrink: 0 }}>{formatINR(totalReceived)}</strong>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 12px', background: '#F1F5F9', borderRadius: 12, border: '1px solid #DCE4EB' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 160px' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#3B82F6', flexShrink: 0 }}></span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ color: '#172033', fontWeight: 700, fontSize: 13 }}>{t('statuses.confirmed')}</div>
                  <div style={{ color: '#64748B', fontSize: 11.5 }}>{t('income.confirmedTotal')}</div>
                </div>
              </div>
              <strong style={{ color: '#1D4ED8', fontVariantNumeric: 'tabular-nums', fontSize: 13.5, flexShrink: 0 }}>{formatINR(totalConfirmed)}</strong>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 12px', background: '#F1F5F9', borderRadius: 12, border: '1px solid #DCE4EB' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 160px' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#F59E0B', flexShrink: 0 }}></span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ color: '#172033', fontWeight: 700, fontSize: 13 }}>{t('statuses.uncertain')}</div>
                  <div style={{ color: '#64748B', fontSize: 11.5 }}>{t('common.estimated')}</div>
                </div>
              </div>
              <strong style={{ color: '#B45309', fontVariantNumeric: 'tabular-nums', fontSize: 13.5, flexShrink: 0 }}>{formatINR(totalUncertain)}</strong>
            </div>
          </div>

          <div style={{ marginTop: 22, paddingTop: 16, borderTop: '1px solid #DCE4EB', fontSize: 12, color: '#64748B', lineHeight: 1.5 }}>
            {t('income.confidenceHelp')}
          </div>
        </div>

      </div>

      {/* E. Simulated Open Banking Connection Status Card */}
      <div style={{ marginTop: 22 }}>
        <ConnectedBankCard compact />
      </div>

    </div>
  );
}
