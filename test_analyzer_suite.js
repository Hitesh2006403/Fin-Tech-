import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from './backend/server.js';
import { analyzeUserFinances } from './backend/services/analyzerService.js';
import { parseFinancialStatement } from './backend/services/statementParserService.js';

let server;
let baseUrl;
let tokenA;
let tokenB;
let userAId;
let userBId;

function buildMinimalPdf(textContent) {
  // Generates a valid single-page PDF containing uncompressed readable text stream
  const escaped = String(textContent || '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
  const lines = escaped.split(/\r?\n/);
  const tjOps = lines.map((line, i) => `(${line}) Tj 0 -16 Td`).join('\n');
  const streamBody = `BT\n/F1 11 Tf\n50 750 Td\n${tjOps}\nET`;

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'utf8')} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

async function registerTestUser(prefix) {
  const email = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}@example.com`;
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: prefix,
      email,
      password: 'AnalyzerTestPass123!'
    })
  });
  const body = await res.json();
  assert.equal(res.status, 200);
  return { token: body.token, user: body.user, email };
}

before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  const userA = await registerTestUser('analyzer_a');
  const userB = await registerTestUser('analyzer_b');
  tokenA = userA.token;
  tokenB = userB.token;
  userAId = userA.user.id;
  userBId = userB.user.id;

  // Clear demo data for clean isolated User A accounting
  await fetch(`${baseUrl}/api/demo/clear`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` }
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('FinSight Personal Finance Analyzer — Full Verification Suite', () => {
  test('1. Rejects unauthenticated access to all /api/analyzer/* routes with 401', async () => {
    const endpoints = [
      { method: 'GET', url: '/api/analyzer/overview' },
      { method: 'POST', url: '/api/analyzer/insights' },
      { method: 'POST', url: '/api/analyzer/ask' },
      { method: 'POST', url: '/api/analyzer/statements/upload' },
      { method: 'POST', url: '/api/analyzer/statements/import' }
    ];
    for (const ep of endpoints) {
      const res = await fetch(`${baseUrl}${ep.url}`, { method: ep.method });
      assert.equal(res.status, 401, `Expected 401 for ${ep.method} ${ep.url}`);
    }
  });

  test('2. Deterministic Analyzer Engine computes exact ratios, categories, recurring, unusual, refunds & handles zero-edge cases', () => {
    // Zero income + zero expenses
    const emptyAnalysis = analyzeUserFinances({
      financialData: { preferences: { startingBalance: 0, safetyBuffer: 25000 }, incomes: [], expenses: [] }
    });
    assert.equal(emptyAnalysis.overview.totalIncomeActual, 0);
    assert.equal(emptyAnalysis.overview.totalExpensesActual, 0);
    assert.equal(emptyAnalysis.overview.savingsRate, null);
    assert.equal(emptyAnalysis.overview.expenseToIncomeRatio, null);
    assert.equal(emptyAnalysis.overview.highestSpendingCategory, null);
    assert.equal(emptyAnalysis.meta.hasRecords, false);

    // Rich realistic scenario with received income, paid/unpaid expenses, refund, missing category & outlier
    const rich = analyzeUserFinances({
      financialData: {
        preferences: { startingBalance: 50000, safetyBuffer: 25000 },
        leanSavings: { weeks: 4, expectedLowIncomePerWeek: 4000, essentialWeeklyExpenses: 10000, currentDesignatedReserve: 12000 },
        incomes: [
          { id: 'i1', title: 'Retainer Oct', amount: 100000, status: 'received', actualDate: '2026-10-05', expectedDate: '2026-10-05' },
          { id: 'i2', title: 'Pending Milestone', amount: 40000, status: 'confirmed', expectedDate: '2026-11-20' }
        ],
        expenses: [
          { id: 'e1', title: 'Rent', category: 'Housing', amount: 25000, status: 'paid', paidDate: '2026-10-02', dueDate: '2026-10-02', isEssential: true, recurring: 'monthly' },
          { id: 'e2', title: 'Groceries A', category: 'Food', amount: 3000, status: 'paid', paidDate: '2026-10-06', dueDate: '2026-10-06', isEssential: true },
          { id: 'e3', title: 'Groceries B', category: 'Food', amount: 3500, status: 'paid', paidDate: '2026-10-12', dueDate: '2026-10-12', isEssential: true },
          { id: 'e4', title: 'Dinner Party', category: 'Food', amount: 3500, status: 'paid', paidDate: '2026-10-15', dueDate: '2026-10-15', isEssential: false },
          { id: 'e5', title: 'Cashback Refund', category: 'Refund', amount: -2000, status: 'paid', paidDate: '2026-10-18', dueDate: '2026-10-18', isEssential: false },
          { id: 'e6', title: 'Misc Uncategorized', category: '', amount: 2000, status: 'paid', paidDate: '2026-10-20', dueDate: '2026-10-20', isEssential: false }
        ]
      }
    });

    assert.equal(rich.overview.totalIncomeActual, 100000);
    assert.equal(rich.overview.confirmedIncomeTotal, 40000);
    assert.equal(rich.overview.totalRefunds, 2000);
    // Gross paid = 25000+3000+3500+3500+2000 = 37000; net of 2000 refund = 35000
    assert.equal(rich.overview.grossPaidExpenses, 37000);
    assert.equal(rich.overview.totalExpensesActual, 35000);
    assert.equal(rich.overview.netSavings, 65000);
    assert.equal(rich.overview.savingsRate, 65);
    assert.equal(rich.overview.expenseToIncomeRatio, 35);
    assert.equal(rich.overview.highestSpendingCategory.category, 'Housing');
    assert.equal(rich.meta.dataQuality.missingCategoriesCount, 1);
    assert.equal(rich.spendingIntelligence.recurringExpenses.length >= 1, true);
    assert.equal(rich.spendingIntelligence.refundsDetected.length, 1);
  });

  test('3. CSV upload parses quoted currency amounts, previews without mutating DB, detects duplicates & imports cleanly', async () => {
    const csvContent = [
      'Date,Description,Debit,Credit,Category',
      '2026-10-05,"Client Retainer ACME",,"₹1,20,000.00",Income',
      '2026-10-07,"Swiggy Order","₹850.00",,',
      '2026-10-09,"House Rent","₹22,000.00",,Rent',
      '2026-10-09,"House Rent","₹22,000.00",,Rent'
    ].join('\n');

    const form = new FormData();
    form.append('file', new Blob([csvContent], { type: 'text/csv' }), 'bank_oct.csv');

    const uploadRes = await fetch(`${baseUrl}/api/analyzer/statements/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: form
    });
    const uploadBody = await uploadRes.json();
    assert.equal(uploadRes.status, 201);
    assert.equal(uploadBody.success, true);
    assert.equal(uploadBody.statement.fileType, 'csv');
    assert.equal(uploadBody.statement.summary.totalRows, 4);
    assert.equal(uploadBody.statement.summary.validCount, 3);
    assert.equal(uploadBody.statement.summary.duplicateCount, 1);
    assert.equal(uploadBody.statement.summary.totalCredits, 120000);

    const statementId = uploadBody.statement.statementId;

    // Cross-user isolation: User B must NOT see User A's statement and cannot import it
    const userBOverviewRes = await fetch(`${baseUrl}/api/analyzer/overview`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    const userBOverview = await userBOverviewRes.json();
    assert.equal(userBOverview.statements.some(s => s.statementId === statementId), false);

    const userBImportRes = await fetch(`${baseUrl}/api/analyzer/statements/import`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ statementId })
    });
    assert.equal(userBImportRes.status, 404);

    // Import User A's valid rows
    const importRes = await fetch(`${baseUrl}/api/analyzer/statements/import`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ statementId })
    });
    const importBody = await importRes.json();
    assert.equal(importRes.status, 200);
    assert.equal(importBody.importedCount, 3);
    assert.equal(importBody.analysis.overview.totalIncomeActual, 120000);
    assert.equal(importBody.analysis.overview.totalExpensesActual, 22850);
    assert.equal(importBody.analysis.overview.netSavings, 97150);

    // Re-importing the exact same rows skips duplicates safely
    const reimportRes = await fetch(`${baseUrl}/api/analyzer/statements/import`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ statementId, rows: uploadBody.statement.rows.filter(r => r.validationStatus === 'valid') })
    });
    const reimportBody = await reimportRes.json();
    assert.equal(reimportRes.status, 200);
    assert.equal(reimportBody.importedCount, 0);
    assert.equal(reimportBody.skippedDuplicates, 3);
  });

  test('4. PDF statement parsing extracts rows & powers grounded Ask Your Finances RAG Q&A and Single/Multi Insights', async () => {
    const pdfBuf = buildMinimalPdf([
      '2026-10-14 AWS Cloud Hosting 4500.00 DR',
      '2026-10-16 Consulting Payout CR 30000.00'
    ].join('\n'));

    const parsedPdf = await parseFinancialStatement({
      buffer: pdfBuf,
      fileName: 'october_statement.pdf',
      mimeType: 'application/pdf',
      existingFinancials: {}
    });
    assert.equal(parsedPdf.fileType, 'pdf');
    assert.ok(parsedPdf.extractedText.includes('AWS Cloud Hosting'));
    assert.equal(parsedPdf.rows.length, 2);

    // Ask Your Finances grounded question via API
    const askRes = await fetch(`${baseUrl}/api/analyzer/ask`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'How much am I spending and what is my net savings rate?', mode: 'multi' })
    });
    const askBody = await askRes.json();
    assert.equal(askRes.status, 200);
    assert.equal(askBody.success, true);
    assert.match(askBody.reply.answer, /1,20,000|22,850|97,150/);
    assert.ok(Array.isArray(askBody.reply.citations) && askBody.reply.citations.length > 0);
    assert.equal(askBody.chatHistory.length, 2);

    // Single-agent insights endpoint
    const singleRes = await fetch(`${baseUrl}/api/analyzer/insights`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'single' })
    });
    const singleBody = await singleRes.json();
    assert.equal(singleRes.status, 200);
    assert.equal(singleBody.insights.strategy, 'single-deterministic');
    assert.ok(Array.isArray(singleBody.insights.sections.recommendations));
  });

  test('5. Phase 2 Strict Cross-User Isolation: spoofed userId ignored, User A secrets/statements/chat never leak to User B', async () => {
    // Clear User B and record one distinct small User B expense
    await fetch(`${baseUrl}/api/demo/clear`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: userAId, // Attempted userId spoofing in body must be ignored
        title: 'User B Private Expense',
        category: 'Utilities',
        amount: 777,
        dueDate: '2026-10-10',
        paidDate: '2026-10-10',
        status: 'paid',
        isEssential: true
      })
    });

    // User B requests overview while attempting query-param & body userId spoofing toward User A
    const spoofRes = await fetch(`${baseUrl}/api/analyzer/overview?userId=${encodeURIComponent(userAId)}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    const spoofBody = await spoofRes.json();
    assert.equal(spoofRes.status, 200);
    assert.equal(spoofBody.dataSource.ownerUserId, userBId);
    assert.notEqual(spoofBody.dataSource.ownerUserId, userAId);
    assert.equal(spoofBody.analysis.overview.totalIncomeActual, 0);
    assert.equal(spoofBody.analysis.overview.totalExpensesActual, 777);
    assert.equal(spoofBody.statements.length, 0);
    assert.equal(spoofBody.chatHistory.length, 0);

    // User B asks RAG bot while passing spoofed userId — must NOT expose User A's ₹1,20,000 / ₹22,850 / bank_oct.csv
    const botBRes = await fetch(`${baseUrl}/api/analyzer/ask`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: userAId,
        question: 'What is my total income, expenses, and uploaded bank statement?'
      })
    });
    const botBBody = await botBRes.json();
    assert.equal(botBRes.status, 200);
    assert.match(botBBody.reply.answer, /777/);
    assert.doesNotMatch(botBBody.reply.answer, /1,20,000|22,850|bank_oct\.csv/);

    // User B cannot delete User A's statements or clear User A's chat history
    const stmtsARes = await fetch(`${baseUrl}/api/analyzer/statements`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    const stmtsABody = await stmtsARes.json();
    assert.ok(stmtsABody.statements.length >= 1);
    const targetStmtId = stmtsABody.statements[0].statementId;

    const delAttempt = await fetch(`${baseUrl}/api/analyzer/statements/${encodeURIComponent(targetStmtId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.equal(delAttempt.status, 404);

    // Clear User B chat and verify User A chat remains untouched
    await fetch(`${baseUrl}/api/analyzer/chat`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    const overviewARes = await fetch(`${baseUrl}/api/analyzer/overview`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    const overviewABody = await overviewARes.json();
    assert.equal(overviewABody.dataSource.ownerUserId, userAId);
    assert.ok(overviewABody.statements.some(s => s.statementId === targetStmtId));
    assert.ok(overviewABody.chatHistory.length >= 2);
  });

  test('6. Brand-new real accounts start completely empty at ₹0 and reflect only user-added records (demo fallback disabled by default)', async () => {
    const cleanUser = await registerTestUser('clean_nodemo');
    const emptyFinRes = await fetch(`${baseUrl}/api/financials`, {
      headers: { Authorization: `Bearer ${cleanUser.token}` }
    });
    const emptyFinBody = await emptyFinRes.json();
    assert.equal(emptyFinRes.status, 200);
    assert.equal(emptyFinBody.data.incomes.length, 0);
    assert.equal(emptyFinBody.data.expenses.length, 0);
    assert.equal(emptyFinBody.data.computed.balanceDetails.availableCash, 0);

    const res = await fetch(`${baseUrl}/api/analyzer/overview`, {
      headers: { Authorization: `Bearer ${cleanUser.token}` }
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.dataSource.disableStarterDemoData, true);
    assert.equal(body.analysis.meta.hasRecords, false);
    assert.equal(body.analysis.overview.totalIncomeActual, 0);
    assert.equal(body.analysis.overview.totalExpensesActual, 0);
    assert.equal(body.analysis.overview.availableCash, 0);

    // Adding a ₹25,000 received income moves Available Cash from ₹0 to ₹25,000 ONLY (never ₹60,000 -> ₹85,000)
    const addIncRes = await fetch(`${baseUrl}/api/incomes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cleanUser.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'First Real Freelance Deposit',
        source: 'Direct Client',
        amount: 25000,
        expectedDate: '2026-12-01',
        actualDate: '2026-12-01',
        status: 'received'
      })
    });
    assert.equal(addIncRes.status, 201);
    const addIncJson = await addIncRes.json();
    assert.equal(addIncJson.snapshot.computed.balanceDetails.availableCash, 25000);
    assert.equal(addIncJson.snapshot.incomes.length, 1);

    const afterAnalyzerRes = await fetch(`${baseUrl}/api/analyzer/overview`, {
      headers: { Authorization: `Bearer ${cleanUser.token}` }
    });
    const afterAnalyzerBody = await afterAnalyzerRes.json();
    assert.equal(afterAnalyzerRes.status, 200);
    assert.equal(afterAnalyzerBody.analysis.meta.hasRecords, true);
    assert.equal(afterAnalyzerBody.analysis.overview.totalIncomeActual, 25000);
    assert.equal(afterAnalyzerBody.analysis.overview.totalExpensesActual, 0);
    assert.equal(afterAnalyzerBody.analysis.overview.availableCash, 25000);
  });

  test('7. Daily Forecast & Buffer Delay Simulator curves update cleanly on statement upload/import, bill add/delete, and statement delete', async () => {
    const reactiveUser = await registerTestUser('forecast_react');
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const futureDate = (daysAhead) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + daysAhead);
      return d.toISOString().slice(0, 10);
    };

    // 1. Upload & import statement (+₹80,000 received income, -₹30,000 paid expense => net ₹50,000)
    const csv = [
      'Date,Description,Debit,Credit,Category',
      `${today},"Client Milestone Deposit",,"80000.00",Income`,
      `${today},"Studio Supplies","30000.00",,Other`
    ].join('\n');
    const form = new FormData();
    form.append('file', new Blob([csv], { type: 'text/csv' }), 'reactive_test.csv');
    const upRes = await fetch(`${baseUrl}/api/analyzer/statements/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${reactiveUser.token}` },
      body: form
    });
    assert.equal(upRes.status, 201);
    const upJson = await upRes.json();
    const stmtId = upJson.statement.statementId;

    const impRes = await fetch(`${baseUrl}/api/analyzer/statements/import`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${reactiveUser.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ statementId: stmtId })
    });
    assert.equal(impRes.status, 200);
    const impJson = await impRes.json();
    assert.equal(impJson.snapshot.computed.standardForecast.currentBalance, 50000);
    assert.equal(impJson.snapshot.computed.standardForecast.endingBeforePaymentBalance, 50000);
    assert.equal(impJson.snapshot.computed.standardForecast.endingAfterPaymentBalance, 50000);

    // 2. Add an unpaid bill due in 5 days -> After Payment drops while Before Payment stays 50,000
    const addExpRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${reactiveUser.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Upcoming Hosting Bill',
        category: 'Utilities',
        amount: 20000,
        dueDate: futureDate(5),
        status: 'unpaid',
        isEssential: true
      })
    });
    assert.equal(addExpRes.status, 201);
    const addExpJson = await addExpRes.json();
    assert.equal(addExpJson.snapshot.computed.standardForecast.currentBalance, 50000);
    assert.equal(addExpJson.snapshot.computed.standardForecast.endingBeforePaymentBalance, 50000);
    assert.equal(addExpJson.snapshot.computed.standardForecast.endingAfterPaymentBalance, 30000);
    assert.equal(addExpJson.snapshot.computed.standardForecast.totalScheduledBills, 20000);

    // 3. Verify Delay + Unexpected Expense Simulator responds to buffer & uploaded bills
    const calcRes = await fetch(`${baseUrl}/api/financials/calculate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${reactiveUser.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        delayConfig: { incomeId: '', delayDays: 10, unexpectedExpense: 10000, incomeReductionPct: 0 }
      })
    });
    assert.equal(calcRes.status, 200);
    const calcJson = await calcRes.json();
    assert.ok(Array.isArray(calcJson.simulation.bufferStressCurve) && calcJson.simulation.bufferStressCurve.length >= 2);
    assert.equal(calcJson.simulation.simulated.minimumBalance, 20000); // 50k - 20k bill - 10k shock

    // 4. Delete manual bill -> After Payment recovers back to 50,000
    const delExpRes = await fetch(`${baseUrl}/api/expenses/${encodeURIComponent(addExpJson.expense.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${reactiveUser.token}` }
    });
    assert.equal(delExpRes.status, 200);
    const delExpJson = await delExpRes.json();
    assert.equal(delExpJson.snapshot.computed.standardForecast.endingAfterPaymentBalance, 50000);

    // 5. Delete uploaded statement -> imported transactions removed & forecast returns to ₹0
    const delStmtRes = await fetch(`${baseUrl}/api/analyzer/statements/${encodeURIComponent(stmtId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${reactiveUser.token}` }
    });
    assert.equal(delStmtRes.status, 200);
    const delStmtJson = await delStmtRes.json();
    assert.equal(delStmtJson.removedLedgerCount, 2);
    assert.equal(delStmtJson.snapshot.computed.standardForecast.currentBalance, 0);
    assert.equal(delStmtJson.snapshot.computed.standardForecast.endingAfterPaymentBalance, 0);
    assert.equal(delStmtJson.snapshot.incomes.length, 0);
    assert.equal(delStmtJson.snapshot.expenses.length, 0);
  });
});
