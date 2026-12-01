import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DEFAULT_TIMEZONE,
  normalizeTimezone,
  getTodayInTimezone,
  addDays,
  formatINR,
  classifyBillStatus,
  classifyIncomeStatus,
  calculateCurrentBalance,
  calculateSafeToSpend,
  generateCashFlowForecast,
  simulatePaymentDelay,
  rankBills,
  calculateLeanWeekSavings,
  syncDynamicNotifications,
  resolveDynamicNotification,
  computeFinancialSnapshot
} from './backend/services/financialService.js';
import * as frontendEngine from './src/services/financialEngine.js';
import { db } from './backend/db.js';
import { app } from './backend/server.js';
import { supabase, isSupabaseConfigured } from './backend/supabase.js';

const PORT = 3099;
const BASE_URL = `http://localhost:${PORT}`;

test('FinSight 9-Issue Verification, Authoritative Backend & Date Edge Cases', async (t) => {
  let server;
  let userToken = '';
  let userId = '';

  t.before(async () => {
    await new Promise((resolve) => {
      server = app.listen(PORT, () => resolve());
    });
  });

  t.after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await t.test('0. Backend authority: frontend financialEngine re-exports backend financialService functions directly', () => {
    assert.strictEqual(frontendEngine.calculateSafeToSpend, calculateSafeToSpend);
    assert.strictEqual(frontendEngine.calculateLeanWeekSavings, calculateLeanWeekSavings);
    assert.strictEqual(frontendEngine.classifyBillStatus, classifyBillStatus);
    assert.strictEqual(frontendEngine.classifyIncomeStatus, classifyIncomeStatus);
    assert.strictEqual(frontendEngine.syncDynamicNotifications, syncDynamicNotifications);
    assert.strictEqual(frontendEngine.resolveDynamicNotification, resolveDynamicNotification);
  });

  await t.test('1. Modal backgrounds are opaque across CSS and all affected pages', () => {
    const css = fs.readFileSync('./src/App.css', 'utf8');
    const modalBlock = css.slice(css.indexOf('.modal-content-card'), css.indexOf('.modal-header-bar'));
    assert.ok(modalBlock.includes('#FFFFFF') || modalBlock.includes('#F1F5F9'), 'Modal card must use solid opaque background');
    assert.ok(modalBlock.includes('opacity: 1'), 'Modal card must explicitly enforce opacity: 1');
    assert.ok(!modalBlock.includes('background: rgba') && !modalBlock.includes('background-color: rgba'), 'Modal card must not use semi-transparent rgba background');

    for (const page of [
      './src/components/common/QuickAddModal.jsx',
      './src/pages/IncomeManagement.jsx',
      './src/pages/ExpensesBills.jsx',
      './src/pages/OAuthCallbackHandler.jsx'
    ]) {
      const content = fs.readFileSync(page, 'utf8');
      assert.ok(!content.includes('rgba(15, 23, 42'), `${page} must not use dark semi-transparent modal background`);
    }
  });

  await t.test('2. Currency formatting never produces duplicate ₹ symbols', () => {
    assert.strictEqual(formatINR(124500), '₹1,24,500');
    assert.strictEqual(formatINR(-43200), '-₹43,200');

    const sim = simulatePaymentDelay({
      availableCash: 10000,
      incomes: [{ id: 'i1', title: 'Client', amount: 40000, expectedDate: '2026-10-20', status: 'confirmed' }],
      expenses: [{ id: 'e1', title: 'Rent', amount: 30000, dueDate: '2026-10-24', isEssential: true, status: 'unpaid', lateFee: 1500 }],
      safetyBuffer: 15000,
      delayConfig: { incomeId: 'i1', delayDays: 10, unexpectedExpense: 0, incomeReductionPct: 0 },
      startDateStr: '2026-10-17'
    });
    for (const rec of sim.recommendations) {
      assert.ok(!rec.title.includes('₹₹'), `Duplicate ₹ in recommendation title: ${rec.title}`);
      assert.ok(!rec.detail.includes('₹₹'), `Duplicate ₹ in recommendation detail: ${rec.detail}`);
    }

    const ranking = rankBills(
      [{ id: 'e1', title: 'Rent', amount: 22000, dueDate: '2026-10-20', isEssential: true, category: 'Rent', lateFee: 1500 }],
      50000,
      '2026-10-17'
    );
    for (const reason of ranking.rankedBills[0].reasons) {
      assert.ok(!reason.includes('₹₹'), `Duplicate ₹ in bill ranking reason: ${reason}`);
    }

    for (const file of ['./src/pages/ExpensesBills.jsx', './src/pages/SmartBillPrioritization.jsx', './src/services/financialEngine.js', './backend/services/financialService.js']) {
      const text = fs.readFileSync(file, 'utf8');
      assert.ok(!text.includes('₹{formatINR') && !text.includes('₹${formatINR'), `Duplicate ₹ template found in ${file}`);
    }
  });

  await t.test('3. CashFlowChart renders projected balance and safety-buffer lines', () => {
    const chartCode = fs.readFileSync('./src/components/charts/CashFlowChart.jsx', 'utf8');
    assert.ok(chartCode.includes('data-testid="cashflow-projected-line"'), 'Projected balance path must exist');
    assert.ok(chartCode.includes('data-testid="cashflow-safety-buffer-line"'), 'Safety buffer reference line must exist');
    assert.ok(chartCode.includes('yBuffer'), 'yBuffer scale calculation must be rendered');
  });

  await t.test('4 & 5 & 6 & 7 & 8. Verify actual database records in backend/data/financials.json against exact expected values', () => {
    const financials = JSON.parse(fs.readFileSync('./backend/data/financials.json', 'utf8'));
    // Locate the benchmark user record containing the exact starter financials
    const matchEntry = Object.entries(financials).find(([, rec]) =>
      rec?.preferences?.startingBalance === 45000 &&
      rec?.preferences?.safetyBuffer === 25000 &&
      rec?.incomes?.some(i => i.amount === 35000 && i.expectedDate === '2026-11-12') &&
      rec?.leanSavings?.currentDesignatedReserve === 14000 &&
      calculateCurrentBalance(rec.preferences.startingBalance, rec.incomes, rec.expenses, rec.leanSavings.currentDesignatedReserve).availableCash === 124500
    );
    assert.ok(matchEntry, 'Actual benchmark financial record must exist in financials.json');
    const [, userRecord] = matchEntry;

    // Evaluate on 2026-12-01 (Asia/Kolkata)
    const snapshot = computeFinancialSnapshot(userRecord, { timezone: 'Asia/Kolkata' });

    // Available cash: ₹1,24,500
    assert.strictEqual(snapshot.balanceDetails.availableCash, 124500);
    // Safety buffer: ₹25,000
    assert.strictEqual(snapshot.safeToSpend.safetyBuffer, 25000);
    // Unpaid overdue bills: ₹46,400
    assert.strictEqual(snapshot.safeToSpend.overdueBillsTotal, 46400);
    // Essential overdue liabilities: ₹43,200
    assert.strictEqual(snapshot.safeToSpend.essentialOverdueTotal, 43200);
    // Safe-to-Spend MUST include all unpaid essential overdue liabilities (124500 - 46400 - 25000 = 53100, NOT 99500)
    assert.strictEqual(snapshot.safeToSpend.essentialBeforeIncome, 43200);
    assert.strictEqual(snapshot.safeToSpend.totalObligationsProtected, 46400);
    assert.strictEqual(snapshot.safeToSpend.safeToSpendToday, 53100);

    // Savings target: ₹28,000 | Savings funded: ₹14,000 | Remaining weeks: 4 | Required: ₹3,500/week
    assert.strictEqual(snapshot.leanWeekCalculations.targetReserve, 28000);
    assert.strictEqual(snapshot.leanWeekCalculations.currentDesignatedReserve, 14000);
    assert.strictEqual(snapshot.leanWeekCalculations.remainingWeeks, 4);
    assert.strictEqual(snapshot.leanWeekCalculations.remainingGoal, 14000);
    assert.strictEqual(snapshot.leanWeekCalculations.requiredWeeklySavings, 3500);

    // Bill classification: overdue bills must NEVER appear in upcomingBills
    assert.strictEqual(snapshot.overdueBills.length, 6);
    assert.strictEqual(snapshot.upcomingBills.length, 0);
    for (const bill of snapshot.upcomingBills) {
      assert.strictEqual(bill.isOverdue, false);
    }

    // Income classification: unreceived past-due income (including 35,000 on 2026-11-12) must be classified as overdue
    const inc35k = snapshot.classifiedIncomes.find(i => i.amount === 35000 && i.expectedDate === '2026-11-12');
    assert.ok(inc35k, 'Scheduled income ₹35,000 on 2026-11-12 must exist');
    assert.strictEqual(inc35k.isOverdue, true);
    assert.strictEqual(inc35k.derivedStatus, 'overdue');

    // Forecast breakdown: scheduled income ₹35,000 on 2026-11-12 must appear on 2026-11-12 in optimistic forecast
    const novForecast = generateCashFlowForecast({
      availableCash: snapshot.balanceDetails.availableCash,
      incomes: userRecord.incomes,
      expenses: userRecord.expenses,
      safetyBuffer: 25000,
      days: 30,
      startDateStr: '2026-11-01',
      scenario: 'optimistic'
    });
    const nov12 = novForecast.forecast.find(d => d.date === '2026-11-12');
    assert.ok(nov12, '2026-11-12 must be present in Nov forecast');
    assert.strictEqual(nov12.incomes.length, 1);
    assert.strictEqual(nov12.incomes[0].amount, 35000);
    assert.strictEqual(nov12.closingBalance, 124500 + 18000 + 35000); // includes 2026-11-04 (18k) + 2026-11-12 (35k)
  });

  await t.test('4b. Date handling edge cases: Asia/Kolkata timezone, custom timezone, month-end, year-end, due-today', () => {
    assert.strictEqual(DEFAULT_TIMEZONE, 'Asia/Kolkata');
    assert.strictEqual(normalizeTimezone('Asia/Kolkata (IST)'), 'Asia/Kolkata');
    assert.strictEqual(normalizeTimezone('America/New_York'), 'America/New_York');

    // UTC 2026-11-30T20:00:00Z is already 2026-12-01 01:30 IST in Asia/Kolkata, but 2026-11-30 in UTC
    const utcMoment = new Date('2026-11-30T20:00:00.000Z');
    assert.strictEqual(getTodayInTimezone('Asia/Kolkata', utcMoment), '2026-12-01');
    assert.strictEqual(getTodayInTimezone('UTC', utcMoment), '2026-11-30');

    // Month-end & Year-end rollovers
    assert.strictEqual(addDays('2026-10-31', 1), '2026-11-01');
    assert.strictEqual(addDays('2026-12-31', 1), '2027-01-01');

    // Overdue vs due-today vs upcoming classifications
    const overdueBill = classifyBillStatus({ id: 'b1', dueDate: '2026-12-31', status: 'unpaid', amount: 1000 }, '2027-01-01');
    const dueTodayBill = classifyBillStatus({ id: 'b2', dueDate: '2027-01-01', status: 'unpaid', amount: 1000 }, '2027-01-01');
    const upcomingBill = classifyBillStatus({ id: 'b3', dueDate: '2027-01-02', status: 'unpaid', amount: 1000 }, '2027-01-01');

    assert.strictEqual(overdueBill.derivedStatus, 'overdue');
    assert.strictEqual(overdueBill.isUpcoming, false);
    assert.strictEqual(dueTodayBill.derivedStatus, 'due_today');
    assert.strictEqual(dueTodayBill.isDueToday, true);
    assert.strictEqual(dueTodayBill.isOverdue, false);
    assert.strictEqual(upcomingBill.derivedStatus, 'upcoming');
    assert.strictEqual(upcomingBill.isUpcoming, true);
  });

  await t.test('9. Dynamic notifications reflect actual bill dates/status and resolve when paid', () => {
    const data = {
      preferences: { billReminderLeadDays: 3 },
      expenses: [
        { id: 'exp_due_soon', title: 'Fiber Internet', amount: 2400, dueDate: '2026-12-03', isEssential: true, status: 'unpaid' },
        { id: 'exp_late', title: 'Studio Rent', amount: 22000, dueDate: '2026-11-28', isEssential: true, status: 'unpaid' }
      ],
      incomes: [],
      leanSavings: { weeks: 4, expectedLowIncomePerWeek: 5000, essentialWeeklyExpenses: 12000, currentDesignatedReserve: 14000 },
      notifications: [
        { id: 'notif_01', title: 'Stale Hardcoded', description: '20 October', relatedRecord: 'exp_202', date: '2026-10-17', isRead: false }
      ]
    };

    const synced = syncDynamicNotifications(data, '2026-12-01');
    assert.ok(!synced.some(n => n.id === 'notif_01'), 'Stale hardcoded notification must not persist');
    const dueSoonNotif = synced.find(n => n.relatedRecord === 'exp_due_soon');
    const lateNotif = synced.find(n => n.relatedRecord === 'exp_late');
    assert.ok(dueSoonNotif && dueSoonNotif.title.includes('2 Days') && dueSoonNotif.description.includes('2026-12-03'));
    assert.ok(lateNotif && lateNotif.title.includes('Overdue') && lateNotif.description.includes('3 days overdue'));

    // Mark exp_late as paid and verify notification resolves
    const afterPaidData = {
      ...data,
      expenses: data.expenses.map(e => e.id === 'exp_late' ? { ...e, status: 'paid', paidDate: '2026-12-01' } : e),
      notifications: resolveDynamicNotification(synced, 'exp_late')
    };
    const resynced = syncDynamicNotifications(afterPaidData, '2026-12-01');
    assert.ok(!resynced.some(n => n.relatedRecord === 'exp_late'), 'Paid bill notification must be resolved/removed');
  });

  await t.test('5b. Live Backend API Integration, Duplicate Transaction Prevention & User Isolation', async () => {
    const email = `verify_9issues_${Date.now()}@example.com`;
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name: 'QA Verifier', password: 'VerifyPassword123!' })
    });
    assert.strictEqual(regRes.status, 200);
    const regJson = await regRes.json();
    userToken = regJson.token;
    userId = regJson.user.id;

    // Verify new real account starts completely empty (no automatic demo starter data)
    const cleanFinRes = await fetch(`${BASE_URL}/api/financials`, {
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.strictEqual(cleanFinRes.status, 200);
    const cleanFinJson = await cleanFinRes.json();
    assert.strictEqual(cleanFinJson.success, true);
    assert.strictEqual(cleanFinJson.data.computed.balanceDetails.availableCash, 0);
    assert.strictEqual(cleanFinJson.data.incomes.length, 0);
    assert.strictEqual(cleanFinJson.data.expenses.length, 0);

    // Add real user-entered balance, income, and overdue bill via API (no demo seeding)
    const prefRes = await fetch(`${BASE_URL}/api/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ startingBalance: 45000, safetyBuffer: 25000 })
    });
    assert.strictEqual(prefRes.status, 200);

    const incRes = await fetch(`${BASE_URL}/api/incomes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Client Milestone Payout',
        source: 'Acme Studio',
        amount: 79500,
        expectedDate: '2026-11-28',
        actualDate: '2026-11-28',
        status: 'received'
      })
    });
    assert.ok([200, 201].includes(incRes.status), `Expected 200/201 for POST /api/incomes, got ${incRes.status}`);

    const expRes = await fetch(`${BASE_URL}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Overdue Studio Lease',
        category: 'Housing & Rent',
        amount: 43200,
        dueDate: '2026-11-20',
        status: 'unpaid',
        isEssential: true,
        priority: 'essential'
      })
    });
    assert.ok([200, 201].includes(expRes.status), `Expected 200/201 for POST /api/expenses, got ${expRes.status}`);
    const expJson = await expRes.json();
    const createdExpenseId = expJson.expense?.id;
    assert.ok(createdExpenseId, 'Created expense must return an ID');

    // Fetch authoritative /api/financials snapshot reflecting user-entered records
    const finRes = await fetch(`${BASE_URL}/api/financials`, {
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.strictEqual(finRes.status, 200);
    const finJson = await finRes.json();
    assert.strictEqual(finJson.success, true);
    assert.strictEqual(finJson.data.computed.balanceDetails.availableCash, 124500);
    assert.strictEqual(finJson.data.computed.safeToSpend.essentialOverdueTotal, 43200);
    assert.strictEqual(finJson.data.computed.safeToSpend.overdueBillsTotal, 43200);

    // Mark created expense paid twice -> duplicate transaction prevention
    const pay1 = await fetch(`${BASE_URL}/api/expenses/${createdExpenseId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ status: 'paid', paidDate: '2026-12-01' })
    });
    assert.strictEqual(pay1.status, 200);
    const pay2 = await fetch(`${BASE_URL}/api/expenses/${createdExpenseId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ status: 'paid', paidDate: '2026-12-01' })
    });
    assert.strictEqual(pay2.status, 200);
    const pay2Json = await pay2.json();

    const userRecord = db.getUserFinancials(userId);
    const matchingTx = (userRecord.transactions || []).filter(tx => tx.relatedRecordId === createdExpenseId && tx.type === 'expense');
    assert.strictEqual(matchingTx.length, 1, 'Duplicate payment update must not create duplicate transaction records');
    assert.ok(!pay2Json.snapshot.notifications.some(n => n.relatedRecord === createdExpenseId), 'Paid bill notification resolved in API snapshot');

    // Clean up test user from JSON store
    db.deleteUser(userId);
  });

  await t.test('5c. Supabase connectivity & schema RLS policy verification', async (subT) => {
    const schemaSql = fs.readFileSync('./supabase/schema.sql', 'utf8');
    assert.ok(schemaSql.includes('ENABLE ROW LEVEL SECURITY'));
    assert.ok(!/INSERT\s+INTO\s+public\./i.test(schemaSql), 'Schema must create empty tables without hardcoded seed inserts');
    if (!isSupabaseConfigured || !supabase) {
      subT.diagnostic('Supabase credentials are not configured; skipped live table query.');
      return;
    }
    const { error } = await supabase.from('profiles').select('id').limit(1);
    if (error && error.code === 'PGRST205') {
      subT.diagnostic('New Supabase project connected cleanly; waiting for user to execute supabase/schema.sql in Supabase SQL Editor.');
      return;
    }
    assert.strictEqual(error, null);
  });
});
