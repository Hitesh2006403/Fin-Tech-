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
  let runningBalance = Number(availableCash || 0);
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

    if (i === 1 && simUnexpectedExpense > 0) {
      dayExpenses.push({
        id: 'sim_unexpected',
        title: 'Unexpected Expense (Simulated)',
        amount: simUnexpectedExpense,
        isEssential: true,
        category: 'Emergency'
      });
      runningBalance -= simUnexpectedExpense;
    }

    processedIncomes.forEach(inc => {
      if (inc.status === 'received') return;
      if (inc.expectedDate === currentDate) {
        if (inc.status === 'confirmed') {
          if (scenario === 'expected' || scenario === 'optimistic') {
            dayIncomes.push(inc);
            runningBalance += inc.effectiveAmount;
          }
        } else if (inc.status === 'uncertain') {
          if (scenario === 'optimistic') {
            dayIncomes.push(inc);
            runningBalance += inc.effectiveAmount;
          }
        }
      }
    });

    normalizedExpenses.forEach(exp => {
      if (exp.status !== 'paid' && exp.dueDate === currentDate) {
        dayExpenses.push(exp);
        runningBalance -= Number(exp.amount || 0);
      }
    });

    const isBelowBuffer = runningBalance < safetyBuffer;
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
      closingBalance: runningBalance,
      incomes: dayIncomes,
      expenses: dayExpenses,
      isBelowBuffer,
      isNegative,
      status
    });
  }

  return {
    forecast,
    minimumBalance,
    firstLowBufferDate,
    firstNegativeDate,
    maxShortfall,
    daysBelowBuffer,
    daysNegative,
    safetyBuffer: Number(safetyBuffer || 0),
    startingBalance: Number(availableCash || 0),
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
  const baseline = generateCashFlowForecast({
    availableCash,
    incomes,
    expenses,
    safetyBuffer,
    days: 45,
    startDateStr,
    scenario
  });

  const simulated = generateCashFlowForecast({
    availableCash,
    incomes,
    expenses,
    safetyBuffer,
    days: 45,
    startDateStr,
    scenario,
    delayConfig
  });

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
      detail: `Balance drops below ${formatINR(safetyBuffer)} safety cushion starting ${simulated.firstLowBufferDate}.`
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
    contributingBills,
    recommendations,
    delayedIncomeId: delayConfig.incomeId,
    delayDays: delayConfig.delayDays,
    unexpectedExpense: delayConfig.unexpectedExpense
  };
}

/**
 * 5. Smart Bill Prioritization Engine
 */
export function rankBills(expenses = [], availableCash = 0, currentDateStr = getTodayInTimezone()) {
  const unpaid = (expenses || []).filter(exp => exp && exp.status !== 'paid');

  const scoredBills = unpaid.map(bill => {
    let score = 0;
    const reasons = [];
    const dueDate = normalizeISODate(bill.dueDate) || currentDateStr;
    const daysUntilDue = diffInDays(currentDateStr, dueDate);
    const isOverdue = daysUntilDue < 0;

    if (isOverdue) {
      score += 100 + Math.abs(daysUntilDue) * 5;
      reasons.push(`Overdue by ${Math.abs(daysUntilDue)} days`);
    } else if (daysUntilDue <= 3) {
      score += 70;
      reasons.push(`Due in ${daysUntilDue === 0 ? 'today' : daysUntilDue + ' days'}`);
    } else if (daysUntilDue <= 7) {
      score += 40;
      reasons.push(`Due in ${daysUntilDue} days`);
    } else {
      score += 10;
      reasons.push(`Due on ${dueDate}`);
    }

    if (bill.category === 'EMI or loan' || bill.category === 'Rent') {
      score += 50;
      reasons.push('High-risk debt/housing obligation with severe credit impact');
    }

    if (bill.isEssential) {
      score += 30;
      reasons.push('Essential living obligation');
    } else {
      reasons.push('Discretionary expense');
    }

    const lateFee = Number(bill.lateFee || 0);
    if (lateFee > 0) {
      score += 25;
      reasons.push(`Late penalty of ${formatINR(lateFee)} applies if missed`);
    }

    const gracePeriod = Number(bill.gracePeriod || 0);
    if (gracePeriod > 0) {
      score -= 10;
      reasons.push(`${gracePeriod}-day grace period available`);
    }

    let priority = 'low';
    if (score >= 120 || isOverdue) priority = 'critical';
    else if (score >= 80) priority = 'high';
    else if (score >= 40) priority = 'medium';

    const postPaymentBalance = availableCash - Number(bill.amount || 0);

    let suggestedAction = 'Schedule payment';
    if (priority === 'critical') suggestedAction = 'Pay immediately today';
    else if (priority === 'high') suggestedAction = 'Pay before due date to prevent penalty';
    else if (gracePeriod > 0 && daysUntilDue <= 0) suggestedAction = `Utilize ${gracePeriod}-day grace window safely`;
    else if (priority === 'low') suggestedAction = 'Defer if cash buffer is strained';

    return {
      ...bill,
      dueDate,
      score,
      priority,
      reasons,
      daysUntilDue,
      isOverdue,
      postPaymentBalance,
      suggestedAction
    };
  });

  scoredBills.sort((a, b) => b.score - a.score);

  const topRecommendations = [];
  const criticalBills = scoredBills.filter(b => b.priority === 'critical');
  const highBills = scoredBills.filter(b => b.priority === 'high');

  if (criticalBills.length > 0) {
    topRecommendations.push({
      title: `Settle ${criticalBills.length} Critical Bill${criticalBills.length > 1 ? 's' : ''}`,
      detail: `Prioritize ${criticalBills.map(b => b.title).join(', ')} to avoid late fees and protect credit standing.`,
      type: 'critical'
    });
  }

  if (highBills.length > 0) {
    topRecommendations.push({
      title: `Plan for ${highBills.length} Upcoming Essential Bill${highBills.length > 1 ? 's' : ''}`,
      detail: `${highBills[0].title} (${formatINR(highBills[0].amount)}) is due shortly.`,
      type: 'warning'
    });
  }

  const deferrable = scoredBills.filter(b => b.priority === 'low');
  if (deferrable.length > 0) {
    topRecommendations.push({
      title: `Defer ${deferrable.length} Discretionary Commitment${deferrable.length > 1 ? 's' : ''}`,
      detail: `Postponing ${deferrable[0].title} saves ${formatINR(deferrable[0].amount)} until your next confirmed invoice arrives.`,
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
  currentDateStr = getTodayInTimezone()
}) {
  const classifiedBills = (expenses || []).map(e => classifyBillStatus(e, currentDateStr)).filter(Boolean);
  const overdueBills = classifiedBills.filter(e => e.isOverdue);
  const billsIn7Days = classifiedBills.filter(e => !e.isPaid && !e.isOverdue && e.daysUntilDue >= 0 && e.daysUntilDue <= 7);
  const confirmedUpcoming = (incomes || [])
    .map(i => classifyIncomeStatus(i, currentDateStr))
    .filter(i => i && i.status === 'confirmed' && !i.isOverdue);

  let primaryInsight = {
    title: 'Cash Flow Stable',
    message: 'Your current balance comfortably covers all planned essential expenses over the next 14 days.',
    type: 'positive'
  };

  const detectedDeficitDate = firstNegativeDate || (forecast || []).find(f => (f.closingBalance ?? f.balance) < 0)?.date;
  const detectedLowBufferDate = firstLowBufferDate || (forecast || []).find(f => (f.closingBalance ?? f.balance) < safetyBuffer)?.date;

  if (availableCash < 0) {
    primaryInsight = {
      title: 'Current Balance Overdrawn',
      message: `Your available balance is currently ${formatINR(availableCash)}. Deposit funds to cover upcoming obligations.`,
      type: 'danger'
    };
  } else if (overdueBills.length > 0) {
    const overdueTotal = overdueBills.reduce((s, b) => s + Number(b.amount || 0), 0);
    primaryInsight = {
      title: `${overdueBills.length} Bill${overdueBills.length > 1 ? 's' : ''} Overdue`,
      message: `You have overdue commitments totaling ${formatINR(overdueTotal)}. Settle immediately to avoid penalties.`,
      type: 'danger'
    };
  } else if (detectedDeficitDate) {
    primaryInsight = {
      title: 'Projected Cash Shortage',
      message: `Your balance is projected to fall into deficit on ${detectedDeficitDate}. Delay non-essential bills or expedite client invoices.`,
      type: 'danger'
    };
  } else if (detectedLowBufferDate) {
    primaryInsight = {
      title: 'Buffer Warning',
      message: `Your balance may fall below your ${formatINR(safetyBuffer)} safety buffer on ${detectedLowBufferDate}.`,
      type: 'warning'
    };
  } else if (confirmedUpcoming.length > 0) {
    const nextInc = confirmedUpcoming.sort((a, b) => a.expectedDate.localeCompare(b.expectedDate))[0];
    primaryInsight = {
      title: 'Next Confirmed Payout',
      message: `${formatINR(nextInc.amount)} from ${nextInc.title} expected on ${nextInc.expectedDate}.`,
      type: 'positive'
    };
  }

  const alerts = [];

  if (availableCash < 0) {
    alerts.push({
      id: 'alert_overdrawn',
      severity: 'critical',
      title: 'Account Overdrawn',
      description: `Immediate shortfall of ${formatINR(Math.abs(availableCash))}. Review expenses immediately.`,
      actionPage: 'income'
    });
  }

  if (overdueBills.length > 0 && alerts.length < 3) {
    const sortedOverdue = [...overdueBills].sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
    alerts.push({
      id: 'alert_overdue',
      severity: 'critical',
      title: 'Overdue Payment Required',
      description: `${sortedOverdue[0].title} (${formatINR(sortedOverdue[0].amount)}) was due on ${sortedOverdue[0].dueDate}.`,
      actionPage: 'expenses'
    });
  }

  if (firstNegativeDate && alerts.length < 3) {
    alerts.push({
      id: 'alert_shortage',
      severity: 'critical',
      title: 'Projected Cash Deficit',
      description: `Deficit projected on ${firstNegativeDate}. Simulate payment delays to test survival.`,
      actionPage: 'simulator'
    });
  }

  if (billsIn7Days.length > 0 && alerts.length < 3) {
    const total7 = billsIn7Days.reduce((s, b) => s + Number(b.amount || 0), 0);
    alerts.push({
      id: 'alert_due_7days',
      severity: 'warning',
      title: `${billsIn7Days.length} Bills Due in 7 Days`,
      description: `Total ${formatINR(total7)} due. Check Safe-to-Spend before making discretionary purchases.`,
      actionPage: 'safe-to-spend'
    });
  }

  if (firstLowBufferDate && alerts.length < 3) {
    alerts.push({
      id: 'alert_buffer',
      severity: 'warning',
      title: 'Safety Buffer Depletion',
      description: `Reserves dip below ${formatINR(safetyBuffer)} safety threshold on ${firstLowBufferDate}.`,
      actionPage: 'forecast'
    });
  }

  if (alerts.length === 0) {
    alerts.push({
      id: 'alert_lean_week',
      severity: 'info',
      title: 'Lean-Week Savings on Track',
      description: 'Your reserves are healthy. Consider allocating extra surplus into your emergency buffer.',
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
export function syncDynamicNotifications(data, currentDateStr = getTodayInTimezone()) {
  const existing = Array.isArray(data?.notifications) ? data.notifications : [];
  const expenses = Array.isArray(data?.expenses) ? data.expenses : [];
  const incomes = Array.isArray(data?.incomes) ? data.incomes : [];
  const prefs = data?.preferences || {};
  const leadDays = Number(prefs.billReminderLeadDays ?? 3);

  const readStateMap = new Map(existing.map(n => [n.id, Boolean(n.isRead)]));
  const broadcasts = existing.filter(n => n && n.isBroadcast);

  const dynamicList = [];

  // 1. Dynamic notifications for actual unpaid/overdue/upcoming bills
  expenses.forEach(exp => {
    const c = classifyBillStatus(exp, currentDateStr);
    if (!c || c.isPaid) return;

    const notifId = `dyn_exp_${c.id}`;
    if (c.isOverdue) {
      dynamicList.push({
        id: notifId,
        title: `Overdue Bill: ${c.title}`,
        description: `${c.title} of ${formatINR(c.amount)} was due on ${c.dueDate} (${c.daysOverdue} day${c.daysOverdue === 1 ? '' : 's'} overdue).`,
        relatedRecord: c.id,
        date: currentDateStr,
        severity: 'critical',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'expenses'
      });
    } else if (c.isDueToday) {
      dynamicList.push({
        id: notifId,
        title: `Bill Due Today: ${c.title}`,
        description: `${c.title} of ${formatINR(c.amount)} is due today (${c.dueDate}).`,
        relatedRecord: c.id,
        date: currentDateStr,
        severity: 'critical',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'expenses'
      });
    } else if (c.daysUntilDue >= 1 && c.daysUntilDue <= leadDays) {
      dynamicList.push({
        id: notifId,
        title: `Bill Due in ${c.daysUntilDue} Day${c.daysUntilDue === 1 ? '' : 's'}`,
        description: `${c.title} of ${formatINR(c.amount)} is due on ${c.dueDate}.`,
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
        title: `Overdue Income: ${c.title}`,
        description: `Expected ${formatINR(c.amount)} on ${c.expectedDate} (${c.daysOverdue} day${c.daysOverdue === 1 ? '' : 's'} overdue). Follow up or simulate delay.`,
        relatedRecord: c.id,
        date: currentDateStr,
        severity: c.status === 'confirmed' ? 'warning' : 'info',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'income'
      });
    } else if (c.daysUntilExpected >= 0 && c.daysUntilExpected <= 7 && c.status === 'confirmed') {
      dynamicList.push({
        id: notifId,
        title: 'Confirmed Invoice Approaching',
        description: `${c.title} (${formatINR(c.amount)}) expected on ${c.expectedDate}. Track in Delay Simulator.`,
        relatedRecord: c.id,
        date: currentDateStr,
        severity: 'info',
        isRead: readStateMap.get(notifId) ?? false,
        actionPage: 'simulator'
      });
    }
  });

  // 3. Dynamic Lean-Week Savings progress notification
  if (data?.leanSavings) {
    const sav = calculateLeanWeekSavings(data.leanSavings);
    if (sav.targetReserve > 0) {
      const notifId = 'dyn_sav_lean';
      dynamicList.push({
        id: notifId,
        title: 'Lean-Week Savings Update',
        description: `Your designated reserve is ${formatINR(sav.currentDesignatedReserve)} (${sav.progressPct}% of your ${sav.numWeeks}-week target of ${formatINR(sav.targetReserve)}). Required: ${formatINR(sav.requiredWeeklySavings)}/week.`,
        relatedRecord: 'lean_savings',
        date: currentDateStr,
        severity: 'info',
        isRead: readStateMap.get(notifId) ?? true,
        actionPage: 'savings'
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
  const incomes = Array.isArray(data?.incomes) ? data.incomes : [];
  const expenses = Array.isArray(data?.expenses) ? data.expenses : [];
  const leanSavings = data?.leanSavings || {};

  const classifiedIncomes = incomes.map(i => classifyIncomeStatus(i, currentDateStr)).filter(Boolean);
  const classifiedExpenses = expenses.map(e => classifyBillStatus(e, currentDateStr)).filter(Boolean);

  const balanceDetails = calculateCurrentBalance(
    preferences.startingBalance ?? 45000,
    classifiedIncomes,
    classifiedExpenses,
    leanSavings.currentDesignatedReserve ?? 0
  );

  const safeToSpend = calculateSafeToSpend({
    availableCash: balanceDetails.availableCash,
    incomes: classifiedIncomes,
    expenses: classifiedExpenses,
    safetyBuffer: preferences.safetyBuffer ?? 25000,
    horizonDays: preferences.defaultHorizonDays ?? 30,
    currentDateStr,
    scenario: preferences.defaultScenario ?? 'expected'
  });

  const standardForecast = generateCashFlowForecast({
    availableCash: balanceDetails.availableCash,
    incomes: classifiedIncomes,
    expenses: classifiedExpenses,
    safetyBuffer: preferences.safetyBuffer ?? 25000,
    days: 30,
    startDateStr: currentDateStr,
    scenario: preferences.defaultScenario ?? 'expected'
  });

  const billRanking = rankBills(classifiedExpenses, balanceDetails.availableCash, currentDateStr);
  const leanWeekCalculations = calculateLeanWeekSavings(leanSavings);
  const dashboardInsights = generateDashboardInsights({
    availableCash: balanceDetails.availableCash,
    safetyBuffer: preferences.safetyBuffer ?? 25000,
    incomes: classifiedIncomes,
    expenses: classifiedExpenses,
    forecast: standardForecast.forecast,
    firstLowBufferDate: standardForecast.firstLowBufferDate,
    firstNegativeDate: standardForecast.firstNegativeDate,
    currentDateStr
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
    currentDateStr
  );

  return {
    currentDateStr,
    timezone,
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
