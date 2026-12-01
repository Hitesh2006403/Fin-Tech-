import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import app from './backend/server.js';
import db from './backend/db.js';
import { bankSyncService } from './backend/services/bankSyncService.js';

let server;
let baseUrl;
const createdUserIds = [];

async function apiJson(pathname, { method = 'GET', token = null, headers = {}, body = null } = {}) {
  const reqHeaders = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers
  };
  let reqBody = body;
  if (body && typeof body === 'object' && !(body instanceof Buffer)) {
    reqHeaders['Content-Type'] = 'application/json';
    reqBody = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: reqHeaders,
    body: reqBody
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, data };
}

before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  for (const uid of createdUserIds) {
    try {
      await bankSyncService.disconnectBankConnection(uid).catch(() => {});
      await db.deleteUserAsync(uid);
    } catch {}
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('FinSight Final PDF Report, Live Bank-AI Sync & Security Audit Suite', () => {
  const runId = Date.now();
  const userEmail = `final_verify_${runId}@example.com`;
  let userToken;
  let userId;
  let bankToken;
  let bankAccountId;
  let incomeId;

  test('1. Register isolated user, verify CORS & security headers', async () => {
    const reg = await apiJson('/api/auth/register', {
      method: 'POST',
      headers: { Origin: 'https://fin-tech.vercel.app' },
      body: { email: userEmail, name: 'Kiran Verify', password: 'VerifyPass2026!' }
    });
    assert.equal(reg.status, 200);
    assert.equal(reg.headers.get('access-control-allow-origin'), 'https://fin-tech.vercel.app');
    assert.equal(reg.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(reg.headers.get('x-frame-options'), 'DENY');
    assert.ok(reg.headers.get('referrer-policy'));

    userToken = reg.data.token;
    userId = reg.data.user.id;
    createdUserIds.push(userId);

    // Reject arbitrary wildcard *.vercel.app origin
    const rogueCors = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://malicious-phish-app.vercel.app' }
    });
    assert.equal(rogueCors.headers.get('access-control-allow-origin'), null);
  });

  test('2. Seed preferences, income, unpaid bill, connect Demo Bank & verify auto-sync in AI Analyzer', async () => {
    const prefRes = await apiJson('/api/preferences', {
      method: 'PUT',
      token: userToken,
      body: { startingBalance: 45000, safetyBuffer: 15000, preferredLanguage: 'en' }
    });
    assert.equal(prefRes.status, 200);

    const incRes = await apiJson('/api/incomes', {
      method: 'POST',
      token: userToken,
      body: {
        title: 'Client Milestone Payout',
        amount: 60000,
        expectedDate: '2026-12-01',
        actualDate: '2026-12-01',
        status: 'received',
        source: 'Freelance'
      }
    });
    assert.equal(incRes.status, 201);
    incomeId = incRes.data.income.id;

    const billRes = await apiJson('/api/expenses', {
      method: 'POST',
      token: userToken,
      body: {
        title: 'Cloud Infrastructure Hosting',
        category: 'Software & Tools',
        amount: 4500,
        dueDate: '2026-12-05',
        status: 'unpaid',
        isEssential: true
      }
    });
    assert.equal(billRes.status, 201);

    // Register & connect Nexus Demo Bank
    const bankEmail = `bank_${runId}@nexus.local`;
    const bankReg = await apiJson('/api/mock-bank/auth/register', {
      method: 'POST',
      token: userToken,
      body: {
        holderName: 'Kiran Verify',
        email: bankEmail,
        pin: '1234',
        accountType: 'Checking',
        openingBalance: 120000
      }
    });
    assert.equal(bankReg.status, 201);
    bankToken = bankReg.data.portalToken;
    bankAccountId = bankReg.data.account.id;

    const startRes = await apiJson('/api/bank/connect/start', { method: 'POST', token: userToken });
    assert.equal(startRes.status, 200);
    const authzRes = await apiJson('/api/mock-bank/oauth/authorize', {
      method: 'POST',
      token: userToken,
      headers: { 'X-Bank-Portal-Token': bankToken },
      body: { state: startRes.data.state, scopes: startRes.data.scopes, approved: true }
    });
    assert.equal(authzRes.status, 200);
    const exchRes = await apiJson('/api/bank/exchange', {
      method: 'POST',
      token: userToken,
      body: { code: authzRes.data.code, state: startRes.data.state }
    });
    assert.equal(exchRes.status, 200);
    assert.equal(exchRes.data.success, true);
    assert.equal(exchRes.data.connection?.status, 'connected');

    // Post brand-new debit expense directly inside Nexus Demo Bank WITHOUT manual /api/bank/sync
    const bankTxRes = await apiJson('/api/mock-bank/portal/transactions', {
      method: 'POST',
      headers: { 'X-Bank-Portal-Token': bankToken },
      body: {
        title: 'Bengaluru Metro Card Recharge',
        merchantOrSender: 'BMRCL',
        category: 'Transport',
        direction: 'debit',
        kind: 'expense_payment',
        amount: 1250,
        txDate: '2026-12-02'
      }
    });
    assert.equal(bankTxRes.status, 201);

    // AI Analyzer MUST automatically sync the new bank activity and reflect ₹1,250 expense immediately
    const analyzerRes = await apiJson('/api/analyzer/overview', { token: userToken });
    assert.equal(analyzerRes.status, 200);
    assert.equal(analyzerRes.data.dataSource.bankAutoSynced, true);
    assert.ok(analyzerRes.data.dataSource.bankSyncedChanges >= 1);
    assert.equal(analyzerRes.data.analysis.connectedBank.isConnected, true);
    assert.equal(analyzerRes.data.analysis.connectedBank.reportedBalance, 118750);
    assert.ok(analyzerRes.data.analysis.overview.totalExpensesActual >= 1250);

    // Importing a CSV statement must preserve connectedBank synced transactions telemetry
    const csvSample = 'Date,Description,Amount,Type,Category\n2026-12-02,Cafe Coffee Day,-350,debit,Food\n';
    const form = new FormData();
    form.append('file', new Blob([csvSample], { type: 'text/csv' }), 'december_stmt.csv');
    const uploadRes = await fetch(`${baseUrl}/api/analyzer/statements/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: form
    });
    assert.equal(uploadRes.status, 201);
    const uploadJson = await uploadRes.json();
    const stmtId = uploadJson.statement.statementId;
    const validIds = uploadJson.statement.rows.filter(r => r.validationStatus === 'valid').map(r => r.id);

    const importRes = await apiJson('/api/analyzer/statements/import', {
      method: 'POST',
      token: userToken,
      body: { statementId: stmtId, rows: validIds }
    });
    assert.equal(importRes.status, 200);
    assert.equal(importRes.data.analysis.connectedBank.isConnected, true);
    assert.ok(importRes.data.analysis.connectedBank.syncedTransactionsCount >= 1);
  });

  test('3. Ask AI for Final PDF Report (EN & KN) + Download valid complete PDF binary', async () => {
    const askEn = await apiJson('/api/analyzer/ask', {
      method: 'POST',
      token: userToken,
      body: { question: 'Generate final PDF report of all my financial data', language: 'en' }
    });
    assert.equal(askEn.status, 200);
    assert.equal(askEn.data.reply.reportDownload?.available, true);
    assert.equal(askEn.data.reply.reportDownload?.endpoint, '/api/reports/financial-pdf');

    const askKn = await apiJson('/api/analyzer/ask', {
      method: 'POST',
      token: userToken,
      body: { question: 'ಸಂಪೂರ್ಣ PDF ವರದಿ ತಯಾರಿಸಿ', language: 'kn' }
    });
    assert.equal(askKn.status, 200);
    assert.equal(askKn.data.reply.language, 'kn');
    assert.equal(askKn.data.reply.reportDownload?.available, true);

    // Fetch actual PDF binary
    const pdfRes = await fetch(`${baseUrl}/api/reports/financial-pdf`, {
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    assert.match(pdfRes.headers.get('content-disposition') || '', /attachment; filename="finsight-final-financial-report-.*\.pdf"/);

    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    const pdfText = pdfBuf.toString('latin1');
    assert.ok(pdfText.startsWith('%PDF-1.4'));
    assert.ok(pdfText.includes('xref'));
    assert.ok(pdfText.includes('%%EOF'));
    assert.ok(pdfText.includes('Kiran Verify'));
    assert.ok(pdfText.includes('Client Milestone Payout'));
    assert.ok(pdfText.includes('Cloud Infrastructure Hosting'));
    assert.ok(pdfText.includes('Bengaluru Metro Card Recharge'));
    assert.ok(pdfText.includes('Nexus Demo Bank'));
  });

  test('4. Security controls: IDOR guards, fraud bounds, unauthenticated issues, change-password, suspension revocation, rate limiting', async () => {
    // 4a. Unauthenticated PDF / issues rejected
    const unauthPdf = await fetch(`${baseUrl}/api/reports/financial-pdf`);
    assert.equal(unauthPdf.status, 401);
    const unauthIssue = await apiJson('/api/admin/issues', {
      method: 'POST',
      body: { title: 'Spam', description: 'Unauthenticated' }
    });
    assert.equal(unauthIssue.status, 401);

    // 4b. IDOR immutable field tamper attempt cannot change id or userId
    const idorAttempt = await apiJson(`/api/incomes/${incomeId}`, {
      method: 'PUT',
      token: userToken,
      body: { id: 'forged_id', userId: 'usr_attacker', amount: 61000 }
    });
    assert.equal(idorAttempt.status, 200);
    assert.equal(idorAttempt.data.income.id, incomeId);
    assert.equal(idorAttempt.data.income.amount, 61000);

    // 4c. Negative / overflow fraud amount bounds
    const negExpense = await apiJson('/api/expenses', {
      method: 'POST',
      token: userToken,
      body: { title: 'Negative Fraud', category: 'Food', amount: -500, dueDate: '2026-12-03', status: 'paid' }
    });
    assert.equal(negExpense.status, 400);

    const overExpense = await apiJson('/api/expenses', {
      method: 'POST',
      token: userToken,
      body: { title: 'Overflow Fraud', category: 'Food', amount: 9999999999, dueDate: '2026-12-03', status: 'paid' }
    });
    assert.equal(overExpense.status, 400);

    // 4d. Persistent password change flow
    const badPw = await apiJson('/api/auth/change-password', {
      method: 'POST',
      token: userToken,
      body: { currentPassword: 'WrongPassword1!', newPassword: 'NewSecurePass2026!' }
    });
    assert.equal(badPw.status, 401);

    const okPw = await apiJson('/api/auth/change-password', {
      method: 'POST',
      token: userToken,
      body: { currentPassword: 'VerifyPass2026!', newPassword: 'NewSecurePass2026!' }
    });
    assert.equal(okPw.status, 200);

    const oldLogin = await apiJson('/api/auth/login', {
      method: 'POST',
      body: { email: userEmail, password: 'VerifyPass2026!' }
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await apiJson('/api/auth/login', {
      method: 'POST',
      body: { email: userEmail, password: 'NewSecurePass2026!' }
    });
    assert.equal(newLogin.status, 200);
    const freshToken = newLogin.data.token;

    // 4e. Admin suspension revokes active session immediately & blocks re-login + blocks admin self-suspend
    const adminLogin = await apiJson('/api/admin/login', {
      method: 'POST',
      body: { email: 'hiteshav2006@gmail.com', password: 'Admin@FinSight2026!Master' }
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;
    const adminId = adminLogin.data.user.id;

    const selfSuspend = await apiJson(`/api/admin/users/${adminId}/status`, {
      method: 'PUT',
      token: adminToken,
      body: { status: 'suspended', reason: 'Self test' }
    });
    assert.equal(selfSuspend.status, 400);

    const suspendUser = await apiJson(`/api/admin/users/${userId}/status`, {
      method: 'PUT',
      token: adminToken,
      body: { status: 'suspended', reason: 'Fraud verification check' }
    });
    assert.equal(suspendUser.status, 200);

    const revokedSessionUse = await apiJson('/api/financials', { token: freshToken });
    assert.ok(revokedSessionUse.status === 401 || revokedSessionUse.status === 403);

    const suspendedRelogin = await apiJson('/api/auth/login', {
      method: 'POST',
      body: { email: userEmail, password: 'NewSecurePass2026!' }
    });
    assert.equal(suspendedRelogin.status, 403);

    // 4f. Brute-force login rate limiter triggers 429 after rapid retries on same account
    const spamEmail = `ratelimit_${runId}@example.com`;
    let saw429 = false;
    for (let i = 0; i < 18; i++) {
      const r = await apiJson('/api/auth/login', {
        method: 'POST',
        body: { email: spamEmail, password: 'WrongPassword!' }
      });
      if (r.status === 429) {
        saw429 = true;
        break;
      }
    }
    assert.equal(saw429, true);

    // 4g. Clear user data cleanly disconnects bank connection
    await apiJson(`/api/admin/users/${userId}/status`, {
      method: 'PUT',
      token: adminToken,
      body: { status: 'active', reason: 'Restore for clear check' }
    });
    const relogin2 = await apiJson('/api/auth/login', {
      method: 'POST',
      body: { email: userEmail, password: 'NewSecurePass2026!' }
    });
    assert.equal(relogin2.status, 200);
    const clearRes = await apiJson('/api/demo/clear', { method: 'POST', token: relogin2.data.token });
    assert.equal(clearRes.status, 200);
    const bankStatusAfterClear = await apiJson('/api/bank/status', { token: relogin2.data.token });
    assert.equal(bankStatusAfterClear.data.connected, false);
  });

  test('5. i18n EN and KN JSON translation files have 100% key parity', () => {
    const enJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/i18n/en.json'), 'utf8'));
    const knJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/i18n/kn.json'), 'utf8'));
    function collectKeys(obj, prefix = '') {
      let keys = [];
      for (const [k, v] of Object.entries(obj)) {
        const nextKey = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          keys = keys.concat(collectKeys(v, nextKey));
        } else {
          keys.push(nextKey);
        }
      }
      return keys.sort();
    }
    const enKeys = collectKeys(enJson);
    const knKeys = collectKeys(knJson);
    assert.deepEqual(enKeys, knKeys);
  });
});
