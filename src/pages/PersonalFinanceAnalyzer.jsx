import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext.jsx';
import { apiService } from '../services/apiService.js';
import { formatINR } from '../services/financialEngine.js';
import { TtsReadButton } from '../components/common/TtsReadButton.jsx';
import { localizeCategory, localizeRecurring } from '../i18n/helpers.js';
import {
  Sparkles,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Upload,
  Download,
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
  RotateCcw,
  Landmark,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

function getStatusBadgeClass(status) {
  if (status === 'good' || status === 'strong' || status === 'valid') return 'badge-success';
  if (status === 'fair' || status === 'moderate' || status === 'duplicate') return 'badge-warning';
  if (status === 'warning' || status === 'at_risk' || status === 'invalid') return 'badge-danger';
  return 'badge-neutral';
}

function getBankSyncBadge(tx, t) {
  const cls = String(tx?.classification || '').toLowerCase();
  if (tx?.status === 'user_deleted' || cls === 'user_deleted') {
    return { cls: 'badge badge-neutral', label: t('bank.classificationRemoved') };
  }
  if (tx?.status === 'reconciled' || cls === 'reconciled_bill' || cls === 'reconciled') {
    return { cls: 'badge badge-info', label: t('bank.classificationReconciled') };
  }
  if (cls === 'income') {
    return { cls: 'badge badge-success', label: t('bank.classificationIncome') };
  }
  if (cls === 'transfer_or_refund') {
    return { cls: 'badge badge-neutral', label: t('bank.classificationExcluded') };
  }
  return { cls: 'badge badge-warning', label: t('bank.classificationExpense') };
}

export function PersonalFinanceAnalyzer() {
  const { t } = useTranslation();
  const {
    refreshData,
    expenses,
    incomes,
    preferences,
    leanSavings,
    balanceDetails,
    user,
    bankConnection,
    recentBankTransactions,
    syncConnectedBank,
    bankSyncLoading,
    language
  } = useApp();

  const fallbackFinancialData = React.useMemo(() => ({
    preferences: preferences || {},
    incomes: Array.isArray(incomes) ? incomes : [],
    expenses: Array.isArray(expenses) ? expenses : [],
    leanSavings: leanSavings || {},
    bankConnection: bankConnection || null,
    bankAuditTransactions: Array.isArray(recentBankTransactions) ? recentBankTransactions : []
  }), [preferences, incomes, expenses, leanSavings, bankConnection, recentBankTransactions]);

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
  const [exportingPdf, setExportingPdf] = useState(false);
  const [bankFeedOpen, setBankFeedOpen] = useState(false);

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
        language: opts.language !== undefined ? opts.language : language,
        fallbackFinancialData,
        userProfile: user
      });
      setPayload(data);
      const syncedAtChanged = Boolean(data?.analysis?.connectedBank?.lastSyncedAt && data.analysis.connectedBank.lastSyncedAt !== bankConnection?.lastSyncedAt);
      if ((data?.dataSource?.bankSyncedChanges > 0 || syncedAtChanged) && refreshData) {
        refreshData({ syncBank: false }).catch(() => {});
      }
      if (data?.statements?.length > 0 && !activePreview) {
        const latest = data.statements[0];
        setActivePreview(latest);
        setSelectedRowIds(new Set((latest.rows || []).filter(r => r.selectedForImport && r.validationStatus === 'valid').map(r => r.id)));
      }
    } catch (err) {
      setError(err.message || t('errors.generic'));
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, monthFilter, scenario, agentMode, language, activePreview, fallbackFinancialData, user, refreshData, t]);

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
  }, [
    user?.id,
    language,
    monthFilter,
    startDate,
    endDate,
    scenario,
    incomes?.length,
    expenses?.length,
    balanceDetails?.availableCash,
    balanceDetails?.totalReceived,
    balanceDetails?.totalPaid,
    preferences?.safetyBuffer,
    leanSavings?.currentDesignatedReserve,
    bankConnection?.status,
    bankConnection?.lastSyncedAt,
    recentBankTransactions?.length
  ]);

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
        language,
        fallbackFinancialData,
        userProfile: user
      });
      setPayload(prev => prev ? {
        ...prev,
        analysis: res.analysis || prev.analysis,
        insights: res.insights || prev.insights
      } : prev);
    } catch (err) {
      setError(err.message || t('errors.generic'));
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
      setUploadError(t('analyzer.selectValidRowError'));
      return;
    }

    setImportingStmt(true);
    setUploadError(null);
    setImportNotice(null);
    try {
      const res = await apiService.importAnalyzerStatement({
        statementId: activePreview.statementId,
        rows: rowsToImport,
        filters: { startDate, endDate, month: monthFilter, scenario },
        language
      });
      const dupNote = res.skippedDuplicates ? t('analyzer.dupSkippedNote', { count: res.skippedDuplicates }) : '';
      setImportNotice(t('analyzer.importedNotice', { count: res.importedCount, dupNote }));
      setActivePreview(res.statement);
      setSelectedRowIds(new Set());
      setPayload(prev => prev ? {
        ...prev,
        analysis: res.analysis || prev.analysis,
        insights: res.insights || prev.insights,
        statements: (prev.statements || []).map(s => s.statementId === res.statement?.statementId ? res.statement : s)
      } : prev);
      if (refreshData) {
        await refreshData({ syncBank: false });
      }
    } catch (err) {
      setUploadError(err.message || t('errors.generic'));
    } finally {
      setImportingStmt(false);
    }
  };

  const handleDeleteStatement = async (statementId) => {
    try {
      const res = await apiService.deleteAnalyzerStatement(statementId);
      setPayload(prev => prev ? {
        ...prev,
        analysis: res.analysis || prev.analysis,
        insights: res.insights || prev.insights,
        statements: res.statements || (prev.statements || []).filter(s => s.statementId !== statementId)
      } : prev);
      if (activePreview?.statementId === statementId) {
        setActivePreview(null);
        setSelectedRowIds(new Set());
      }
      if (refreshData) {
        await refreshData({ syncBank: true });
      }
      await loadOverview();
    } catch (err) {
      setUploadError(err.message || t('errors.generic'));
    }
  };

  const handleDownloadFinalPdf = useCallback(async (downloadMeta = null) => {
    setExportingPdf(true);
    setChatError(null);
    try {
      await apiService.downloadFinalFinancialPdf({
        startDate,
        endDate,
        month: monthFilter,
        scenario,
        language,
        fileName: downloadMeta?.fileName || '',
        fallbackFinancialData,
        userProfile: user
      });
    } catch (err) {
      setError(err.message || t('errors.generic'));
    } finally {
      setExportingPdf(false);
    }
  }, [startDate, endDate, monthFilter, scenario, language, fallbackFinancialData, user]);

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
        language,
        fallbackFinancialData,
        userProfile: user,
        fallbackChatHistory: payload?.chatHistory || []
      });
      setPayload(prev => prev ? {
        ...prev,
        chatHistory: res.chatHistory || prev.chatHistory
      } : prev);
    } catch (err) {
      setChatError(err.message || t('errors.generic'));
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
    t('analyzer.promptFoodMonth'),
    t('analyzer.promptSafeSpend'),
    t('analyzer.promptTopCategory'),
    t('analyzer.promptSavingsRate'),
    t('analyzer.promptBankSync'),
    t('analyzer.promptFinalPdf')
  ];

  const insightsSpeechText = React.useMemo(() => {
    const secs = insights?.sections || {};
    const allLines = [
      ...(secs.cashFlowRisks || []),
      ...(secs.spendingPatterns || []),
      ...(secs.savingsOpportunities || []),
      ...(secs.recommendations || [])
    ].slice(0, 6);
    return allLines.join(' ');
  }, [insights]);

  return (
    <div className="page-container ai-advisor-viewport-page">
      {/* Page Header */}
      <div className="page-header-row">
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
            <span className="badge badge-success">
              <Sparkles size={12} style={{ marginRight: 4 }} />
              {insights?.mode === 'ai-openrouter' ? t('analyzer.openRouterActive') : t('analyzer.deterministicActive')}
            </span>
            {payload?.dataSource?.primaryStorage && (
              <span className="badge badge-info" title={payload.dataSource.crossUserIsolation}>
                <ShieldCheck size={12} style={{ marginRight: 4 }} />
                {t('analyzer.sourceBadge', { storage: payload.dataSource.primaryStorage })}
              </span>
            )}
            {analysis?.connectedBank?.isConnected && (
              <span className="badge badge-success">
                <Landmark size={12} style={{ marginRight: 4 }} />
                {t('analyzer.bankSyncedBadge', {
                  account: analysis.connectedBank.accountNumberMasked,
                  balance: formatINR(analysis.connectedBank.reportedBalance)
                })}
              </span>
            )}
            {meta?.timezone && (
              <span className="badge badge-neutral">
                <Calendar size={12} style={{ marginRight: 4 }} />
                {meta.timezone} · {meta.currentDateStr}
              </span>
            )}
          </div>
          <h1 className="page-title">{t('analyzer.title')}</h1>
          <p className="page-subtitle">
            {t('analyzer.subtitle')}
          </p>
        </div>

        <div className="page-actions-group">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => handleDownloadFinalPdf()}
            disabled={exportingPdf || loading}
          >
            <Download size={14} />
            <span>{exportingPdf ? t('analyzer.exportingPdf') : t('analyzer.exportFinalPdf')}</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadOverview()}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>{loading ? t('analyzer.analyzing') : t('analyzer.refreshAnalysis')}</span>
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
            <span>{t('analyzer.uploadStatement')}</span>
          </button>
        </div>
      </div>

      {/* Filters & Section Navigation Bar */}
      <div className="card" style={{ marginBottom: 20, padding: '16px 20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
          {/* Section Switcher Tabs */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {[
              { id: 'overview', label: t('analyzer.tabOverview') },
              { id: 'spending', label: t('analyzer.tabSpending') },
              { id: 'insights', label: t('analyzer.tabInsights') },
              { id: 'statements', label: `${t('analyzer.tabStatements')}${statements.length ? ` (${statements.length})` : ''}` },
              { id: 'chat', label: t('analyzer.tabChat') }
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
              aria-label={t('analyzer.monthFilter')}
              className="form-input-control"
              style={{ width: 'auto', minWidth: 145, padding: '7px 12px', fontSize: 13 }}
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
            >
              <option value="all">{t('analyzer.allMonths')}</option>
              {(meta?.availableMonths || []).map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>

            <input
              type="date"
              aria-label={t('analyzer.startDate')}
              className="form-input-control"
              style={{ width: 'auto', padding: '7px 10px', fontSize: 12.5 }}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <span style={{ fontSize: 12, color: '#64748B' }}>{t('analyzer.toLabel')}</span>
            <input
              type="date"
              aria-label={t('analyzer.endDate')}
              className="form-input-control"
              style={{ width: 'auto', padding: '7px 10px', fontSize: 12.5 }}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />

            <select
              aria-label={t('settings.defaultScenario')}
              className="form-input-control"
              style={{ width: 'auto', padding: '7px 12px', fontSize: 13 }}
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
            >
              <option value="conservative">{t('analyzer.scenarioConservative')}</option>
              <option value="expected">{t('analyzer.scenarioExpected')}</option>
              <option value="optimistic">{t('analyzer.scenarioOptimistic')}</option>
            </select>

            {(monthFilter !== 'all' || startDate || endDate || scenario !== 'expected') && (
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '7px 12px', fontSize: 12.5 }}
                onClick={handleClearFilters}
              >
                <RotateCcw size={13} />
                <span>{t('analyzer.resetBtn')}</span>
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
              <span>{t('analyzer.reconnectBackend')}</span>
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
                <div style={{ fontWeight: 700, fontSize: 14 }}>{t('analyzer.unableLoadTitle')}</div>
                <div style={{ fontSize: 13 }}>{error}</div>
              </div>
            </div>
            <button type="button" className="btn-secondary" onClick={() => loadOverview()}>
              <RefreshCw size={14} />
              <span>{t('common.retry')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Initial Loading State */}
      {loading && !payload && (
        <div className="card" style={{ textAlign: 'center', padding: '48px 24px' }}>
          <Loader2 size={30} color="#059669" style={{ margin: '0 auto 12px', animation: 'spin 0.9s linear infinite' }} />
          <div style={{ fontSize: 16, fontWeight: 700, color: '#172033' }}>{t('analyzer.computingTitle')}</div>
          <div style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>
            {t('analyzer.computingDesc')}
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
                <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>{t('analyzer.actualIncome')}</span>
                <TrendingUp size={17} color="#059669" />
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#172033', marginBottom: 6 }}>
                {formatINR(overview.totalIncomeActual)}
              </div>
              <div style={{ fontSize: 12, color: '#64748B', lineHeight: 1.4 }}>
                {t('analyzer.pipelineBreakdown', {
                  confirmed: formatINR(overview.confirmedIncomeTotal),
                  uncertain: formatINR(overview.uncertainIncomeTotal)
                })}
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>{t('analyzer.actualExpenses')}</span>
                <TrendingDown size={17} color="#DC2626" />
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#172033', marginBottom: 6 }}>
                {formatINR(overview.totalExpensesActual)}
              </div>
              <div style={{ fontSize: 12, color: '#64748B', lineHeight: 1.4 }}>
                {t('analyzer.monthlyAvgUnpaid', {
                  avg: formatINR(overview.monthlyAverageExpenses),
                  unpaid: formatINR(overview.unpaidExpensesTotal)
                })}
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>{t('analyzer.netSavings')}</span>
                <ShieldCheck size={17} color={overview.netSavings >= 0 ? '#059669' : '#DC2626'} />
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: overview.netSavings >= 0 ? '#059669' : '#DC2626', marginBottom: 6 }}>
                {formatINR(overview.netSavings)}
              </div>
              <div style={{ fontSize: 12, color: '#64748B', lineHeight: 1.4 }}>
                {t('analyzer.savingsRate')}: <strong>{overview.savingsRate !== null ? `${overview.savingsRate}%` : t('analyzer.noIncomeNA')}</strong> · {t('analyzer.surplusPerMo', { amount: formatINR(overview.monthlySurplusOrDeficit) })}
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>{t('analyzer.highestCategorySafe')}</span>
                <PieChart size={17} color="#0284C7" />
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#172033', marginBottom: 6 }}>
                {overview.highestSpendingCategory ? localizeCategory(t, overview.highestSpendingCategory.category) : t('analyzer.noExpensesYet')}
              </div>
              <div style={{ fontSize: 12, color: '#64748B', lineHeight: 1.4 }}>
                {overview.highestSpendingCategory
                  ? `${formatINR(overview.highestSpendingCategory.amount)} (${overview.highestSpendingCategory.percentage}%)`
                  : t('analyzer.addOrImportPrompt')}{' '}
                · {t('analyzer.safeToSpendInline')} <strong>{formatINR(overview.safeToSpendToday)}</strong>
              </div>
            </div>
          </div>

          {/* Empty State Callout if no records in selected range */}
          {!meta?.hasRecords && (
            <div className="card" style={{ marginBottom: 20, textAlign: 'center', padding: '32px 20px' }}>
              <Info size={26} color="#0284C7" style={{ margin: '0 auto 10px' }} />
              <h3 style={{ fontSize: 17, fontWeight: 700, color: '#172033', margin: '0 0 6px' }}>
                {t('analyzer.noMatchTitle')}
              </h3>
              <p style={{ fontSize: 13.5, color: '#64748B', maxWidth: 560, margin: '0 auto 16px', lineHeight: 1.5 }}>
                {t('analyzer.noMatchDesc')}
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                {(monthFilter !== 'all' || startDate || endDate) && (
                  <button type="button" className="btn-secondary" onClick={handleClearFilters}>
                    {t('analyzer.clearDateFilters')}
                  </button>
                )}
                <button type="button" className="btn-primary" onClick={() => setActiveTab('statements')}>
                  <Upload size={14} />
                  <span>{t('analyzer.openStmtAnalyzer')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Bank Sync Warning Notice (if auto-sync reported an issue) */}
          {payload?.dataSource?.bankSyncWarning && (
            <div className="alert-banner warning" style={{ marginBottom: 16 }}>
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>{payload.dataSource.bankSyncWarning}</span>
            </div>
          )}

          {/* Connected Bank Live Intelligence Banner & Expandable Audit Feed */}
          {analysis?.connectedBank?.isConnected && (
            <div className="card" style={{ marginBottom: 20, padding: '14px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <div className="kpi-icon-container" style={{ background: 'var(--bg-soft-info)', color: 'var(--color-info-text)', width: 38, height: 38, flexShrink: 0 }}>
                    <Landmark size={18} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#172033' }}>
                      {analysis.connectedBank.bankName} ({analysis.connectedBank.accountNumberMasked}) — {formatINR(analysis.connectedBank.reportedBalance)}
                    </div>
                    <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                      {t('analyzer.bankFeedLine', {
                        txCount: analysis.connectedBank.syncedTransactionsCount,
                        incCount: analysis.connectedBank.importedIncomeCount,
                        expCount: analysis.connectedBank.importedExpenseCount,
                        recCount: analysis.connectedBank.reconciledBillsCount,
                        exclCount: analysis.connectedBank.excludedNonIncomeCount
                      })}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#0F766E', fontWeight: 600, marginTop: 3 }}>
                      {t('analyzer.bankReconciliationLine', {
                        bankBal: formatINR(analysis.connectedBank.reportedBalance || 0),
                        manualNet: `${Number(analysis.connectedBank.manualNetCash || 0) >= 0 ? '+' : '-'}${formatINR(Math.abs(Number(analysis.connectedBank.manualNetCash || 0)))}`,
                        totalCash: formatINR(overview?.availableCash || 0)
                      })}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setBankFeedOpen(prev => !prev)}
                  >
                    {bankFeedOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    <span>
                      {bankFeedOpen
                        ? t('analyzer.hideBankFeed')
                        : t('analyzer.viewBankFeed', {
                            count: analysis.connectedBank.recentTransactions?.length ?? analysis.connectedBank.syncedTransactionsCount ?? 0
                          })}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={bankSyncLoading || loading}
                    onClick={async () => {
                      await syncConnectedBank().catch(() => {});
                      await loadOverview();
                    }}
                  >
                    <RefreshCw size={13} className={bankSyncLoading ? 'spin-animation' : ''} />
                    <span>{bankSyncLoading ? t('analyzer.syncingBank') : t('analyzer.syncBankReanalyze')}</span>
                  </button>
                </div>
              </div>

              {bankFeedOpen && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border-subtle, #E2E8F0)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <h4 style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: '#172033' }}>
                      {t('analyzer.syncedBankLedgerTitle')}
                    </h4>
                    <span className="badge badge-info">
                      {analysis.connectedBank.recentTransactions?.length || 0} / {analysis.connectedBank.syncedTransactionsCount || 0}
                    </span>
                  </div>

                  {!analysis.connectedBank.recentTransactions?.length ? (
                    <div style={{ padding: '14px 12px', textAlign: 'center', fontSize: 12.5, color: '#64748B', background: '#F8FAFC', borderRadius: 10 }}>
                      {t('analyzer.syncedBankLedgerEmpty')}
                    </div>
                  ) : (
                    <div className="table-responsive">
                      <table className="custom-table">
                        <thead>
                          <tr>
                            <th>{t('common.date')}</th>
                            <th>{t('common.description')}</th>
                            <th>{t('analyzer.colDirection')}</th>
                            <th>{t('common.category')}</th>
                            <th>{t('analyzer.colSyncClass')}</th>
                            <th style={{ textAlign: 'right' }}>{t('common.amount')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analysis.connectedBank.recentTransactions.map((tx, idx) => {
                            const isCredit = String(tx.direction || '').toLowerCase() === 'credit';
                            const badge = getBankSyncBadge(tx, t);
                            return (
                              <tr key={tx.externalTxId || tx.id || idx}>
                                <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: '#64748B' }}>
                                  {String(tx.txDate || tx.date || '').slice(0, 10) || '-'}
                                </td>
                                <td style={{ fontWeight: 600, fontSize: 12.5, color: '#172033' }}>
                                  {tx.title || tx.merchantOrSender || 'Bank Entry'}
                                </td>
                                <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600, color: isCredit ? '#059669' : '#DC2626' }}>
                                    {isCredit ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                                    {isCredit ? t('bank.directionCredit') : t('bank.directionDebit')}
                                  </span>
                                </td>
                                <td style={{ fontSize: 12, color: '#64748B' }}>
                                  {tx.category ? localizeCategory(t, tx.category) : '-'}
                                </td>
                                <td>
                                  <span className={badge.cls}>{badge.label}</span>
                                </td>
                                <td className="num-val" style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: isCredit ? '#059669' : '#172033' }}>
                                  {isCredit ? '+' : '-'}{formatINR(tx.amount || 0)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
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
                      <span>{t('analyzer.healthDiagTitle')}</span>
                    </h2>
                    <p className="card-subtitle-p">
                      {t('analyzer.healthDiagSubtitle')}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className={`badge ${getStatusBadgeClass(health?.status)}`} style={{ fontSize: 13, padding: '6px 12px' }}>
                      {health?.overallScore !== null
                        ? t('analyzer.healthScoreBadge', {
                            score: health.overallScore,
                            status: t(`analyzer.healthStatuses.${health.status}`, {
                              defaultValue: String(health.status).replace('_', ' ')
                            })
                          })
                        : t('analyzer.insufficientData')}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                  {Object.entries(health?.indicators || {}).map(([key, ind]) => (
                    <div key={key} className="card-inset" style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#172033' }}>
                          {t(`analyzer.healthIndicators.${key}`, { defaultValue: ind.label })}
                        </span>
                        <span className={`badge ${getStatusBadgeClass(ind.status)}`} style={{ fontSize: 10.5 }}>
                          {t(`analyzer.healthStatuses.${ind.status}`, { defaultValue: String(ind.status || '').replace('_', ' ') })}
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
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                    <h3 className="card-title-h3" style={{ margin: 0 }}>{t('analyzer.actualVsPipelineTitle')}</h3>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <span className="badge badge-success" style={{ fontSize: 10.5 }}>{t('analyzer.verifiedActualBadge')}</span>
                      <span className="badge badge-warning" style={{ fontSize: 10.5 }}>{t('analyzer.estimatedBadge')}</span>
                    </div>
                  </div>
                  <p className="card-subtitle-p" style={{ marginBottom: 16 }}>
                    {t('analyzer.actualVsPipelineDesc')}
                  </p>

                  <div className="table-responsive">
                    <table className="custom-table">
                      <thead>
                        <tr>
                          <th>{t('analyzer.colMetric')}</th>
                          <th>{t('analyzer.colActual')}</th>
                          <th>{t('analyzer.colUpcoming')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td><strong>{t('analyzer.metricIncome')}</strong></td>
                          <td style={{ color: '#059669', fontWeight: 700 }}>{formatINR(overview.totalIncomeActual)}</td>
                          <td>
                            {t('analyzer.pipelineBreakdown', {
                              confirmed: formatINR(overview.confirmedIncomeTotal),
                              uncertain: formatINR(overview.uncertainIncomeTotal)
                            })}
                          </td>
                        </tr>
                        <tr>
                          <td><strong>{t('analyzer.metricExpenses')}</strong></td>
                          <td style={{ color: '#DC2626', fontWeight: 700 }}>{formatINR(overview.totalExpensesActual)}</td>
                          <td>
                            {formatINR(overview.unpaidExpensesTotal)} {t('statuses.unpaid').toLowerCase()} ({formatINR(overview.overdueExpensesTotal)} {t('statuses.overdue').toLowerCase()})
                          </td>
                        </tr>
                        <tr>
                          <td><strong>{t('analyzer.metricAverages')}</strong></td>
                          <td>{t('analyzer.dailyAvgLabel')} <strong>{formatINR(overview.dailyAverageExpenses)}</strong></td>
                          <td>{t('analyzer.expenseRatio')}: <strong>{overview.expenseToIncomeRatio !== null ? `${overview.expenseToIncomeRatio}%` : 'N/A'}</strong></td>
                        </tr>
                        <tr>
                          <td><strong>{t('analyzer.metricCashBuffer')}</strong></td>
                          <td>{t('analyzer.availableLabel')} <strong>{formatINR(overview.availableCash)}</strong></td>
                          <td>{t('analyzer.safetyBufferLabel')} <strong>{formatINR(overview.safetyBuffer)}</strong></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="card">
                  <h3 className="card-title-h3" style={{ marginBottom: 6 }}>{t('analyzer.topHighlightsTitle')}</h3>
                  <p className="card-subtitle-p" style={{ marginBottom: 14 }}>
                    {t('analyzer.topHighlightsDesc', {
                      mode: agentMode === 'multi' ? t('analyzer.modeMultiLabel') : t('analyzer.modeSingleLabel')
                    })}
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
                      {t('analyzer.fullInsightsBtn')}
                    </button>
                    <button type="button" className="btn-primary" style={{ flex: 1, fontSize: 12.5 }} onClick={() => setActiveTab('chat')}>
                      <MessageSquare size={13} />
                      <span>{t('analyzer.askAiBtn')}</span>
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
                      <h2 className="card-title-h3">{t('analyzer.categoryWiseTitle')}</h2>
                      <p className="card-subtitle-p">
                        {t('analyzer.basisLabel', {
                          basis: spending?.categoryBasis === 'actual_paid'
                            ? t('analyzer.basisActualPaid')
                            : spending?.categoryBasis === 'committed_unpaid'
                              ? t('analyzer.basisCommittedUnpaid')
                              : t('analyzer.basisNone')
                        })}
                      </p>
                    </div>
                    {spending?.refundsDetected?.length > 0 && (
                      <span className="badge badge-info">
                        {t('analyzer.refundsAdjusted', { amount: formatINR(overview.totalRefunds) })}
                      </span>
                    )}
                  </div>

                  {spending?.categoryBreakdown?.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {spending.categoryBreakdown.map(cat => (
                        <div key={cat.category} className="card-inset" style={{ padding: '12px 14px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
                            <div>
                              <span style={{ fontWeight: 700, fontSize: 13.5, color: '#172033' }}>
                                {localizeCategory(t, cat.category)}
                              </span>
                              <span style={{ fontSize: 11.5, color: '#64748B', marginLeft: 8 }}>
                                {t('analyzer.itemsCount', { count: cat.count })}
                              </span>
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
                              {t('analyzer.includesUnpaid', { amount: formatINR(cat.unpaidAmount) })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ padding: 24, textAlign: 'center', color: '#64748B', fontSize: 13.5 }}>
                      {t('analyzer.noCategoriesPeriod')}
                    </div>
                  )}
                </div>

                {/* Essential vs Discretionary + Budget Utilization + MoM Change */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="card">
                    <h3 className="card-title-h3" style={{ marginBottom: 8 }}>{t('analyzer.essentialVsDiscTitle')}</h3>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 8 }}>
                      <span>{t('analyzer.essentialLabel')} <strong>{formatINR(spending?.essentialVsDiscretionary?.essentialAmount)}</strong> ({spending?.essentialVsDiscretionary?.essentialPct}%)</span>
                      <span>{t('analyzer.discretionaryLabel')} <strong>{formatINR(spending?.essentialVsDiscretionary?.discretionaryAmount)}</strong> ({spending?.essentialVsDiscretionary?.discretionaryPct}%)</span>
                    </div>
                    <div style={{ height: 10, background: '#DCE4EB', borderRadius: 99, overflow: 'hidden', display: 'flex' }}>
                      <div style={{ width: `${spending?.essentialVsDiscretionary?.essentialPct || 0}%`, background: '#059669' }} />
                      <div style={{ width: `${spending?.essentialVsDiscretionary?.discretionaryPct || 0}%`, background: '#F59E0B' }} />
                    </div>
                  </div>

                  <div className="card">
                    <h3 className="card-title-h3" style={{ marginBottom: 6 }}>{t('analyzer.budgetUtilTitle')}</h3>
                    {spending?.budgetUtilization?.hasConfiguredBudget ? (
                      <>
                        <div style={{ fontSize: 13, color: '#64748B', marginBottom: 8 }}>
                          {t('analyzer.benchmarkLabel')} <strong>{formatINR(spending.budgetUtilization.monthlyTarget)}</strong> ({spending.budgetUtilization.targetSource})
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>
                          <span>{t('analyzer.actualMonthlyAvg', { amount: formatINR(spending.budgetUtilization.actualMonthlySpend) })}</span>
                          <span style={{ color: spending.budgetUtilization.utilizationPct > 100 ? '#DC2626' : '#059669' }}>
                            {t('analyzer.utilizedPct', { pct: spending.budgetUtilization.utilizationPct })}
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
                        {t('analyzer.noBudgetConfigured')}
                      </div>
                    )}
                  </div>

                  <div className="card">
                    <h3 className="card-title-h3" style={{ marginBottom: 6 }}>{t('analyzer.momShiftTitle')}</h3>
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
                            {t('analyzer.largestIncrease')} {localizeCategory(t, spending.spendingChanges.topIncreasedCategory.category)} (+{formatINR(spending.spendingChanges.topIncreasedCategory.delta)})
                          </div>
                        )}
                        {spending.spendingChanges.topDecreasedCategory && (
                          <div style={{ marginTop: 4, color: '#059669' }}>
                            {t('analyzer.largestDecrease')} {localizeCategory(t, spending.spendingChanges.topDecreasedCategory.category)} ({formatINR(spending.spendingChanges.topDecreasedCategory.delta)})
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ fontSize: 13, color: '#64748B' }}>
                        {t('analyzer.momNeedTwoMonths')}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Monthly Income vs Expense Trend Table */}
              <div className="card">
                <h3 className="card-title-h3" style={{ marginBottom: 12 }}>{t('analyzer.monthlyTrendsTitle')}</h3>
                {spending?.monthlyTrends?.length > 0 ? (
                  <div className="table-responsive">
                    <table className="custom-table">
                      <thead>
                        <tr>
                          <th>{t('analyzer.colMonth')}</th>
                          <th>{t('analyzer.actualIncome')}</th>
                          <th>{t('analyzer.actualExpenses')}</th>
                          <th>{t('analyzer.colUnpaidPending')}</th>
                          <th>{t('analyzer.netSavings')}</th>
                          <th>{t('analyzer.colExpenseMoM')}</th>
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
                                : t('analyzer.baseline')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div style={{ fontSize: 13, color: '#64748B' }}>{t('analyzer.noMonthlyTrends')}</div>
                )}
              </div>

              {/* Recurring Commitments & Unusual Expenses */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
                <div className="card">
                  <h3 className="card-title-h3" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <Repeat size={16} color="#0284C7" />
                    <span>{t('analyzer.recurringPaymentsTitle', { count: spending?.recurringExpenses?.length || 0 })}</span>
                  </h3>
                  {spending?.recurringExpenses?.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {spending.recurringExpenses.map((r, i) => (
                        <div key={i} className="card-inset" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 13, color: '#172033' }}>{r.title}</div>
                            <div style={{ fontSize: 11.5, color: '#64748B' }}>
                              {localizeCategory(t, r.category)} · {localizeRecurring(t, r.frequency)}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>{formatINR(r.amount)}</div>
                            <div style={{ fontSize: 11, color: '#64748B' }}>~{formatINR(r.annualizedAmount)}/yr</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: '#64748B' }}>{t('analyzer.noRecurringDetected')}</div>
                  )}
                </div>

                <div className="card">
                  <h3 className="card-title-h3" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <Zap size={16} color="#D97706" />
                    <span>{t('analyzer.unusualExpensesTitle', { count: spending?.unusualExpenses?.length || 0 })}</span>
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
                    <div style={{ fontSize: 13, color: '#64748B' }}>{t('analyzer.noUnusualDetected')}</div>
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
                    <span>{t('analyzer.insightsTitle')} ({insights?.agentsUsed?.join(' → ')})</span>
                  </h2>
                  <p className="card-subtitle-p">
                    {t('analyzer.insightsStrategyLine', {
                      strategy: insights?.strategy,
                      retrieval: insights?.retrievalMode || payload?.aiStatus?.retrievalMode || 'tfidf-deterministic'
                    })}
                  </p>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <TtsReadButton
                    text={insightsSpeechText}
                    language={language}
                    label={t('analyzer.listenInsights')}
                    stopLabel={t('analyzer.stopListening')}
                    compact
                  />
                  <button
                    type="button"
                    className={agentMode === 'single' ? 'btn-primary' : 'btn-secondary'}
                    style={{ fontSize: 12.5, padding: '7px 12px' }}
                    onClick={() => handleRegenerateInsights('single')}
                    disabled={regeneratingInsights}
                  >
                    {t('analyzer.singleAgentShort')}
                  </button>
                  <button
                    type="button"
                    className={agentMode === 'multi' ? 'btn-primary' : 'btn-secondary'}
                    style={{ fontSize: 12.5, padding: '7px 12px' }}
                    onClick={() => handleRegenerateInsights('multi')}
                    disabled={regeneratingInsights}
                  >
                    {t('analyzer.multiAgentShort')}
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
                {[
                  { key: 'spendingPatterns', title: t('analyzer.spendingPatterns'), color: '#0284C7' },
                  { key: 'savingsOpportunities', title: t('analyzer.savingsOpportunities'), color: '#059669' },
                  { key: 'overspendingWarnings', title: t('analyzer.overspendingWarnings'), color: '#D97706' },
                  { key: 'cashFlowRisks', title: t('analyzer.cashFlowRisks'), color: '#DC2626' },
                  { key: 'recurringObservations', title: t('analyzer.recurringObservations'), color: '#7C3AED' },
                  { key: 'recommendations', title: t('analyzer.recommendations'), color: '#059669' }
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
                      <span>{t('analyzer.statementsTitle')}</span>
                    </h2>
                    <p className="card-subtitle-p">
                      {t('analyzer.stmtDesc')}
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
                      <span>{uploadingStmt ? t('analyzer.parsingStatement') : t('analyzer.chooseCsvPdf')}</span>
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
                          {s.fileName} ({t('analyzer.rowsSuffix', { count: s.summary?.totalRows || 0 })})
                        </button>
                        <button
                          type="button"
                          aria-label={`${t('analyzer.deleteStatement')} ${s.fileName}`}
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
                        <span className="badge badge-info">{t('analyzer.parsedRows', { count: activePreview.summary?.totalRows || 0 })}</span>
                        <span className="badge badge-success">{t('analyzer.validNew', { count: activePreview.summary?.validCount || 0 })}</span>
                        <span className="badge badge-warning">{t('analyzer.duplicatesCount', { count: activePreview.summary?.duplicateCount || 0 })}</span>
                        <span className="badge badge-danger">{t('analyzer.invalidCount', { count: activePreview.summary?.invalidCount || 0 })}</span>
                        <span className="badge badge-neutral">{t('analyzer.totalCredits')}: {formatINR(activePreview.summary?.totalCredits || 0)}</span>
                        <span className="badge badge-neutral">{t('analyzer.totalDebits')}: {formatINR(activePreview.summary?.totalDebits || 0)}</span>
                      </div>

                      <button
                        type="button"
                        className="btn-primary"
                        disabled={importingStmt || selectedRowIds.size === 0}
                        onClick={handleImportSelected}
                      >
                        {importingStmt ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                        <span>{importingStmt ? t('analyzer.importing') : t('analyzer.importSelectedBtn', { count: selectedRowIds.size })}</span>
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
                            <th>{t('analyzer.colImport')}</th>
                            <th>{t('common.date')}</th>
                            <th>{t('common.description')}</th>
                            <th>{t('analyzer.colType')}</th>
                            <th>{t('common.category')}</th>
                            <th>{t('common.amount')}</th>
                            <th>{t('analyzer.colValidation')}</th>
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
                              <td>{row.date || t('common.empty')}</td>
                              <td><strong>{row.title}</strong></td>
                              <td>
                                <span className={`badge ${row.type === 'income' ? 'badge-success' : 'badge-neutral'}`}>
                                  {row.type}
                                </span>
                              </td>
                              <td>{localizeCategory(t, row.category)}</td>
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
                    {t('analyzer.uploadPromptEmpty')}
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
                    <span>{t('analyzer.chatTitle')}</span>
                  </h2>
                  <p className="card-subtitle-p">
                    {t('analyzer.chatDesc')}
                  </p>
                </div>
                {chatHistory.length > 0 && (
                  <button type="button" className="btn-secondary" style={{ fontSize: 12.5, padding: '7px 12px' }} onClick={handleClearChat}>
                    <Trash2 size={13} />
                    <span>{t('analyzer.clearChat')}</span>
                  </button>
                )}
              </div>

              {/* Quick Question Chips */}
              <div style={{ marginBottom: 8, fontSize: 11.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {t('analyzer.quickPromptsTitle')}
              </div>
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
                    {t('analyzer.chatEmptyPrompt')}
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
                        lineHeight: 1.55
                      }}
                    >
                      <div style={{ whiteSpace: 'pre-wrap' }}>{msg.message}</div>
                      {msg.role === 'assistant' && (
                        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="badge badge-success" style={{ fontSize: 10 }}>
                              {t('analyzer.verifiedActualBadge')}
                            </span>
                            {msg.citations?.length > 0 && (
                              <span style={{ fontSize: 11, color: '#64748B' }}>
                                {t('analyzer.citationsLabel')}: {[...new Set(msg.citations.map(c => c.source))].join(', ')}
                              </span>
                            )}
                          </div>
                          <TtsReadButton
                            compact
                            text={msg.message}
                            language={msg.language || language}
                            label={t('tts.playResponse')}
                            stopLabel={t('tts.stopResponse')}
                          />
                        </div>
                      )}
                      {msg.role === 'assistant' && msg.reportDownload?.available && (
                        <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ fontSize: 12.5, padding: '7px 14px' }}
                            disabled={exportingPdf}
                            onClick={() => handleDownloadFinalPdf(msg.reportDownload)}
                          >
                            <Download size={14} />
                            <span>{exportingPdf ? t('analyzer.exportingPdf') : t('analyzer.downloadPdfReportBtn')}</span>
                          </button>
                          <span style={{ fontSize: 11, color: '#64748B' }}>
                            {msg.reportDownload.fileName}
                          </span>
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
                  placeholder={t('analyzer.chatPlaceholder')}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  disabled={chatLoading}
                  style={{ flex: 1 }}
                />
                <button type="submit" className="btn-primary" disabled={chatLoading || !chatInput.trim()}>
                  {chatLoading ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                  <span>{chatLoading ? t('analyzer.thinking') : t('analyzer.askBtn')}</span>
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
