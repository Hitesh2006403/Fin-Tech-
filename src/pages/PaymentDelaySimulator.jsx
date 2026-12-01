import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext.jsx';
import { formatINR, simulatePaymentDelay, toISODate, addDays } from '../services/financialEngine.js';
import { CashFlowChart, BufferImpactChart } from '../components/charts/CashFlowChart.jsx';
import {
  RotateCcw,
  Save,
  CheckCircle2,
  Zap
} from 'lucide-react';

export function PaymentDelaySimulator({ embedded = false }) {
  const { t } = useTranslation();
  const { balanceDetails, incomes, expenses, preferences, currentDateStr } = useApp();

  // Find candidate confirmed / expected incomes to simulate
  const upcomingIncomes = incomes.filter(i => i.status !== 'received');
  const defaultIncomeId = upcomingIncomes[0]?.id || '';
  const profileBuffer = Number(preferences?.safetyBuffer ?? 25000);

  // Simulator Controls State
  const [selectedIncomeId, setSelectedIncomeId] = useState(defaultIncomeId);
  const [delayDays, setDelayDays] = useState(10);
  const [unexpectedExpense, setUnexpectedExpense] = useState(0);
  const [simSafetyBuffer, setSimSafetyBuffer] = useState(profileBuffer);
  const [bufferOverridden, setBufferOverridden] = useState(false);
  const [incomeReductionPct, setIncomeReductionPct] = useState(0);
  const [savedScenarios, setSavedScenarios] = useState([]);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');

  useEffect(() => {
    if (upcomingIncomes.length === 0) {
      if (selectedIncomeId) setSelectedIncomeId('');
      return;
    }
    if (!upcomingIncomes.some(i => i.id === selectedIncomeId)) {
      setSelectedIncomeId(upcomingIncomes[0].id);
    }
  }, [upcomingIncomes, selectedIncomeId]);

  useEffect(() => {
    if (!bufferOverridden) {
      setSimSafetyBuffer(profileBuffer);
    }
  }, [profileBuffer, bufferOverridden]);

  const effectiveBuffer = Math.max(0, Number(simSafetyBuffer || 0));

  // Selected income object
  const targetIncome = incomes.find(i => i.id === selectedIncomeId) || upcomingIncomes[0];

  // Run live simulation from shared mathematical engine
  const simResult = simulatePaymentDelay({
    availableCash: balanceDetails.availableCash,
    incomes,
    expenses,
    safetyBuffer: effectiveBuffer,
    delayConfig: {
      incomeId: selectedIncomeId,
      delayDays: Number(delayDays),
      unexpectedExpense: Number(unexpectedExpense),
      incomeReductionPct: Number(incomeReductionPct)
    },
    scenario: 'expected',
    startDateStr: currentDateStr
  });

  const { baseline, simulated, contributingBills, recommendations } = simResult;

  // Reset simulation to 0 delay & profile buffer
  const handleReset = () => {
    setDelayDays(0);
    setUnexpectedExpense(0);
    setIncomeReductionPct(0);
    setBufferOverridden(false);
    setSimSafetyBuffer(profileBuffer);
  };

  // Save scenario (isolated in local simulator state without touching real DB)
  const handleSaveScenario = () => {
    const newScenario = {
      id: `scen_${Date.now()}`,
      title: `${targetIncome?.title || 'Payment'} Delayed by ${delayDays} Days`,
      delayDays,
      unexpectedExpense,
      incomeReductionPct,
      maxShortfall: simulated.maxShortfall,
      minBalance: simulated.minimumBalance,
      savedAt: new Date().toLocaleTimeString()
    };
    setSavedScenarios([newScenario, ...savedScenarios]);
    setSaveSuccessMsg('Scenario preserved in sandbox!');
    setTimeout(() => setSaveSuccessMsg(''), 2500);
  };

  const originalDate = targetIncome?.expectedDate || currentDateStr || toISODate(new Date());
  const simulatedDate = addDays(originalDate, delayDays);

  return (
    <div className={embedded ? 'workspace-tab-content' : 'page-container'}>
      
      {/* Header */}
      {embedded ? (
        <div className="workspace-subbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <p className="workspace-subbar-desc">
              {t('simulator.subtitle')}
            </p>
          </div>
          <div className="page-actions-group">
            <button
              type="button"
              className="btn-secondary"
              onClick={handleReset}
            >
              <RotateCcw size={15} />
              <span>{t('common.reset')}</span>
            </button>

            <button
              type="button"
              className="btn-primary"
              onClick={handleSaveScenario}
            >
              <Save size={15} />
              <span>{t('common.save')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="page-header-row">
          <div>
            <h1 className="page-title">{t('simulator.title')}</h1>
            <p className="page-subtitle">
              {t('simulator.subtitle')}
            </p>
          </div>

          <div className="page-actions-group">
            <button
              type="button"
              className="btn-secondary"
              onClick={handleReset}
            >
              <RotateCcw size={15} />
              <span>{t('common.reset')}</span>
            </button>

            <button
              type="button"
              className="btn-primary"
              onClick={handleSaveScenario}
            >
              <Save size={15} />
              <span>{t('common.save')}</span>
            </button>
          </div>
        </div>
      )}

      {saveSuccessMsg && (
        <div style={{ background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.30)', color: '#047857', padding: '12px 18px', borderRadius: 12, marginBottom: 20, fontSize: 13, display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={16} />
          <span style={{ fontWeight: 600 }}>{t('settings.settingsSaved')}</span>
        </div>
      )}

      {/* Main Two-Panel Workspace Grid */}
      <div className="simulator-workspace-grid">
        
        {/* Left Panel: Simulator Controls */}
        <div className="sim-control-panel card">
          <h3 className="card-title-h3" style={{ marginBottom: 18 }}>{t('simulator.runSimulation')}</h3>

          {/* 1. Target Income Selector */}
          <div className="form-group-item">
            <label className="form-label-title">{t('simulator.selectIncomeSource')}</label>
            <select
              className="form-input-control"
              value={selectedIncomeId}
              onChange={(e) => setSelectedIncomeId(e.target.value)}
            >
              {upcomingIncomes.length === 0 && (
                <option value="">{t('simulator.noIncomeToSimulate')}</option>
              )}
              {upcomingIncomes.map(inc => (
                <option key={inc.id} value={inc.id}>
                  {inc.title} (+{formatINR(inc.amount)}) — {inc.expectedDate}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Delay Slider (0 to 30 days) */}
          <div className="sim-slider-container">
            <div className="sim-slider-header" style={{ marginBottom: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                {t('simulator.selectDelayDays')}:
              </span>
              <strong style={{ fontSize: 17, color: 'var(--accent-primary)', fontVariantNumeric: 'tabular-nums' }}>
                {t('simulator.daysOption', { days: delayDays })}
              </strong>
            </div>

            <input
              type="range"
              min="0"
              max="30"
              step="1"
              className="interactive-slider-control"
              value={delayDays}
              onChange={(e) => setDelayDays(e.target.value)}
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginTop: 8 }}>
              <span>0{t('common.daysShort')}</span>
              <span>10{t('common.daysShort')}</span>
              <span>20{t('common.daysShort')}</span>
              <span>30{t('common.daysShort')}</span>
            </div>

            <div style={{
              marginTop: 14,
              padding: '10px 14px',
              background: '#E9EEF3',
              borderRadius: 10,
              border: '1px solid #DCE4EB',
              fontSize: 12,
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8
            }}>
              <div>{t('income.expectedDate')}: <strong style={{ color: 'var(--text-primary)' }}>{originalDate}</strong></div>
              <div>{t('common.estimated')}: <strong style={{ color: delayDays > 0 ? '#B91C1C' : '#047857' }}>{simulatedDate}</strong></div>
            </div>
          </div>

          {/* 3. Unexpected Expense Input */}
          <div className="form-group-item" style={{ marginTop: 16 }}>
            <label className="form-label-title">{t('simulator.unexpectedExpenseLabel')}</label>
            <input
              type="number"
              min="0"
              step="1000"
              className="form-input-control"
              placeholder="5000"
              data-testid="sim-unexpected-expense-input"
              value={unexpectedExpense || ''}
              onChange={(e) => setUnexpectedExpense(e.target.value)}
            />
          </div>

          {/* 4. Safety Buffer Amount Based Simulation Control */}
          <div className="form-group-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
              <label className="form-label-title" style={{ margin: 0 }}>{t('simulator.bufferTargetLabel')}</label>
              {bufferOverridden && (
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', padding: 0 }}
                  onClick={() => { setBufferOverridden(false); setSimSafetyBuffer(profileBuffer); }}
                >
                  {t('simulator.resetBufferBtn')}
                </button>
              )}
            </div>
            <input
              type="number"
              min="0"
              step="5000"
              className="form-input-control"
              data-testid="sim-buffer-amount-input"
              value={simSafetyBuffer}
              onChange={(e) => {
                setBufferOverridden(true);
                setSimSafetyBuffer(e.target.value);
              }}
            />
          </div>

          {/* 5. Client Payment Deduction / Withholding */}
          <div className="form-group-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <label className="form-label-title" style={{ margin: 0 }}>{t('common.amount')} (%)</label>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-primary)' }}>{incomeReductionPct}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="30"
              step="5"
              className="interactive-slider-control"
              value={incomeReductionPct}
              onChange={(e) => setIncomeReductionPct(e.target.value)}
            />
          </div>

          {/* Saved Scenarios List */}
          {savedScenarios.length > 0 && (
            <div style={{ marginTop: 24, paddingTop: 18, borderTop: '1px solid #DCE4EB' }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 12 }}>
                {t('simulator.comparisonTitle')} ({savedScenarios.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {savedScenarios.map(sc => (
                  <div key={sc.id} style={{ padding: '10px 14px', background: '#F1F5F9', borderRadius: 10, border: '1px solid #DCE4EB', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{sc.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{sc.savedAt}</div>
                    </div>
                    <strong style={{ color: sc.maxShortfall > 0 ? '#B91C1C' : '#047857', fontVariantNumeric: 'tabular-nums' }}>
                      {sc.maxShortfall > 0 ? `-${formatINR(sc.maxShortfall)}` : t('simulator.impactLow')}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

        {/* Right Panel: Simulation Impact Analysis & Recommendations */}
        <div className="sim-results-panel">
          
          {/* Dynamic KPI Cards Strip */}
          <div className="sim-impact-kpi-grid">
            <div className={`sim-impact-card ${simulated.maxShortfall > 0 ? 'danger' : ''}`}>
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: simulated.maxShortfall > 0 ? '#B91C1C' : 'var(--text-muted)', marginBottom: 6 }}>
                {t('simulator.delayedShortfall')}
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: simulated.maxShortfall > 0 ? '#B91C1C' : '#047857', fontVariantNumeric: 'tabular-nums' }}>
                {simulated.maxShortfall > 0 ? `-${formatINR(simulated.maxShortfall)}` : '₹0'}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                {simulated.firstNegativeDate || t('simulator.impactLow')}
              </div>
            </div>

            <div className={`sim-impact-card ${simulated.daysBelowBuffer > 0 ? 'warning' : ''}`}>
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: simulated.daysBelowBuffer > 0 ? '#B45309' : 'var(--text-muted)', marginBottom: 6 }}>
                {t('forecast.chartBuffer')}
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: simulated.daysBelowBuffer > 0 ? '#B45309' : 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                {simulated.daysBelowBuffer} {t('common.daysShort')}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                {formatINR(effectiveBuffer)}
              </div>
            </div>

            <div className="sim-impact-card">
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)', marginBottom: 6 }}>
                {t('simulator.delayedMinCash')}
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: simulated.minimumBalance < 0 ? '#B91C1C' : 'var(--accent-primary)', fontVariantNumeric: 'tabular-nums' }}>
                {formatINR(simulated.minimumBalance)}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                {t('simulator.baselineMinCash')}: {formatINR(baseline.minimumBalance)}
              </div>
            </div>
          </div>

          {/* Visual Comparison: Baseline Curve vs Simulated Delay Curve */}
          <div className="card">
            <div className="card-header-flex">
              <div>
                <h3 className="card-title-h3">{t('simulator.comparisonTitle')}</h3>
                <p className="card-subtitle-p">
                  {targetIncome?.title || t('nav.income')} (+{delayDays}{t('common.daysShort')})
                </p>
              </div>
              <span className={`badge ${simulated.maxShortfall > 0 ? 'badge-danger' : simulated.daysBelowBuffer > 0 ? 'badge-warning' : 'badge-success'}`}>
                {simulated.maxShortfall > 0 ? t('simulator.impactSevere') : simulated.daysBelowBuffer > 0 ? t('simulator.impactModerate') : t('simulator.impactLow')}
              </span>
            </div>

            <CashFlowChart
              forecastData={simulated.forecast}
              baselineForecastData={baseline.forecast}
              safetyBuffer={effectiveBuffer}
              startingBalance={balanceDetails.availableCash}
              height={265}
              showControls={false}
              showComparisonLines={false}
            />
          </div>

          {/* Dedicated Unexpected Payment & Delay Buffer Impact Graph */}
          <BufferImpactChart
            simResult={simResult}
            unexpectedExpense={Number(unexpectedExpense || 0)}
          />

          {/* Actionable Recommendations & Bill Mitigation */}
          <div className="card">
            <h3 className="card-title-h3" style={{ marginBottom: 14 }}>
              {t('analyzer.recommendations')}
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
              {recommendations.map(rec => (
                <div
                  key={rec.id}
                  style={{
                    padding: '14px 16px',
                    borderRadius: 10,
                    background: rec.type === 'critical' ? 'rgba(239, 68, 68, 0.12)' : rec.type === 'warning' ? 'rgba(245, 158, 11, 0.12)' : 'rgba(56, 189, 248, 0.1)',
                    border: `1px solid ${rec.type === 'critical' ? 'rgba(239, 68, 68, 0.3)' : rec.type === 'warning' ? 'rgba(245, 158, 11, 0.3)' : 'rgba(56, 189, 248, 0.25)'}`,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12
                  }}
                >
                  <Zap size={18} color={rec.type === 'critical' ? '#EF4444' : rec.type === 'warning' ? '#F59E0B' : 'var(--accent-primary)'} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>{rec.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.5 }}>{rec.detail}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Contributing Bills in the Shortage Window */}
            {contributingBills.length > 0 && (
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 10 }}>
                  {t('nav.bills')} ({contributingBills.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {contributingBills.map(bill => (
                    <div
                      key={bill.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 14px',
                        background: '#F1F5F9',
                        borderRadius: 10,
                        border: '1px solid #DCE4EB',
                        fontSize: 12.5,
                        flexWrap: 'wrap',
                        gap: 8
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{bill.title}</div>
                        <div style={{ color: 'var(--text-muted)', fontSize: 11, marginTop: 2 }}>{bill.dueDate}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                        <span className={`badge ${bill.isEssential ? 'badge-danger' : 'badge-neutral'}`} style={{ fontSize: 10.5 }}>
                          {bill.isEssential ? t('common.essential') : t('common.discretionary')}
                        </span>
                        <strong style={{ fontFeatureSettings: 'tnum', color: 'var(--text-primary)' }}>{formatINR(bill.amount)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

        </div>

      </div>

    </div>
  );
}
