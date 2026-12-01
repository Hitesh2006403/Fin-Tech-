/**
 * UNCERTAIN INCOME PLANNER — AUTHORITATIVE BACKEND FINANCIAL SERVICE
 *
 * Single source of truth for:
 * - Timezone-aware date handling (default: Asia/Kolkata)
 * - INR currency formatting
 * - Bill & Income status classification (paid/received, overdue, due_today, upcoming)
 * - Cash liquidity & Safe-to-Spend (protecting all unpaid essential overdue liabilities)
 * - Day-by-day Cash-Flow Forecast & Payment Delay Simulator
 * - Smart Bill Prioritization & Lean-Week Savings (remainingGoal / remainingWeeks)
 * - Dynamic notification synchronization & resolution
 */

import {
  normalizeLanguage,
  isWithinQuietHours,
  getLocalizedInsightsCopy,
  getLocalizedNotificationsCopy
} from './i18nService.js';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

/**
 * Normalizes a user-configured timezone label (e.g. "Asia/Kolkata (IST)") into a valid IANA identifier.
 */
export function normalizeTimezone(timezone) {
  if (!timezone || typeof timezone !== 'string') return DEFAULT_TIMEZONE;
  const cleaned = timezone.split(' ')[0].trim();
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: cleaned });
    return cleaned;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/**
 * Returns today's YYYY-MM-DD date string in the specified timezone (defaults to Asia/Kolkata).
 */
export function getTodayInTimezone(timezone = DEFAULT_TIMEZONE, now = new Date()) {
  const tz = normalizeTimezone(timezone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);

  const year = parts.find(p => p.type === 'year')?.value;
  const month = parts.find(p => p.type === 'month')?.value;
  const day = parts.find(p => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/**
 * Formats number in Indian Rupee numbering style (e.g. ₹1,24,500) without duplicate symbols.
 */
export function formatINR(amount, includeDecimals = false) {
  if (amount === undefined || amount === null || Number.isNaN(Number(amount))) return '₹0';
  const num = Number(amount);
  const isNegative = num < 0;
  const absVal = Math.abs(num);

  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: includeDecimals ? 2 : 0,
    minimumFractionDigits: includeDecimals ? 2 : 0
  }).format(absVal);

  return `${isNegative ? '-' : ''}₹${formatted}`;
}

/**
 * Normalizes any date string or Date object into YYYY-MM-DD.
 */
export function normalizeISODate(dateVal, timezone = DEFAULT_TIMEZONE) {
  if (!dateVal) return null;
  if (typeof dateVal === 'string') {
    const match = dateVal.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
  }
  const d = dateVal instanceof Date ? dateVal : new Date(dateVal);
  if (Number.isNaN(d.getTime())) return null;
  return getTodayInTimezone(timezone, d);
}

/**
 * Parses a YYYY-MM-DD date string safely as a UTC midnight Date for calendar arithmetic.
 */
export function parseDate(dateStr, timezone = DEFAULT_TIMEZONE) {
  const iso = normalizeISODate(dateStr, timezone) || getTodayInTimezone(timezone);
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Formats a Date to YYYY-MM-DD. When passed a UTC calendar date from parseDate, extracts UTC parts.
 */
export function toISODate(date, timezone = DEFAULT_TIMEZONE) {
  if (!date) return getTodayInTimezone(timezone);
  if (typeof date === 'string') {
    const norm = normalizeISODate(date, timezone);
    if (norm) return norm;
  }
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return getTodayInTimezone(timezone);
  return getTodayInTimezone(timezone, d);
}

function utcDateToISO(utcDate) {
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Adds calendar days to a YYYY-MM-DD date string safely across month/year boundaries.
 */
export function addDays(dateStr, days, timezone = DEFAULT_TIMEZONE) {
  const d = parseDate(dateStr, timezone);
  d.setUTCDate(d.getUTCDate() + Number(days));
  return utcDateToISO(d);
}

/**
 * Calculates calendar difference in days between two YYYY-MM-DD strings (b - a).
 */
export function diffInDays(dateStrA, dateStrB, timezone = DEFAULT_TIMEZONE) {
  const a = parseDate(dateStrA, timezone);
  const b = parseDate(dateStrB, timezone);
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

/**
 * Classifies an expense/bill strictly as paid, overdue, due_today, or upcoming.
 * Overdue unpaid bills are NEVER classified as upcoming.
 */
export function classifyBillStatus(expense, currentDateStr = getTodayInTimezone()) {
  if (!expense) return null;
  const dueDate = normalizeISODate(expense.dueDate);
  if (expense.status === 'paid') {
    return {
      ...expense,
      dueDate: dueDate || expense.dueDate,
      derivedStatus: 'paid',
      isPaid: true,
      isOverdue: false,
      isDueToday: false,
      isUpcoming: false,
      daysUntilDue: null,
      daysOverdue: 0
    };
  }

  const daysUntilDue = dueDate ? diffInDays(currentDateStr, dueDate) : 0;
  const isOverdue = Boolean(dueDate && dueDate < currentDateStr);
  const isDueToday = Boolean(dueDate && dueDate === currentDateStr);
  const isUpcoming = Boolean(!isOverdue && (!dueDate || dueDate >= currentDateStr));

  let derivedStatus = 'upcoming';
  if (isOverdue) derivedStatus = 'overdue';
  else if (isDueToday) derivedStatus = 'due_today';

  return {
    ...expense,
    dueDate: dueDate || expense.dueDate,
    derivedStatus,
    isPaid: false,
    isOverdue,
    isDueToday,
    isUpcoming,
    daysUntilDue,
    daysOverdue: isOverdue ? Math.abs(daysUntilDue) : 0
  };
}

/**
 * Classifies an income entry. Unreceived past-due income is classified as overdue.
 */
export function classifyIncomeStatus(income, currentDateStr = getTodayInTimezone()) {
  if (!income) return null;
  const expectedDate = normalizeISODate(income.expectedDate);
  if (income.status === 'received') {
    return {
      ...income,
      expectedDate: expectedDate || income.expectedDate,
      derivedStatus: 'received',
      isReceived: true,
      isOverdue: false,
      isDueToday: false,
      isUpcoming: false,
      daysOverdue: 0
    };
  }

  const daysUntilExpected = expectedDate ? diffInDays(currentDateStr, expectedDate) : 0;
  const isOverdue = Boolean(expectedDate && expectedDate < currentDateStr);
  const isDueToday = Boolean(expectedDate && expectedDate === currentDateStr);
  const isUpcoming = Boolean(!isOverdue && (!expectedDate || expectedDate >= currentDateStr));

  const derivedStatus = isOverdue ? 'overdue' : (isDueToday ? 'due_today' : income.status);

  return {
    ...income,
    expectedDate: expectedDate || income.expectedDate,
    derivedStatus,
    isReceived: false,
    isOverdue,
    isDueToday,
    isUpcoming,
    daysUntilExpected,
    daysOverdue: isOverdue ? Math.abs(daysUntilExpected) : 0
  };
}

/**
 * 1. Current Cash Liquidity
 */
export function calculateCurrentBalance(startingBalance, incomes = [], expenses = [], designatedSavings = 0) {
  const totalReceived = (incomes || [])
    .filter(inc => inc && inc.status === 'received')
    .reduce((sum, inc) => sum + Number(inc.amount || 0), 0);

  const totalPaid = (expenses || [])
    .filter(exp => exp && exp.status === 'paid')
    .reduce((sum, exp) => sum + Number(exp.amount || 0), 0);

  const grossCash = Number(startingBalance || 0) + totalReceived - totalPaid;
  const availableCash = Math.max(0, grossCash - Number(designatedSavings || 0));

  return {
    grossCash,
    availableCash,
    totalReceived,
    totalPaid,
    designatedSavings: Number(designatedSavings || 0)
  };
}

/**
 * 2. Safe-to-Spend Today
 * Protects ALL unpaid essential overdue liabilities in addition to obligations due before next reliable income.
 */
export function calculateSafeToSpend({
  availableCash = 0,
  incomes = [],
  expenses = [],
  safetyBuffer = 25000,
  horizonDays = 30,
  currentDateStr = getTodayInTimezone(),
  scenario = 'conservative',
  includeDiscretionary = true
}) {
  const horizonEndDate = addDays(currentDateStr, horizonDays);

  const upcomingConfirmed = (incomes || [])
    .map(inc => ({ ...inc, expectedDate: normalizeISODate(inc.expectedDate) }))
    .filter(inc => inc.status === 'confirmed' && inc.expectedDate && inc.expectedDate >= currentDateStr)
    .sort((a, b) => a.expectedDate.localeCompare(b.expectedDate));

  const nextIncome = upcomingConfirmed[0] || null;
  const nextIncomeDate = nextIncome ? nextIncome.expectedDate : horizonEndDate;

  const unpaidExpenses = (expenses || [])
    .filter(exp => exp && exp.status !== 'paid')
    .map(exp => ({ ...exp, dueDate: normalizeISODate(exp.dueDate) }));

  // Separate overdue breakdown for auditability
  const overdueUnpaid = unpaidExpenses.filter(exp => exp.dueDate && exp.dueDate < currentDateStr);
  const overdueBillsTotal = overdueUnpaid.reduce((sum, exp) => sum + Number(exp.amount || 0), 0);
  const essentialOverdueTotal = overdueUnpaid
    .filter(exp => exp.isEssential)
    .reduce((sum, exp) => sum + Number(exp.amount || 0), 0);

  // Essential unpaid obligations: ALL overdue essential liabilities + essential bills due up to nextIncomeDate
  const essentialBeforeIncome = unpaidExpenses
    .filter(exp => exp.isEssential && exp.dueDate && exp.dueDate <= nextIncomeDate)
    .reduce((sum, exp) => sum + Number(exp.amount || 0), 0);

  // Other committed obligations (overdue discretionary if includeDiscretionary + upcoming within horizon)
  const otherCommittedInHorizon = unpaidExpenses
    .filter(exp => {
      if (!exp.dueDate) return false;
      const inWindow = exp.dueDate <= horizonEndDate;
      if (!inWindow) return false;
      if (exp.isEssential && exp.dueDate <= nextIncomeDate) return false; // already counted above
      if (!includeDiscretionary && !exp.isEssential) return false;
      return true;
    })
    .reduce((sum, exp) => sum + Number(exp.amount || 0), 0);

  const totalObligationsProtected = essentialBeforeIncome + otherCommittedInHorizon;

  let eligibleFutureIncome = 0;
  if (scenario === 'expected') {
    eligibleFutureIncome = upcomingConfirmed
      .filter(inc => inc.expectedDate <= horizonEndDate)
      .reduce((sum, inc) => sum + Number(inc.amount || 0), 0);
  } else if (scenario === 'optimistic') {
    const upcomingUncertain = (incomes || [])
      .map(inc => ({ ...inc, expectedDate: normalizeISODate(inc.expectedDate) }))
      .filter(inc => inc.status === 'uncertain' && inc.expectedDate && inc.expectedDate >= currentDateStr && inc.expectedDate <= horizonEndDate)
      .reduce((sum, inc) => sum + Number(inc.amount || 0), 0);
    eligibleFutureIncome = upcomingConfirmed
      .filter(inc => inc.expectedDate <= horizonEndDate)
      .reduce((sum, inc) => sum + Number(inc.amount || 0), 0) + upcomingUncertain;
  }

  const rawSpendable = (availableCash + (scenario === 'conservative' ? 0 : eligibleFutureIncome * 0.5))
    - totalObligationsProtected
    - Number(safetyBuffer || 0);

  const safeToSpendToday = Math.max(0, rawSpendable);
  const projectedShortfall = rawSpendable < 0 ? Math.abs(rawSpendable) : 0;

  return {
    safeToSpendToday,
    rawSpendable,
    projectedShortfall,
    availableCash,
    essentialBeforeIncome,
    essentialOverdueTotal,
    overdueBillsTotal,
    otherCommittedInHorizon,
    totalObligationsProtected,
    safetyBuffer: Number(safetyBuffer || 0),
    eligibleFutureIncome,
    nextIncomeDate: nextIncome ? nextIncome.expectedDate : null,
    nextIncomeAmount: nextIncome ? Number(nextIncome.amount) : 0,
    nextIncomeTitle: nextIncome ? nextIncome.title : 'None scheduled',
    horizonDays,
    scenario
  };
}

/**
 * 3. Daily Cash-Flow Forecast Engine
 */
export function generateCashFlowForecast({
  availableCash = 0,
  incomes = [],
  expenses = [],
  safetyBuffer = 25000,
  days = 30,
  currentDateStr = null,
  startDateStr = currentDateStr || getTodayInTimezone(),
  scenario = 'expected',
  delayConfig = null
}) {
  const forecast = [];
  const currentBalance = Number(availableCash || 0);
  const bufferVal = Number(safetyBuffer || 0);
  let runningBalance = currentBalance;
  let runningBeforePayment = currentBalance;
  let cumulativeBillsDue = 0;
  let cumulativeIncomeAdded = 0;
  let minimumBalance = runningBalance;
  let firstLowBufferDate = null;
  let firstNegativeDate = null;
  let maxShortfall = 0;
  let daysBelowBuffer = 0;
  let daysNegative = 0;

  const normalizedStart = normalizeISODate(startDateStr) || getTodayInTimezone();

  const processedIncomes = (incomes || []).map(inc => {
    let expectedDate = normalizeISODate(inc.expectedDate);
    let amount = Number(inc.amount || 0);

    if (delayConfig && delayConfig.incomeId && inc.id === delayConfig.incomeId && expectedDate) {
      if (delayConfig.delayDays) {
        expectedDate = addDays(expectedDate, delayConfig.delayDays);
      }
      if (delayConfig.incomeReductionPct) {
        amount = amount * (1 - delayConfig.incomeReductionPct / 100);
      }
    }

    return { ...inc, expectedDate, effectiveAmount: amount };
  });

  const normalizedExpenses = (expenses || []).map(exp => ({
    ...exp,
    dueDate: normalizeISODate(exp.dueDate)
  }));

  const simUnexpectedExpense = (delayConfig && delayConfig.unexpectedExpense) ? Number(delayConfig.unexpectedExpense) : 0;

  for (let i = 0; i <= days; i++) {
    const currentDate = addDays(normalizedStart, i);
    const dayIncomes = [];
    const dayExpenses = [];
    let dayIncomeTotal = 0;
    let dayBillTotal = 0;

    if (i === 1 && simUnexpectedExpense > 0) {
      dayExpenses.push({
        id: 'sim_unexpected',
        title: 'Unexpected Expense (Simulated)',
        amount: simUnexpectedExpense,
        isEssential: true,
        category: 'Emergency'
      });
      dayBillTotal += simUnexpectedExpense;
      runningBalance -= simUnexpectedExpense;
      cumulativeBillsDue += simUnexpectedExpense;
    }

    processedIncomes.forEach(inc => {
      if (inc.status === 'received') return;
      if (inc.expectedDate === currentDate) {
        if (inc.status === 'confirmed') {
          if (scenario === 'expected' || scenario === 'optimistic') {
            dayIncomes.push(inc);
            dayIncomeTotal += inc.effectiveAmount;
            runningBalance += inc.effectiveAmount;
            runningBeforePayment += inc.effectiveAmount;
            cumulativeIncomeAdded += inc.effectiveAmount;
          }
        } else if (inc.status === 'uncertain') {
          if (scenario === 'optimistic') {
            dayIncomes.push(inc);
            dayIncomeTotal += inc.effectiveAmount;
            runningBalance += inc.effectiveAmount;
            runningBeforePayment += inc.effectiveAmount;
            cumulativeIncomeAdded += inc.effectiveAmount;
          }
        }
      }
    });

    normalizedExpenses.forEach(exp => {
      if (exp.status !== 'paid' && exp.dueDate === currentDate) {
        const billAmt = Number(exp.amount || 0);
        dayExpenses.push(exp);
        dayBillTotal += billAmt;
        runningBalance -= billAmt;
        cumulativeBillsDue += billAmt;
      }
    });

    const isBelowBuffer = runningBalance < bufferVal;
    const isNegative = runningBalance < 0;

    if (isBelowBuffer) {
      daysBelowBuffer++;
      if (!firstLowBufferDate) firstLowBufferDate = currentDate;
    }

    if (isNegative) {
      daysNegative++;
      if (!firstNegativeDate) firstNegativeDate = currentDate;
      const shortfall = Math.abs(runningBalance);
      if (shortfall > maxShortfall) maxShortfall = shortfall;
    }

    if (runningBalance < minimumBalance) {
      minimumBalance = runningBalance;
    }

    let status = 'safe';
    if (isNegative) status = 'deficit';
    else if (isBelowBuffer) status = 'low_buffer';

    forecast.push({
      dayIndex: i,
      date: currentDate,
      currentBalance,
      beforePaymentBalance: runningBeforePayment,
      afterPaymentBalance: runningBalance,
      closingBalance: runningBalance,
      dayIncomeTotal,
      dayBillTotal,
      cumulativeBillsDue,
      cumulativeIncomeAdded,
      bufferMargin: runningBalance - bufferVal,
      incomes: dayIncomes,
      expenses: dayExpenses,
      isBelowBuffer,
      isNegative,
      status
    });
  }

  return {
    forecast,
    currentBalance,
    endingBeforePaymentBalance: forecast[forecast.length - 1]?.beforePaymentBalance ?? currentBalance,
    endingAfterPaymentBalance: forecast[forecast.length - 1]?.afterPaymentBalance ?? currentBalance,
    totalScheduledBills: cumulativeBillsDue,
    totalScheduledIncome: cumulativeIncomeAdded,
    minimumBalance,
    firstLowBufferDate,
    firstNegativeDate,
    maxShortfall,
    daysBelowBuffer,
    daysNegative,
    safetyBuffer: bufferVal,
    startingBalance: currentBalance,
    daysCount: days,
    scenario
  };
}

/**
 * 4. Payment Delay Simulator
 */
export function simulatePaymentDelay({
  availableCash = 0,
  incomes = [],
  expenses = [],
  safetyBuffer = 25000,
  delayConfig = { incomeId: '', delayDays: 10, unexpectedExpense: 0, incomeReductionPct: 0 },
  scenario = 'expected',
  startDateStr = getTodayInTimezone()
}) {
  const bufferVal = Number(safetyBuffer || 0);
  const baseline = generateCashFlowForecast({
    availableCash,
    incomes,
    expenses,
    safetyBuffer: bufferVal,
    days: 45,
    startDateStr,
    scenario
  });

  const simulated = generateCashFlowForecast({
    availableCash,
    incomes,
    expenses,
    safetyBuffer: bufferVal,
    days: 45,
    startDateStr,
    scenario,
    delayConfig
  });

  // No-unexpected-shock version with the same delay & reduction to calculate exact shock absorption
  const activeUnexpected = Math.max(0, Number(delayConfig?.unexpectedExpense || 0));
  const simulatedNoShock = generateCashFlowForecast({
    availableCash,
    incomes,
    expenses,
    safetyBuffer: bufferVal,
    days: 45,
    startDateStr,
    scenario,
    delayConfig: { ...(delayConfig || {}), unexpectedExpense: 0 }
  });

  // Build daily buffer headroom comparison series (Baseline vs Simulated relative to Safety Buffer)
  const bufferImpactSeries = (simulated.forecast || []).map((simDay, idx) => {
    const baseDay = baseline.forecast[idx] || simDay;
    return {
      dayIndex: simDay.dayIndex,
      date: simDay.date,
      baselineBalance: baseDay.closingBalance,
      simulatedBalance: simDay.closingBalance,
      baselineBufferMargin: baseDay.closingBalance - bufferVal,
      simulatedBufferMargin: simDay.closingBalance - bufferVal,
      safetyBuffer: bufferVal,
      isBelowBuffer: simDay.isBelowBuffer,
      isNegative: simDay.isNegative
    };
  });

  // Build Unexpected Expense Amount vs Buffer Cushion Sensitivity Curve
  const baseMinNoShock = simulatedNoShock.minimumBalance;
  const maxStressAnchor = Math.max(
    50000,
    bufferVal * 2,
    activeUnexpected * 1.5,
    baseMinNoShock > 0 ? Math.ceil((baseMinNoShock * 1.15) / 5000) * 5000 : 50000
  );
  const rawSteps = [0, 0.2, 0.4, 0.6, 0.8, 1.0].map(f => Math.round((maxStressAnchor * f) / 500) * 500);
  const stressAmounts = Array.from(new Set([...rawSteps, activeUnexpected])).sort((a, b) => a - b);

  const bufferStressCurve = stressAmounts.map(shockAmt => {
    const res = shockAmt === activeUnexpected
      ? simulated
      : generateCashFlowForecast({
          availableCash,
          incomes,
          expenses,
          safetyBuffer: bufferVal,
          days: 45,
          startDateStr,
          scenario,
          delayConfig: { ...(delayConfig || {}), unexpectedExpense: shockAmt }
        });
    const headroom = res.minimumBalance - bufferVal;
    return {
      unexpectedExpense: shockAmt,
      minBalance: res.minimumBalance,
      bufferHeadroom: headroom,
      maxShortfall: res.maxShortfall,
      daysBelowBuffer: res.daysBelowBuffer,
      status: res.minimumBalance < 0 ? 'deficit' : res.minimumBalance < bufferVal ? 'low_buffer' : 'safe',
      isActivePoint: shockAmt === activeUnexpected
    };
  });

  const bufferCoverageSummary = {
    safetyBuffer: bufferVal,
    baselineBufferHeadroom: baseline.minimumBalance - bufferVal,
    simulatedBufferHeadroom: simulated.minimumBalance - bufferVal,
    maxShockBeforeBufferBreach: Math.max(0, baseMinNoShock - bufferVal),
    maxShockBeforeDeficit: Math.max(0, baseMinNoShock)
  };

  const contributingBills = [];
  if (simulated.firstLowBufferDate || simulated.firstNegativeDate) {
    const shortageStartDate = simulated.firstNegativeDate || simulated.firstLowBufferDate;
    (expenses || []).forEach(exp => {
      const dueDate = normalizeISODate(exp.dueDate);
      if (exp.status !== 'paid' && dueDate && dueDate >= shortageStartDate && dueDate <= addDays(shortageStartDate, 14)) {
        contributingBills.push(exp);
      }
    });
  }

  const recommendations = [];
  if (simulated.maxShortfall > 0) {
    recommendations.push({
      id: 'rec_shortfall',
      type: 'critical',
      title: `Cover ${formatINR(simulated.maxShortfall)} peak deficit`,
      detail: `Your balance goes negative on ${simulated.firstNegativeDate}. Defer non-critical expenses or negotiate payment dates.`
    });
  }

  if (simulated.daysBelowBuffer > 0) {
    recommendations.push({
      id: 'rec_buffer',
      type: 'warning',
      title: `Safety buffer compromised for ${simulated.daysBelowBuffer} days`,
      detail: `Balance drops below ${formatINR(bufferVal)} safety cushion starting ${simulated.firstLowBufferDate}.`
    });
  }

  const deferrableBills = contributingBills.filter(b => !b.isEssential);
  if (deferrableBills.length > 0) {
    const totalDeferrable = deferrableBills.reduce((sum, b) => sum + Number(b.amount || 0), 0);
    recommendations.push({
      id: 'rec_defer',
      type: 'action',
      title: `Postpone discretionary expenses (${formatINR(totalDeferrable)})`,
      detail: `Deferring ${deferrableBills.map(b => b.title).join(', ')} would save ${formatINR(totalDeferrable)} of liquidity.`
    });
  } else {
    recommendations.push({
      id: 'rec_lean_reserve',
      type: 'action',
      title: 'Tap Lean-Week Designated Reserve',
      detail: 'Utilize your pre-saved low-income buffer to avoid late penalties on essential commitments.'
    });
  }

  return {
    baseline,
    simulated,
    bufferImpactSeries,
    bufferStressCurve,
    bufferCoverageSummary,
    safetyBuffer: bufferVal,
    contributingBills,
    recommendations,
    delayedIncomeId: delayConfig.incomeId,
    delayDays: delayConfig.delayDays,
    unexpectedExpense: delayConfig.unexpectedExpense
  };
}

/**
 * 5. Smart Bill Prioritization Engine (Strict Time-Gated Urgency + Tier/Due-Date Sorting)
 */
const PRIORITY_TIER_ORDER = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3
};

const ESSENTIAL_OBLIGATION_CATEGORIES = new Set([
  'rent',
  'utilities',
  'emi or loan',
  'emi / debt',
  'insurance',
  'medical',
  'healthcare'
]);

const CREDIT_IMPACT_CATEGORIES = new Set([
  'rent',
  'emi or loan',
  'emi / debt'
]);

export function rankBills(expenses = [], availableCash = 0, currentDateStr = getTodayInTimezone()) {
  const unpaid = (expenses || []).filter(exp => exp && exp.status !== 'paid');
  const normCurrentStr = normalizeISODate(currentDateStr) || getTodayInTimezone();
  const currentDateObj = parseDate(normCurrentStr);

  const scoredBills = unpaid.map(bill => {
    const reasons = [];
    const dueDate = normalizeISODate(bill.dueDate) || normCurrentStr;
    const dueDateObj = parseDate(dueDate);
    const daysRemaining = Math.ceil((dueDateObj.getTime() - currentDateObj.getTime()) / (1000 * 60 * 60 * 24));
    const isOverdue = daysRemaining < 0;

    const catLower = String(bill.category || '').trim().toLowerCase();
    const lateFee = Number(bill.lateFee || 0);
    const gracePeriod = Number(bill.gracePeriod || 0);
    const hasLateFee = lateFee > 0;
    const isEssentialObligation = Boolean(bill.isEssential) || ESSENTIAL_OBLIGATION_CATEGORIES.has(catLower);
    const hasCreditImpact = CREDIT_IMPACT_CATEGORIES.has(catLower);
    const recurringNorm = String(bill.recurring || '').trim().toLowerCase();
    const isRecurring = Boolean(recurringNorm && recurringNorm !== 'one-time' && recurringNorm !== 'none');

    // Strict time-gated priority rules:
    // 1. CRITICAL: overdue (<0d), OR 0-3d if essential obligation / late fee / credit impact (else HIGH)
    // 2. HIGH: 4-14d if essential obligation / late-fee penalty (else MEDIUM)
    // 3. MEDIUM: 15-45d if essential/recurring (hard cap at MEDIUM even for Rent/Debt), else LOW
    // 4. LOW: >45d regardless of category or amount
    let priority = 'low';
    if (isOverdue) {
      priority = 'critical';
    } else if (daysRemaining <= 3) {
      priority = (isEssentialObligation || hasLateFee || hasCreditImpact) ? 'critical' : 'high';
    } else if (daysRemaining <= 14) {
      priority = (isEssentialObligation || hasLateFee) ? 'high' : 'medium';
    } else if (daysRemaining <= 45) {
      priority = (isEssentialObligation || isRecurring) ? 'medium' : 'low';
    } else {
      priority = 'low';
    }

    // Time reason
    if (isOverdue) {
      const absDays = Math.abs(daysRemaining);
      reasons.push(`Overdue by ${absDays} day${absDays === 1 ? '' : 's'}`);
    } else if (daysRemaining === 0) {
      reasons.push('Due today');
    } else if (daysRemaining <= 45) {
      reasons.push(`Due in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'} (${dueDate})`);
    } else {
      reasons.push(`Due on ${dueDate} (${daysRemaining} days away — beyond 45-day urgency window)`);
    }

    // Context reasons (category/credit urgency applies only inside active near-term windows)
    if (daysRemaining <= 14) {
      if (hasCreditImpact) {
        reasons.push('Credit-impacting housing/debt obligation');
      }
      if (isEssentialObligation) {
        reasons.push('Essential living obligation');
      } else {
        reasons.push('Discretionary expense');
      }
      if (hasLateFee) {
        reasons.push(`Late penalty of ${formatINR(lateFee)} applies if missed`);
      }
    } else if (daysRemaining <= 45) {
      if (isEssentialObligation) {
        reasons.push('Essential obligation (capped at Medium until 14-day window)');
      } else if (isRecurring) {
        reasons.push('Recurring commitment (15–45 day window)');
      } else {
        reasons.push('Non-essential expense (15–45 day window)');
      }
      if (hasLateFee) {
        reasons.push(`Scheduled late fee: ${formatINR(lateFee)}`);
      }
    } else {
      reasons.push(
        isEssentialObligation
          ? 'Scheduled future essential obligation (Low priority until within 45 days)'
          : 'Scheduled future non-essential expense (>45 days away)'
      );
      if (hasLateFee) {
        reasons.push(`Contractual late fee term: ${formatINR(lateFee)}`);
      }
    }

    if (gracePeriod > 0 && daysRemaining <= 14) {
      reasons.push(`${gracePeriod}-day grace period available`);
    }

    // Monotonic tie-breaker score strictly bounded within tier band
    const tierBaseScore = { critical: 300, high: 200, medium: 100, low: 0 }[priority];
    const timeBonus = isOverdue
      ? Math.min(60, Math.abs(daysRemaining) * 3)
      : Math.max(0, 50 - Math.min(50, daysRemaining));
    const traitBonus = (isEssentialObligation ? 10 : 0) + (hasLateFee ? 8 : 0) + (hasCreditImpact ? 6 : 0) - (gracePeriod > 0 && daysRemaining <= 14 ? 4 : 0);
    const score = tierBaseScore + timeBonus + traitBonus;

    const postPaymentBalance = availableCash - Number(bill.amount || 0);

    let suggestedAction = 'Schedule payment';
    if (priority === 'critical') {
      suggestedAction = isOverdue ? 'Overdue — pay immediately today' : 'Pay immediately today';
    } else if (priority === 'high') {
      suggestedAction = 'Pay within upcoming window to prevent penalty';
    } else if (gracePeriod > 0 && daysRemaining <= 0) {
      suggestedAction = `Utilize ${gracePeriod}-day grace window safely`;
    } else if (priority === 'medium') {
      suggestedAction = 'Budget & schedule ahead of due date';
    } else if (priority === 'low') {
      suggestedAction = daysRemaining > 45
        ? 'Monitor only — due in over 45 days'
        : 'Defer if cash buffer is strained';
    }

    return {
      ...bill,
      dueDate,
      score,
      priority,
      reasons,
      daysRemaining,
      daysUntilDue: daysRemaining,
      isOverdue,
      postPaymentBalance,
      suggestedAction
    };
  });

  // Sort strictly by priority tier (CRITICAL -> HIGH -> MEDIUM -> LOW), then ascending by dueDate (soonest first)
  scoredBills.sort((a, b) => {
    const tierDiff = (PRIORITY_TIER_ORDER[a.priority] ?? 3) - (PRIORITY_TIER_ORDER[b.priority] ?? 3);
    if (tierDiff !== 0) return tierDiff;
    const dateDiff = (a.dueDate || '').localeCompare(b.dueDate || '');
    if (dateDiff !== 0) return dateDiff;
    return b.score - a.score;
  });

  const topRecommendations = [];
  const criticalBills = scoredBills.filter(b => b.priority === 'critical');
  const highBills = scoredBills.filter(b => b.priority === 'high');
  const mediumBills = scoredBills.filter(b => b.priority === 'medium');
  const lowBills = scoredBills.filter(b => b.priority === 'low');

  if (criticalBills.length > 0) {
    topRecommendations.push({
      title: `Settle ${criticalBills.length} Critical Bill${criticalBills.length > 1 ? 's' : ''}`,
      detail: `Prioritize ${criticalBills.map(b => b.title).join(', ')} to avoid late fees and protect credit standing.`,
      type: 'critical'
    });
  }

  if (highBills.length > 0) {
    const firstHigh = highBills[0];
    topRecommendations.push({
      title: `Plan for ${highBills.length} High-Priority Bill${highBills.length > 1 ? 's' : ''} (Within 14 Days)`,
      detail: `${firstHigh.title} (${formatINR(firstHigh.amount)}) is due in ${firstHigh.daysRemaining} day${firstHigh.daysRemaining === 1 ? '' : 's'} on ${firstHigh.dueDate}.`,
      type: 'warning'
    });
  }

  if (mediumBills.length > 0 && topRecommendations.length < 3) {
    const firstMed = mediumBills[0];
    topRecommendations.push({
      title: `Schedule ${mediumBills.length} Medium-Priority Bill${mediumBills.length > 1 ? 's' : ''} (15–45 Days)`,
      detail: `${firstMed.title} (${formatINR(firstMed.amount)}) falls in the 15–45 day window (${firstMed.dueDate}).`,
      type: 'info'
    });
  }

  if (lowBills.length > 0 && topRecommendations.length < 3) {
    const firstLow = lowBills[0];
    topRecommendations.push({
      title: `${lowBills.length} Long-Term / Low-Priority Bill${lowBills.length > 1 ? 's' : ''}`,
      detail: `${firstLow.title} (${formatINR(firstLow.amount)}) is scheduled on ${firstLow.dueDate} — no immediate urgency.`,
      type: 'info'
    });
  }

  return {
    rankedBills: scoredBills,
    topRecommendations
  };
}

/**
 * 6. Lean-Week Savings Goal
 * Computes requiredWeeklySavings = remainingGoal / remainingWeeks (rounded up to whole rupees).
 */
export function calculateLeanWeekSavings({
  weeks = 4,
  expectedLowIncomePerWeek = 5000,
  essentialWeeklyExpenses = 12000,
  currentDesignatedReserve = 14000,
  weeklyContribution = 3500
}) {
  const numWeeks = Math.max(1, Number(weeks || 1));
  const lowIncome = Number(expectedLowIncomePerWeek || 0);
  const weeklyExpenses = Number(essentialWeeklyExpenses || 0);
  const currentReserve = Number(currentDesignatedReserve || 0);
  const contribution = Number(weeklyContribution || 0);

  const weeklyDeficit = Math.max(0, weeklyExpenses - lowIncome);
  const targetReserve = weeklyDeficit * numWeeks;
  const remainingGoal = Math.max(0, targetReserve - currentReserve);
  const requiredWeeklySavings = remainingGoal > 0 ? Math.ceil(remainingGoal / numWeeks) : 0;
  const effectiveContribution = contribution > 0 ? contribution : requiredWeeklySavings;

  const progressPct = targetReserve > 0 ? Math.min(100, Math.round((currentReserve / targetReserve) * 100)) : 100;
  const weeksToGoal = (effectiveContribution > 0 && remainingGoal > 0) ? Math.ceil(remainingGoal / effectiveContribution) : 0;

  return {
    numWeeks,
    remainingWeeks: numWeeks,
    expectedLowIncomePerWeek: lowIncome,
    essentialWeeklyExpenses: weeklyExpenses,
    weeklyDeficit,
    targetReserve,
    currentDesignatedReserve: currentReserve,
    remainingGoal,
    requiredWeeklySavings,
    weeklyContribution: contribution,
    progressPct,
    weeksToGoal,
    isFullyFunded: remainingGoal === 0
  };
}

/**
 * 7. Dynamic Financial Insights & Alerts Generator
 */
export function generateDashboardInsights({
  availableCash = 0,
  safetyBuffer = 25000,
  incomes = [],
  expenses = [],
  forecast = [],
  firstLowBufferDate = null,
  firstNegativeDate = null,
  currentDateStr = getTodayInTimezone(),
  language = 'en'
}) {
  const lang = normalizeLanguage(language);
  const isKn = lang === 'kn';
  const copy = getLocalizedInsightsCopy(lang);
  const classifiedBills = (expenses || []).map(e => classifyBillStatus(e, currentDateStr)).filter(Boolean);
  const overdueBills = classifiedBills.filter(e => e.isOverdue);
  const billsIn7Days = classifiedBills.filter(e => !e.isPaid && !e.isOverdue && e.daysUntilDue >= 0 && e.daysUntilDue <= 7);
  const confirmedUpcoming = (incomes || [])
    .map(i => classifyIncomeStatus(i, currentDateStr))
    .filter(i => i && i.status === 'confirmed' && !i.isOverdue);

  let primaryInsight = {
    title: isKn ? 'ನಗದು ಹರಿವು ಸ್ಥಿರವಾಗಿದೆ' : 'Cash Flow Stable',
    message: isKn
      ? 'ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಬ್ಯಾಲೆನ್ಸ್ ಮುಂದಿನ 14 ದಿನಗಳ ಯೋಜಿತ ಅಗತ್ಯ ವೆಚ್ಚಗಳನ್ನು ಆರಾಮವಾಗಿ ಪೂರೈಸುತ್ತದೆ.'
      : 'Your current balance comfortably covers all planned essential expenses over the next 14 days.',
    type: 'positive'
  };

  const detectedDeficitDate = firstNegativeDate || (forecast || []).find(f => (f.closingBalance ?? f.balance) < 0)?.date;
  const detectedLowBufferDate = firstLowBufferDate || (forecast || []).find(f => (f.closingBalance ?? f.balance) < safetyBuffer)?.date;

  if (availableCash < 0) {
    primaryInsight = {
      title: isKn ? 'ಪ್ರಸ್ತುತ ಬ್ಯಾಲೆನ್ಸ್ ಕೊರತೆಯಲ್ಲಿದೆ' : 'Current Balance Overdrawn',
      message: isKn
        ? `ನಿಮ್ಮ ಲಭ್ಯ ಬ್ಯಾಲೆನ್ಸ್ ಪ್ರಸ್ತುತ ${formatINR(availableCash)} ಆಗಿದೆ. ಮುಂದಿನ ಪಾವತಿಗಳಿಗಾಗಿ ಹಣವನ್ನು ಜಮಾ ಮಾಡಿ.`
        : `Your available balance is currently ${formatINR(availableCash)}. Deposit funds to cover upcoming obligations.`,
      type: 'danger'
    };
  } else if (overdueBills.length > 0) {
    const overdueTotal = overdueBills.reduce((s, b) => s + Number(b.amount || 0), 0);
    primaryInsight = {
      title: isKn ? `${overdueBills.length} ಬಿಲ್‌ಗಳು ಬಾಕಿ ಮೀರಿವೆ` : `${overdueBills.length} Bill${overdueBills.length > 1 ? 's' : ''} Overdue`,
      message: copy.overdueMessage({ overdueFmt: formatINR(overdueTotal) }),
      type: 'danger'
    };
  } else if (detectedDeficitDate) {
    primaryInsight = {
      title: copy.shortageTitle,
      message: copy.shortageMessage({ date: detectedDeficitDate }),
      type: 'danger'
    };
  } else if (detectedLowBufferDate) {
    primaryInsight = {
      title: copy.bufferWarningTitle,
      message: copy.bufferWarningMessage({ bufferFmt: formatINR(safetyBuffer), date: detectedLowBufferDate }),
      type: 'warning'
    };
  } else if (confirmedUpcoming.length > 0) {
    const nextInc = confirmedUpcoming.sort((a, b) => a.expectedDate.localeCompare(b.expectedDate))[0];
    primaryInsight = {
      title: copy.nextPayoutTitle,
      message: copy.nextPayoutMessage({ amtFmt: formatINR(nextInc.amount), title: nextInc.title, date: nextInc.expectedDate }),
      type: 'positive'
    };
  }

  const alerts = [];

  if (availableCash < 0) {
    alerts.push({
      id: 'alert_overdrawn',
      severity: 'critical',
      title: copy.alertOverdrawnTitle,
      description: copy.alertOverdrawnDesc({ amtFmt: formatINR(Math.abs(availableCash)) }),
      actionPage: 'income'
    });
  }

  if (overdueBills.length > 0 && alerts.length < 3) {
    const sortedOverdue = [...overdueBills].sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
    alerts.push({
      id: 'alert_overdue',
      severity: 'critical',
      title: copy.alertOverdueTitle,
      description: copy.alertOverdueDesc({ title: sortedOverdue[0].title, amtFmt: formatINR(sortedOverdue[0].amount), date: sortedOverdue[0].dueDate }),
      actionPage: 'expenses'
    });
  }

  if (firstNegativeDate && alerts.length < 3) {
    alerts.push({
      id: 'alert_shortage',
      severity: 'critical',
      title: copy.alertShortageTitle,
      description: copy.alertShortageDesc({ date: firstNegativeDate }),
      actionPage: 'simulator'
    });
  }

  if (billsIn7Days.length > 0 && alerts.length < 3) {
    const total7 = billsIn7Days.reduce((s, b) => s + Number(b.amount || 0), 0);
    alerts.push({
      id: 'alert_due_7days',
      severity: 'warning',
      title: copy.alertDue7Title({ count: billsIn7Days.length }),
      description: copy.alertDue7Desc({ amtFmt: formatINR(total7) }),
      actionPage: 'safe-to-spend'
    });
  }

  if (firstLowBufferDate && alerts.length < 3) {
    alerts.push({
      id: 'alert_buffer',
      severity: 'warning',
      title: copy.alertBufferTitle,
      description: copy.alertBufferDesc({ bufferFmt: formatINR(safetyBuffer), date: firstLowBufferDate }),
      actionPage: 'forecast'
    });
  }

  if (alerts.length === 0) {
    alerts.push({
      id: 'alert_lean_week',
      severity: 'info',
      title: copy.alertLeanOnTrackTitle,
      description: copy.alertLeanOnTrackDesc,
      actionPage: 'savings'
    });
  }

  return {
    primaryInsight,
    alerts: alerts.slice(0, 3)
  };
}

/**
 * Resolves/removes dynamic or legacy notifications tied to a settled/deleted record.
 */
export function resolveDynamicNotification(notifications = [], relatedRecordId) {
  if (!relatedRecordId) return notifications || [];
  return (notifications || []).filter(n => {
    if (!n) return false;
    if (n.relatedRecord === relatedRecordId) return false;
    if (n.id === `dyn_exp_${relatedRecordId}` || n.id === `dyn_inc_${relatedRecordId}`) return false;
    return true;
  });
}

/**
 * Synchronizes user notifications dynamically from actual bill dates, payment status,
 * overdue incomes, and lean-week savings progress.
 * Preserves admin broadcasts and existing read state for unchanged dynamic notifications.
 */
export function syncDynamicNotifications(data, currentDateStr = getTodayInTimezone(), languageOrProfile = 'en') {
  const existing = Array.isArray(data?.notifications) ? data.notifications : [];
  const expenses = Array.isArray(data?.expenses) ? data.expenses : [];
  const incomes = Array.isArray(data?.incomes) ? data.incomes : [];
  const prefs = data?.preferences || {};
  const leadDays = Number(prefs.billReminderLeadDays ?? 3);

  const rawLang = typeof languageOrProfile === 'string'
    ? languageOrProfile
    : (languageOrProfile?.preferredLanguage || prefs?.preferredLanguage || 'en');
  const lang = normalizeLanguage(rawLang || prefs?.preferredLanguage || 'en');
  const copy = getLocalizedNotificationsCopy(lang);

  const readStateMap = new Map(existing.map(n => [n.id, Boolean(n.isRead)]));
  const broadcasts = existing.filter(n => n && n.isBroadcast);

  // Respect disabled notifications and configured quiet hours cleanly without losing existing broadcasts
  if (prefs.notificationsEnabled === false || isWithinQuietHours(prefs)) {
    return broadcasts;
  }

  const dynamicList = [];

  // 1. Dynamic notifications for actual unpaid/overdue/upcoming bills
  expenses.forEach(exp => {
    const c = classifyBillStatus(exp, currentDateStr);
    if (!c || c.isPaid) return;

    const notifId = `dyn_exp_${c.id}`;
    if (c.isOverdue) {
      dynamicList.push({
        id: notifId,
        title: copy.overdueBillTitle({ title: c.title }),
        description: copy.overdueBillDesc({ title: c.title, amtFmt: formatINR(c.amount), date: c.dueDate, days: c.daysOverdue }),
        relatedRecord: c.id,
        date: currentDateStr,
        severity: 'critical',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'expenses'
      });
    } else if (c.isDueToday) {
      dynamicList.push({
        id: notifId,
        title: copy.billDueTodayTitle({ title: c.title }),
        description: copy.billDueTodayDesc({ title: c.title, amtFmt: formatINR(c.amount), date: c.dueDate }),
        relatedRecord: c.id,
        date: currentDateStr,
        severity: 'critical',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'expenses'
      });
    } else if (c.daysUntilDue >= 1 && c.daysUntilDue <= leadDays) {
      dynamicList.push({
        id: notifId,
        title: copy.billDueSoonTitle({ days: c.daysUntilDue }),
        description: copy.billDueSoonDesc({ title: c.title, amtFmt: formatINR(c.amount), date: c.dueDate }),
        relatedRecord: c.id,
        date: currentDateStr,
        severity: c.isEssential ? 'critical' : 'warning',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'expenses'
      });
    }
  });

  // 2. Dynamic notifications for overdue or imminent unreceived incomes
  incomes.forEach(inc => {
    const c = classifyIncomeStatus(inc, currentDateStr);
    if (!c || c.isReceived) return;

    const notifId = `dyn_inc_${c.id}`;
    if (c.isOverdue) {
      dynamicList.push({
        id: notifId,
        title: copy.overdueIncomeTitle({ title: c.title }),
        description: copy.overdueIncomeDesc({ amtFmt: formatINR(c.amount), date: c.expectedDate, days: c.daysOverdue }),
        relatedRecord: c.id,
        date: currentDateStr,
        severity: c.status === 'confirmed' ? 'warning' : 'info',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'income'
      });
    } else if (c.daysUntilExpected >= 0 && c.daysUntilExpected <= 7 && c.status === 'confirmed') {
      dynamicList.push({
        id: notifId,
        title: copy.confirmedIncomeSoonTitle,
        description: copy.confirmedIncomeSoonDesc({ title: c.title, amtFmt: formatINR(c.amount), date: c.expectedDate }),
        relatedRecord: c.id,
        date: currentDateStr,
        severity: 'info',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'simulator'
      });
    }
  });

  // 3. Daily & Monthly Spending Limit Alerts from actual paid expenses
  const paidExpenses = expenses.filter(e => e && e.status === 'paid');
  const todayPaidList = paidExpenses.filter(e => normalizeISODate(e.paidDate || e.dueDate) === currentDateStr);
  const todaySpend = todayPaidList.reduce((s, e) => s + Number(e.amount || 0), 0);
  const dailyLimit = Number(prefs.dailySpendingLimit || 0);
  if (dailyLimit > 0) {
    const notifId = `dyn_limit_daily_${currentDateStr}`;
    if (todaySpend > dailyLimit) {
      dynamicList.push({
        id: notifId,
        title: copy.dailyLimitExceededTitle,
        description: copy.dailyLimitExceededDesc({
          limitFmt: formatINR(dailyLimit),
          spentFmt: formatINR(todaySpend),
          overFmt: formatINR(todaySpend - dailyLimit)
        }),
        relatedRecord: 'daily_limit',
        date: currentDateStr,
        severity: 'critical',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'expenses'
      });
    } else {
      dynamicList.push({
        id: notifId,
        title: copy.dailyLimitRemainingTitle,
        description: copy.dailyLimitRemainingDesc({
          limitFmt: formatINR(dailyLimit),
          remFmt: formatINR(Math.max(0, dailyLimit - todaySpend))
        }),
        relatedRecord: 'daily_limit',
        date: currentDateStr,
        severity: (dailyLimit - todaySpend) <= dailyLimit * 0.2 ? 'warning' : 'info',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'expenses'
      });
    }
  }

  const currentMonth = currentDateStr.slice(0, 7);
  const monthPaidList = paidExpenses.filter(e => (normalizeISODate(e.paidDate || e.dueDate) || '').startsWith(currentMonth));
  const monthSpend = monthPaidList.reduce((s, e) => s + Number(e.amount || 0), 0);
  const monthlyBudget = Number(prefs.monthlyBudgetLimit || 0);
  if (monthlyBudget > 0 && monthSpend >= monthlyBudget * 0.8) {
    const notifId = `dyn_limit_monthly_${currentMonth}`;
    const pct = Math.round((monthSpend / monthlyBudget) * 100);
    dynamicList.push({
      id: notifId,
      title: copy.monthlyBudgetWarningTitle,
      description: copy.monthlyBudgetWarningDesc({
        spentFmt: formatINR(monthSpend),
        budgetFmt: formatINR(monthlyBudget),
        pct
      }),
      relatedRecord: 'monthly_limit',
      date: currentDateStr,
      severity: pct >= 100 ? 'critical' : 'warning',
      isRead: readStateMap.get(notifId) ?? false,
      actionPage: 'expenses'
    });
  }

  // 4. Unusual Spending Alert (only when sufficient baseline >= 4 paid entries exists)
  if (paidExpenses.length >= 4) {
    const amounts = paidExpenses.map(e => Number(e.amount || 0)).filter(a => a > 0).sort((a, b) => a - b);
    if (amounts.length >= 4) {
      const median = amounts[Math.floor(amounts.length / 2)];
      const largest = [...paidExpenses].sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0))[0];
      if (largest && median > 0 && Number(largest.amount) >= median * 2.5) {
        const notifId = `dyn_unusual_${largest.id}`;
        dynamicList.push({
          id: notifId,
          title: copy.unusualSpendTitle,
          description: copy.unusualSpendDesc({
            title: largest.title,
            amtFmt: formatINR(largest.amount),
            avgFmt: formatINR(median)
          }),
          relatedRecord: largest.id,
          date: currentDateStr,
          severity: 'warning',
          isRead: readStateMap.get(notifId) ?? false,
          actionPage: 'analyzer'
        });
      }
    }
  }

  // 5. Low Balance & Cash-Flow Threshold Warning
  const bankOffset = data?.bankConnection?.status === 'connected'
    ? Number(data.bankConnection.openingReconciliationBalance || 0)
    : 0;
  const bal = calculateCurrentBalance(
    Number(prefs.startingBalance ?? 0) + bankOffset,
    incomes,
    expenses,
    data?.leanSavings?.currentDesignatedReserve ?? 0
  );
  const lowThresh = Number(prefs.lowBalanceAlertThreshold || 0);
  if (lowThresh > 0 && bal.availableCash < lowThresh && (incomes.length > 0 || expenses.length > 0 || data?.bankConnection?.status === 'connected')) {
    const notifId = `dyn_cashflow_low_${currentDateStr}`;
    dynamicList.push({
      id: notifId,
      title: copy.cashFlowWarningTitle,
      description: copy.cashFlowWarningDesc({
        cashFmt: formatINR(bal.availableCash),
        thresholdFmt: formatINR(lowThresh)
      }),
      relatedRecord: 'cash_flow',
      date: currentDateStr,
      severity: 'warning',
      isRead: readStateMap.get(notifId) ?? false,
      actionPage: 'safe-to-spend'
    });
  }

  // 6. Dynamic Lean-Week Savings progress notification
  if (data?.leanSavings) {
    const sav = calculateLeanWeekSavings(data.leanSavings);
    if (sav.targetReserve > 0) {
      const notifId = 'dyn_sav_lean';
      dynamicList.push({
        id: notifId,
        title: copy.leanSavingsTitle,
        description: copy.leanSavingsDesc({
          reserveFmt: formatINR(sav.currentDesignatedReserve),
          pct: sav.progressPct,
          weeks: sav.numWeeks,
          targetFmt: formatINR(sav.targetReserve),
          weeklyFmt: formatINR(sav.requiredWeeklySavings)
        }),
        relatedRecord: 'lean_savings',
        date: currentDateStr,
        severity: 'info',
        isRead: readStateMap.get(notifId) ?? true,
        actionPage: 'savings'
      });
    }
  }

  // 7. Dynamic Morning Budget / Nightly Spending Summary (deduplicated per date)
  const hasAnyData = incomes.length > 0 || expenses.length > 0 || data?.bankConnection?.status === 'connected';
  if (hasAnyData) {
    const safeCalc = calculateSafeToSpend({
      availableCash: bal.availableCash,
      incomes,
      expenses,
      safetyBuffer: prefs.safetyBuffer ?? 0,
      horizonDays: prefs.defaultHorizonDays ?? 30,
      currentDateStr,
      scenario: prefs.defaultScenario ?? 'expected'
    });
    const unpaidCount = expenses.filter(e => e && e.status !== 'paid').length;
    const morningId = `dyn_summary_morning_${currentDateStr}`;
    dynamicList.push({
      id: morningId,
      title: copy.morningSummaryTitle,
      description: copy.morningSummaryDesc({
        cashFmt: formatINR(bal.availableCash),
        safeFmt: formatINR(safeCalc.safeToSpendToday),
        dueCount: unpaidCount
      }),
      relatedRecord: 'daily_summary',
      date: currentDateStr,
      severity: 'info',
      isRead: readStateMap.get(morningId) ?? true,
      actionPage: 'dashboard'
    });

    if (todayPaidList.length > 0 || monthSpend > 0) {
      const nightlyId = `dyn_summary_night_${currentDateStr}`;
      dynamicList.push({
        id: nightlyId,
        title: copy.nightlySummaryTitle,
        description: copy.nightlySummaryDesc({
          todayFmt: formatINR(todaySpend),
          monthFmt: formatINR(monthSpend),
          txCount: todayPaidList.length
        }),
        relatedRecord: 'nightly_summary',
        date: currentDateStr,
        severity: 'info',
        isRead: readStateMap.get(nightlyId) ?? true,
        actionPage: 'expenses'
      });
    }
  }

  return [...dynamicList, ...broadcasts];
}

/**
 * Authoritative backend financial snapshot builder.
 */
export function computeFinancialSnapshot(data, userProfile = {}) {
  const timezone = normalizeTimezone(userProfile?.timezone || data?.preferences?.timezone || DEFAULT_TIMEZONE);
  const currentDateStr = getTodayInTimezone(timezone);
  const preferences = data?.preferences || {};
  const language = normalizeLanguage(userProfile?.preferredLanguage || preferences?.preferredLanguage || 'en');
  const incomes = Array.isArray(data?.incomes) ? data.incomes : [];
  const expenses = Array.isArray(data?.expenses) ? data.expenses : [];
  const leanSavings = data?.leanSavings || {};

  const classifiedIncomes = incomes.map(i => classifyIncomeStatus(i, currentDateStr)).filter(Boolean);
  const classifiedExpenses = expenses.map(e => classifyBillStatus(e, currentDateStr)).filter(Boolean);

  const bankBalanceOffset = data?.bankConnection?.status === 'connected'
    ? Number(data.bankConnection.openingReconciliationBalance || 0)
    : 0;

  const balanceDetails = calculateCurrentBalance(
    Number(preferences.startingBalance ?? 0) + bankBalanceOffset,
    classifiedIncomes,
    classifiedExpenses,
    leanSavings.currentDesignatedReserve ?? 0
  );

  const safeToSpend = calculateSafeToSpend({
    availableCash: balanceDetails.availableCash,
    incomes: classifiedIncomes,
    expenses: classifiedExpenses,
    safetyBuffer: preferences.safetyBuffer ?? 0,
    horizonDays: preferences.defaultHorizonDays ?? 30,
    currentDateStr,
    scenario: preferences.defaultScenario ?? 'expected'
  });

  const standardForecast = generateCashFlowForecast({
    availableCash: balanceDetails.availableCash,
    incomes: classifiedIncomes,
    expenses: classifiedExpenses,
    safetyBuffer: preferences.safetyBuffer ?? 0,
    days: 30,
    startDateStr: currentDateStr,
    scenario: preferences.defaultScenario ?? 'expected'
  });

  const billRanking = rankBills(classifiedExpenses, balanceDetails.availableCash, currentDateStr);
  const leanWeekCalculations = calculateLeanWeekSavings(leanSavings);
  const dashboardInsights = generateDashboardInsights({
    availableCash: balanceDetails.availableCash,
    safetyBuffer: preferences.safetyBuffer ?? 0,
    incomes: classifiedIncomes,
    expenses: classifiedExpenses,
    forecast: standardForecast.forecast,
    firstLowBufferDate: standardForecast.firstLowBufferDate,
    firstNegativeDate: standardForecast.firstNegativeDate,
    currentDateStr,
    language
  });

  const upcomingBills = classifiedExpenses
    .filter(e => e.isUpcoming)
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  const overdueBills = classifiedExpenses
    .filter(e => e.isOverdue)
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));

  const sevenDaysLater = addDays(currentDateStr, 7);
  const upcomingBillsNext7Days = upcomingBills
    .filter(e => e.dueDate && e.dueDate >= currentDateStr && e.dueDate <= sevenDaysLater)
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);

  const confirmedUpcomingIncome = classifiedIncomes
    .filter(i => i.status === 'confirmed' && i.isUpcoming)
    .reduce((sum, i) => sum + Number(i.amount || 0), 0);

  const syncedNotifications = syncDynamicNotifications(
    { ...data, incomes: classifiedIncomes, expenses: classifiedExpenses },
    currentDateStr,
    language
  );

  return {
    currentDateStr,
    timezone,
    language,
    classifiedIncomes,
    classifiedExpenses,
    balanceDetails,
    safeToSpend,
    standardForecast,
    billRanking,
    leanWeekCalculations,
    dashboardInsights,
    upcomingBills,
    overdueBills,
    upcomingBillsNext7Days,
    confirmedUpcomingIncome,
    syncedNotifications
  };
}
