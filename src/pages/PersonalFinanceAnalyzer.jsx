import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { apiService } from '../services/apiService.js';
import { formatINR } from '../services/financialEngine.js';
import {
  Sparkles,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Upload,
  FileText,
  Trash2,
  Send,
  MessageSquare,
  Calendar,
  Activity,
  Repeat,
  Zap,
  PieChart,
  Loader2,
  ArrowUpRight,
  ArrowDownRight,
  Info,
  RotateCcw
} from 'lucide-react';

function getStatusBadgeClass(status) {
  if (status === 'good' || status === 'strong' || status === 'valid') return 'badge-success';
  if (status === 'fair' || status === 'moderate' || status === 'duplicate') return 'badge-warning';
  if (status === 'warning' || status === 'at_risk' || status === 'invalid') return 'badge-danger';
  return 'badge-neutral';
}

export function PersonalFinanceAnalyzer() {
  const { refreshData, expenses, incomes, preferences, leanSavings, user } = useApp();

  const fallbackFinancialData = React.useMemo(() => ({
    preferences: preferences || {},
    incomes: Array.isArray(incomes) ? incomes : [],
    expenses: Array.isArray(expenses) ? expenses : [],
    leanSavings: leanSavings || {}
  }), [preferences, incomes, expenses, leanSavings]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [payload, setPayload] = useState(null);

  // Filters & orchestration mode
  const [monthFilter, setMonthFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [scenario, setScenario] = useState('expected');
  const [agentMode, setAgentMode] = useState('multi');

  // Active section tabs for clean focus while keeping overview metrics visible
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'spending' | 'insights' | 'statements' | 'chat'

  // Statement Analyzer state
  const fileInputRef = useRef(null);
  const [uploadingStmt, setUploadingStmt] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [activePreview, setActivePreview] = useState(null);
  const [selectedRowIds, setSelectedRowIds] = useState(new Set());
  const [importingStmt, setImportingStmt] = useState(false);
  const [importNotice, setImportNotice] = useState(null);

  // AI Insights refresh state
  const [regeneratingInsights, setRegeneratingInsights] = useState(false);

  // Ask Your Finances chat state
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState(null);

  const loadOverview = useCallback(async (opts = {}) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiService.getAnalyzerOverview({
        startDate: opts.startDate !== undefined ? opts.startDate : startDate,
        endDate: opts.endDate !== undefined ? opts.endDate : endDate,
        month: opts.month !== undefined ? opts.month : monthFilter,
        scenario: opts.scenario !== undefined ? opts.scenario : scenario,
        mode: opts.mode !== undefined ? opts.mode : agentMode,
        fallbackFinancialData,
        userProfile: user
      });
      setPayload(data);
      if (data?.statements?.length > 0 && !activePreview) {
        const latest = data.statements[0];
        setActivePreview(latest);
        setSelectedRowIds(new Set((latest.rows || []).filter(r => r.selectedForImport && r.validationStatus === 'valid').map(r => r.id)));
      }
    } catch (err) {
      setError(err.message || 'Failed to load Personal Finance Analyzer data.');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, monthFilter, scenario, agentMode, activePreview, fallbackFinancialData, user]);

  useEffect(() => {
    // Wipe previous user's analyzer UI state immediately when user identity changes
    setPayload(null);
    setActivePreview(null);
    setSelectedRowIds(new Set());
    setImportNotice(null);
    setUploadError(null);
  }, [user?.id]);

  useEffect(() => {
    loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, monthFilter, startDate, endDate, scenario, incomes?.length, expenses?.length]);

  const handleClearFilters = () => {
    setMonthFilter('all');
    setStartDate('');
    setEndDate('');
    setScenario('expected');
  };

  const handleRegenerateInsights = async (targetMode = agentMode) => {
    setRegeneratingInsights(true);
    try {
      setAgentMode(targetMode);
      const res = await apiService.generateAnalyzerInsights({
        startDate,
        endDate,
        month: monthFilter,
        scenario,
        mode: targetMode,
        fallbackFinancialData,
        userProfile: user
      });
      setPayload(prev => prev ? {
        ...prev,
        analysis: res.analysis || prev.analysis,
        insights: res.insights || prev.insights
      } : prev);
    } catch (err) {
      setError(err.message || 'Failed to regenerate AI insights.');
    } finally {
      setRegeneratingInsights(false);
    }
  };

  const handleStatementUpload = async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    setUploadingStmt(true);
    setUploadError(null);
    setImportNotice(null);
    try {
      const res = await apiService.uploadAnalyzerStatement(file);
      const stmt = res.statement;
      setActivePreview(stmt);
      setSelectedRowIds(new Set((stmt.rows || []).filter(r => r.selectedForImport && r.validationStatus === 'valid').map(r => r.id)));
      setPayload(prev => prev ? {
        ...prev,
        statements: [stmt, ...(prev.statements || []).filter(s => s.statementId !== stmt.statementId)]
      } : prev);
      setActiveTab('statements');
    } catch (err) {
      setUploadError(err.message || 'Failed to parse uploaded statement.');
    } finally {
      setUploadingStmt(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const toggleRowSelection = (rowId) => {
    setSelectedRowIds(prev => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  };

  const handleImportSelected = async () => {
    if (!activePreview) return;
    const rowsToImport = (activePreview.rows || []).filter(
      r => selectedRowIds.has(r.id) && r.validationStatus === 'valid'
    );
    if (rowsToImport.length === 0) {
      setUploadError('Select at least one valid non-duplicate row to import.');
      return;
    }

    setImportingStmt(true);
    setUploadError(null);
    setImportNotice(null);
    try {
      const res = await apiService.importAnalyzerStatement({
        statementId: activePreview.statementId,
        rows: rowsToImport,
        filters: { startDate, endDate, month: monthFilter, scenario }
      });
      setImportNotice(
        `Imported ${res.importedCount} record(s) into FinSight${res.skippedDuplicates ? ` (${res.skippedDuplicates} duplicate skipped)` : ''}. All dashboard calculations updated.`
      );
      setActivePreview(res.statement);
      setSelectedRowIds(new Set());
      setPayload(prev => prev ? {
        ...prev,
        analysis: res.analysis || prev.analysis,
        insights: res.insights || prev.insights,
        statements: (prev.statements || []).map(s => s.statementId === res.statement?.statementId ? res.statement : s)
      } : prev);
      if (refreshData) {
        await refreshData();
      }
    } catch (err) {
      setUploadError(err.message || 'Failed to import statement records.');
    } finally {
      setImportingStmt(false);
    }
  };

  const handleDeleteStatement = async (statementId) => {
    try {
      await apiService.deleteAnalyzerStatement(statementId);
      setPayload(prev => prev ? {
        ...prev,
        statements: (prev.statements || []).filter(s => s.statementId !== statementId)
      } : prev);
      if (activePreview?.statementId === statementId) {
        setActivePreview(null);
        setSelectedRowIds(new Set());
      }
    } catch (err) {
      setUploadError(err.message || 'Failed to remove statement.');
    }
  };

  const handleAskSubmit = async (e, customQuestion = null) => {
    if (e && e.preventDefault) e.preventDefault();
    const q = (customQuestion || chatInput).trim();
    if (!q) return;

    setChatLoading(true);
    setChatError(null);
    if (!customQuestion) setChatInput('');

    try {
      const res = await apiService.askAnalyzerQuestion({
        question: q,
        startDate,
        endDate,
        month: monthFilter,
        scenario,
        mode: agentMode,
        fallbackFinancialData,
        userProfile: user,
        fallbackChatHistory: payload?.chatHistory || []
      });
      setPayload(prev => prev ? {
        ...prev,
        chatHistory: res.chatHistory || prev.chatHistory
      } : prev);
    } catch (err) {
      setChatError(err.message || 'Failed to get an answer from your finances.');
    } finally {
      setChatLoading(false);
    }
  };

  const handleClearChat = async () => {
    try {
      if (!payload?.isLocalFallback) {
        await apiService.clearAnalyzerChat();
      }
      setPayload(prev => prev ? { ...prev, chatHistory: [] } : prev);
    } catch (err) {
      setPayload(prev => prev ? { ...prev, chatHistory: [] } : prev);
    }
  };

  const analysis = payload?.analysis;
  const insights = payload?.insights;
  const statements = payload?.statements || [];
  const chatHistory = payload?.chatHistory || [];
  const meta = analysis?.meta;
  const overview = analysis?.overview;
  const spending = analysis?.spendingIntelligence;
  const health = analysis?.financialHealth;

  const quickQuestions = [
    'How much can I safely spend today without touching my buffer?',
    'Which category am I spending the most on right now?',
    'Do I have any overdue bills, recurring commitments, or unusual expenses?',
    'How is my savings rate, monthly surplus, and financial health score?'
  ];

  return (
    <div className="page-container ai-advisor-viewport-page">
      {/* Page Header */}
      <div className="page-header-row">
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
            <span className="badge badge-success">
              <Sparkles size={12} style={{ marginRight: 4 }} />
              {insights?.mode === 'ai-openrouter' ? 'OpenRouter + Verified Engine' : 'Verified Deterministic + RAG Engine'}
            </span>
            {payload?.dataSource?.primaryStorage && (
              <span className="badge badge-info" title={payload.dataSource.crossUserIsolation}>
                <ShieldCheck size={12} style={{ marginRight: 4 }} />
                Source: {payload.dataSource.primaryStorage}
              </span>
            )}
            {meta?.timezone && (
              <span className="badge badge-neutral">
                <Calendar size={12} style={{ marginRight: 4 }} />
                {meta.timezone} · {meta.currentDateStr}
              </span>
            )}
          </div>
          <h1 className="page-title">AI Advisor</h1>
          <p className="page-subtitle">
            Complete cash-flow intelligence, spending diagnostics, CSV/PDF bank statement analysis, and RAG financial Q&amp;A grounded strictly in your verified FinSight records.
          </p>
        </div>

        <div className="page-actions-group">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadOverview()}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>{loading ? 'Analyzing...' : 'Refresh Analysis'}</span>
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setActiveTab('statements');
              setTimeout(() => fileInputRef.current?.click(), 50);
            }}
          >
            <Upload size={14} />
            <span>Upload Statement (CSV / PDF)</span>
          </button>
        </div>
      </div>

      {/* Filters & Section Navigation Bar */}
      <div className="card" style={{ marginBottom: 20, padding: '16px 20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
          {/* Section Switcher Tabs */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {[
              { id: 'overview', label: 'Overview & Health' },
              { id: 'spending', label: 'Spending Intelligence' },
              { id: 'insights', label: 'AI Insights' },
              { id: 'statements', label: `Statement Analyzer${statements.length ? ` (${statements.length})` : ''}` },
              { id: 'chat', label: 'Ask Your Finances' }
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                className={activeTab === tab.id ? 'btn-primary' : 'btn-secondary'}
                style={{
                  padding: '8px 14px',
                  fontSize: 13,
                  color: activeTab === tab.id ? '#FFFFFF' : '#172033',
                  transition: 'none'
                }}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Date, Month & Scenario Filters */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <select
              aria-label="Filter by month"
              className="form-input-control"
              style={{ width: 'auto', minWidth: 145, padding: '7px 12px', fontSize: 13 }}
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
            >
              <option value="all">All Months</option>
              {(meta?.availableMonths || []).map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Start date"
              className="form-input-control"
              style={{ width: 'auto', padding: '7px 10px', fontSize: 12.5 }}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <span style={{ fontSize: 12, color: '#64748B' }}>to</span>
            <input
              type="date"
              aria-label="End date"
              className="form-input-control"
              style={{ width: 'auto', padding: '7px 10px', fontSize: 12.5 }}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />

            <select
              aria-label="Income scenario"
              className="form-input-control"
              style={{ width: 'auto', padding: '7px 12px', fontSize: 13 }}
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
            >
              <option value="conservative">Conservative Scenario</option>
              <option value="expected">Expected Scenario</option>
              <option value="optimistic">Optimistic Scenario</option>
            </select>

            {(monthFilter !== 'all' || startDate || endDate || scenario !== 'expected') && (
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '7px 12px', fontSize: 12.5 }}
                onClick={handleClearFilters}
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Non-blocking Local / Fallback Session Notice */}
      {payload?.fallbackReason && (
        <div className="card" style={{ marginBottom: 18, border: '1px solid rgba(245, 158, 11, 0.35)', background: 'rgba(245, 158, 11, 0.08)', padding: '12px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#92400E', fontSize: 13 }}>
              <Info size={18} color="#D97706" />
              <span>{payload.fallbackReason}</span>
            </div>
            <button type="button" className="btn-secondary" style={{ padding: '6px 12px', fontSize: 12.5 }} onClick={() => loadOverview()}>
              <RefreshCw size={13} />
              <span>Reconnect Backend</span>
            </button>
          </div>
        </div>
      )}

      {/* Error State with Retry */}
      {error && (
        <div className="card" style={{ marginBottom: 20, border: '1px solid rgba(239, 68, 68, 0.35)', background: 'rgba(239, 68, 68, 0.08)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#B91C1C' }}>
              <AlertTriangle size={20} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Unable to load financial analysis</div>
                <div style={{ fontSize: 13 }}>{error}</div>
              </div>
            </div>
            <button type="button" className="btn-secondary" onClick={() => loadOverview()}>
              <RefreshCw size={14} />
              <span>Retry</span>
            </button>
          </div>
        </div>
      )}

      {/* Initial Loading State */}
      {loading && !payload && (
        <div className="card" style={{ textAlign: 'center', padding: '48px 24px' }}>
          <Loader2 size={30} color="#059669" style={{ margin: '0 auto 12px', animation: 'spin 0.9s linear infinite' }} />
          <div style={{ fontSize: 16, fontWeight: 700, color: '#172033' }}>Computing Verified Financial Intelligence...</div>
          <div style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>
            Aggregating incomes, bills, recurring patterns, and RAG context from your authenticated ledger.
          </div>
        </div>
      )}

      {/* Main Content */}
      {payload && overview && (
        <>
          {/* SECTION A: FINANCIAL OVERVIEW (Top KPI Row always anchored for immediate clarity) */}
          <div className="kpi-cards-grid-4" style={{ marginBottom: 20 }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>Actual Income (Received)</span>
                <TrendingUp size={17} color="#059669" />
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#172033', marginBottom: 6 }}>
                {formatINR(overview.totalIncomeActual)}
              </div>
              <div style={{ fontSize: 12, color: '#64748B', lineHeight: 1.4 }}>
                Pipeline: {formatINR(overview.confirmedIncomeTotal)} confirmed · {formatINR(overview.uncertainIncomeTotal)} uncertain
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>Actual Paid Expenses</span>
                <TrendingDown size={17} color="#DC2626" />
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#172033', marginBottom: 6 }}>
                {formatINR(overview.totalExpensesActual)}
              </div>
              <div style={{ fontSize: 12, color: '#64748B', lineHeight: 1.4 }}>
                Monthly avg {formatINR(overview.monthlyAverageExpenses)} · Unpaid {formatINR(overview.unpaidExpensesTotal)}
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>Net Savings &amp; Rate</span>
                <ShieldCheck size={17} color={overview.netSavings >= 0 ? '#059669' : '#DC2626'} />
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: overview.netSavings >= 0 ? '#059669' : '#DC2626', marginBottom: 6 }}>
                {formatINR(overview.netSavings)}
              </div>
              <div style={{ fontSize: 12, color: '#64748B', lineHeight: 1.4 }}>
                Savings Rate: <strong>{overview.savingsRate !== null ? `${overview.savingsRate}%` : 'N/A (0 income)'}</strong> · Surplus/mo: {formatINR(overview.monthlySurplusOrDeficit)}
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>Highest Category &amp; Safe Limit</span>
                <PieChart size={17} color="#0284C7" />
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#172033', marginBottom: 6 }}>
                {overview.highestSpendingCategory ? overview.highestSpendingCategory.category : 'No Expenses Yet'}
              </div>
              <div style={{ fontSize: 12, color: '#64748B', lineHeight: 1.4 }}>
                {overview.highestSpendingCategory
                  ? `${formatINR(overview.highestSpendingCategory.amount)} (${overview.highestSpendingCategory.percentage}%)`
                  : 'Add or import transactions'}{' '}
                · Safe-to-Spend: <strong>{formatINR(overview.safeToSpendToday)}</strong>
              </div>
            </div>
          </div>

          {/* Empty State Callout if no records in selected range */}
          {!meta?.hasRecords && (
            <div className="card" style={{ marginBottom: 20, textAlign: 'center', padding: '32px 20px' }}>
              <Info size={26} color="#0284C7" style={{ margin: '0 auto 10px' }} />
              <h3 style={{ fontSize: 17, fontWeight: 700, color: '#172033', margin: '0 0 6px' }}>
                No financial records match the active filter
              </h3>
              <p style={{ fontSize: 13.5, color: '#64748B', maxWidth: 560, margin: '0 auto 16px', lineHeight: 1.5 }}>
                We never generate placeholder numbers. Reset your date filter, add income/expenses, or upload a CSV/PDF bank statement in Statement Analyzer to compute your analytics.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                {(monthFilter !== 'all' || startDate || endDate) && (
                  <button type="button" className="btn-secondary" onClick={handleClearFilters}>
                    Clear Date Filters
                  </button>
                )}
                <button type="button" className="btn-primary" onClick={() => setActiveTab('statements')}>
                  <Upload size={14} />
                  <span>Open Statement Analyzer</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: OVERVIEW & FINANCIAL HEALTH (Section A + C) */}
          {activeTab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Section C: Financial Health Score & 6 Indicators */}
              <div className="card">
                <div className="card-header-flex" style={{ marginBottom: 18 }}>
                  <div>
                    <h2 className="card-title-h3" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Activity size={18} color="#059669" />
                      <span>Financial Health Diagnostics</span>
                    </h2>
                    <p className="card-subtitle-p">
                      Evaluated from actual savings, reliable vs uncertain income mix, buffer coverage, recurring commitments, and reserve progress.
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className={`badge ${getStatusBadgeClass(health?.status)}`} style={{ fontSize: 13, padding: '6px 12px' }}>
                      {health?.overallScore !== null
                        ? `Health Score: ${health.overallScore}/100 (${String(health.status).replace('_', ' ')})`
                        : 'Insufficient Data'}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                  {Object.entries(health?.indicators || {}).map(([key, ind]) => (
                    <div key={key} className="card-inset" style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#172033' }}>{ind.label}</span>
                        <span className={`badge ${getStatusBadgeClass(ind.status)}`} style={{ fontSize: 10.5 }}>
                          {ind.status.replace('_', ' ')}
                        </span>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: '#0F172A' }}>{ind.value}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Actual vs Pipeline Distinction + Daily/Monthly Averages */}
              <div className="dashboard-grid-2col">
                <div className="card">
                  <h3 className="card-title-h3" style={{ marginBottom: 6 }}>Actual Cash Performance vs Projected Pipeline</h3>
                  <p className="card-subtitle-p" style={{ marginBottom: 16 }}>
                    Actual metrics strictly separate cleared inflows/outflows from pending invoices or unpaid liabilities.
                  </p>

                  <div className="table-responsive">
                    <table className="custom-table">
                      <thead>
                        <tr>
                          <th>Metric</th>
                          <th>Actual (Cleared)</th>
                          <th>Upcoming / Committed</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td><strong>Income</strong></td>
                          <td style={{ color: '#059669', fontWeight: 700 }}>{formatINR(overview.totalIncomeActual)}</td>
                          <td>{formatINR(overview.confirmedIncomeTotal)} confirmed · {formatINR(overview.uncertainIncomeTotal)} uncertain</td>
                        </tr>
                        <tr>
                          <td><strong>Expenses</strong></td>
                          <td style={{ color: '#DC2626', fontWeight: 700 }}>{formatINR(overview.totalExpensesActual)}</td>
                          <td>{formatINR(overview.unpaidExpensesTotal)} unpaid ({formatINR(overview.overdueExpensesTotal)} overdue)</td>
                        </tr>
                        <tr>
                          <td><strong>Averages &amp; Ratios</strong></td>
                          <td>Daily avg: <strong>{formatINR(overview.dailyAverageExpenses)}</strong></td>
                          <td>Expense/Income Ratio: <strong>{overview.expenseToIncomeRatio !== null ? `${overview.expenseToIncomeRatio}%` : 'N/A'}</strong></td>
                        </tr>
                        <tr>
                          <td><strong>Live Cash &amp; Buffer</strong></td>
                          <td>Available: <strong>{formatINR(overview.availableCash)}</strong></td>
                          <td>Safety Buffer: <strong>{formatINR(overview.safetyBuffer)}</strong></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="card">
                  <h3 className="card-title-h3" style={{ marginBottom: 6 }}>Top Analytical Highlights</h3>
                  <p className="card-subtitle-p" style={{ marginBottom: 14 }}>
                    Verified signals from {agentMode === 'multi' ? 'Multi-Agent' : 'Single-Agent'} review
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {[
                      ...(insights?.sections?.cashFlowRisks || []).slice(0, 1),
                      ...(insights?.sections?.spendingPatterns || []).slice(0, 1),
                      ...(insights?.sections?.recommendations || []).slice(0, 2)
                    ].map((item, idx) => (
                      <div key={idx} className="card-inset" style={{ padding: '11px 13px', fontSize: 13, color: '#1E293B', lineHeight: 1.5 }}>
                        {item}
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
                    <button type="button" className="btn-secondary" style={{ flex: 1, fontSize: 12.5 }} onClick={() => setActiveTab('insights')}>
                      Full Insights
                    </button>
                    <button type="button" className="btn-primary" style={{ flex: 1, fontSize: 12.5 }} onClick={() => setActiveTab('chat')}>
                      <MessageSquare size={13} />
                      <span>Ask AI</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: SPENDING INTELLIGENCE (Section B) */}
          {activeTab === 'spending' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div className="dashboard-grid-2col">
                {/* Category-wise Breakdown */}
                <div className="card">
                  <div className="card-header-flex" style={{ marginBottom: 14 }}>
                    <div>
                      <h2 className="card-title-h3">Category-Wise Expenses</h2>
                      <p className="card-subtitle-p">
                        Basis: {spending?.categoryBasis === 'actual_paid' ? 'Actual Paid Expenses' : spending?.categoryBasis === 'committed_unpaid' ? 'Committed Unpaid Bills' : 'No Expense Data'}
                      </p>
                    </div>
                    {spending?.refundsDetected?.length > 0 && (
                      <span className="badge badge-info">
                        Refunds Adjusted: {formatINR(overview.totalRefunds)}
                      </span>
                    )}
                  </div>

                  {spending?.categoryBreakdown?.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {spending.categoryBreakdown.map(cat => (
                        <div key={cat.category} className="card-inset" style={{ padding: '12px 14px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
                            <div>
                              <span style={{ fontWeight: 700, fontSize: 13.5, color: '#172033' }}>{cat.category}</span>
                              <span style={{ fontSize: 11.5, color: '#64748B', marginLeft: 8 }}>({cat.count} item{cat.count > 1 ? 's' : ''})</span>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                              <strong style={{ fontSize: 13.5, color: '#172033' }}>{formatINR(cat.amount)}</strong>
                              <span style={{ fontSize: 12, color: '#059669', fontWeight: 700, marginLeft: 6 }}>{cat.percentage}%</span>
                            </div>
                          </div>
                          <div style={{ height: 7, background: '#DCE4EB', borderRadius: 99, overflow: 'hidden' }}>
                            <div style={{ width: `${Math.min(100, cat.percentage)}%`, height: '100%', background: 'linear-gradient(90deg, #059669, #10B981)', borderRadius: 99 }} />
                          </div>
                          {cat.unpaidAmount > 0 && (
                            <div style={{ fontSize: 11.5, color: '#B45309', marginTop: 5 }}>
                              Includes {formatINR(cat.unpaidAmount)} unpaid upcoming/overdue commitment
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ padding: 24, textAlign: 'center', color: '#64748B', fontSize: 13.5 }}>
                      No expense categories recorded in this period.
                    </div>
                  )}
                </div>

                {/* Essential vs Discretionary + Budget Utilization + MoM Change */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="card">
                    <h3 className="card-title-h3" style={{ marginBottom: 8 }}>Essential vs Discretionary Split</h3>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 8 }}>
                      <span>Essential: <strong>{formatINR(spending?.essentialVsDiscretionary?.essentialAmount)}</strong> ({spending?.essentialVsDiscretionary?.essentialPct}%)</span>
                      <span>Discretionary: <strong>{formatINR(spending?.essentialVsDiscretionary?.discretionaryAmount)}</strong> ({spending?.essentialVsDiscretionary?.discretionaryPct}%)</span>
                    </div>
                    <div style={{ height: 10, background: '#DCE4EB', borderRadius: 99, overflow: 'hidden', display: 'flex' }}>
                      <div style={{ width: `${spending?.essentialVsDiscretionary?.essentialPct || 0}%`, background: '#059669' }} />
                      <div style={{ width: `${spending?.essentialVsDiscretionary?.discretionaryPct || 0}%`, background: '#F59E0B' }} />
                    </div>
                  </div>

                  <div className="card">
                    <h3 className="card-title-h3" style={{ marginBottom: 6 }}>Budget Utilization</h3>
                    {spending?.budgetUtilization?.hasConfiguredBudget ? (
                      <>
                        <div style={{ fontSize: 13, color: '#64748B', marginBottom: 8 }}>
                          Benchmark: <strong>{formatINR(spending.budgetUtilization.monthlyTarget)}</strong> ({spending.budgetUtilization.targetSource})
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>
                          <span>Actual Monthly Avg: {formatINR(spending.budgetUtilization.actualMonthlySpend)}</span>
                          <span style={{ color: spending.budgetUtilization.utilizationPct > 100 ? '#DC2626' : '#059669' }}>
                            {spending.budgetUtilization.utilizationPct}% utilized
                          </span>
                        </div>
                        <div style={{ height: 8, background: '#DCE4EB', borderRadius: 99, overflow: 'hidden' }}>
                          <div style={{
                            width: `${Math.min(100, spending.budgetUtilization.utilizationPct || 0)}%`,
                            height: '100%',
                            background: spending.budgetUtilization.utilizationPct > 100 ? '#EF4444' : '#0284C7'
                          }} />
                        </div>
                      </>
                    ) : (
                      <div style={{ fontSize: 13, color: '#64748B' }}>
                        No monthly budget threshold configured in Savings/Preferences yet.
                      </div>
                    )}
                  </div>

                  <div className="card">
                    <h3 className="card-title-h3" style={{ marginBottom: 6 }}>Month-over-Month Spending Shift</h3>
                    {spending?.spendingChanges?.direction !== 'insufficient_data' ? (
                      <div style={{ fontSize: 13, color: '#1E293B', lineHeight: 1.55 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                          {spending.spendingChanges.direction === 'up'
                            ? <ArrowUpRight size={16} color="#DC2626" />
                            : <ArrowDownRight size={16} color="#059669" />}
                          <span>
                            {spending.spendingChanges.currentMonth} vs {spending.spendingChanges.previousMonth}:{' '}
                            {spending.spendingChanges.deltaAmount >= 0 ? '+' : ''}
                            {formatINR(spending.spendingChanges.deltaAmount)}
                            {spending.spendingChanges.deltaPct !== null ? ` (${spending.spendingChanges.deltaPct}%)` : ''}
                          </span>
                        </div>
                        {spending.spendingChanges.topIncreasedCategory && (
                          <div style={{ marginTop: 6, color: '#B91C1C' }}>
                            Largest increase: {spending.spendingChanges.topIncreasedCategory.category} (+{formatINR(spending.spendingChanges.topIncreasedCategory.delta)})
                          </div>
                        )}
                        {spending.spendingChanges.topDecreasedCategory && (
                          <div style={{ marginTop: 4, color: '#059669' }}>
                            Largest decrease: {spending.spendingChanges.topDecreasedCategory.category} ({formatINR(spending.spendingChanges.topDecreasedCategory.delta)})
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ fontSize: 13, color: '#64748B' }}>
                        At least two months of paid transactions are required to calculate Month-over-Month changes.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Monthly Income vs Expense Trend Table */}
              <div className="card">
                <h3 className="card-title-h3" style={{ marginBottom: 12 }}>Monthly Spending &amp; Income Trends</h3>
                {spending?.monthlyTrends?.length > 0 ? (
                  <div className="table-responsive">
                    <table className="custom-table">
                      <thead>
                        <tr>
                          <th>Month</th>
                          <th>Actual Income</th>
                          <th>Actual Paid Expenses</th>
                          <th>Unpaid / Pending Bills</th>
                          <th>Net Savings</th>
                          <th>Expense MoM</th>
                        </tr>
                      </thead>
                      <tbody>
                        {spending.monthlyTrends.map(m => (
                          <tr key={m.month}>
                            <td><strong>{m.label}</strong></td>
                            <td style={{ color: '#059669', fontWeight: 600 }}>{formatINR(m.actualIncome)}</td>
                            <td style={{ color: '#DC2626', fontWeight: 600 }}>{formatINR(m.actualExpenses)}</td>
                            <td>{formatINR(m.unpaidExpenses)}</td>
                            <td style={{ fontWeight: 700, color: m.netSavings >= 0 ? '#059669' : '#DC2626' }}>{formatINR(m.netSavings)}</td>
                            <td>
                              {m.expenseMoMChangePct !== null
                                ? `${m.expenseMoMChangePct > 0 ? '+' : ''}${m.expenseMoMChangePct}%`
                                : 'Baseline'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div style={{ fontSize: 13, color: '#64748B' }}>No dated monthly trend data available.</div>
                )}
              </div>

              {/* Recurring Commitments & Unusual Expenses */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
                <div className="card">
                  <h3 className="card-title-h3" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <Repeat size={16} color="#0284C7" />
                    <span>Recurring Payments ({spending?.recurringExpenses?.length || 0})</span>
                  </h3>
                  {spending?.recurringExpenses?.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {spending.recurringExpenses.map((r, i) => (
                        <div key={i} className="card-inset" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 13, color: '#172033' }}>{r.title}</div>
                            <div style={{ fontSize: 11.5, color: '#64748B' }}>{r.category} · {r.frequency}</div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>{formatINR(r.amount)}</div>
                            <div style={{ fontSize: 11, color: '#64748B' }}>~{formatINR(r.annualizedAmount)}/yr</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: '#64748B' }}>No recurring obligations detected in this range.</div>
                  )}
                </div>

                <div className="card">
                  <h3 className="card-title-h3" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <Zap size={16} color="#D97706" />
                    <span>Unusual Expenses ({spending?.unusualExpenses?.length || 0})</span>
                  </h3>
                  {spending?.unusualExpenses?.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {spending.unusualExpenses.map((u, i) => (
                        <div key={i} className="card-inset" style={{ padding: '10px 12px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <strong style={{ fontSize: 13, color: '#172033' }}>{u.title}</strong>
                            <span className="badge badge-warning">{formatINR(u.amount)}</span>
                          </div>
                          <div style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>{u.reason}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: '#64748B' }}>No statistical spending outliers detected.</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: AI FINANCIAL INSIGHTS (Section D) */}
          {activeTab === 'insights' && (
            <div className="card">
              <div className="card-header-flex" style={{ marginBottom: 18 }}>
                <div>
                  <h2 className="card-title-h3" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Sparkles size={18} color="#059669" />
                    <span>AI Financial Insights ({insights?.agentsUsed?.join(' -> ')})</span>
                  </h2>
                  <p className="card-subtitle-p">
                    Strategy mode: <strong>{insights?.strategy}</strong> · Retrieval: <strong>{insights?.retrievalMode || payload?.aiStatus?.retrievalMode || 'tfidf-deterministic'}</strong> · Grounded strictly in verified FinSight backend numbers.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={agentMode === 'single' ? 'btn-primary' : 'btn-secondary'}
                    style={{ fontSize: 12.5, padding: '7px 12px' }}
                    onClick={() => handleRegenerateInsights('single')}
                    disabled={regeneratingInsights}
                  >
                    Single-Agent
                  </button>
                  <button
                    type="button"
                    className={agentMode === 'multi' ? 'btn-primary' : 'btn-secondary'}
                    style={{ fontSize: 12.5, padding: '7px 12px' }}
                    onClick={() => handleRegenerateInsights('multi')}
                    disabled={regeneratingInsights}
                  >
                    Multi-Agent
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
                {[
                  { key: 'spendingPatterns', title: 'Spending Patterns', color: '#0284C7' },
                  { key: 'savingsOpportunities', title: 'Savings Opportunities', color: '#059669' },
                  { key: 'overspendingWarnings', title: 'Overspending Warnings', color: '#D97706' },
                  { key: 'cashFlowRisks', title: 'Cash-Flow Risks', color: '#DC2626' },
                  { key: 'recurringObservations', title: 'Recurring Payment Observations', color: '#7C3AED' },
                  { key: 'recommendations', title: 'Personalized Recommendations', color: '#059669' }
                ].map(sec => (
                  <div key={sec.key} className="card-inset" style={{ padding: '16px' }}>
                    <h4 style={{ fontSize: 14, fontWeight: 800, color: sec.color, margin: '0 0 10px' }}>{sec.title}</h4>
                    <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: '#1E293B', lineHeight: 1.5 }}>
                      {(insights?.sections?.[sec.key] || []).map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: STATEMENT ANALYZER (Section E) */}
          {activeTab === 'statements' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div className="card">
                <div className="card-header-flex" style={{ marginBottom: 14 }}>
                  <div>
                    <h2 className="card-title-h3" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <FileText size={18} color="#059669" />
                      <span>Bank &amp; Card Statement Analyzer (CSV / PDF)</span>
                    </h2>
                    <p className="card-subtitle-p">
                      Upload a CSV or PDF statement to extract transactions, validate amounts, detect duplicates against your existing FinSight ledger, preview totals, and optionally import verified rows.
                    </p>
                  </div>
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,.pdf,text/csv,application/pdf"
                      style={{ display: 'none' }}
                      onChange={handleStatementUpload}
                    />
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingStmt}
                    >
                      {uploadingStmt ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                      <span>{uploadingStmt ? 'Parsing Statement...' : 'Choose CSV or PDF'}</span>
                    </button>
                  </div>
                </div>

                {uploadError && (
                  <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#B91C1C', fontSize: 13, marginBottom: 14 }}>
                    {uploadError}
                  </div>
                )}

                {importNotice && (
                  <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', color: '#065F46', fontSize: 13, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CheckCircle2 size={16} />
                    <span>{importNotice}</span>
                  </div>
                )}

                {/* Uploaded Statements List */}
                {statements.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
                    {statements.map(s => (
                      <div
                        key={s.statementId}
                        className="card-inset"
                        style={{
                          padding: '8px 12px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 10,
                          border: activePreview?.statementId === s.statementId ? '1.5px solid #059669' : undefined
                        }}
                      >
                        <button
                          type="button"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left', color: '#172033', fontWeight: 700, fontSize: 12.5 }}
                          onClick={() => {
                            setActivePreview(s);
                            setSelectedRowIds(new Set((s.rows || []).filter(r => r.selectedForImport && r.validationStatus === 'valid').map(r => r.id)));
                          }}
                        >
                          {s.fileName} ({s.summary?.totalRows || 0} rows)
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${s.fileName}`}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B', padding: 2 }}
                          onClick={() => handleDeleteStatement(s.statementId)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Active Preview Summary & Table */}
                {activePreview ? (
                  <>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16, alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        <span className="badge badge-info">Parsed: {activePreview.summary?.totalRows || 0}</span>
                        <span className="badge badge-success">Valid New: {activePreview.summary?.validCount || 0}</span>
                        <span className="badge badge-warning">Duplicates: {activePreview.summary?.duplicateCount || 0}</span>
                        <span className="badge badge-danger">Invalid: {activePreview.summary?.invalidCount || 0}</span>
                        <span className="badge badge-neutral">Credits: {formatINR(activePreview.summary?.totalCredits || 0)}</span>
                        <span className="badge badge-neutral">Debits: {formatINR(activePreview.summary?.totalDebits || 0)}</span>
                      </div>

                      <button
                        type="button"
                        className="btn-primary"
                        disabled={importingStmt || selectedRowIds.size === 0}
                        onClick={handleImportSelected}
                      >
                        {importingStmt ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                        <span>{importingStmt ? 'Importing...' : `Import Selected (${selectedRowIds.size})`}</span>
                      </button>
                    </div>

                    {activePreview.warnings?.length > 0 && (
                      <div style={{ marginBottom: 12, fontSize: 12.5, color: '#92400E', background: 'rgba(245, 158, 11, 0.1)', padding: '8px 12px', borderRadius: 8 }}>
                        {activePreview.warnings.join(' · ')}
                      </div>
                    )}

                    <div className="table-responsive">
                      <table className="custom-table">
                        <thead>
                          <tr>
                            <th>Import</th>
                            <th>Date</th>
                            <th>Description</th>
                            <th>Type</th>
                            <th>Category</th>
                            <th>Amount</th>
                            <th>Validation</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(activePreview.rows || []).map(row => (
                            <tr key={row.id}>
                              <td>
                                <input
                                  type="checkbox"
                                  disabled={row.validationStatus !== 'valid'}
                                  checked={selectedRowIds.has(row.id)}
                                  onChange={() => toggleRowSelection(row.id)}
                                />
                              </td>
                              <td>{row.date || 'Missing'}</td>
                              <td><strong>{row.title}</strong></td>
                              <td>
                                <span className={`badge ${row.type === 'income' ? 'badge-success' : 'badge-neutral'}`}>
                                  {row.type}
                                </span>
                              </td>
                              <td>{row.category}</td>
                              <td style={{ fontWeight: 700 }}>{formatINR(row.amount)}</td>
                              <td>
                                <span className={`badge ${getStatusBadgeClass(row.validationStatus)}`}>
                                  {row.validationStatus}
                                </span>
                                {row.warnings?.length > 0 && (
                                  <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>{row.warnings[0]}</div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="card-inset" style={{ textAlign: 'center', padding: '32px 16px', color: '#64748B', fontSize: 13.5 }}>
                    Upload any CSV or PDF bank statement above to preview extracted transactions, inspect duplicates, and index the document for Ask Your Finances Q&amp;A.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: ASK YOUR FINANCES (Section F) */}
          {activeTab === 'chat' && (
            <div className="card">
              <div className="card-header-flex" style={{ marginBottom: 14 }}>
                <div>
                  <h2 className="card-title-h3" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <MessageSquare size={18} color="#059669" />
                    <span>Ask Your Finances (RAG Assistant)</span>
                  </h2>
                  <p className="card-subtitle-p">
                    Ask natural-language questions answered exclusively from your verified FinSight cash flow and uploaded statement chunks.
                  </p>
                </div>
                {chatHistory.length > 0 && (
                  <button type="button" className="btn-secondary" style={{ fontSize: 12.5, padding: '7px 12px' }} onClick={handleClearChat}>
                    <Trash2 size={13} />
                    <span>Clear Conversation</span>
                  </button>
                )}
              </div>

              {/* Quick Question Chips */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                {quickQuestions.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: 12, padding: '6px 12px' }}
                    onClick={() => handleAskSubmit(null, q)}
                    disabled={chatLoading}
                  >
                    {q}
                  </button>
                ))}
              </div>

              {chatError && (
                <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(239, 68, 68, 0.1)', color: '#B91C1C', fontSize: 13, marginBottom: 12 }}>
                  {chatError}
                </div>
              )}

              {/* Messages List */}
              <div className="card-inset" style={{ padding: 16, minHeight: 240, maxHeight: 420, overflowY: 'auto', marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {chatHistory.length === 0 ? (
                  <div style={{ textAlign: 'center', color: '#64748B', fontSize: 13.5, margin: 'auto 0' }}>
                    Ask a question below or pick one of the quick prompts above to inspect your cash flow, bills, or uploaded statement.
                  </div>
                ) : (
                  chatHistory.map(msg => (
                    <div
                      key={msg.id}
                      style={{
                        alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                        maxWidth: '85%',
                        padding: '10px 14px',
                        borderRadius: 12,
                        background: msg.role === 'user' ? '#059669' : '#FFFFFF',
                        color: msg.role === 'user' ? '#FFFFFF' : '#172033',
                        border: msg.role === 'user' ? 'none' : '1px solid #DCE4EB',
                        fontSize: 13.5,
                        lineHeight: 1.5
                      }}
                    >
                      <div>{msg.message}</div>
                      {msg.role === 'assistant' && msg.citations?.length > 0 && (
                        <div style={{ marginTop: 6, fontSize: 11, color: '#64748B' }}>
                          Sources: {[...new Set(msg.citations.map(c => c.source))].join(', ')}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleAskSubmit} style={{ display: 'flex', gap: 10 }}>
                <input
                  type="text"
                  className="form-input-control"
                  placeholder="Ask about your expenses, Safe-to-Spend, recurring bills, or uploaded statement..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  disabled={chatLoading}
                  style={{ flex: 1 }}
                />
                <button type="submit" className="btn-primary" disabled={chatLoading || !chatInput.trim()}>
                  {chatLoading ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                  <span>{chatLoading ? 'Thinking...' : 'Ask'}</span>
                </button>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default PersonalFinanceAnalyzer;
