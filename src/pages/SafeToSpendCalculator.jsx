import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { formatINR, calculateSafeToSpend, toISODate } from '../services/financialEngine.js';
import {
  ShieldCheck,
  AlertTriangle,
  Info,
  Calendar,
  Layers,
  Sparkles,
  ArrowRight,
  TrendingUp,
  Receipt
} from 'lucide-react';

export function SafeToSpendCalculator({ embedded = false }) {
  const { balanceDetails, incomes, expenses, preferences, setPreferences, setActiveRoute, currentDateStr } = useApp();

  const [bufferInput, setBufferInput] = useState(preferences.safetyBuffer ?? 0);
  const [horizonDays, setHorizonDays] = useState(preferences.defaultHorizonDays ?? 30);
  const [scenario, setScenario] = useState('conservative'); // 'conservative' | 'expected'
  const [includeDiscretionary, setIncludeDiscretionary] = useState(true);

  useEffect(() => {
    if (preferences?.safetyBuffer !== undefined) {
      setBufferInput(Number(preferences.safetyBuffer));
    }
    if (preferences?.defaultHorizonDays !== undefined) {
      setHorizonDays(Number(preferences.defaultHorizonDays));
    }
  }, [preferences?.safetyBuffer, preferences?.defaultHorizonDays]);

  // Live calculation from shared authoritative engine based on user slider adjustments
  const calculation = calculateSafeToSpend({
    availableCash: balanceDetails.availableCash,
    incomes,
    expenses,
    safetyBuffer: bufferInput,
    horizonDays,
    currentDateStr,
    scenario,
    includeDiscretionary
  });

  return (
    <div className={embedded ? 'workspace-tab-content' : 'page-container'}>
      
      {/* Header */}
      {embedded ? (
        <div className="workspace-subbar">
          <p className="workspace-subbar-desc">
            Know what you can safely spend today without compromising upcoming obligations or emergency reserves.
          </p>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setActiveRoute('/forecast?tab=delay-simulator')}
          >
            <span>Test in Delay Simulator</span>
            <ArrowRight size={14} />
          </button>
        </div>
      ) : (
        <div className="page-header-row">
          <div>
            <h1 className="page-title">Safe-to-Spend Calculator</h1>
            <p className="page-subtitle">
              The heart of irregular income peace of mind. Know exactly what you can spend today without compromising upcoming rent, loan EMIs, or emergency reserves.
            </p>
          </div>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => setActiveRoute('/forecast?tab=delay-simulator')}
          >
            <span>Test in Delay Simulator</span>
            <ArrowRight size={14} />
          </button>
        </div>
      )}

      {/* Main Result: Distinctive Hero Banner */}
      <div className="safe-to-spend-hero-banner">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(255, 255, 255, 0.12)', padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
          <ShieldCheck size={14} />
          <span>REAL-TIME DISCRETIONARY SPENDING LIMIT</span>
        </div>

        <div className="safe-spend-big-amount">
          {formatINR(calculation.safeToSpendToday)}
        </div>

        <p className="safe-spend-explainer">
          {calculation.safeToSpendToday > 0 ? (
            <>
              You can safely spend up to <strong>{formatINR(calculation.safeToSpendToday)}</strong> today. We have fully reserved <strong>{formatINR(calculation.safetyBuffer)}</strong> for your minimum safety buffer and quarantined <strong>{formatINR(calculation.totalObligationsProtected)}</strong> to guarantee your essential bills before your next reliable payout on <strong>{calculation.nextIncomeDate || 'schedule'}</strong>.
            </>
          ) : (
            <>
              <span style={{ color: '#B91C1C', fontWeight: 700 }}>Caution: </span>
              Your planned commitments and required safety buffer exceed your currently recorded cash balance by <strong>{formatINR(calculation.projectedShortfall)}</strong>. Hold discretionary purchases until your next confirmed invoice arrives.
            </>
          )}
        </p>

        {calculation.projectedShortfall > 0 && (
          <div style={{ marginTop: 16, display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.3)', padding: '8px 14px', borderRadius: 10, fontSize: 13, color: '#B91C1C', fontWeight: 600 }}>
            <AlertTriangle size={16} />
            <span>Projected Liquidity Shortfall: {formatINR(calculation.projectedShortfall)}</span>
          </div>
        )}
      </div>

      {/* Two Column Section: Interactive Controls vs Transparent Breakdown */}
      <div className="split-2col-grid">
        
        {/* Controls Column */}
        <div className="card">
          <h3 className="card-title-h3" style={{ marginBottom: 18 }}>Adjust Planning Assumptions</h3>

          {/* Safety Buffer Slider */}
          <div style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <label className="form-label-title" style={{ margin: 0 }}>
                Safety Buffer Target
              </label>
              <strong style={{ color: 'var(--accent-primary)', fontVariantNumeric: 'tabular-nums', fontSize: 16 }}>
                {formatINR(bufferInput)}
              </strong>
            </div>
            <input
              type="range"
              min="5000"
              max="100000"
              step="2500"
              className="interactive-slider-control"
              value={bufferInput}
              onChange={(e) => setBufferInput(Number(e.target.value))}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
              <span>₹5,000 (Lean)</span>
              <span>₹50,000</span>
              <span>₹1,00,000 (Conservative)</span>
            </div>
          </div>

          {/* Planning Horizon */}
          <div style={{ marginBottom: 24 }}>
            <label className="form-label-title">Planning Horizon</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {[7, 14, 30, 45].map(days => (
                <button
                  key={days}
                  type="button"
                  style={{
                    border: '1px solid #DCE4EB',
                    background: horizonDays === days ? '#059669' : '#E9EEF3',
                    color: horizonDays === days ? '#FFFFFF' : '#64748B',
                    fontWeight: 600,
                    fontSize: 12.5,
                    padding: '9px 0',
                    borderRadius: 10,
                    cursor: 'pointer',
                    transition: 'all 0.18s ease',
                    boxShadow: horizonDays === days
                      ? '3px 3px 8px rgba(5, 150, 105, 0.28)'
                      : '3px 3px 7px rgba(163, 177, 198, 0.28), -3px -3px 7px rgba(255, 255, 255, 0.85)'
                  }}
                  onClick={() => setHorizonDays(days)}
                >
                  {days} Days
                </button>
              ))}
            </div>
          </div>

          {/* Forecast Scenario */}
          <div style={{ marginBottom: 24 }}>
            <label className="form-label-title">Scenario Rigor</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button
                type="button"
                style={{
                  border: scenario === 'conservative' ? '1.5px solid #059669' : '1px solid #DCE4EB',
                  background: scenario === 'conservative' ? '#F1F5F9' : '#E9EEF3',
                  color: scenario === 'conservative' ? '#059669' : '#64748B',
                  fontWeight: 600,
                  fontSize: 12.5,
                  padding: '12px 14px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.18s ease',
                  boxShadow: scenario === 'conservative'
                    ? 'inset 3px 3px 6px rgba(163, 177, 198, 0.25), inset -3px -3px 6px rgba(255, 255, 255, 0.85)'
                    : '4px 4px 10px rgba(163, 177, 198, 0.28), -4px -4px 10px rgba(255, 255, 255, 0.85)'
                }}
                onClick={() => setScenario('conservative')}
              >
                <div style={{ fontWeight: 700, color: '#172033' }}>Conservative</div>
                <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 3 }}>Only current cash counted</div>
              </button>

              <button
                type="button"
                style={{
                  border: scenario === 'expected' ? '1.5px solid #059669' : '1px solid #DCE4EB',
                  background: scenario === 'expected' ? '#F1F5F9' : '#E9EEF3',
                  color: scenario === 'expected' ? '#059669' : '#64748B',
                  fontWeight: 600,
                  fontSize: 12.5,
                  padding: '12px 14px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.18s ease',
                  boxShadow: scenario === 'expected'
                    ? 'inset 3px 3px 6px rgba(163, 177, 198, 0.25), inset -3px -3px 6px rgba(255, 255, 255, 0.85)'
                    : '4px 4px 10px rgba(163, 177, 198, 0.28), -4px -4px 10px rgba(255, 255, 255, 0.85)'
                }}
                onClick={() => setScenario('expected')}
              >
                <div style={{ fontWeight: 700, color: '#172033' }}>Expected</div>
                <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 3 }}>Includes confirmed invoices</div>
              </button>
            </div>
          </div>

          {/* Expense Assumption Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: '#F1F5F9', borderRadius: 12, border: '1px solid #DCE4EB', boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.22), inset -2px -2px 5px rgba(255, 255, 255, 0.85)' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Include Discretionary Bills</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>Protect subscriptions & non-essentials</div>
            </div>
            <input
              type="checkbox"
              style={{ width: 18, height: 18, accentColor: 'var(--accent-primary)', cursor: 'pointer' }}
              checked={includeDiscretionary}
              onChange={(e) => setIncludeDiscretionary(e.target.checked)}
            />
          </div>
        </div>

        {/* Mathematical Breakdown Column */}
        <div className="card">
          <div className="card-header-flex">
            <div>
              <h3 className="card-title-h3">Transparent Mathematical Breakdown</h3>
              <p className="card-subtitle-p">Zero guesswork. Every rupee accounted for.</p>
            </div>
            <span className="badge badge-purple">
              <span>Auditable Math</span>
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div className="breakdown-row-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--accent-primary)', boxShadow: '0 0 8px var(--accent-primary)' }}></span>
                <span>Current Recorded Available Cash</span>
              </div>
              <span className="num-val" style={{ color: 'var(--accent-primary)' }}>
                +{formatINR(calculation.availableCash)}
              </span>
            </div>

            <div className="breakdown-row-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#EF4444' }}></span>
                <span>
                  Essential Commitments (before {calculation.nextIncomeDate || 'horizon'}{calculation.essentialOverdueTotal > 0 ? `, incl. ${formatINR(calculation.essentialOverdueTotal)} overdue` : ''})
                </span>
              </div>
              <span className="num-val" style={{ color: '#B91C1C' }}>
                -{formatINR(calculation.essentialBeforeIncome)}
              </span>
            </div>

            <div className="breakdown-row-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#F59E0B' }}></span>
                <span>Other Committed Expenses in {horizonDays}-Day Horizon</span>
              </div>
              <span className="num-val" style={{ color: '#B45309' }}>
                -{formatINR(calculation.otherCommittedInHorizon)}
              </span>
            </div>

            <div className="breakdown-row-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#3B82F6' }}></span>
                <span>Quarantined Minimum Safety Buffer</span>
              </div>
              <span className="num-val" style={{ color: '#1D4ED8' }}>
                -{formatINR(calculation.safetyBuffer)}
              </span>
            </div>

            {scenario !== 'conservative' && (
              <div className="breakdown-row-item">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981' }}></span>
                  <span>Discounted Confirmed Income Credit (Expected Mode)</span>
                </div>
                <span className="num-val" style={{ color: '#047857' }}>
                  +{formatINR(calculation.eligibleFutureIncome * 0.5)}
                </span>
              </div>
            )}

            <div className="breakdown-row-item" style={{ background: 'rgba(16, 185, 129, 0.12)', borderTop: '1px solid rgba(16, 185, 129, 0.30)', margin: '4px -24px -24px -24px', padding: '20px 24px', borderRadius: '0 0 var(--radius-lg) var(--radius-lg)' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>Safe-to-Spend Today</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>Clamped to ₹0 minimum (never negative)</div>
              </div>
              <span className="num-val" style={{ fontSize: 24, fontWeight: 800, color: calculation.safeToSpendToday > 0 ? '#059669' : '#B91C1C' }}>
                {formatINR(calculation.safeToSpendToday)}
              </span>
            </div>
          </div>
        </div>

      </div>

    </div>
  );
}
