import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { app } from './backend/server.js';
import { db } from './backend/db.js';
import { mockBankService, getBankOAuthClientConfig } from './backend/services/mockBankService.js';
import { supabase } from './backend/supabase.js';

const PORT = 3097;
const BASE_URL = `http://localhost:${PORT}`;
const MOCK_BANK_FILE = path.resolve(process.cwd(), 'backend/data/mock_bank.json');
const BANK_CONN_FILE = path.resolve(process.cwd(), 'backend/data/bank_connections.json');

async function jsonReq(method, urlPath, { body, headers = {} } = {}) {
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { status: res.status, ok: res.ok, data };
}

test('Simulated Mock Bank Integration — Full E2E & Security Verification', async (t) => {
  let server;
  const createdUserIds = [];
  let createdBankAccountId = null;

  const prevMockBankFile = fs.existsSync(MOCK_BANK_FILE) ? fs.readFileSync(MOCK_BANK_FILE, 'utf8') : null;
  const prevBankConnFile = fs.existsSync(BANK_CONN_FILE) ? fs.readFileSync(BANK_CONN_FILE, 'utf8') : null;

  t.before(async () => {
    await new Promise(resolve => {
      server = app.listen(PORT, () => resolve());
    });
  });

  t.after(async () => {
    for (const uid of createdUserIds) {
      await db.deleteUserAsync(uid).catch(() => {});
    }
    if (supabase && createdBankAccountId) {
      try { await supabase.from('bank_imported_transactions').delete().eq('user_id', createdUserIds[0] || ''); } catch {}
      try { await supabase.from('bank_connections').delete().eq('user_id', createdUserIds[0] || ''); } catch {}
      try { await supabase.from('bank_consents').delete().eq('bank_account_id', createdBankAccountId); } catch {}
      try { await supabase.from('mock_bank_ledger').delete().eq('account_id', createdBankAccountId); } catch {}
      try { await supabase.from('mock_bank_accounts').delete().eq('id', createdBankAccountId); } catch {}
    }
    if (prevMockBankFile !== null) {
      fs.writeFileSync(MOCK_BANK_FILE, prevMockBankFile, 'utf8');
    } else if (fs.existsSync(MOCK_BANK_FILE)) {
      fs.writeFileSync(MOCK_BANK_FILE, JSON.stringify({ accounts: [], ledger: [], consents: [], authCodes: {}, tokens: {} }, null, 2), 'utf8');
    }
    if (prevBankConnFile !== null) {
      fs.writeFileSync(BANK_CONN_FILE, prevBankConnFile, 'utf8');
    } else if (fs.existsSync(BANK_CONN_FILE)) {
      fs.writeFileSync(BANK_CONN_FILE, JSON.stringify({ connections: [], importedTransactions: [] }, null, 2), 'utf8');
    }
    if (server) {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
  });

  let userAToken = '';
  let userAId = '';
  let userBToken = '';
  let portalToken = '';
  let oauthStateA = '';
  let consentIdA = '';
  const todayStr = new Date().toISOString().slice(0, 10);

  await t.test('1. Unauthenticated requests to FinSight Bank & Mock Bank portal routes are rejected (401)', async () => {
    const protectedBankEndpoints = [
      ['POST', '/api/bank/connect/start'],
      ['POST', '/api/bank/exchange'],
      ['GET', '/api/bank/status'],
      ['POST', '/api/bank/sync'],
      ['POST', '/api/bank/disconnect'],
      ['GET', '/api/bank/transactions']
    ];

    for (const [method, endpoint] of protectedBankEndpoints) {
      const res = await jsonReq(method, endpoint, method === 'GET' ? {} : { body: {} });
      assert.equal(res.status, 401, `${method} ${endpoint} should return 401 without FinSight auth`);
    }

    const portalUnauth = await jsonReq('GET', '/api/mock-bank/portal/me');
    assert.equal(portalUnauth.status, 401, 'Mock bank portal should reject unauthenticated access');
  });

  await t.test('2. Register two isolated FinSight users and verify empty initial bank connection status', async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const regA = await jsonReq('POST', '/api/auth/register', {
      body: { name: 'Bank Test User A', email: `bank_a_${suffix}@finsight.test`, password: 'Password@123' }
    });
    assert.equal(regA.status, 200);
    userAToken = regA.data.token;
    userAId = regA.data.user.id;
    createdUserIds.push(userAId);

    const regB = await jsonReq('POST', '/api/auth/register', {
      body: { name: 'Bank Test User B', email: `bank_b_${suffix}@finsight.test`, password: 'Password@123' }
    });
    assert.equal(regB.status, 200);
    userBToken = regB.data.token;
    createdUserIds.push(regB.data.user.id);

    const statusA = await jsonReq('GET', '/api/bank/status', {
      headers: { Authorization: `Bearer ${userAToken}` }
    });
    assert.equal(statusA.status, 200);
    assert.equal(statusA.data.connected, false);
    assert.equal(statusA.data.connection, null);
    assert.deepEqual(statusA.data.recentBankTransactions, []);
  });

  await t.test('3. Create Demo Bank account (no hardcoded seed data) & verify pinHash is omitted', async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const created = await jsonReq('POST', '/api/mock-bank/auth/register', {
      body: {
        holderName: 'Aarav Sandbox Customer',
        email: `demo_cust_${suffix}@nexusbank.test`,
        pin: '4829',
        accountType: 'Checking',
        openingBalance: 50000
      }
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.isSimulated, true);
    assert.ok(created.data.portalToken?.startsWith('mb_sess_'));
    assert.equal(created.data.account.pinHash, undefined, 'pinHash must never leak to frontend');
    assert.equal(created.data.account.availableBalance, 50000);
    assert.ok(created.data.account.accountNumberMasked.startsWith('••••'));

    createdBankAccountId = created.data.account.id;
    portalToken = created.data.portalToken;

    const meRes = await jsonReq('GET', '/api/mock-bank/portal/me', {
      headers: { 'x-bank-portal-token': portalToken }
    });
    assert.equal(meRes.status, 200);
    assert.deepEqual(meRes.data.transactions, [], 'New bank account ledger must start 100% empty');
  });

  await t.test('4. Setup FinSight manual safety buffer + unpaid bill, and record bank credits/debits', async () => {
    const prefRes = await jsonReq('PUT', '/api/preferences', {
      headers: { Authorization: `Bearer ${userAToken}` },
      body: { safetyBuffer: 5000, forecastHorizonDays: 30 }
    });
    assert.equal(prefRes.status, 200);

    // Manual unpaid bill that should be reconciled cleanly when bank debit arrives
    const billRes = await jsonReq('POST', '/api/expenses', {
      headers: { Authorization: `Bearer ${userAToken}` },
      body: {
        title: 'Adobe Creative Cloud',
        amount: 3000,
        dueDate: todayStr,
        status: 'unpaid',
        isEssential: true,
        priority: 'high',
        category: 'Software & Tools'
      }
    });
    assert.equal(billRes.status, 201);

    // Record 4 bank transactions: payout (+40,000), refund (+1,500), matching bill debit (-3,000), new expense (-2,000)
    const txInputs = [
      { direction: 'credit', kind: 'income_payout', title: 'Acme Corp Sprint Retainer', merchantOrSender: 'Acme Corp', category: 'Freelance Income', amount: 40000, txDate: todayStr },
      { direction: 'credit', kind: 'refund', title: 'Amazon Marketplace Cashback Refund', merchantOrSender: 'Amazon', category: 'Refunds', amount: 1500, txDate: todayStr },
      { direction: 'debit', kind: 'bill_payment', title: 'Adobe Creative Cloud Monthly', merchantOrSender: 'Adobe Systems', category: 'Software & Tools', amount: 3000, txDate: todayStr },
      { direction: 'debit', kind: 'bill_payment', title: 'AWS Cloud Hosting', merchantOrSender: 'Amazon Web Services', category: 'Cloud', amount: 2000, txDate: todayStr }
    ];

    for (const tx of txInputs) {
      const r = await jsonReq('POST', '/api/mock-bank/portal/transactions', {
        headers: { 'x-bank-portal-token': portalToken },
        body: tx
      });
      assert.equal(r.status, 201);
    }

    // Balance = 50000 + 40000 + 1500 - 3000 - 2000 = 86500
    const meCheck = await jsonReq('GET', '/api/mock-bank/portal/me', {
      headers: { 'x-bank-portal-token': portalToken }
    });
    assert.equal(meCheck.data.account.availableBalance, 86500);
    assert.equal(meCheck.data.transactions.length, 4);
  });

  await t.test('5. OAuth Security: Cross-user CSRF state rejection, invalid client secret rejection & consent denial', async () => {
    const startRes = await jsonReq('POST', '/api/bank/connect/start', {
      headers: { Authorization: `Bearer ${userAToken}` }
    });
    assert.equal(startRes.status, 200);
    assert.ok(startRes.data.state?.startsWith('bst_'));
    oauthStateA = startRes.data.state;

    // Cross-user state mismatch (User B trying to use User A's OAuth state)
    const crossUserAuth = await jsonReq('POST', '/api/mock-bank/oauth/authorize', {
      headers: {
        Authorization: `Bearer ${userBToken}`,
        'x-bank-portal-token': portalToken
      },
      body: { state: oauthStateA, approved: true }
    });
    assert.equal(crossUserAuth.status, 403, 'Cross-user OAuth state must fail with 403');

    // User A denies consent explicitly
    const deniedRes = await jsonReq('POST', '/api/mock-bank/oauth/authorize', {
      headers: {
        Authorization: `Bearer ${userAToken}`,
        'x-bank-portal-token': portalToken
      },
      body: { state: oauthStateA, approved: false }
    });
    assert.equal(deniedRes.status, 200);
    assert.equal(deniedRes.data.approved, false);
    assert.equal(deniedRes.data.error, 'access_denied');
    assert.equal(deniedRes.data.code, undefined);

    // Invalid client secret rejected on server-to-server token endpoint
    const badClientRes = await jsonReq('POST', '/api/mock-bank/oauth/token', {
      headers: { Authorization: `Bearer ${userAToken}` },
      body: { code: 'mb_code_fake', client_id: getBankOAuthClientConfig().clientId, client_secret: 'wrong_secret' }
    });
    assert.equal(badClientRes.status, 401);
  });

  await t.test('6. Approve Consent -> Server Code Exchange -> Financial Engine Reconciliation -> Replay Blocked', async () => {
    const approveRes = await jsonReq('POST', '/api/mock-bank/oauth/authorize', {
      headers: {
        Authorization: `Bearer ${userAToken}`,
        'x-bank-portal-token': portalToken
      },
      body: {
        state: oauthStateA,
        scopes: ['read_accounts', 'read_balances', 'read_transactions'],
        approved: true
      }
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.approved, true);
    assert.ok(approveRes.data.code?.startsWith('mb_code_'));
    consentIdA = approveRes.data.consent.id;

    // Exchange authorization code via FinSight backend
    const exRes = await jsonReq('POST', '/api/bank/exchange', {
      headers: { Authorization: `Bearer ${userAToken}` },
      body: { code: approveRes.data.code, state: oauthStateA }
    });
    assert.equal(exRes.status, 200);
    assert.equal(exRes.data.success, true);

    // Zero sensitive token fields in API response
    assert.equal(exRes.data.connection.bankAccessTokenHash, undefined);
    assert.equal(exRes.data.connection.access_token, undefined);
    assert.equal(exRes.data.connection.reportedBalance, 86500);
    assert.equal(exRes.data.connection.isSimulated, true);

    // Verify summary counts: 1 income payout, 1 new expense (AWS), 1 reconciled manual bill (Adobe), 1 excluded refund
    assert.equal(exRes.data.summary.importedIncomeCount, 1);
    assert.equal(exRes.data.summary.importedExpenseCount, 1);
    assert.equal(exRes.data.summary.reconciledBillsCount, 1);
    assert.equal(exRes.data.summary.excludedNonIncomeCount, 1);

    // Verify authoritative Financial Snapshot calculations (single source of truth)
    const finRes = await jsonReq('GET', '/api/financials', {
      headers: { Authorization: `Bearer ${userAToken}` }
    });
    assert.equal(finRes.status, 200);
    const snap = finRes.data.data;

    assert.equal(snap.incomes.length, 1, 'Only payout credit enters incomes; refund credit must NOT become income');
    assert.equal(snap.incomes[0].title, 'Acme Corp Sprint Retainer');
    assert.equal(snap.expenses.length, 2, 'Manual Adobe bill reconciled in-place + AWS expense added (no duplicate Adobe entry)');

    const adobe = snap.expenses.find(e => e.title.includes('Adobe'));
    const aws = snap.expenses.find(e => e.title.includes('AWS'));
    assert.equal(adobe.status, 'paid', 'Manual Adobe bill must be marked paid via reconciliation');
    assert.equal(aws.category, 'Software & Tools');
    assert.equal(aws.isEssential, true);

    assert.equal(snap.computed.balanceDetails.availableCash, 86500, 'Available cash must match verified bank balance without double counting');
    assert.equal(snap.computed.safeToSpend.safeToSpendToday, 81500, 'Safe-to-Spend = 86500 - 5000 buffer');
    assert.ok(Array.isArray(snap.computed.standardForecast.forecast) && snap.computed.standardForecast.forecast.length > 0);
    assert.equal(snap.computed.standardForecast.startingBalance, 86500);
    assert.equal(snap.computed.standardForecast.forecast[0].closingBalance, 86500);

    // Replay attack: Re-using single-use authorization code must fail
    const replayRes = await jsonReq('POST', '/api/bank/exchange', {
      headers: { Authorization: `Bearer ${userAToken}` },
      body: { code: approveRes.data.code, state: oauthStateA }
    });
    assert.equal(replayRes.status, 400, 'Single-use auth code replay must be rejected');
  });

  await t.test('7. Duplicate Sync Protection & Incremental Live Sync Update', async () => {
    const dupSync = await jsonReq('POST', '/api/bank/sync', {
      headers: { Authorization: `Bearer ${userAToken}` }
    });
    assert.equal(dupSync.status, 200);
    assert.equal(dupSync.data.summary.importedIncomeCount, 0);
    assert.equal(dupSync.data.summary.importedExpenseCount, 0);
    assert.equal(dupSync.data.summary.duplicateSkippedCount, 4);
    assert.equal(dupSync.data.snapshot.computed.balanceDetails.availableCash, 86500);

    // Post a new bank debit after connection & trigger Sync Now
    const newTx = await jsonReq('POST', '/api/mock-bank/portal/transactions', {
      headers: { 'x-bank-portal-token': portalToken },
      body: {
        direction: 'debit',
        kind: 'standard',
        title: 'Swiggy Team Lunch',
        merchantOrSender: 'Swiggy',
        category: 'Food',
        amount: 1500,
        txDate: todayStr
      }
    });
    assert.equal(newTx.status, 201);

    const incSync = await jsonReq('POST', '/api/bank/sync', {
      headers: { Authorization: `Bearer ${userAToken}` }
    });
    assert.equal(incSync.status, 200);
    assert.equal(incSync.data.summary.importedExpenseCount, 1);
    assert.equal(incSync.data.summary.duplicateSkippedCount, 4);
    assert.equal(incSync.data.connection.reportedBalance, 85000);
    assert.equal(incSync.data.snapshot.computed.balanceDetails.availableCash, 85000);
    assert.equal(incSync.data.snapshot.computed.safeToSpend.safeToSpendToday, 80000);
  });

  await t.test('7b. AI Analyzer fetches connected bank data & Admin Portal displays bank accounts/links', async () => {
    // AI Analyzer Overview directly includes connected bank balance & synced tx telemetry
    const anOverview = await jsonReq('GET', '/api/analyzer/overview', {
      headers: { Authorization: `Bearer ${userAToken}` }
    });
    assert.equal(anOverview.status, 200);
    assert.equal(anOverview.data.analysis.connectedBank.isConnected, true);
    assert.equal(anOverview.data.analysis.connectedBank.reportedBalance, 85000);
    assert.equal(anOverview.data.analysis.connectedBank.excludedNonIncomeCount, 1);
    assert.equal(anOverview.data.analysis.connectedBank.syncedTransactionsCount, 5);
    assert.equal(anOverview.data.analysis.overview.availableCash, 85000);
    assert.equal(anOverview.data.dataSource.bankConnected, true);

    // AI Analyzer RAG Q&A cites connected_bank chunk and answers with verified bank balance
    const anAsk = await jsonReq('POST', '/api/analyzer/ask', {
      headers: { Authorization: `Bearer ${userAToken}` },
      body: { question: 'What is my connected bank balance and synced activity?' }
    });
    assert.equal(anAsk.status, 200);
    assert.ok(anAsk.data.reply.answer.includes('85,000'), 'AI Analyzer reply should cite verified ₹85,000 bank balance');
    assert.ok(anAsk.data.reply.citations.some(c => c.source === 'connected_bank'), 'RAG citations must include connected_bank');

    // Admin Portal stats & user list show live bank account count and user connection summary
    const adminLogin = await jsonReq('POST', '/api/admin/login', {
      body: {
        email: process.env.ADMIN_EMAIL || 'hiteshav2006@gmail.com',
        password: process.env.ADMIN_MASTER_PASSWORD || 'Admin@FinSight2026!Master'
      }
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    const statsRes = await jsonReq('GET', '/api/admin/stats', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(statsRes.status, 200);
    const adminStats = statsRes.data.data;
    assert.ok(adminStats.totalBankAccounts >= 1, 'Admin stats should report >= 1 added bank account');
    assert.ok(adminStats.connectedBankLinks >= 1, 'Admin stats should report >= 1 connected bank link');
    assert.ok(adminStats.totalBankSyncedTransactions >= 5, 'Admin stats should report synced bank tx count');
    assert.ok(adminStats.totalBankReportedBalance >= 85000);
    assert.ok(adminStats.bankAccounts.every(a => a.pinHash === undefined), 'Admin bankAccounts must never expose pinHash');

    const adminUsersRes = await jsonReq('GET', '/api/admin/users', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminUsersRes.status, 200);
    const matchedUserA = adminUsersRes.data.users.find(u => u.id === userAId || u.rawId === userAId);
    assert.ok(matchedUserA, 'Test userA should be visible in admin users list');
    assert.equal(matchedUserA.bankConnectionSummary?.status, 'connected');
    assert.equal(matchedUserA.bankConnectionSummary?.reportedBalance, 85000);
  });

  await t.test('8. Consent Revocation blocks sync (403) & Disconnect restores manual ledger cleanly', async () => {
    await mockBankService.revokeConsent(consentIdA, userAId);

    const revokedSync = await jsonReq('POST', '/api/bank/sync', {
      headers: { Authorization: `Bearer ${userAToken}` }
    });
    assert.equal(revokedSync.status, 403);
    assert.equal(revokedSync.data.code, 'CONSENT_REVOKED');

    const disRes = await jsonReq('POST', '/api/bank/disconnect', {
      headers: { Authorization: `Bearer ${userAToken}` }
    });
    assert.equal(disRes.status, 200);
    assert.equal(disRes.data.disconnected, true);
    assert.equal(disRes.data.connection, null);

    // Verify manual Adobe entry stays, pure mock_bank imports are cleanly removed
    const postDisFin = await jsonReq('GET', '/api/financials', {
      headers: { Authorization: `Bearer ${userAToken}` }
    });
    assert.equal(postDisFin.status, 200);
    assert.equal(postDisFin.data.data.incomes.length, 0);
    assert.equal(postDisFin.data.data.expenses.length, 1);
    assert.ok(postDisFin.data.data.expenses[0].title.includes('Adobe'));
    assert.equal(postDisFin.data.data.bankConnection || null, null);
  });
});
