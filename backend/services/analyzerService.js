import {
  DEFAULT_TIMEZONE,
  normalizeTimezone,
  getTodayInTimezone,
  normalizeISODate,
  formatINR,
  diffInDays,
  classifyBillStatus,
  classifyIncomeStatus,
  calculateCurrentBalance,
  calculateSafeToSpend,
  calculateLeanWeekSavings
} from './financialService.js';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function formatMonthLabel(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || 'Unknown';
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  return `${MONTH_NAMES[idx] || m} ${y}`;
}

function normalizeTitleKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isWithinDateRange(dateStr, startDate, endDate, month) {
  if (!dateStr) {
    // Exclude undated records only when explicit date/month filter is requested
    return !startDate && !endDate && (!month || month === 'all');
  }
  if (month && month !== 'all' && !dateStr.startsWith(month)) return false;
  if (startDate && dateStr < startDate) return false;
  if (endDate && dateStr > endDate) return false;
  return true;
}

/**
 * Authoritative deterministic Personal Finance Analysis Engine.
 * Reuses FinSight financialService.js as the single source of truth;
 * never delegates arithmetic to an LLM and never fabricates missing figures.
 */
export function analyzeUserFinances({
  financialData = {},
  userProfile = {},
  filters = {}
}) {
  const timezone = normalizeTimezone(userProfile?.timezone || financialData?.preferences?.timezone || DEFAULT_TIMEZONE);
  const language = String(userProfile?.preferredLanguage || financialData?.preferences?.preferredLanguage || 'en')
    .toLowerCase()
    .startsWith('kn')
    ? 'kn'
    : 'en';
  const currentDateStr = getTodayInTimezone(timezone);
  const preferences = financialData?.preferences || {};
  const leanSavingsRaw = financialData?.leanSavings || financialData?.savingsGoals || {};

  const startDate = filters?.startDate ? normalizeISODate(filters.startDate, timezone) : null;
  const endDate = filters?.endDate ? normalizeISODate(filters.endDate, timezone) : null;
  const monthFilter = filters?.month && filters.month !== 'all' ? String(filters.month).trim() : 'all';
  const scenario = ['conservative', 'expected', 'optimistic'].includes(filters?.scenario)
    ? filters.scenario
    : (preferences.defaultScenario || 'expected');

  const rawIncomes = Array.isArray(financialData?.incomes) ? financialData.incomes : [];
  const rawExpenses = Array.isArray(financialData?.expenses) ? financialData.expenses : [];
  const rawTransactions = Array.isArray(financialData?.transactions) ? financialData.transactions : [];
  const bankConnection = financialData?.bankConnection || null;
  const rawBankAudit = Array.isArray(financialData?.bankAuditTransactions) ? financialData.bankAuditTransactions : [];
  const isBankConnected = bankConnection?.status === 'connected';
  const bankBalanceOffset = isBankConnected ? Number(bankConnection?.openingReconciliationBalance || 0) : 0;

  const dataQuality = {
    missingDatesCount: 0,
    missingCategoriesCount: 0,
    duplicateRecordsDetected: 0,
    negativeAdjustmentsCount: 0
  };

  // Deduplicate exact duplicate entries (same date + normalized title + amount + flow type)
  const seenIncomeFingerprints = new Set();
  const seenExpenseFingerprints = new Set();

  const normalizedIncomes = [];
  for (const item of rawIncomes) {
    if (!item) continue;
    const classified = classifyIncomeStatus(item, currentDateStr);
    const effectiveDate = classified.status === 'received'
      ? (normalizeISODate(classified.actualDate, timezone) || normalizeISODate(classified.expectedDate, timezone))
      : normalizeISODate(classified.expectedDate, timezone);

    if (!effectiveDate) dataQuality.missingDatesCount += 1;

    const amount = Number(classified.amount);
    if (Number.isNaN(amount)) continue;

    const fp = `${effectiveDate || 'nodate'}|${normalizeTitleKey(classified.title)}|${round2(amount)}|${classified.status}`;
    if (seenIncomeFingerprints.has(fp) && !classified.id) {
      dataQuality.duplicateRecordsDetected += 1;
      continue;
    }
    seenIncomeFingerprints.add(fp);

    normalizedIncomes.push({
      ...classified,
      amount,
      effectiveDate,
      monthKey: effectiveDate ? effectiveDate.slice(0, 7) : null
    });
  }

  const normalizedExpenses = [];
  const refunds = [];

  for (const item of rawExpenses) {
    if (!item) continue;
    const classified = classifyBillStatus(item, currentDateStr);
    const effectiveDate = classified.status === 'paid'
      ? (normalizeISODate(classified.paidDate, timezone) || normalizeISODate(classified.dueDate, timezone))
      : normalizeISODate(classified.dueDate, timezone);

    if (!effectiveDate) dataQuality.missingDatesCount += 1;

    const category = String(classified.category || '').trim() || 'Uncategorized';
    if (!classified.category || !String(classified.category).trim()) {
      dataQuality.missingCategoriesCount += 1;
    }

    const amount = Number(classified.amount);
    if (Number.isNaN(amount)) continue;

    const fp = `${effectiveDate || 'nodate'}|${normalizeTitleKey(classified.title)}|${round2(amount)}|${classified.status}`;
    if (seenExpenseFingerprints.has(fp) && !classified.id) {
      dataQuality.duplicateRecordsDetected += 1;
      continue;
    }
    seenExpenseFingerprints.add(fp);

    if (amount < 0 || category.toLowerCase() === 'refund') {
      dataQuality.negativeAdjustmentsCount += 1;
      refunds.push({
        id: classified.id || null,
        title: classified.title || 'Refund / Credit Adjustment',
        category,
        amount: Math.abs(amount),
        date: effectiveDate
      });
      continue;
    }

    normalizedExpenses.push({
      ...classified,
      category,
      amount,
      effectiveDate,
      monthKey: effectiveDate ? effectiveDate.slice(0, 7) : null,
      isEssential: Boolean(classified.isEssential)
    });
  }

  // Merge strictly standalone manual transactions (ignore any record-linked tx rows, including orphans from deleted incomes/expenses)
  for (const tx of rawTransactions) {
    if (!tx) continue;
    if (tx.relatedRecordId || /^tx_(income|expense)_/i.test(String(tx.id || ''))) continue;
    if (tx.type === 'savings_deposit' || tx.type === 'savings_withdrawal') continue;

    const txDate = normalizeISODate(tx.transactionDate, timezone);
    const amount = Number(tx.amount);
    if (Number.isNaN(amount)) continue;

    if (tx.type === 'income') {
      if (amount < 0) {
        dataQuality.negativeAdjustmentsCount += 1;
        continue;
      }
      normalizedIncomes.push({
        id: tx.id,
        title: tx.title || 'Recorded Income',
        source: tx.category || 'Income',
        amount,
        expectedDate: txDate,
        actualDate: txDate,
        effectiveDate: txDate,
        monthKey: txDate ? txDate.slice(0, 7) : null,
        status: 'received',
        isReceived: true,
        isOverdue: false,
        isUpcoming: false
      });
    } else if (tx.type === 'expense') {
      if (amount < 0) {
        dataQuality.negativeAdjustmentsCount += 1;
        refunds.push({
          id: tx.id,
          title: tx.title || 'Refund',
          category: tx.category || 'Refund',
          amount: Math.abs(amount),
          date: txDate
        });
        continue;
      }
      normalizedExpenses.push({
        id: tx.id,
        title: tx.title || 'Recorded Expense',
        category: String(tx.category || '').trim() || 'Uncategorized',
        amount,
        dueDate: txDate,
        paidDate: txDate,
        effectiveDate: txDate,
        monthKey: txDate ? txDate.slice(0, 7) : null,
        status: 'paid',
        isPaid: true,
        isOverdue: false,
        isUpcoming: false,
        isEssential: true
      });
    }
  }

  // Apply requested date/month filters
  const filteredIncomes = normalizedIncomes.filter(i => isWithinDateRange(i.effectiveDate, startDate, endDate, monthFilter));
  const filteredExpenses = normalizedExpenses.filter(e => isWithinDateRange(e.effectiveDate, startDate, endDate, monthFilter));
  const filteredRefunds = refunds.filter(r => isWithinDateRange(r.date, startDate, endDate, monthFilter));
  const filteredBankAudit = rawBankAudit.filter(tx => {
    const d = normalizeISODate(tx?.txDate, timezone);
    return isWithinDateRange(d, startDate, endDate, monthFilter);
  });

  // Unfiltered live liquidity metrics (authoritative FinSight engine including connected bank opening reconciliation)
  const balanceDetails = calculateCurrentBalance(
    Number(preferences.startingBalance ?? 0) + bankBalanceOffset,
    normalizedIncomes,
    normalizedExpenses,
    leanSavingsRaw.currentDesignatedReserve ?? 0
  );

  const safeToSpend = calculateSafeToSpend({
    availableCash: balanceDetails.availableCash,
    incomes: normalizedIncomes,
    expenses: normalizedExpenses,
    safetyBuffer: preferences.safetyBuffer ?? 25000,
    horizonDays: preferences.defaultHorizonDays ?? 30,
    currentDateStr,
    scenario
  });

  const leanWeekCalculations = calculateLeanWeekSavings(leanSavingsRaw);

  // Separate Actual vs Pipeline/Committed totals strictly
  const receivedIncomes = filteredIncomes.filter(i => i.status === 'received');
  const confirmedIncomes = filteredIncomes.filter(i => i.status === 'confirmed');
  const uncertainIncomes = filteredIncomes.filter(i => i.status === 'uncertain');

  const paidExpenses = filteredExpenses.filter(e => e.status === 'paid');
  const unpaidExpenses = filteredExpenses.filter(e => e.status !== 'paid');
  const overdueExpenses = filteredExpenses.filter(e => e.isOverdue);

  const totalIncomeActual = round2(receivedIncomes.reduce((s, i) => s + i.amount, 0));
  const confirmedIncomeTotal = round2(confirmedIncomes.reduce((s, i) => s + i.amount, 0));
  const uncertainIncomeTotal = round2(uncertainIncomes.reduce((s, i) => s + i.amount, 0));
  const totalRefunds = round2(filteredRefunds.reduce((s, r) => s + r.amount, 0));

  const grossPaidExpenses = round2(paidExpenses.reduce((s, e) => s + e.amount, 0));
  const totalExpensesActual = round2(Math.max(0, grossPaidExpenses - totalRefunds));
  const unpaidExpensesTotal = round2(unpaidExpenses.reduce((s, e) => s + e.amount, 0));
  const overdueExpensesTotal = round2(overdueExpenses.reduce((s, e) => s + e.amount, 0));
  const totalCommittedExpenses = round2(totalExpensesActual + unpaidExpensesTotal);

  // Core ratios (Actual Cash Performance)
  const netSavings = round2(totalIncomeActual - totalExpensesActual);
  const savingsRate = totalIncomeActual > 0
    ? round1((netSavings / totalIncomeActual) * 100)
    : null;
  const expenseToIncomeRatio = totalIncomeActual > 0
    ? round1((totalExpensesActual / totalIncomeActual) * 100)
    : null;

  // Date span & averages for active filtered window
  const allDates = [
    ...filteredIncomes.map(i => i.effectiveDate),
    ...filteredExpenses.map(e => e.effectiveDate)
  ].filter(Boolean).sort();

  const distinctMonthsSet = new Set(
    [...filteredIncomes, ...filteredExpenses].map(x => x.monthKey).filter(Boolean)
  );
  const activeMonthCount = distinctMonthsSet.size || (filteredIncomes.length + filteredExpenses.length > 0 ? 1 : 0);

  let activeSpanDays = 0;
  if (startDate && endDate && endDate >= startDate) {
    activeSpanDays = Math.max(1, diffInDays(startDate, endDate) + 1);
  } else if (allDates.length > 0) {
    activeSpanDays = Math.max(1, diffInDays(allDates[0], allDates[allDates.length - 1]) + 1);
  }

  const dailyAverageExpenses = activeSpanDays > 0 ? round2(totalExpensesActual / activeSpanDays) : 0;
  const monthlyAverageExpenses = activeMonthCount > 0 ? round2(totalExpensesActual / activeMonthCount) : 0;
  const monthlyAverageIncome = activeMonthCount > 0 ? round2(totalIncomeActual / activeMonthCount) : 0;
  const monthlySurplusOrDeficit = round2(monthlyAverageIncome - monthlyAverageExpenses);

  // Category-wise breakdown (includes paid vs unpaid breakdown cleanly)
  const categoryMap = new Map();
  for (const exp of filteredExpenses) {
    const key = exp.category || 'Uncategorized';
    if (!categoryMap.has(key)) {
      categoryMap.set(key, {
        category: key,
        paidAmount: 0,
        unpaidAmount: 0,
        totalAmount: 0,
        essentialAmount: 0,
        discretionaryAmount: 0,
        count: 0
      });
    }
    const entry = categoryMap.get(key);
    entry.count += 1;
    if (exp.status === 'paid') {
      entry.paidAmount = round2(entry.paidAmount + exp.amount);
    } else {
      entry.unpaidAmount = round2(entry.unpaidAmount + exp.amount);
    }
    entry.totalAmount = round2(entry.totalAmount + exp.amount);
    if (exp.isEssential) {
      entry.essentialAmount = round2(entry.essentialAmount + exp.amount);
    } else {
      entry.discretionaryAmount = round2(entry.discretionaryAmount + exp.amount);
    }
  }

  // Category Percentages = (Category Expenses / Total Expenses) * 100
  // Use Paid expenses as primary basis when Paid > 0, else fall back to total committed expenses so unpaid-only months still show category shares clearly labeled
  const categoryDenominator = grossPaidExpenses > 0 ? grossPaidExpenses : totalCommittedExpenses;
  const categoryBasis = grossPaidExpenses > 0 ? 'actual_paid' : (totalCommittedExpenses > 0 ? 'committed_unpaid' : 'none');

  const categoryBreakdown = Array.from(categoryMap.values())
    .map(c => {
      const basisAmount = categoryBasis === 'actual_paid' ? c.paidAmount : c.totalAmount;
      return {
        ...c,
        amount: round2(basisAmount),
        percentage: categoryDenominator > 0 ? round1((basisAmount / categoryDenominator) * 100) : 0,
        committedPercentage: totalCommittedExpenses > 0 ? round1((c.totalAmount / totalCommittedExpenses) * 100) : 0
      };
    })
    .filter(c => c.totalAmount > 0)
    .sort((a, b) => b.amount - a.amount || b.totalAmount - a.totalAmount);

  const highestSpendingCategory = categoryBreakdown.length > 0
    ? {
        category: categoryBreakdown[0].category,
        amount: categoryBreakdown[0].amount > 0 ? categoryBreakdown[0].amount : categoryBreakdown[0].totalAmount,
        totalCommitted: categoryBreakdown[0].totalAmount,
        percentage: categoryBreakdown[0].percentage || categoryBreakdown[0].committedPercentage,
        basis: categoryBasis
      }
    : null;

  const currentMonthKey = currentDateStr.slice(0, 7);
  const currentMonthCategoryMap = new Map();
  for (const exp of normalizedExpenses) {
    if (!exp.effectiveDate || !exp.effectiveDate.startsWith(currentMonthKey)) continue;
    const key = exp.category || 'Uncategorized';
    if (!currentMonthCategoryMap.has(key)) {
      currentMonthCategoryMap.set(key, {
        category: key,
        paidAmount: 0,
        unpaidAmount: 0,
        totalAmount: 0,
        count: 0,
        paidCount: 0
      });
    }
    const bucket = currentMonthCategoryMap.get(key);
    bucket.count += 1;
    bucket.totalAmount = round2(bucket.totalAmount + exp.amount);
    if (exp.status === 'paid') {
      bucket.paidAmount = round2(bucket.paidAmount + exp.amount);
      bucket.paidCount += 1;
    } else {
      bucket.unpaidAmount = round2(bucket.unpaidAmount + exp.amount);
    }
  }
  const currentMonthCategoryBreakdown = Array.from(currentMonthCategoryMap.values())
    .sort((a, b) => b.paidAmount - a.paidAmount || b.totalAmount - a.totalAmount);

  // Essential vs Discretionary breakdown
  const essentialActual = round2(paidExpenses.filter(e => e.isEssential).reduce((s, e) => s + e.amount, 0));
  const discretionaryActual = round2(paidExpenses.filter(e => !e.isEssential).reduce((s, e) => s + e.amount, 0));
  const essentialCommitted = round2(filteredExpenses.filter(e => e.isEssential).reduce((s, e) => s + e.amount, 0));
  const discretionaryCommitted = round2(filteredExpenses.filter(e => !e.isEssential).reduce((s, e) => s + e.amount, 0));

  const essentialTotalForPct = (essentialActual + discretionaryActual) > 0
    ? essentialActual
    : essentialCommitted;
  const discretionaryTotalForPct = (essentialActual + discretionaryActual) > 0
    ? discretionaryActual
    : discretionaryCommitted;
  const splitDenom = essentialTotalForPct + discretionaryTotalForPct;

  const essentialVsDiscretionary = {
    basis: (essentialActual + discretionaryActual) > 0 ? 'actual_paid' : 'committed',
    essentialAmount: essentialTotalForPct,
    discretionaryAmount: discretionaryTotalForPct,
    essentialPct: splitDenom > 0 ? round1((essentialTotalForPct / splitDenom) * 100) : 0,
    discretionaryPct: splitDenom > 0 ? round1((discretionaryTotalForPct / splitDenom) * 100) : 0,
    essentialCommitted,
    discretionaryCommitted
  };

  // Monthly spending & income trends (chronological YYYY-MM)
  const monthMap = new Map();
  const ensureMonth = (mk) => {
    if (!mk) return null;
    if (!monthMap.has(mk)) {
      monthMap.set(mk, {
        month: mk,
        label: formatMonthLabel(mk),
        actualIncome: 0,
        confirmedIncome: 0,
        uncertainIncome: 0,
        actualExpenses: 0,
        unpaidExpenses: 0,
        totalCommittedExpenses: 0,
        netSavings: 0
      });
    }
    return monthMap.get(mk);
  };

  for (const inc of filteredIncomes) {
    const m = ensureMonth(inc.monthKey);
    if (!m) continue;
    if (inc.status === 'received') m.actualIncome = round2(m.actualIncome + inc.amount);
    else if (inc.status === 'confirmed') m.confirmedIncome = round2(m.confirmedIncome + inc.amount);
    else m.uncertainIncome = round2(m.uncertainIncome + inc.amount);
  }

  for (const exp of filteredExpenses) {
    const m = ensureMonth(exp.monthKey);
    if (!m) continue;
    if (exp.status === 'paid') m.actualExpenses = round2(m.actualExpenses + exp.amount);
    else m.unpaidExpenses = round2(m.unpaidExpenses + exp.amount);
    m.totalCommittedExpenses = round2(m.actualExpenses + m.unpaidExpenses);
  }

  const availableMonths = Array.from(
    new Set([...normalizedIncomes, ...normalizedExpenses].map(x => x.monthKey).filter(Boolean))
  ).sort().reverse();

  const monthlyTrends = Array.from(monthMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m, idx, arr) => {
      const net = round2(m.actualIncome - m.actualExpenses);
      const prev = idx > 0 ? arr[idx - 1] : null;
      const prevExp = prev ? prev.actualExpenses : 0;
      const prevInc = prev ? prev.actualIncome : 0;
      return {
        ...m,
        netSavings: net,
        expenseMoMChangePct: prev && prevExp > 0 ? round1(((m.actualExpenses - prevExp) / prevExp) * 100) : null,
        incomeMoMChangePct: prev && prevInc > 0 ? round1(((m.actualIncome - prevInc) / prevInc) * 100) : null
      };
    });

  // Spending increases & decreases comparison between latest two months
  let spendingChanges = {
    direction: 'insufficient_data',
    currentMonth: null,
    previousMonth: null,
    deltaAmount: 0,
    deltaPct: null,
    topIncreasedCategory: null,
    topDecreasedCategory: null
  };

  if (monthlyTrends.length >= 2) {
    const prevM = monthlyTrends[monthlyTrends.length - 2];
    const currM = monthlyTrends[monthlyTrends.length - 1];
    const delta = round2(currM.actualExpenses - prevM.actualExpenses);
    const deltaPct = prevM.actualExpenses > 0 ? round1((delta / prevM.actualExpenses) * 100) : null;

    // Category-level MoM comparison
    const catMoM = new Map();
    for (const exp of filteredExpenses) {
      if (exp.status !== 'paid') continue;
      if (exp.monthKey !== prevM.month && exp.monthKey !== currM.month) continue;
      const c = exp.category || 'Uncategorized';
      if (!catMoM.has(c)) catMoM.set(c, { category: c, prev: 0, curr: 0 });
      const rec = catMoM.get(c);
      if (exp.monthKey === prevM.month) rec.prev += exp.amount;
      else rec.curr += exp.amount;
    }

    const deltas = Array.from(catMoM.values()).map(r => ({
      category: r.category,
      delta: round2(r.curr - r.prev),
      previous: round2(r.prev),
      current: round2(r.curr)
    }));

    const increased = deltas.filter(d => d.delta > 0).sort((a, b) => b.delta - a.delta)[0] || null;
    const decreased = deltas.filter(d => d.delta < 0).sort((a, b) => a.delta - b.delta)[0] || null;

    spendingChanges = {
      direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat',
      currentMonth: currM.month,
      previousMonth: prevM.month,
      deltaAmount: delta,
      deltaPct,
      topIncreasedCategory: increased,
      topDecreasedCategory: decreased
    };
  }

  // Recurring Expense Detection
  // Detects explicitly recurring bills/EMIs OR repeated normalized titles with similar amounts across entries
  const recurringGroups = new Map();
  for (const exp of filteredExpenses) {
    const normTitle = normalizeTitleKey(exp.title);
    if (!normTitle) continue;
    const key = `${normTitle}|${exp.category.toLowerCase()}`;
    if (!recurringGroups.has(key)) recurringGroups.set(key, []);
    recurringGroups.get(key).push(exp);
  }

  const recurringExpenses = [];
  for (const [, list] of recurringGroups.entries()) {
    const sample = list[0];
    const explicitRec = sample.recurring && sample.recurring !== 'one-time';
    const hasEmi = Boolean(sample.emiDetails);
    const amounts = list.map(x => x.amount);
    const avgAmt = amounts.reduce((a, b) => a + b, 0) / amounts.length;
    const withinTolerance = avgAmt > 0 && amounts.every(a => Math.abs(a - avgAmt) / avgAmt <= 0.2);

    if (explicitRec || hasEmi || (list.length >= 2 && withinTolerance)) {
      const freq = hasEmi ? 'monthly (EMI)' : (explicitRec ? sample.recurring : 'monthly (detected)');
      const multiplier = String(freq).includes('weekly') ? 52 : String(freq).includes('quarter') ? 4 : String(freq).includes('year') ? 1 : 12;
      recurringExpenses.push({
        title: sample.title,
        category: sample.category,
        amount: round2(avgAmt),
        frequency: freq,
        occurrences: list.length,
        monthlyEquivalent: round2(String(freq).includes('weekly') ? avgAmt * 4.33 : avgAmt),
        annualizedAmount: round2(avgAmt * multiplier),
        isEssential: Boolean(sample.isEssential)
      });
    }
  }
  recurringExpenses.sort((a, b) => b.monthlyEquivalent - a.monthlyEquivalent);
  const monthlyRecurringTotal = round2(recurringExpenses.reduce((s, r) => s + r.monthlyEquivalent, 0));

  // Unusual Expense / Anomaly Detection
  // Uses category mean & standard deviation (when >=3 items in category) or overall expense median
  const allExpenseAmounts = filteredExpenses.map(e => e.amount).filter(a => a > 0).sort((a, b) => a - b);
  const overallMedian = allExpenseAmounts.length > 0
    ? allExpenseAmounts[Math.floor(allExpenseAmounts.length / 2)]
    : 0;

  const unusualExpenses = [];
  for (const exp of filteredExpenses) {
    if (exp.amount <= 0) continue;
    const peers = filteredExpenses.filter(p => p.category === exp.category && p.amount > 0);
    if (peers.length >= 3) {
      const mean = peers.reduce((s, p) => s + p.amount, 0) / peers.length;
      const variance = peers.reduce((s, p) => s + Math.pow(p.amount - mean, 2), 0) / peers.length;
      const stdDev = Math.sqrt(variance);
      if (exp.amount > mean + 1.5 * stdDev && exp.amount >= mean * 1.6) {
        unusualExpenses.push({
          id: exp.id,
          title: exp.title,
          category: exp.category,
          amount: exp.amount,
          baselineAverage: round2(mean),
          multiplier: round1(exp.amount / mean),
          date: exp.effectiveDate,
          reason: `${round1(exp.amount / mean)}x above your ${exp.category} average (${formatINR(mean)})`
        });
      }
    } else if (allExpenseAmounts.length >= 5 && overallMedian > 0 && exp.amount >= overallMedian * 2.5 && !exp.isEssential) {
      unusualExpenses.push({
        id: exp.id,
        title: exp.title,
        category: exp.category,
        amount: exp.amount,
        baselineAverage: round2(overallMedian),
        multiplier: round1(exp.amount / overallMedian),
        date: exp.effectiveDate,
        reason: `Discretionary spend ${round1(exp.amount / overallMedian)}x higher than median expense (${formatINR(overallMedian)})`
      });
    }
  }
  unusualExpenses.sort((a, b) => b.amount - a.amount);

  // Budget Utilization (derived strictly from configured preferences & lean-week essential estimate—never fabricated)
  const configuredMonthlyEssentialTarget = Number(leanSavingsRaw.essentialWeeklyExpenses || 0) > 0
    ? round2(Number(leanSavingsRaw.essentialWeeklyExpenses) * 4)
    : null;
  const configuredExplicitBudget = Number(preferences.monthlyBudgetLimit || 0) > 0
    ? round2(Number(preferences.monthlyBudgetLimit))
    : configuredMonthlyEssentialTarget;

  const budgetUtilization = {
    hasConfiguredBudget: Boolean(configuredExplicitBudget && configuredExplicitBudget > 0),
    monthlyTarget: configuredExplicitBudget,
    targetSource: Number(preferences.monthlyBudgetLimit || 0) > 0
      ? 'Monthly budget preference'
      : (configuredMonthlyEssentialTarget ? '4x weekly essential expense target' : null),
    actualMonthlySpend: monthlyAverageExpenses,
    committedTotalSpend: totalCommittedExpenses,
    utilizationPct: (configuredExplicitBudget && configuredExplicitBudget > 0)
      ? round1((monthlyAverageExpenses / configuredExplicitBudget) * 100)
      : null,
    remainingMonthlyHeadroom: (configuredExplicitBudget && configuredExplicitBudget > 0)
      ? round2(configuredExplicitBudget - monthlyAverageExpenses)
      : null
  };

  // Financial Health Indicators (C)
  const totalPipelineIncome = totalIncomeActual + confirmedIncomeTotal + uncertainIncomeTotal;
  const reliableIncomeShare = totalPipelineIncome > 0
    ? round1(((totalIncomeActual + confirmedIncomeTotal) / totalPipelineIncome) * 100)
    : null;
  const bufferCoverageRatio = Number(preferences.safetyBuffer || 0) > 0
    ? round1((balanceDetails.availableCash / Number(preferences.safetyBuffer)) * 100)
    : null;

  const hasEnoughHealthData =
    filteredIncomes.length > 0 ||
    filteredExpenses.length > 0 ||
    balanceDetails.availableCash > 0 ||
    isBankConnected ||
    filteredBankAudit.length > 0;

  let healthScore = null;
  if (hasEnoughHealthData) {
    let score = 50;
    if (savingsRate !== null) {
      score += savingsRate >= 25 ? 20 : savingsRate >= 10 ? 12 : savingsRate >= 0 ? 4 : -15;
    }
    if (reliableIncomeShare !== null) {
      score += reliableIncomeShare >= 75 ? 10 : reliableIncomeShare >= 50 ? 5 : -5;
    }
    if (bufferCoverageRatio !== null) {
      score += bufferCoverageRatio >= 120 ? 15 : bufferCoverageRatio >= 100 ? 10 : bufferCoverageRatio >= 50 ? 0 : -15;
    }
    if (overdueExpensesTotal > 0) {
      score -= Math.min(20, overdueExpenses.length * 6);
    }
    if (safeToSpend.projectedShortfall > 0) {
      score -= 10;
    }
    healthScore = Math.max(0, Math.min(100, Math.round(score)));
  }

  const healthStatus = healthScore === null
    ? 'insufficient_data'
    : healthScore >= 75 ? 'strong' : healthScore >= 50 ? 'moderate' : 'at_risk';

  const financialHealth = {
    overallScore: healthScore,
    status: healthStatus,
    indicators: {
      savingsPerformance: {
        label: 'Savings Performance',
        value: savingsRate !== null ? `${savingsRate}%` : 'Insufficient income data',
        numericValue: savingsRate,
        status: savingsRate === null ? 'insufficient_data' : savingsRate >= 20 ? 'good' : savingsRate >= 0 ? 'fair' : 'warning'
      },
      incomeStability: {
        label: 'Income Stability',
        value: reliableIncomeShare !== null ? `${reliableIncomeShare}% reliable` : 'No income records',
        numericValue: reliableIncomeShare,
        status: reliableIncomeShare === null ? 'insufficient_data' : reliableIncomeShare >= 70 ? 'good' : reliableIncomeShare >= 45 ? 'fair' : 'warning'
      },
      cashFlowStability: {
        label: 'Cash-Flow Stability',
        value: bufferCoverageRatio !== null ? `${bufferCoverageRatio}% of safety buffer` : formatINR(balanceDetails.availableCash),
        numericValue: bufferCoverageRatio,
        status: safeToSpend.projectedShortfall > 0 ? 'warning' : (bufferCoverageRatio !== null && bufferCoverageRatio >= 100 ? 'good' : 'fair')
      },
      expenseToIncomeRatio: {
        label: 'Expense-to-Income Ratio',
        value: expenseToIncomeRatio !== null ? `${expenseToIncomeRatio}%` : 'No received income',
        numericValue: expenseToIncomeRatio,
        status: expenseToIncomeRatio === null ? 'insufficient_data' : expenseToIncomeRatio <= 70 ? 'good' : expenseToIncomeRatio <= 95 ? 'fair' : 'warning'
      },
      recurringCommitments: {
        label: 'Recurring Commitments',
        value: `${formatINR(monthlyRecurringTotal)}/mo`,
        numericValue: monthlyRecurringTotal,
        status: monthlyAverageIncome > 0 && monthlyRecurringTotal > monthlyAverageIncome * 0.6 ? 'warning' : 'good'
      },
      emergencySavingsProgress: {
        label: 'Emergency Savings Progress',
        value: leanWeekCalculations.targetReserve > 0
          ? `${leanWeekCalculations.progressPct}% (${formatINR(leanWeekCalculations.currentDesignatedReserve)} / ${formatINR(leanWeekCalculations.targetReserve)})`
          : 'Insufficient emergency target data',
        numericValue: leanWeekCalculations.targetReserve > 0 ? leanWeekCalculations.progressPct : null,
        status: leanWeekCalculations.targetReserve <= 0
          ? 'insufficient_data'
          : leanWeekCalculations.progressPct >= 80 ? 'good' : leanWeekCalculations.progressPct >= 40 ? 'fair' : 'warning'
      }
    }
  };

  const activeBankAudit = filteredBankAudit.filter(tx => tx && tx.status !== 'user_deleted' && tx.classification !== 'user_deleted');
  const bankImportedIncomeEntries = activeBankAudit.filter(tx => tx.classification === 'income');
  const bankImportedExpenseEntries = activeBankAudit.filter(tx => tx.classification === 'expense');
  const bankReconciledEntries = activeBankAudit.filter(tx => tx.classification === 'reconciled_bill');
  const bankExcludedNonIncomeEntries = activeBankAudit.filter(tx => tx.classification === 'transfer_or_refund');

  const bankSyncedIncomeTotal = round2(
    normalizedIncomes
      .filter(i => (i.bankConnectionId === bankConnection?.id || i.reconciledBankConnectionId === bankConnection?.id) && i.status === 'received')
      .reduce((s, i) => s + Number(i.amount || 0), 0)
  );
  const bankSyncedExpenseTotal = round2(
    normalizedExpenses
      .filter(e => (e.bankConnectionId === bankConnection?.id || e.reconciledBankConnectionId === bankConnection?.id) && e.status === 'paid')
      .reduce((s, e) => s + Number(e.amount || 0), 0)
  );
  const manualNetCash = isBankConnected
    ? round2(balanceDetails.availableCash - Number(bankConnection?.reportedBalance || 0))
    : round2(balanceDetails.availableCash);

  const connectedBank = {
    isConnected: isBankConnected,
    bankName: bankConnection?.bankName || null,
    accountHolderName: bankConnection?.accountHolderName || null,
    accountNumberMasked: bankConnection?.accountNumberMasked || null,
    accountType: bankConnection?.accountType || null,
    reportedBalance: round2(bankConnection?.reportedBalance || 0),
    openingReconciliationBalance: round2(bankBalanceOffset),
    bankSyncedIncomeTotal,
    bankSyncedExpenseTotal,
    manualNetCash,
    lastSyncedAt: bankConnection?.lastSyncedAt || null,
    syncedTransactionsCount: activeBankAudit.length,
    importedIncomeCount: bankImportedIncomeEntries.length,
    importedExpenseCount: bankImportedExpenseEntries.length,
    reconciledBillsCount: bankReconciledEntries.length,
    excludedNonIncomeCount: bankExcludedNonIncomeEntries.length,
    excludedNonIncomeTotal: round2(bankExcludedNonIncomeEntries.reduce((s, tx) => s + Number(tx.amount || 0), 0)),
    bankInflowTotal: round2(activeBankAudit.filter(tx => tx.direction === 'credit').reduce((s, tx) => s + Number(tx.amount || 0), 0)),
    bankOutflowTotal: round2(activeBankAudit.filter(tx => tx.direction === 'debit').reduce((s, tx) => s + Number(tx.amount || 0), 0)),
    recentTransactions: filteredBankAudit.slice(0, 50)
  };

  return {
    meta: {
      timezone,
      language,
      currentDateStr,
      currentMonthKey,
      currency: 'INR',
      filters: {
        startDate,
        endDate,
        month: monthFilter,
        scenario
      },
      availableMonths,
      recordCounts: {
        incomes: filteredIncomes.length,
        expenses: filteredExpenses.length,
        receivedIncomes: receivedIncomes.length,
        paidExpenses: paidExpenses.length,
        unpaidExpenses: unpaidExpenses.length,
        overdueExpenses: overdueExpenses.length,
        refunds: filteredRefunds.length,
        bankAuditTransactions: filteredBankAudit.length
      },
      hasRecords: filteredIncomes.length > 0 || filteredExpenses.length > 0 || isBankConnected || filteredBankAudit.length > 0,
      dataQuality
    },
    connectedBank,
    overview: {
      // Actual verified cash flows
      totalIncomeActual,
      totalExpensesActual,
      grossPaidExpenses,
      totalRefunds,
      netSavings,
      savingsRate,
      expenseToIncomeRatio,
      dailyAverageExpenses,
      monthlyAverageExpenses,
      monthlyAverageIncome,
      monthlySurplusOrDeficit,
      highestSpendingCategory,
      // Pipeline & unpaid liabilities clearly distinguished from Actuals
      confirmedIncomeTotal,
      uncertainIncomeTotal,
      unpaidExpensesTotal,
      overdueExpensesTotal,
      totalCommittedExpenses,
      // Live authoritative FinSight liquidity metrics
      startingBalance: Number(preferences.startingBalance ?? 0),
      bankBalanceOffset: round2(bankBalanceOffset),
      availableCash: balanceDetails.availableCash,
      designatedSavings: balanceDetails.designatedSavings,
      safetyBuffer: Number(preferences.safetyBuffer ?? 25000),
      safeToSpendToday: safeToSpend.safeToSpendToday,
      projectedShortfall: safeToSpend.projectedShortfall
    },
    spendingIntelligence: {
      categoryBasis,
      categoryBreakdown,
      currentMonthCategoryBreakdown,
      monthlyTrends,
      essentialVsDiscretionary,
      spendingChanges,
      recurringExpenses,
      monthlyRecurringTotal,
      unusualExpenses,
      refundsDetected: filteredRefunds,
      budgetUtilization
    },
    financialHealth,
    records: {
      incomes: filteredIncomes.slice(0, 100),
      expenses: filteredExpenses.slice(0, 100)
    }
  };
}

export default {
  analyzeUserFinances
};
