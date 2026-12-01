import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { formatINR, calculateLeanWeekSavings } from '../services/financialEngine.js';
import {
  PiggyBank,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Plus,
  ShieldCheck,
  TrendingUp,
  Clock
} from 'lucide-react';

export function LeanWeekSavings({ embedded = false }) {
  const { leanSavings, updateLeanSavings, contributeToSavings, balanceDetails } = useApp();

  const [weeksInput, setWeeksInput] = useState(leanSavings.weeks ?? 4);
  const [lowIncomeInput, setLowIncomeInput] = useState(leanSavings.expectedLowIncomePerWeek ?? 0);
  const [essentialExpenseInput, setEssentialExpenseInput] = useState(leanSavings.essentialWeeklyExpenses ?? 0);
  const [weeklyContribInput, setWeeklyContribInput] = useState(leanSavings.weeklyContribution ?? 0);

  useEffect(() => {
    if (leanSavings) {
      if (leanSavings.weeks !== undefined) setWeeksInput(Number(leanSavings.weeks));
      if (leanSavings.expectedLowIncomePerWeek !== undefined) setLowIncomeInput(Number(leanSavings.expectedLowIncomePerWeek));
      if (leanSavings.essentialWeeklyExpenses !== undefined) setEssentialExpenseInput(Number(leanSavings.essentialWeeklyExpenses));
      if (leanSavings.weeklyContribution !== undefined) setWeeklyContribInput(Number(leanSavings.weeklyContribution));
    }
  }, [leanSavings]);

  const [addReserveAmount, setAddReserveAmount] = useState('');
  const [reserveSuccessMsg, setReserveSuccessMsg] = useState('');
  const [reserveErrorMsg, setReserveErrorMsg] = useState('');

  // Live calculation from shared financial engine
  const calculation = calculateLeanWeekSavings({
    weeks: weeksInput,
    expectedLowIncomePerWeek: lowIncomeInput,
    essentialWeeklyExpenses: essentialExpenseInput,
    currentDesignatedReserve: leanSavings.currentDesignatedReserve,
    weeklyContribution: weeklyContribInput
  });

  const handleApplyAssumptions = () => {
    setReserveErrorMsg('');
    if (Number(weeksInput) < 1 || Number(lowIncomeInput) < 0 || Number(essentialExpenseInput) < 0 || Number(weeklyContribInput) < 0) {
      setReserveErrorMsg('Reserve parameters must be valid non-negative numbers with at least 1 lean week.');
      return;
    }
    updateLeanSavings({
      weeks: Number(weeksInput),
      expectedLowIncomePerWeek: Number(lowIncomeInput),
      essentialWeeklyExpenses: Number(essentialExpenseInput),
      weeklyContribution: Number(weeklyContribInput)
    });
    setReserveSuccessMsg('Lean-week buffer rules updated and target recalculated!');
    setTimeout(() => setReserveSuccessMsg(''), 3000);
  };

  const handleDeposit = (e) => {
    e.preventDefault();
    setReserveErrorMsg('');
    const amt = Number(addReserveAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setReserveErrorMsg('Enter a positive rupee amount to earmark into your reserve.');
      return;
    }

    if (amt > balanceDetails.availableCash) {
      setReserveErrorMsg(`Deposit (${formatINR(amt)}) exceeds your recorded available cash (${formatINR(balanceDetails.availableCash)}).`);
      return;
    }

    contributeToSavings(amt);
    setAddReserveAmount('');
    setReserveSuccessMsg(`Earmarked ${formatINR(amt)} into your Lean-Week Designated Reserve!`);
    setTimeout(() => setReserveSuccessMsg(''), 3000);
  };

  // Warning check: does proposed contribution exceed available cash?
  const isContributionRisky = weeklyContribInput > balanceDetails.availableCash * 0.4;

  return (
    <div className={embedded ? 'workspace-tab-content' : 'page-container'}>
      
      {/* Header */}
      {embedded ? (
        <div className="workspace-subbar">
          <p className="workspace-subbar-desc">
            Pre-fund essential living deficits so slow client months never create cash-flow emergencies.
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Current Available Cash: <strong style={{ color: 'var(--accent-primary)', fontSize: 13.5, fontVariantNumeric: 'tabular-nums', marginLeft: 4 }}>{formatINR(balanceDetails.availableCash)}</strong>
            </span>
          </div>
        </div>
      ) : (
        <div className="page-header-row">
          <div>
            <h1 className="page-title">Lean-Week Savings Buffer</h1>
            <p className="page-subtitle">
              Prepare for inevitable dry spells. Pre-fund your essential living deficit so a slow client month never creates an emergency.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Current Available Cash: <strong style={{ color: 'var(--accent-primary)', fontSize: 13.5, fontVariantNumeric: 'tabular-nums', marginLeft: 4 }}>{formatINR(balanceDetails.availableCash)}</strong>
            </span>
          </div>
        </div>
      )}

      {reserveErrorMsg && (
        <div role="alert" style={{ background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.30)', color: '#B91C1C', padding: '12px 18px', borderRadius: 12, marginBottom: 20, fontSize: 13, display: 'flex', alignItems: 'center', gap: 10 }}>
          <AlertTriangle size={16} />
          <span style={{ fontWeight: 600 }}>{reserveErrorMsg}</span>
        </div>
      )}

      {reserveSuccessMsg && (
        <div role="status" style={{ background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.30)', color: '#047857', padding: '12px 18px', borderRadius: 12, marginBottom: 20, fontSize: 13, display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={16} />
          <span style={{ fontWeight: 600 }}>{reserveSuccessMsg}</span>
        </div>
      )}

      {/* Top Target & Progress Card */}
      <div className="card" style={{ marginBottom: 24, padding: '24px' }}>
        <div className="kpi-strip-grid" style={{ marginBottom: 24 }}>
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>
              Target Safety Reserve
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--text-primary)', fontFeatureSettings: 'tnum' }}>
              {formatINR(calculation.targetReserve)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
              Covers {calculation.numWeeks} lean weeks
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>
              Currently Designated
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: '#047857', fontVariantNumeric: 'tabular-nums' }}>
              {formatINR(calculation.currentDesignatedReserve)}
            </div>
            <div style={{ fontSize: 12, color: '#047857', marginTop: 4, fontWeight: 600 }}>
              {calculation.progressPct}% Funded
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>
              Remaining to Goal
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: calculation.remainingGoal > 0 ? '#172033' : '#047857', fontVariantNumeric: 'tabular-nums' }}>
              {formatINR(calculation.remainingGoal)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
              {calculation.remainingGoal === 0 ? 'Goal Achieved!' : `Deficit: ${formatINR(calculation.weeklyDeficit)}/wk`}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>
              Required Weekly Savings
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
              {formatINR(calculation.requiredWeeklySavings)}/wk
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
              {calculation.remainingGoal === 0
                ? 'Target reserve achieved'
                : `${formatINR(calculation.remainingGoal)} ÷ ${calculation.numWeeks} wks (${calculation.weeksToGoal} wks at ${formatINR(calculation.weeklyContribution)}/wk)`}
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
            <span>Buffer Progress</span>
            <span style={{ color: 'var(--accent-primary)', fontWeight: 700 }}>{calculation.progressPct}% Complete</span>
          </div>
          <div style={{ height: 14, borderRadius: 8, background: '#E9EEF3', border: '1px solid #DCE4EB', boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.3), inset -2px -2px 5px rgba(255, 255, 255, 0.85)', overflow: 'hidden', padding: 2 }}>
            <div
              style={{
                width: `${calculation.progressPct}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #059669 0%, #10B981 100%)',
                borderRadius: 6,
                transition: 'width 0.4s ease'
              }}
            />
          </div>
        </div>
      </div>

      {/* Two Column Layout: Calculator Inputs vs Deposit Action */}
      <div className="split-2col-grid">
        
        {/* Calculator Assumptions Form */}
        <div className="card">
          <div className="card-header-flex">
            <div>
              <h3 className="card-title-h3">Dry-Spell Assumptions</h3>
              <p className="card-subtitle-p">Model your typical baseline when client invoices slow down.</p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12, padding: '6px 14px' }}
              onClick={handleApplyAssumptions}
            >
              Save Defaults
            </button>
          </div>

          <div className="form-grid-2">
            <div className="form-group-item">
              <label className="form-label-title">Dry Spell Duration (Weeks)</label>
              <select
                className="form-input-control"
                value={weeksInput}
                onChange={(e) => setWeeksInput(Number(e.target.value))}
              >
                <option value={2}>2 Weeks (Minor Dip)</option>
                <option value={4}>4 Weeks (1 Full Month - Recommended)</option>
                <option value={8}>8 Weeks (Extended Gap)</option>
                <option value={12}>12 Weeks (Quarterly Runway)</option>
              </select>
            </div>

            <div className="form-group-item">
              <label className="form-label-title">Expected Low Weekly Income (₹)</label>
              <input
                type="number"
                min="0"
                step="1000"
                className="form-input-control"
                value={lowIncomeInput}
                onChange={(e) => setLowIncomeInput(Number(e.target.value))}
              />
              <span style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>Minimum passive/retainer income during slow month.</span>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group-item">
              <label className="form-label-title">Essential Weekly Expenses (₹)</label>
              <input
                type="number"
                min="1000"
                step="1000"
                className="form-input-control"
                value={essentialExpenseInput}
                onChange={(e) => setEssentialExpenseInput(Number(e.target.value))}
              />
              <span style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>Rent, groceries, utilities, and EMI obligations.</span>
            </div>

            <div className="form-group-item">
              <label className="form-label-title">Proposed Weekly Contribution (₹)</label>
              <input
                type="number"
                min="500"
                step="500"
                className="form-input-control"
                value={weeklyContribInput}
                onChange={(e) => setWeeklyContribInput(Number(e.target.value))}
              />
              <span style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>Target to earmark from incoming payments.</span>
            </div>
          </div>

          {isContributionRisky && (
            <div style={{ background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.35)', padding: '12px 16px', borderRadius: 10, fontSize: 12, color: '#B45309', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
              <AlertTriangle size={16} color="#F59E0B" />
              <span>
                Caution: High contribution relative to current liquidity. Ensure you don't starve upcoming bills.
              </span>
            </div>
          )}
        </div>

        {/* Earmark Funds into Reserve */}
        <div className="card">
          <h3 className="card-title-h3" style={{ marginBottom: 10 }}>Earmark Cash into Buffer</h3>
          <p className="card-subtitle-p" style={{ marginBottom: 20 }}>
            Quarantine surplus money from your live balance into your protected Lean-Week Reserve.
          </p>

          <form onSubmit={handleDeposit}>
            <div className="form-group-item">
              <label className="form-label-title">Deposit Amount (₹ INR)</label>
              <input
                type="number"
                min="500"
                max={balanceDetails.availableCash}
                className="form-input-control"
                placeholder="e.g. 5000"
                value={addReserveAmount}
                onChange={(e) => setAddReserveAmount(e.target.value)}
                required
              />
              <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4, display: 'block' }}>
                Max available: <strong style={{ color: 'var(--accent-primary)' }}>{formatINR(balanceDetails.availableCash)}</strong>
              </span>
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
              {[2500, 5000, 10000].map(amt => (
                <button
                  key={amt}
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '7px 14px', fontSize: 12 }}
                  onClick={() => setAddReserveAmount(amt)}
                >
                  +{formatINR(amt)}
                </button>
              ))}
            </div>

            <button
              type="submit"
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
              disabled={balanceDetails.availableCash <= 0}
            >
              <PiggyBank size={16} />
              <span>Deposit into Designated Buffer</span>
            </button>
          </form>

          <div style={{ marginTop: 22, paddingTop: 16, borderTop: '1px solid #DCE4EB', fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            <ShieldCheck size={15} color="#10B981" style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />
            <span>
              <strong style={{ color: 'var(--text-primary)' }}>Double-Counting Protection:</strong> Earmarked reserves are excluded from your Safe-to-Spend calculator to ensure your buffer remains intact during emergencies.
            </span>
          </div>
        </div>

      </div>

    </div>
  );
}
