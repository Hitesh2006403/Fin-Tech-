import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatINR,
  calculateCurrentBalance,
  calculateSafeToSpend,
  generateCashFlowForecast,
  simulatePaymentDelay,
  rankBills,
  calculateLeanWeekSavings
} from './financialEngine.js';

test('formatINR formats currency in Indian numbering style', () => {
  assert.strictEqual(formatINR(125000), '₹1,25,000');
  assert.strictEqual(formatINR(0), '₹0');
  assert.strictEqual(formatINR(-5000), '-₹5,000');
});

test('calculateCurrentBalance counts only received income and paid expenses', () => {
  const startingBalance = 50000;
  const incomes = [
    { id: '1', amount: 30000, status: 'received' },
    { id: '2', amount: 45000, status: 'confirmed' }, // MUST NOT affect current cash
    { id: '3', amount: 20000, status: 'uncertain' }  // MUST NOT affect current cash
  ];
  const expenses = [
    { id: 'e1', amount: 15000, status: 'paid' },
    { id: 'e2', amount: 25000, status: 'unpaid' }    // MUST NOT affect current cash
  ];
  const designatedSavings = 10000;

  const result = calculateCurrentBalance(startingBalance, incomes, expenses, designatedSavings);

  // Gross cash = 50,000 + 30,000 - 15,000 = 65,000
  assert.strictEqual(result.grossCash, 65000);
  // Available cash = 65,000 - 10,000 (designated reserve) = 55,000
  assert.strictEqual(result.availableCash, 55000);
  assert.strictEqual(result.totalReceived, 30000);
  assert.strictEqual(result.totalPaid, 15000);
});

test('calculateSafeToSpend protects essential obligations, safety buffer, and clamps to zero', () => {
  const availableCash = 50000;
  const safetyBuffer = 20000;
  const currentDateStr = '2026-10-17';

  // Scenario A: Cash is sufficient
  const incomes = [
    { id: '1', amount: 40000, expectedDate: '2026-10-25', status: 'confirmed', title: 'Client Retainer' }
  ];
  const expenses = [
    { id: 'e1', amount: 12000, dueDate: '2026-10-20', isEssential: true, status: 'unpaid' },
    { id: 'e2', amount: 3000, dueDate: '2026-10-22', isEssential: false, status: 'unpaid' }
  ];

  const resA = calculateSafeToSpend({
    availableCash,
    incomes,
    expenses,
    safetyBuffer,
    horizonDays: 30,
    currentDateStr,
    scenario: 'conservative'
  });

  // Safe to spend = 50,000 - 12,000 (essential) - 3,000 (discretionary) - 20,000 (buffer) = 15,000
  assert.strictEqual(resA.safeToSpendToday, 15000);
  assert.strictEqual(resA.projectedShortfall, 0);

  // Scenario B: Obligations exceed cash, clamps to 0 and shows shortfall
  const tightExpenses = [
    { id: 'e1', amount: 45000, dueDate: '2026-10-20', isEssential: true, status: 'unpaid' }
  ];
  const resB = calculateSafeToSpend({
    availableCash: 30000,
    incomes: [],
    expenses: tightExpenses,
    safetyBuffer: 20000,
    horizonDays: 30,
    currentDateStr,
    scenario: 'conservative'
  });

  // Raw = 30,000 - 45,000 - 20,000 = -35,000. Clamped to 0. Shortfall = 35,000.
  assert.strictEqual(resB.safeToSpendToday, 0);
  assert.strictEqual(resB.projectedShortfall, 35000);
});

test('Cash flow forecast respects dates and scenario flags', () => {
  const availableCash = 20000;
  const safetyBuffer = 10000;
  const startDateStr = '2026-10-17';

  const incomes = [
    { id: 'inc1', amount: 15000, expectedDate: '2026-10-20', status: 'confirmed' },
    { id: 'inc2', amount: 25000, expectedDate: '2026-10-25', status: 'uncertain' }
  ];
  const expenses = [
    { id: 'exp1', amount: 25000, dueDate: '2026-10-22', isEssential: true, status: 'unpaid' }
  ];

  // Conservative: excludes uncertain income
  const consForecast = generateCashFlowForecast({
    availableCash,
    incomes,
    expenses,
    safetyBuffer,
    days: 10,
    startDateStr,
    scenario: 'conservative'
  });

  // On Oct 17: 20,000
  // On Oct 20: 20,000 (confirmed is NOT counted in conservative) -> 20,000
  // On Oct 22: 20,000 - 25,000 = -5,000 deficit!
  assert.strictEqual(consForecast.firstNegativeDate, '2026-10-22');
  assert.ok(consForecast.maxShortfall > 0);
});

test('simulatePaymentDelay does not mutate real records and updates simulated dates', () => {
  const incomes = [
    { id: 'inc1', amount: 40000, expectedDate: '2026-10-20', status: 'confirmed', title: 'Invoice' }
  ];
  const expenses = [
    { id: 'exp1', amount: 30000, dueDate: '2026-10-24', isEssential: true, status: 'unpaid', title: 'Rent' }
  ];

  const simResult = simulatePaymentDelay({
    availableCash: 10000,
    incomes,
    expenses,
    safetyBuffer: 15000,
    startDateStr: '2026-10-17',
    delayConfig: { incomeId: 'inc1', delayDays: 10, unexpectedExpense: 0, incomeReductionPct: 0 }
  });

  // Original income object must not be mutated
  assert.strictEqual(incomes[0].expectedDate, '2026-10-20');

  // In simulated run, invoice is delayed to Oct 30, so rent on Oct 24 creates deficit
  assert.strictEqual(simResult.simulated.firstNegativeDate, '2026-10-24');
  assert.ok(simResult.recommendations.length > 0);
});

test('calculateLeanWeekSavings calculates weekly deficit and target reserve correctly', () => {
  const result = calculateLeanWeekSavings({
    weeks: 4,
    expectedLowIncomePerWeek: 4000,
    essentialWeeklyExpenses: 10000,
    currentDesignatedReserve: 12000,
    weeklyContribution: 3000
  });

  // Weekly deficit = 10,000 - 4,000 = 6,000
  assert.strictEqual(result.weeklyDeficit, 6000);
  // Target reserve = 6,000 * 4 = 24,000
  assert.strictEqual(result.targetReserve, 24000);
  // Remaining goal = 24,000 - 12,000 = 12,000
  assert.strictEqual(result.remainingGoal, 12000);
  // Progress = 12,000 / 24,000 = 50%
  assert.strictEqual(result.progressPct, 50);
  // Weeks to goal = 12,000 / 3,000 = 4 weeks
  assert.strictEqual(result.weeksToGoal, 4);
});

test('rankBills prioritizes overdue and high penalty EMI bills over discretionary items', () => {
  const bills = [
    { id: '1', title: 'Netflix', amount: 800, dueDate: '2026-10-25', isEssential: false, category: 'Subscriptions' },
    { id: '2', title: 'Equipment EMI', amount: 12000, dueDate: '2026-10-18', isEssential: true, category: 'EMI or loan', lateFee: 1500 },
    { id: '3', title: 'Past Studio Power', amount: 3500, dueDate: '2026-10-10', isEssential: true, category: 'Utilities', lateFee: 500 }
  ];

  const ranking = rankBills(bills, 20000, '2026-10-17');
  
  // Past power bill is overdue (-7d) -> critical (#1)
  assert.strictEqual(ranking.rankedBills[0].id, '3');
  assert.strictEqual(ranking.rankedBills[0].priority, 'critical');

  // EMI due in 1 day (<=3d, essential + lateFee) -> critical (#2, sorted ascending by dueDate)
  assert.strictEqual(ranking.rankedBills[1].id, '2');
  assert.strictEqual(ranking.rankedBills[1].priority, 'critical');

  // Netflix subscription due in 8 days (4..14d, non-essential) -> medium (#3)
  assert.strictEqual(ranking.rankedBills[2].id, '1');
  assert.strictEqual(ranking.rankedBills[2].priority, 'medium');
});

test('rankBills enforces strict time-gated priority tiers and sorts by tier then ascending dueDate', () => {
  const bills = [
    // >45 days (1+ years away) — Rent, EMI & Education MUST all be LOW, ordered soonest first
    { id: 'far-edu', title: '12', amount: 2212, dueDate: '2031-12-26', isEssential: true, category: 'Education' },
    { id: 'far-rent-2', title: 'qa', amount: 10000, dueDate: '2028-12-31', isEssential: true, category: 'Rent', lateFee: 500 },
    { id: 'far-rent-1', title: 'wdd', amount: 1000, dueDate: '2027-12-17', isEssential: true, category: 'Rent', lateFee: 1000 },
    // 15..45 days
    { id: 'med-rent', title: 'Next Month Rent', amount: 15000, dueDate: '2026-12-25', isEssential: true, category: 'Rent', lateFee: 1500 }, // 23d -> hard cap MEDIUM
    { id: 'med-rec', title: 'Gym Recurring', amount: 1500, dueDate: '2026-12-20', isEssential: false, category: 'Other', recurring: 'monthly' }, // 18d recurring -> MEDIUM
    { id: 'low-disc-40', title: 'Concert Ticket', amount: 2000, dueDate: '2027-01-10', isEssential: false, category: 'Entertainment' }, // 39d non-essential -> LOW
    // 4..14 days
    { id: 'high-util', title: 'Power Bill', amount: 2400, dueDate: '2026-12-10', isEssential: true, category: 'Utilities' }, // 8d essential -> HIGH
    { id: 'med-disc-10', title: 'Dining Club', amount: 1200, dueDate: '2026-12-12', isEssential: false, category: 'Food' }, // 10d non-essential -> MEDIUM
    // 0..3 days
    { id: 'crit-today', title: 'Rent Today', amount: 20000, dueDate: '2026-12-02', isEssential: true, category: 'Rent' }, // 0d essential -> CRITICAL
    { id: 'high-disc-2', title: 'Gadget Preorder', amount: 3000, dueDate: '2026-12-04', isEssential: false, category: 'Shopping' }, // 2d non-essential no fee -> HIGH
    // Overdue (<0d)
    { id: 'crit-over-1', title: 'qw', amount: 1232, dueDate: '2026-11-26', isEssential: true, category: 'Medical', lateFee: 122 },
    { id: 'crit-over-2', title: '3255', amount: 3223, dueDate: '2026-11-28', isEssential: true, category: 'Transport', lateFee: 23 }
  ];

  const { rankedBills, topRecommendations } = rankBills(bills, 700000, '2026-12-02');
  const byId = Object.fromEntries(rankedBills.map(b => [b.id, b]));

  // Exact tier verification
  assert.strictEqual(byId['crit-over-1'].priority, 'critical');
  assert.strictEqual(byId['crit-over-2'].priority, 'critical');
  assert.strictEqual(byId['crit-today'].priority, 'critical');
  assert.strictEqual(byId['high-disc-2'].priority, 'high');
  assert.strictEqual(byId['high-util'].priority, 'high');
  assert.strictEqual(byId['med-disc-10'].priority, 'medium');
  assert.strictEqual(byId['med-rec'].priority, 'medium');
  assert.strictEqual(byId['med-rent'].priority, 'medium'); // Hard cap at MEDIUM even for Rent in 15-45d
  assert.strictEqual(byId['low-disc-40'].priority, 'low'); // Non-essential 15-45d -> LOW
  assert.strictEqual(byId['far-rent-1'].priority, 'low');
  assert.strictEqual(byId['far-rent-2'].priority, 'low');
  assert.strictEqual(byId['far-edu'].priority, 'low');

  // Strict sorting order: CRITICAL (soonest date first) -> HIGH (soonest date first) -> MEDIUM (soonest date first) -> LOW (soonest date first)
  assert.deepStrictEqual(
    rankedBills.map(b => b.id),
    [
      'crit-over-1', 'crit-over-2', 'crit-today',
      'high-disc-2', 'high-util',
      'med-disc-10', 'med-rec', 'med-rent',
      'low-disc-40', 'far-rent-1', 'far-rent-2', 'far-edu'
    ]
  );

  // Far-future Rent should never say credit impact / due shortly
  assert.ok(!byId['far-rent-1'].reasons.join(' ').includes('severe credit impact'));
  assert.ok(!topRecommendations.some(r => r.detail.includes('wdd') && r.detail.includes('due shortly')));
});

test('generateCashFlowForecast computes distinct Current, Before Payment, and After Payment balance series', () => {
  const incomes = [
    { id: 'i1', title: 'Client Payout', amount: 30000, expectedDate: '2026-12-05', status: 'confirmed' }
  ];
  const expenses = [
    { id: 'e1', title: 'Studio Rent', amount: 25000, dueDate: '2026-12-08', isEssential: true, status: 'unpaid' }
  ];

  const withData = generateCashFlowForecast({
    availableCash: 50000,
    incomes,
    expenses,
    safetyBuffer: 40000,
    days: 10,
    startDateStr: '2026-12-02',
    scenario: 'expected'
  });

  // Day 0 (2026-12-02)
  assert.strictEqual(withData.currentBalance, 50000);
  assert.strictEqual(withData.forecast[0].currentBalance, 50000);
  assert.strictEqual(withData.forecast[0].beforePaymentBalance, 50000);
  assert.strictEqual(withData.forecast[0].afterPaymentBalance, 50000);

  // Day 3 (2026-12-05): payout received before rent is due
  assert.strictEqual(withData.forecast[3].currentBalance, 50000);
  assert.strictEqual(withData.forecast[3].beforePaymentBalance, 80000);
  assert.strictEqual(withData.forecast[3].afterPaymentBalance, 80000);

  // Day 6 (2026-12-08): rent deducted from afterPaymentBalance ONLY (beforePayment stays 80k)
  assert.strictEqual(withData.forecast[6].currentBalance, 50000);
  assert.strictEqual(withData.forecast[6].beforePaymentBalance, 80000);
  assert.strictEqual(withData.forecast[6].afterPaymentBalance, 55000);
  assert.strictEqual(withData.totalScheduledBills, 25000);
  assert.strictEqual(withData.endingBeforePaymentBalance, 80000);
  assert.strictEqual(withData.endingAfterPaymentBalance, 55000);

  // Deleting the unpaid bill raises After Payment balance back to match Before Payment (80k)
  const afterBillDelete = generateCashFlowForecast({
    availableCash: 50000,
    incomes,
    expenses: [],
    safetyBuffer: 40000,
    days: 10,
    startDateStr: '2026-12-02',
    scenario: 'expected'
  });
  assert.strictEqual(afterBillDelete.endingAfterPaymentBalance, 80000);
  assert.strictEqual(afterBillDelete.totalScheduledBills, 0);
});

test('simulatePaymentDelay generates buffer-based unexpected expense stress curve and daily buffer margin', () => {
  const incomes = [
    { id: 'i1', title: 'Retainer', amount: 40000, expectedDate: '2026-12-04', status: 'confirmed' }
  ];
  const expenses = [
    { id: 'e1', title: 'Rent', amount: 30000, dueDate: '2026-12-07', isEssential: true, status: 'unpaid' }
  ];

  // Low safety buffer (15,000) vs high safety buffer (45,000)
  const lowBufSim = simulatePaymentDelay({
    availableCash: 50000,
    incomes,
    expenses,
    safetyBuffer: 15000,
    startDateStr: '2026-12-02',
    delayConfig: { incomeId: 'i1', delayDays: 10, unexpectedExpense: 10000, incomeReductionPct: 0 }
  });

  const highBufSim = simulatePaymentDelay({
    availableCash: 50000,
    incomes,
    expenses,
    safetyBuffer: 45000,
    startDateStr: '2026-12-02',
    delayConfig: { incomeId: 'i1', delayDays: 10, unexpectedExpense: 10000, incomeReductionPct: 0 }
  });

  // Min cash during 10-day delay before unexpected shock = 50,000 - 30,000 = 20,000
  assert.strictEqual(lowBufSim.bufferCoverageSummary.maxShockBeforeBufferBreach, 5000); // 20k - 15k
  assert.strictEqual(highBufSim.bufferCoverageSummary.maxShockBeforeBufferBreach, 0); // already below 45k buffer
  assert.ok(Array.isArray(lowBufSim.bufferStressCurve) && lowBufSim.bufferStressCurve.some(p => p.isActivePoint && p.unexpectedExpense === 10000));
  assert.ok(Array.isArray(lowBufSim.bufferImpactSeries) && lowBufSim.bufferImpactSeries.length === 46);
  assert.ok(highBufSim.simulated.daysBelowBuffer > lowBufSim.simulated.daysBelowBuffer);
  assert.strictEqual(highBufSim.bufferCoverageSummary.simulatedBufferHeadroom, -35000); // min 10k - 45k buffer
});
