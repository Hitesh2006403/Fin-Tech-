import React from 'react';
import { useApp } from '../context/AppContext.jsx';
import { formatINR } from '../services/financialEngine.js';
import { CashFlowChart } from '../components/charts/CashFlowChart.jsx';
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
  PiggyBank,
  Sliders
} from 'lucide-react';

export function OverviewDashboard() {
  const {
    user,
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
    setNotificationsDrawerOpen,
    preferences,
    dismissAlert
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

  const hasRecords = safeIncomes.length > 0 || safeExpenses.length > 0;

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
      title: i.title || 'Income Received',
      category: i.source || 'Client Payout',
      date: i.actualDate || i.expectedDate || 'Cleared',
      amount: i.amount || 0,
      type: 'income',
      status: 'Received'
    })),
    ...safeExpenses.map(e => ({
      id: e.id || `exp_${Math.random()}`,
      title: e.title || 'Expense',
      category: e.category || 'General',
      date: e.paidDate || e.dueDate || 'Committed',
      amount: e.amount || 0,
      type: 'expense',
      status: e.status === 'paid' ? 'Paid' : 'Unpaid'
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
          Welcome to Uncertain Income Planner, {user?.name || 'Treasury Planner'}
        </h2>
        <p style={{ color: '#64748B', maxWidth: 480, marginBottom: 28, fontSize: 15, lineHeight: 1.6 }}>
          Take the stress out of irregular earnings. Record your current cash, upcoming gigs, and essential bills to see your true Safe-to-Spend.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            className="btn-primary"
            onClick={() => { setActiveRoute('income'); setQuickAddModalOpen(true); }}
          >
            <Plus size={16} />
            <span>Add Your First Income</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => { setActiveRoute('expenses'); setQuickAddModalOpen(true); }}
          >
            <Receipt size={16} />
            <span>Add Your First Bill</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      
      {/* A. Header Row */}
      <div className="page-header-row">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span className="badge badge-success" style={{ fontSize: 11, letterSpacing: 0.6 }}>
              TREASURY OVERVIEW
            </span>
            <span style={{ color: '#CBD5E1' }}>•</span>
            <span style={{ fontSize: 12.5, color: '#64748B', fontWeight: 500 }}>Irregular Cash-Flow Engine</span>
          </div>
          <h1 className="page-title">Good day, {user?.name || 'Treasury Planner'}</h1>
          <p className="page-subtitle">
            Here's your real-time spendable cash, protected obligations, and 30-day runway.
          </p>
        </div>

        <div className="page-actions-group">
          <button
            type="button"
            className="btn-primary"
            onClick={() => setQuickAddModalOpen(true)}
          >
            <Plus size={16} />
            <span>Add Transaction</span>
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
            <span>Simulate Scenario</span>
            <ArrowRight size={13} />
          </button>
        </div>
      )}

      {/* B. Exactly Four Primary KPI Cards */}
      <div className="kpi-cards-grid-4">
        {/* Card 1: Available Balance */}
        <div className="kpi-card" onClick={() => setActiveRoute('/ledger?tab=income')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top-row">
            <span className="kpi-label">Available Balance</span>
            <div className="kpi-icon-container blue">
              <Wallet size={18} />
            </div>
          </div>
          <div className="kpi-amount-val">
            {formatINR(safeBalance.availableCash)}
          </div>
          <div className="kpi-subtitle-meta">
            <span>Based on recorded transactions.</span>
            <span className="kpi-status-badge positive">Live Cash</span>
          </div>
        </div>

        {/* Card 2: Safe-to-Spend Today */}
        <div
          className="kpi-card"
          onClick={() => setActiveRoute('/forecast?tab=safe-to-spend')}
          style={{ cursor: 'pointer' }}
        >
          <div className="kpi-top-row">
            <span className="kpi-label">Safe-to-Spend Today</span>
            <div className={`kpi-icon-container ${(safeSpend.safeToSpendToday || 0) > 0 ? 'emerald' : 'red'}`}>
              <ShieldCheck size={18} />
            </div>
          </div>
          <div className="kpi-amount-val" style={{ color: (safeSpend.safeToSpendToday || 0) > 0 ? '#059669' : '#EF4444' }}>
            {formatINR(safeSpend.safeToSpendToday)}
          </div>
          <div className="kpi-subtitle-meta">
            <span>After planned commitments.</span>
            {(safeSpend.projectedShortfall || 0) > 0 ? (
              <span className="kpi-status-badge warning">Buffer Protected</span>
            ) : (
              <span className="kpi-status-badge positive">Safe Buffer Intact</span>
            )}
          </div>
        </div>

        {/* Card 3: Confirmed Upcoming Income */}
        <div className="kpi-card" onClick={() => setActiveRoute('/ledger?tab=income')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top-row">
            <span className="kpi-label">Confirmed Upcoming Income</span>
            <div className="kpi-icon-container emerald">
              <TrendingUp size={18} />
            </div>
          </div>
          <div className="kpi-amount-val" style={{ color: '#047857' }}>
            +{formatINR(confirmedUpcomingIncome)}
          </div>
          <div className="kpi-subtitle-meta">
            <span>Expected, not yet available.</span>
            <span className="kpi-status-badge neutral">Contracts Signed</span>
          </div>
        </div>

        {/* Card 4: Upcoming Bills */}
        <div className="kpi-card" onClick={() => setActiveRoute('/ledger?tab=bills')} style={{ cursor: 'pointer' }}>
          <div className="kpi-top-row">
            <span className="kpi-label">Upcoming Bills</span>
            <div className="kpi-icon-container amber">
              <Receipt size={18} />
            </div>
          </div>
          <div className="kpi-amount-val" style={{ color: '#B45309' }}>
            {formatINR(upcomingBillsNext7Days)}
          </div>
          <div className="kpi-subtitle-meta">
            <span>Due in the next 7 days.</span>
            <span className="kpi-status-badge warning">Committed</span>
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
                <h3 className="card-title-h3" style={{ fontSize: 15 }}>Safe-to-Spend Guardrail</h3>
                <p className="card-subtitle-p">Daily discretionary allowance after bill &amp; buffer protection</p>
              </div>
            </div>
            <strong style={{ fontSize: 20, fontWeight: 800, color: (safeSpend.safeToSpendToday || 0) > 0 ? '#059669' : '#EF4444', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
              {formatINR(safeSpend.safeToSpendToday)}
            </strong>
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', padding: '10px 14px', borderRadius: 12, background: '#F1F5F9', border: '1px solid #DCE4EB', fontSize: 12.5, color: '#64748B' }}>
            <span>Protected Buffer: <strong style={{ color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{formatINR(safePrefs.safetyBuffer ?? 0)}</strong></span>
            <span>•</span>
            <span>Essential Commitments: <strong style={{ color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{formatINR(safeSpend.totalObligationsProtected ?? 0)}</strong></span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12.5, padding: '7px 14px' }}
              onClick={() => setActiveRoute('/forecast?tab=delay-simulator')}
            >
              <Sliders size={13} />
              <span>Test Payment Delay</span>
            </button>
            <button
              type="button"
              className="btn-primary"
              style={{ fontSize: 12.5, padding: '7px 14px' }}
              onClick={() => setActiveRoute('/forecast?tab=safe-to-spend')}
            >
              <span>Open Safe-to-Spend</span>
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
                <h3 className="card-title-h3" style={{ fontSize: 15 }}>Lean-Week Savings Reserve</h3>
                <p className="card-subtitle-p">{safeLeanCalc.numWeeks || 4}-week low-income cushion target</p>
              </div>
            </div>
            <strong style={{ fontSize: 20, fontWeight: 800, color: '#047857', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
              {formatINR(safeLeanCalc.currentDesignatedReserve ?? 0)}
            </strong>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748B', marginBottom: 6 }}>
              <span>Funded: <strong style={{ color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{fundedPct}%</strong></span>
              <span>Target: <strong style={{ color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{formatINR(safeLeanCalc.targetReserve ?? 0)}</strong></span>
            </div>
            <div style={{ height: 8, borderRadius: 9999, background: '#E9EEF3', boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.35), inset -2px -2px 4px rgba(255, 255, 255, 0.85)', overflow: 'hidden' }}>
              <div style={{ width: `${fundedPct}%`, height: '100%', background: 'linear-gradient(90deg, #059669 0%, #10B981 100%)', borderRadius: 9999, transition: 'width 0.3s ease' }} />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: '#64748B' }}>
              Weekly rule: <strong style={{ color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{formatINR(safeLeanCalc.weeklyContribution ?? 0)}/wk</strong>
            </span>
            <button
              type="button"
              className="btn-primary"
              style={{ fontSize: 12.5, padding: '7px 14px' }}
              onClick={() => setActiveRoute('/forecast?tab=lean-week-savings')}
            >
              <span>Manage Lean-Week Buffer</span>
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
              <h3 className="card-title-h3">30-Day Cash Flow Trajectory</h3>
              <p className="card-subtitle-p">
                Projected cash balance against safety buffer ({formatINR(safePrefs.safetyBuffer)}).
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12, padding: '5px 12px' }}
              onClick={() => setActiveRoute('forecast')}
            >
              <span>Full Forecast</span>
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
                  <h3 className="card-title-h3" style={{ fontSize: 15, color: '#B91C1C' }}>Overdue Bills</h3>
                  <span className="badge badge-danger" style={{ fontSize: 10.5, padding: '2px 8px' }}>{overdueBills.length}</span>
                </div>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: '#B91C1C', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                  onClick={() => setActiveRoute('expenses')}
                >
                  Resolve now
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
                      <div style={{ fontSize: 11.5, color: '#B91C1C', fontWeight: 600, marginTop: 2 }}>Was due {bill.dueDate} • Overdue</div>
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
              <h3 className="card-title-h3" style={{ fontSize: 15 }}>Upcoming Bills</h3>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: '#059669', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                onClick={() => setActiveRoute('expenses')}
              >
                View all ({upcomingBills.length})
              </button>
            </div>

            {upcomingBills.length === 0 ? (
              <p style={{ color: '#64748B', fontSize: 13, margin: '14px 0' }}>No upcoming future bills on schedule.</p>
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
                      <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>Due {bill.dueDate} • {bill.category}</div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#172033', fontVariantNumeric: 'tabular-nums' }}>{formatINR(bill.amount)}</div>
                      {bill.isEssential ? (
                        <span className="badge badge-danger" style={{ fontSize: 10, padding: '1px 7px', marginTop: 3 }}>Essential</span>
                      ) : (
                        <span className="badge badge-neutral" style={{ fontSize: 10, padding: '1px 7px', marginTop: 3 }}>Discretionary</span>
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
              <h3 className="card-title-h3" style={{ fontSize: 15 }}>Financial Alerts</h3>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: '#059669', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                onClick={() => setNotificationsDrawerOpen(true)}
              >
                Notification Center
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(safeInsights.alerts || []).length === 0 ? (
                <div style={{ fontSize: 12.5, color: '#64748B', textAlign: 'center', padding: '16px 8px' }}>
                  No active alerts. All financial flows are within safe parameters.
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
                      title="Dismiss alert"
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
              <h3 className="card-title-h3">Recent Activity</h3>
              <p className="card-subtitle-p">Cleared and committed financial transactions.</p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12, padding: '5px 12px' }}
              onClick={() => setActiveRoute('expenses')}
            >
              <span>View all transactions</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="table-responsive">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recentTransactions.map(tx => (
                  <tr key={tx.id}>
                    <td style={{ fontWeight: 600, color: '#172033' }}>{tx.title}</td>
                    <td style={{ color: '#64748B', fontSize: 12.5 }}>{tx.date}</td>
                    <td style={{ color: '#64748B', fontSize: 12.5 }}>{tx.category}</td>
                    <td className="num-val" style={{ color: tx.type === 'income' ? '#047857' : '#172033' }}>
                      {tx.type === 'income' ? '+' : '-'}{formatINR(tx.amount)}
                    </td>
                    <td>
                      <span className={`badge ${tx.status === 'Received' || tx.status === 'Paid' ? 'badge-success' : 'badge-warning'}`}>
                        {tx.status}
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
              <h3 className="card-title-h3">Income Reliability</h3>
              <p className="card-subtitle-p">Quality distribution of incoming cash flow.</p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12, padding: '5px 12px' }}
              onClick={() => setActiveRoute('income')}
            >
              <span>Manage</span>
            </button>
          </div>

          {/* Segmented Progress Bar */}
          <div style={{ height: 10, borderRadius: 6, background: '#E9EEF3', boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.35), inset -2px -2px 4px rgba(255, 255, 255, 0.85)', overflow: 'hidden', display: 'flex', marginBottom: 20 }}>
            <div style={{ width: `${(totalReceived / grandTotalPipeline) * 100}%`, background: '#10B981' }} title="Received" />
            <div style={{ width: `${(totalConfirmed / grandTotalPipeline) * 100}%`, background: '#3B82F6' }} title="Confirmed" />
            <div style={{ width: `${(totalUncertain / grandTotalPipeline) * 100}%`, background: '#F59E0B' }} title="Uncertain" />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 12px', background: '#F1F5F9', borderRadius: 12, border: '1px solid #DCE4EB' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 160px' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#10B981', flexShrink: 0 }}></span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ color: '#172033', fontWeight: 700, fontSize: 13 }}>Received</div>
                  <div style={{ color: '#64748B', fontSize: 11.5 }}>In Hand / Cash Balance</div>
                </div>
              </div>
              <strong style={{ color: '#047857', fontVariantNumeric: 'tabular-nums', fontSize: 13.5, flexShrink: 0 }}>{formatINR(totalReceived)}</strong>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 12px', background: '#F1F5F9', borderRadius: 12, border: '1px solid #DCE4EB' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 160px' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#3B82F6', flexShrink: 0 }}></span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ color: '#172033', fontWeight: 700, fontSize: 13 }}>Confirmed</div>
                  <div style={{ color: '#64748B', fontSize: 11.5 }}>Invoices / Signed Contracts</div>
                </div>
              </div>
              <strong style={{ color: '#1D4ED8', fontVariantNumeric: 'tabular-nums', fontSize: 13.5, flexShrink: 0 }}>{formatINR(totalConfirmed)}</strong>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 12px', background: '#F1F5F9', borderRadius: 12, border: '1px solid #DCE4EB' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 160px' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#F59E0B', flexShrink: 0 }}></span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ color: '#172033', fontWeight: 700, fontSize: 13 }}>Uncertain</div>
                  <div style={{ color: '#64748B', fontSize: 11.5 }}>Pipeline / Verbal Deals</div>
                </div>
              </div>
              <strong style={{ color: '#B45309', fontVariantNumeric: 'tabular-nums', fontSize: 13.5, flexShrink: 0 }}>{formatINR(totalUncertain)}</strong>
            </div>
          </div>

          <div style={{ marginTop: 22, paddingTop: 16, borderTop: '1px solid #DCE4EB', fontSize: 12, color: '#64748B', lineHeight: 1.5 }}>
            <span style={{ fontWeight: 600, color: '#172033' }}>Rule of Thumb:</span> Only Received cash is spent today. Confirmed income powers upcoming obligations; Uncertain income is excluded from baseline safety.
          </div>
        </div>

      </div>

    </div>
  );
}
