import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { supabase } from '../supabase.js';
import { db, ensureProfileInSupabase, syncIncomeToSupabase, syncExpenseToSupabase, syncTransactionToSupabase } from '../db.js';
import { getBankOAuthClientConfig, mockBankService } from './mockBankService.js';
import {
  diffInDays,
  getTodayInTimezone,
  normalizeISODate,
  syncDynamicNotifications
} from './financialService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isServerless = Boolean(process.env.VERCEL || process.env.NOW_REGION || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = isServerless ? '/tmp/finsight-data' : path.resolve(__dirname, '../data');
const BANK_SYNC_FILE = path.join(DATA_DIR, 'bank_connections.json');
const OAUTH_STATE_SECRET = process.env.SESSION_SECRET || 'finsight_bank_oauth_state_secret_2026';

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readBankSyncStore() {
  try {
    if (!fs.existsSync(BANK_SYNC_FILE)) {
      const init = { connections: [], importedTransactions: [] };
      fs.writeFileSync(BANK_SYNC_FILE, JSON.stringify(init, null, 2), 'utf8');
      return init;
    }
    const parsed = JSON.parse(fs.readFileSync(BANK_SYNC_FILE, 'utf8'));
    return {
      connections: Array.isArray(parsed?.connections) ? parsed.connections : [],
      importedTransactions: Array.isArray(parsed?.importedTransactions) ? parsed.importedTransactions : []
    };
  } catch {
    return { connections: [], importedTransactions: [] };
  }
}

function writeBankSyncStore(store) {
  try {
    fs.writeFileSync(BANK_SYNC_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.warn('[bankSync] Failed to write local sync store:', err.message);
  }
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Strips server-only fields (`bankAccessTokenHash`, internal keys) before returning to any frontend route.
 */
export function sanitizeBankConnection(conn) {
  if (!conn) return null;
  const { bankAccessTokenHash, ...safe } = conn;
  return {
    ...safe,
    isSimulated: true
  };
}

function normalizeTitleText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titlesMatchClosely(titleA, titleB) {
  const a = normalizeTitleText(titleA);
  const b = normalizeTitleText(titleB);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;

  const tokensA = new Set(a.split(' ').filter(t => t.length >= 3));
  const tokensB = new Set(b.split(' ').filter(t => t.length >= 3));
  if (tokensA.size === 0 || tokensB.size === 0) return false;

  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  const minSize = Math.min(tokensA.size, tokensB.size);
  return overlap / minSize >= 0.5;
}

function buildTransactionFingerprint({ txDate, title, amount, direction }) {
  const normDate = normalizeISODate(txDate) || getTodayInTimezone();
  const normTitle = normalizeTitleText(title);
  const roundedAmount = Math.round(Number(amount || 0) * 100) / 100;
  return `${normDate}|${direction}|${roundedAmount}|${normTitle}`;
}

/**
 * Classifies bank credits and debits without blindly marking refunds or internal transfers as freelance income.
 */
export function classifyBankTransaction(tx) {
  const direction = String(tx?.direction || '').toLowerCase().trim();
  const kind = String(tx?.kind || 'standard').toLowerCase().trim();
  const title = String(tx?.title || '').trim();
  const merchant = String(tx?.merchantOrSender || '').trim();
  const rawCategory = String(tx?.category || '').trim();
  const haystack = `${title} ${merchant} ${rawCategory}`.toLowerCase();

  if (direction === 'credit') {
    const isExplicitNonIncomeKind = kind === 'refund' || kind === 'transfer_self';
    const hasNonIncomeKeywords = /\b(refund|cashback|reversal|reverted|chargeback|self transfer|own account|internal transfer|transfer from self|neft return|interest credit|sweep)\b/i.test(haystack);

    if (isExplicitNonIncomeKind || (kind !== 'income_payout' && hasNonIncomeKeywords)) {
      return {
        classification: 'transfer_or_refund',
        category: rawCategory || (haystack.includes('refund') || haystack.includes('cashback') ? 'Refund / Cashback' : 'Internal Transfer'),
        reason: 'Excluded from freelance income pipeline to prevent overstating earned income (reflected in bank cash balance).'
      };
    }

    return {
      classification: 'income',
      category: rawCategory || 'Bank Deposit',
      reason: 'Classified as verified incoming cash/retainer payout.'
    };
  }

  // Debit classification -> FinSight expense category, essentiality & valid DB priority
  let category = rawCategory || 'General';
  let isEssential = false;
  let priority = 'medium';

  if (/\b(rent|lease|housing|landlord|coworking|studio rent)\b/i.test(haystack)) {
    category = 'Rent';
    isEssential = true;
    priority = 'critical';
  } else if (/\b(emi|loan|mortgage|credit card bill|instalment)\b/i.test(haystack)) {
    category = 'EMI or loan';
    isEssential = true;
    priority = 'critical';
  } else if (/\b(electricity|water|gas|internet|broadband|fiber|jio|airtel|act fibernet|bescom|utility|utilities|mobile recharge)\b/i.test(haystack)) {
    category = 'Utilities';
    isEssential = true;
    priority = 'high';
  } else if (/\b(aws|figma|adobe|github|openai|saas|cloud|hosting|domain|software|notion|slack|vercel)\b/i.test(haystack)) {
    category = 'Software & Tools';
    isEssential = true;
    priority = 'high';
  } else if (/\b(grocery|groceries|supermarket|zepto|blinkit|bigbasket|medical|pharmacy|hospital|health|insurance)\b/i.test(haystack)) {
    category = /\b(medical|pharmacy|hospital|health|insurance)\b/i.test(haystack) ? 'Healthcare' : 'Groceries';
    isEssential = true;
    priority = 'high';
  } else if (/\b(swiggy|zomato|dining|restaurant|cafe|coffee|food|lunch|dinner)\b/i.test(haystack)) {
    category = 'Dining & Food';
    isEssential = false;
    priority = 'low';
  } else if (/\b(uber|ola|fuel|petrol|metro|flight|train|irctc|travel|cab|transport)\b/i.test(haystack)) {
    category = 'Transport';
    isEssential = false;
    priority = 'medium';
  } else if (kind === 'bill_payment') {
    isEssential = true;
    priority = 'high';
  }

  return {
    classification: 'expense',
    category,
    isEssential,
    priority,
    reason: `Categorized debit under ${category}.`
  };
}

async function syncConnectionToSupabase(conn) {
  if (!supabase || !conn) return;
  try {
    await ensureProfileInSupabase(conn.userId);
    const { error } = await supabase.from('bank_connections').upsert({
      id: conn.id,
      user_id: conn.userId,
      bank_account_id: conn.bankAccountId,
      consent_id: conn.consentId,
      bank_name: conn.bankName,
      account_holder_name: conn.accountHolderName,
      account_number_masked: conn.accountNumberMasked,
      account_type: conn.accountType,
      reported_balance: Number(conn.reportedBalance || 0),
      opening_reconciliation_balance: Number(conn.openingReconciliationBalance || 0),
      bank_access_token_hash: conn.bankAccessTokenHash || null,
      status: conn.status,
      last_synced_at: conn.lastSyncedAt || null,
      last_sync_summary: conn.lastSyncSummary || {},
      created_at: conn.createdAt,
      updated_at: conn.updatedAt
    });
    if (error) {
      console.warn('[bankSync] Supabase connection upsert notice:', error.message);
    }
  } catch (err) {
    console.warn('[bankSync] Supabase connection upsert exception:', err.message);
  }
}

async function syncImportedTransactionToSupabase(row) {
  if (!supabase || !row) return;
  try {
    await ensureProfileInSupabase(row.userId);
    const { error } = await supabase.from('bank_imported_transactions').upsert({
      id: row.id,
      user_id: row.userId,
      bank_connection_id: row.bankConnectionId,
      external_tx_id: row.externalTxId,
      fingerprint: row.fingerprint,
      direction: row.direction,
      classification: row.classification,
      title: row.title,
      category: row.category || null,
      amount: Number(row.amount || 0),
      tx_date: row.txDate,
      target_record_type: row.targetRecordType || null,
      target_record_id: row.targetRecordId || null,
      status: row.status,
      created_at: row.createdAt
    }, { onConflict: 'user_id,bank_connection_id,external_tx_id' });
    if (error) {
      console.warn('[bankSync] Supabase imported tx upsert notice:', error.message);
    }
  } catch (err) {
    console.warn('[bankSync] Supabase imported tx exception:', err.message);
  }
}

export const bankSyncService = {
  /**
   * Starts the OAuth2 authorization handshake for connecting a simulated bank account.
   */
  startConnectFlow(userId) {
    if (!userId) throw new Error('User authentication required to start bank connection.');
    const payload = {
      u: userId,
      nonce: crypto.randomBytes(12).toString('hex'),
      exp: Date.now() + 10 * 60 * 1000
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', OAUTH_STATE_SECRET).update(encoded).digest('base64url');
    const state = `bst_${encoded}.${sig}`;
    const { clientId } = getBankOAuthClientConfig();

    return {
      state,
      clientId,
      authorizeUrl: `/demo-bank?client_id=${encodeURIComponent(clientId)}&state=${encodeURIComponent(state)}&redirect_uri=${encodeURIComponent('/bank/callback')}`
    };
  },

  validateOAuthState(state, expectedUserId) {
    if (!state || typeof state !== 'string' || !state.startsWith('bst_')) {
      const err = new Error('Missing or malformed bank OAuth state parameter.');
      err.status = 400;
      throw err;
    }
    const raw = state.slice(4);
    const [encoded, sig] = raw.split('.');
    if (!encoded || !sig) {
      const err = new Error('Invalid bank OAuth state format.');
      err.status = 400;
      throw err;
    }
    const expectedSig = crypto.createHmac('sha256', OAUTH_STATE_SECRET).update(encoded).digest('base64url');
    if (!safeEqual(sig, expectedSig)) {
      const err = new Error('Bank OAuth state verification failed (possible CSRF mismatch).');
      err.status = 403;
      throw err;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload?.u || payload.u !== expectedUserId) {
      const err = new Error('Bank OAuth state does not belong to the active user session.');
      err.status = 403;
      throw err;
    }
    if (!payload.exp || Date.now() > payload.exp) {
      const err = new Error('Bank connection request expired. Please click Connect Bank again.');
      err.status = 400;
      throw err;
    }
    return payload;
  },

  async getConnectionRecordForUserAsync(userId) {
    const store = readBankSyncStore();
    const local = store.connections.find(c => c.userId === userId && (c.status === 'connected' || c.status === 'revoked'));
    if (local) return local;

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('bank_connections')
          .select('*')
          .eq('user_id', userId)
          .in('status', ['connected', 'revoked'])
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!error && data) {
          const hydrated = {
            id: data.id,
            userId: data.user_id,
            bankAccountId: data.bank_account_id,
            consentId: data.consent_id,
            bankName: data.bank_name,
            accountHolderName: data.account_holder_name,
            accountNumberMasked: data.account_number_masked,
            accountType: data.account_type,
            reportedBalance: Number(data.reported_balance || 0),
            openingReconciliationBalance: Number(data.opening_reconciliation_balance || 0),
            bankAccessTokenHash: data.bank_access_token_hash,
            status: data.status,
            lastSyncedAt: data.last_synced_at,
            lastSyncSummary: data.last_sync_summary || {},
            createdAt: data.created_at,
            updatedAt: data.updated_at
          };
          store.connections.unshift(hydrated);
          writeBankSyncStore(store);
          return hydrated;
        }
      } catch (err) {
        console.warn('[bankSync] Supabase connection hydration error:', err.message);
      }
    }
    return null;
  },

  async getImportedAuditTransactionsAsync(userId, connectionId = null) {
    const store = readBankSyncStore();
    let list = store.importedTransactions.filter(
      t => t.userId === userId && (!connectionId || t.bankConnectionId === connectionId)
    );
    if (list.length === 0 && supabase) {
      try {
        let query = supabase
          .from('bank_imported_transactions')
          .select('*')
          .eq('user_id', userId)
          .order('tx_date', { ascending: false })
          .limit(50);
        if (connectionId) query = query.eq('bank_connection_id', connectionId);
        const { data, error } = await query;
        if (!error && Array.isArray(data) && data.length > 0) {
          list = data.map(r => ({
            id: r.id,
            userId: r.user_id,
            bankConnectionId: r.bank_connection_id,
            externalTxId: r.external_tx_id,
            fingerprint: r.fingerprint,
            direction: r.direction,
            classification: r.classification,
            title: r.title,
            category: r.category,
            amount: Number(r.amount || 0),
            txDate: normalizeISODate(r.tx_date) || getTodayInTimezone(),
            targetRecordType: r.target_record_type,
            targetRecordId: r.target_record_id,
            status: r.status,
            createdAt: r.created_at
          }));
        }
      } catch {}
    }
    return list.sort((a, b) => String(b.txDate).localeCompare(String(a.txDate)));
  },

  async getStatusForUserAsync(userId) {
    const conn = await this.getConnectionRecordForUserAsync(userId);
    if (!conn) {
      return {
        connected: false,
        connection: null,
        recentBankTransactions: []
      };
    }
    const auditItems = await this.getImportedAuditTransactionsAsync(userId, conn.id);
    return {
      connected: true,
      connection: sanitizeBankConnection(conn),
      recentBankTransactions: auditItems.slice(0, 20)
    };
  },

  /**
   * Exchanges OAuth code server-to-server, creates/updates bank connection, and performs initial sync.
   */
  async exchangeAndConnect({ userId, code, state }) {
    this.validateOAuthState(state, userId);

    const { clientId, clientSecret } = getBankOAuthClientConfig();
    const exchanged = await mockBankService.exchangeAuthorizationCode({
      code,
      clientId,
      clientSecret,
      finSightUserId: userId
    });

    const store = readBankSyncStore();
    const nowIso = new Date().toISOString();

    // Mark any prior active connections for this user disconnected cleanly
    const priorCleanup = [];
    for (const old of store.connections) {
      if (old.userId === userId && old.status === 'connected') {
        old.status = 'disconnected';
        old.updatedAt = nowIso;
        if (old.consentId && old.consentId !== exchanged.consent.id) {
          priorCleanup.push(mockBankService.revokeConsent(old.consentId, userId));
        }
        priorCleanup.push(syncConnectionToSupabase(old));
      }
    }

    const connId = `bconn_${crypto.randomBytes(6).toString('hex')}`;
    const newConn = {
      id: connId,
      userId,
      bankAccountId: exchanged.account.id,
      consentId: exchanged.consent.id,
      bankName: exchanged.account.bankName || 'Nexus Demo Bank (Simulated)',
      accountHolderName: exchanged.account.accountHolderName,
      accountNumberMasked: exchanged.account.accountNumberMasked,
      accountType: exchanged.account.accountType,
      reportedBalance: Number(exchanged.account.availableBalance || 0),
      openingReconciliationBalance: Number(exchanged.account.availableBalance || 0),
      bankAccessTokenHash: exchanged.accessTokenHash,
      status: 'connected',
      lastSyncedAt: null,
      lastSyncSummary: {},
      createdAt: nowIso,
      updatedAt: nowIso
    };

    store.connections.unshift(newConn);
    writeBankSyncStore(store);

    // Fetch account transactions with fresh server access token & persist final connection state in one pass
    const [syncResult] = await Promise.all([
      this.syncBankConnection(userId, { accessToken: exchanged.accessToken }),
      ...(priorCleanup.length > 0 ? [Promise.allSettled(priorCleanup)] : [])
    ]);
    return syncResult;
  },

  /**
   * Fetches latest account balance & transactions from Mock Bank, deduplicates & reconciles
   * against manual FinSight entries, updates Supabase + JSON store, and returns authoritative snapshot.
   */
  async syncBankConnection(userId, options = {}) {
    const conn = await this.getConnectionRecordForUserAsync(userId);
    if (!conn) {
      const err = new Error('No connected bank account found. Connect your Demo Bank account first.');
      err.status = 404;
      throw err;
    }

    let bankPayload;
    try {
      if (options.accessToken) {
        const [accounts, balanceObj, transactions] = await Promise.all([
          mockBankService.fetchAccountsWithToken(options.accessToken),
          mockBankService.fetchBalancesWithToken(options.accessToken, conn.bankAccountId),
          mockBankService.fetchTransactionsWithToken(options.accessToken, conn.bankAccountId)
        ]);
        bankPayload = {
          account: accounts[0],
          balance: balanceObj.availableBalance,
          transactions
        };
      } else {
        bankPayload = await mockBankService.fetchAllWithServerTokenHash(conn.bankAccessTokenHash, userId);
      }
    } catch (err) {
      if (err.code === 'CONSENT_REVOKED' || err.status === 403) {
        const s = readBankSyncStore();
        const cIdx = s.connections.findIndex(c => c.id === conn.id);
        const revokedConn = { ...conn, status: 'revoked', updatedAt: new Date().toISOString() };
        if (cIdx >= 0) {
          s.connections[cIdx] = revokedConn;
          writeBankSyncStore(s);
        }
        await syncConnectionToSupabase(revokedConn);
      }
      throw err;
    }

    const reportedBalance = Number(bankPayload.balance || 0);
    const rawTransactions = Array.isArray(bankPayload.transactions) ? bankPayload.transactions : [];

    // Hydrate from Supabase before mutating ledger so cold starts/serverless runtimes never overwrite cloud records
    await db.getUserFinancialSnapshotAsync(userId).catch(() => null);
    const userData = db.getUserFinancials(userId);
    if (!Array.isArray(userData.incomes)) userData.incomes = [];
    if (!Array.isArray(userData.expenses)) userData.expenses = [];
    if (!Array.isArray(userData.transactions)) userData.transactions = [];

    const existingIncomeIds = new Set(userData.incomes.map(i => i?.id).filter(Boolean));
    const existingExpenseIds = new Set(userData.expenses.map(e => e?.id).filter(Boolean));

    const store = readBankSyncStore();
    const existingAudit = await this.getImportedAuditTransactionsAsync(userId, conn.id);

    // Self-heal broken audit rows where an active synced bank record is missing from FinSight ledger
    // (Records intentionally deleted by the user have status === 'user_deleted' and stay excluded.)
    const staleBrokenExternalIds = new Set();
    for (const auditRow of existingAudit) {
      if (!auditRow || auditRow.status !== 'imported' || !auditRow.targetRecordId) continue;
      if (auditRow.classification === 'income' && !existingIncomeIds.has(auditRow.targetRecordId)) {
        staleBrokenExternalIds.add(auditRow.externalTxId);
      } else if (auditRow.classification === 'expense' && !existingExpenseIds.has(auditRow.targetRecordId)) {
        staleBrokenExternalIds.add(auditRow.externalTxId);
      }
    }
    if (staleBrokenExternalIds.size > 0) {
      store.importedTransactions = store.importedTransactions.filter(
        t => !(t.userId === userId && t.bankConnectionId === conn.id && staleBrokenExternalIds.has(t.externalTxId))
      );
    }

    const knownExternalIds = new Set(
      existingAudit
        .filter(a => a && !staleBrokenExternalIds.has(a.externalTxId))
        .map(a => a.externalTxId)
    );

    let importedIncomeCount = 0;
    let importedExpenseCount = 0;
    let reconciledBillsCount = 0;
    let excludedNonIncomeCount = 0;
    let duplicateSkippedCount = 0;

    const newSyncedIncomes = [];
    const newSyncedExpenses = [];
    const newSyncedTransactions = [];
    const newAuditRows = [];

    for (const rawTx of rawTransactions) {
      if (!rawTx || !rawTx.id) continue;
      const cleanAmount = Math.round(Number(rawTx.amount || 0) * 100) / 100;
      const cleanDate = normalizeISODate(rawTx.txDate) || getTodayInTimezone();
      const cleanTitle = String(rawTx.title || '').trim();
      const cleanDir = String(rawTx.direction || '').toLowerCase().trim();

      if (!cleanTitle || !Number.isFinite(cleanAmount) || cleanAmount <= 0 || (cleanDir !== 'credit' && cleanDir !== 'debit')) {
        continue;
      }

      const fp = buildTransactionFingerprint({
        txDate: cleanDate,
        title: cleanTitle,
        amount: cleanAmount,
        direction: cleanDir
      });

      // 1. Check exact external transaction ID duplicate
      if (knownExternalIds.has(rawTx.id)) {
        duplicateSkippedCount++;
        continue;
      }
      knownExternalIds.add(rawTx.id);

      const auditBase = {
        id: `bimp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        userId,
        bankConnectionId: conn.id,
        externalTxId: rawTx.id,
        fingerprint: fp,
        direction: cleanDir,
        title: cleanTitle,
        amount: cleanAmount,
        txDate: cleanDate,
        createdAt: new Date().toISOString()
      };

      // 2. Reconcile against manual entries (within +-2 days, exact amount <= 1 INR diff, title match)
      if (cleanDir === 'debit') {
        const manualBill = userData.expenses.find(exp =>
          exp &&
          exp.sourceType !== 'mock_bank' &&
          Math.abs(Number(exp.amount || 0) - cleanAmount) <= 1 &&
          Math.abs(diffInDays(normalizeISODate(exp.paidDate || exp.dueDate) || cleanDate, cleanDate)) <= 2 &&
          titlesMatchClosely(exp.title, cleanTitle)
        );

        if (manualBill) {
          if (manualBill.status !== 'paid') {
            manualBill.status = 'paid';
            manualBill.paidDate = cleanDate;
            manualBill.reconciledBankTxId = rawTx.id;
            manualBill.reconciledBankConnectionId = conn.id;
            manualBill.updatedAt = new Date().toISOString();

            const txRec = db.recordUniqueTransaction(userData, userId, {
              title: manualBill.title,
              category: manualBill.category || 'Utilities',
              amount: Number(manualBill.amount || cleanAmount),
              type: 'expense',
              transactionDate: cleanDate,
              relatedRecordId: manualBill.id
            });
            newSyncedExpenses.push(manualBill);
            newSyncedTransactions.push(txRec);
            reconciledBillsCount++;

            newAuditRows.push({
              ...auditBase,
              classification: 'reconciled_bill',
              category: manualBill.category,
              targetRecordType: 'expense',
              targetRecordId: manualBill.id,
              status: 'reconciled'
            });
          } else {
            duplicateSkippedCount++;
            newAuditRows.push({
              ...auditBase,
              classification: 'duplicate_skipped',
              category: manualBill.category,
              targetRecordType: 'expense',
              targetRecordId: manualBill.id,
              status: 'skipped_duplicate'
            });
          }
          continue;
        }
      } else if (cleanDir === 'credit') {
        const manualIncome = userData.incomes.find(inc =>
          inc &&
          inc.sourceType !== 'mock_bank' &&
          Math.abs(Number(inc.amount || 0) - cleanAmount) <= 1 &&
          Math.abs(diffInDays(normalizeISODate(inc.actualDate || inc.expectedDate) || cleanDate, cleanDate)) <= 2 &&
          titlesMatchClosely(inc.title, cleanTitle)
        );

        if (manualIncome) {
          if (manualIncome.status !== 'received') {
            manualIncome.status = 'received';
            manualIncome.actualDate = cleanDate;
            manualIncome.reconciledBankTxId = rawTx.id;
            manualIncome.reconciledBankConnectionId = conn.id;
            manualIncome.updatedAt = new Date().toISOString();

            const txRec = db.recordUniqueTransaction(userData, userId, {
              title: manualIncome.title,
              category: manualIncome.source || 'Client Payout',
              amount: Number(manualIncome.amount || cleanAmount),
              type: 'income',
              transactionDate: cleanDate,
              relatedRecordId: manualIncome.id
            });
            newSyncedIncomes.push(manualIncome);
            newSyncedTransactions.push(txRec);
            reconciledBillsCount++;
            newAuditRows.push({
              ...auditBase,
              classification: 'income',
              category: manualIncome.source || 'Client Payout',
              targetRecordType: 'income',
              targetRecordId: manualIncome.id,
              status: 'reconciled'
            });
          } else {
            duplicateSkippedCount++;
            newAuditRows.push({
              ...auditBase,
              classification: 'duplicate_skipped',
              category: manualIncome.source || 'Income',
              targetRecordType: 'income',
              targetRecordId: manualIncome.id,
              status: 'skipped_duplicate'
            });
          }
          continue;
        }
      }

      // 3. Classify & import fresh non-duplicate bank activity
      const cls = classifyBankTransaction(rawTx);
      if (cls.classification === 'transfer_or_refund') {
        excludedNonIncomeCount++;
        newAuditRows.push({
          ...auditBase,
          classification: 'transfer_or_refund',
          category: cls.category,
          targetRecordType: 'none',
          targetRecordId: null,
          status: 'excluded_non_income'
        });
        continue;
      }

      if (cls.classification === 'income') {
        const incId = `inc_bank_${crypto.randomBytes(6).toString('hex')}`;
        const newInc = {
          id: incId,
          title: cleanTitle,
          source: rawTx.merchantOrSender || cls.category || 'Bank Credit',
          amount: cleanAmount,
          expectedDate: cleanDate,
          actualDate: cleanDate,
          status: 'received',
          recurring: 'one-time',
          notes: `Imported from ${conn.bankName} (${conn.accountNumberMasked})${rawTx.referenceCode ? ` • Ref ${rawTx.referenceCode}` : ''}`,
          sourceType: 'mock_bank',
          bankConnectionId: conn.id,
          externalTxId: rawTx.id,
          createdAt: new Date().toISOString()
        };
        userData.incomes.unshift(newInc);
        const txRec = db.recordUniqueTransaction(userData, userId, {
          title: newInc.title,
          category: newInc.source,
          amount: newInc.amount,
          type: 'income',
          transactionDate: cleanDate,
          relatedRecordId: incId
        });
        newSyncedIncomes.push(newInc);
        newSyncedTransactions.push(txRec);
        importedIncomeCount++;
        newAuditRows.push({
          ...auditBase,
          classification: 'income',
          category: newInc.source,
          targetRecordType: 'income',
          targetRecordId: incId,
          status: 'imported'
        });
      } else {
        const expId = `exp_bank_${crypto.randomBytes(6).toString('hex')}`;
        const newExp = {
          id: expId,
          title: cleanTitle,
          category: cls.category || 'General',
          amount: cleanAmount,
          dueDate: cleanDate,
          paidDate: cleanDate,
          isEssential: Boolean(cls.isEssential),
          priority: cls.priority || 'medium',
          recurring: 'one-time',
          status: 'paid',
          notes: `Imported from ${conn.bankName} (${conn.accountNumberMasked})${rawTx.referenceCode ? ` • Ref ${rawTx.referenceCode}` : ''}`,
          sourceType: 'mock_bank',
          bankConnectionId: conn.id,
          externalTxId: rawTx.id,
          createdAt: new Date().toISOString()
        };
        userData.expenses.unshift(newExp);
        const txRec = db.recordUniqueTransaction(userData, userId, {
          title: newExp.title,
          category: newExp.category,
          amount: newExp.amount,
          type: 'expense',
          transactionDate: cleanDate,
          relatedRecordId: expId
        });
        newSyncedExpenses.push(newExp);
        newSyncedTransactions.push(txRec);
        importedExpenseCount++;
        newAuditRows.push({
          ...auditBase,
          classification: 'expense',
          category: newExp.category,
          targetRecordType: 'expense',
          targetRecordId: expId,
          status: 'imported'
        });
      }
    }

    // Recompute exact bank baseline offset so Available Cash = Manual Cash + Bank Balance (without double-counting)
    const bankImportedInflow = userData.incomes
      .filter(i => (i.bankConnectionId === conn.id || i.reconciledBankConnectionId === conn.id) && i.status === 'received')
      .reduce((sum, i) => sum + Number(i.amount || 0), 0);

    const bankImportedOutflow = userData.expenses
      .filter(e => (e.bankConnectionId === conn.id || e.reconciledBankConnectionId === conn.id) && e.status === 'paid')
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const bankNetImportedCash = bankImportedInflow - bankImportedOutflow;
    const openingReconciliationBalance = Math.round((reportedBalance - bankNetImportedCash) * 100) / 100;

    const nowIso = new Date().toISOString();
    const actualChangesCount =
      importedIncomeCount + importedExpenseCount + reconciledBillsCount + excludedNonIncomeCount + staleBrokenExternalIds.size;
    const balanceChanged = Math.abs(reportedBalance - Number(conn.reportedBalance || 0)) > 0.001;
    const offsetChanged = Math.abs(openingReconciliationBalance - Number(conn.openingReconciliationBalance || 0)) > 0.001;

    // Fast path for background polling / repeated page loads when nothing in the bank changed
    if (options.onlyIfChanged && conn.lastSyncedAt && actualChangesCount === 0 && !balanceChanged && !offsetChanged) {
      const snapshot = db.getUserFinancialSnapshot(userId);
      const recentBankTransactions = store.importedTransactions
        .filter(t => t.userId === userId && t.bankConnectionId === conn.id)
        .sort((a, b) => String(b.txDate).localeCompare(String(a.txDate)));
      return {
        success: true,
        connection: sanitizeBankConnection(conn),
        summary: {
          importedIncomeCount: 0,
          importedExpenseCount: 0,
          reconciledBillsCount: 0,
          excludedNonIncomeCount: 0,
          duplicateSkippedCount,
          totalFetched: rawTransactions.length,
          syncedAt: conn.lastSyncedAt
        },
        recentBankTransactions: recentBankTransactions.slice(0, 20),
        snapshot
      };
    }

    const summary = {
      importedIncomeCount,
      importedExpenseCount,
      reconciledBillsCount,
      excludedNonIncomeCount,
      duplicateSkippedCount,
      totalFetched: rawTransactions.length,
      syncedAt: nowIso
    };

    const connIdx = store.connections.findIndex(c => c.id === conn.id);
    const updatedConn = {
      ...conn,
      bankName: bankPayload.account?.bankName || conn.bankName,
      accountHolderName: bankPayload.account?.accountHolderName || conn.accountHolderName,
      accountNumberMasked: bankPayload.account?.accountNumberMasked || conn.accountNumberMasked,
      accountType: bankPayload.account?.accountType || conn.accountType,
      reportedBalance,
      openingReconciliationBalance,
      lastSyncedAt: nowIso,
      lastSyncSummary: summary,
      updatedAt: nowIso
    };
    if (connIdx >= 0) store.connections[connIdx] = updatedConn;
    else store.connections.unshift(updatedConn);

    if (newAuditRows.length > 0) {
      store.importedTransactions.unshift(...newAuditRows);
    }
    writeBankSyncStore(store);

    const sanitizedConn = sanitizeBankConnection(updatedConn);
    userData.bankConnection = sanitizedConn;
    userData.cleared = false;
    userData.notifications = syncDynamicNotifications(userData);
    db.saveUserFinancialsRecord(userId, userData);

    await Promise.allSettled([
      syncConnectionToSupabase(updatedConn),
      ...newSyncedIncomes.map(i => syncIncomeToSupabase(userId, i)),
      ...newSyncedExpenses.map(e => syncExpenseToSupabase(userId, e)),
      ...newSyncedTransactions.map(t => syncTransactionToSupabase(userId, t)),
      ...newAuditRows.map(a => syncImportedTransactionToSupabase(a))
    ]);

    const snapshot = db.getUserFinancialSnapshot(userId);
    const recentBankTransactions = store.importedTransactions
      .filter(t => t.userId === userId && t.bankConnectionId === updatedConn.id)
      .sort((a, b) => String(b.txDate).localeCompare(String(a.txDate)));

    return {
      success: true,
      connection: sanitizedConn,
      summary,
      recentBankTransactions: recentBankTransactions.slice(0, 20),
      snapshot
    };
  },

  /**
   * Marks any imported bank audit row as explicitly deleted by the user in FinSight
   * and recalculates openingReconciliationBalance so Available Cash & AI Analyzer match cleanly.
   */
  async handleFinSightRecordDeletedAsync(userId, recordType, recordId) {
    if (!userId || !recordId) return false;
    const store = readBankSyncStore();
    let changed = false;
    let affectedConnectionId = null;

    store.importedTransactions = (store.importedTransactions || []).map(row => {
      if (row && row.userId === userId && row.targetRecordId === recordId) {
        changed = true;
        affectedConnectionId = row.bankConnectionId;
        return {
          ...row,
          classification: 'user_deleted',
          targetRecordType: recordType || row.targetRecordType,
          targetRecordId: null,
          status: 'user_deleted'
        };
      }
      return row;
    });

    if (!changed) return false;

    const userData = db.getUserFinancials(userId);
    const connIdx = store.connections.findIndex(c => c.id === affectedConnectionId && c.userId === userId);
    if (connIdx >= 0) {
      const conn = store.connections[connIdx];
      const bankImportedInflow = (userData.incomes || [])
        .filter(i => (i.bankConnectionId === conn.id || i.reconciledBankConnectionId === conn.id) && i.status === 'received')
        .reduce((sum, i) => sum + Number(i.amount || 0), 0);
      const bankImportedOutflow = (userData.expenses || [])
        .filter(e => (e.bankConnectionId === conn.id || e.reconciledBankConnectionId === conn.id) && e.status === 'paid')
        .reduce((sum, e) => sum + Number(e.amount || 0), 0);
      const openingReconciliationBalance = Math.round((Number(conn.reportedBalance || 0) - (bankImportedInflow - bankImportedOutflow)) * 100) / 100;
      const nowIso = new Date().toISOString();
      const updatedConn = {
        ...conn,
        openingReconciliationBalance,
        updatedAt: nowIso
      };
      store.connections[connIdx] = updatedConn;
      userData.bankConnection = sanitizeBankConnection(updatedConn);
      db.saveUserFinancialsRecord(userId, userData);
      syncConnectionToSupabase(updatedConn).catch(() => {});
    }

    writeBankSyncStore(store);
    return true;
  },

  /**
   * Disconnects bank, revokes consent & tokens, removes pure bank-imported entries & bank cash offset,
   * and returns refreshed user snapshot preserving manual FinSight records cleanly.
   */
  async disconnectBankConnection(userId) {
    const conn = await this.getConnectionRecordForUserAsync(userId);
    const store = readBankSyncStore();
    const nowIso = new Date().toISOString();

    if (conn) {
      const idx = store.connections.findIndex(c => c.id === conn.id);
      const updated = {
        ...conn,
        status: 'disconnected',
        bankAccessTokenHash: null,
        openingReconciliationBalance: 0,
        updatedAt: nowIso
      };
      if (idx >= 0) store.connections[idx] = updated;
      writeBankSyncStore(store);

      const userData = db.getUserFinancials(userId);
      const removedIncomeIds = new Set(
        (userData.incomes || []).filter(i => i.sourceType === 'mock_bank' && i.bankConnectionId === conn.id).map(i => i.id)
      );
      const removedExpenseIds = new Set(
        (userData.expenses || []).filter(e => e.sourceType === 'mock_bank' && e.bankConnectionId === conn.id).map(e => e.id)
      );

      userData.incomes = (userData.incomes || [])
        .filter(i => !removedIncomeIds.has(i.id))
        .map(i => i.reconciledBankConnectionId === conn.id ? { ...i, reconciledBankConnectionId: null, reconciledBankTxId: null } : i);

      userData.expenses = (userData.expenses || [])
        .filter(e => !removedExpenseIds.has(e.id))
        .map(e => e.reconciledBankConnectionId === conn.id ? { ...e, reconciledBankConnectionId: null, reconciledBankTxId: null } : e);

      userData.transactions = (userData.transactions || []).filter(
        t => !removedIncomeIds.has(t.relatedRecordId) && !removedExpenseIds.has(t.relatedRecordId)
      );
      delete userData.bankConnection;
      userData.notifications = syncDynamicNotifications(userData);
      db.saveUserFinancialsRecord(userId, userData);

      await Promise.allSettled([
        mockBankService.revokeConsent(conn.consentId, userId),
        syncConnectionToSupabase(updated),
        ...(supabase ? [
          ...Array.from(removedIncomeIds).map(id => supabase.from('income_entries').delete().eq('user_id', userId).eq('id', id)),
          ...Array.from(removedExpenseIds).map(id => supabase.from('expenses').delete().eq('user_id', userId).eq('id', id)),
          ...Array.from(removedIncomeIds).map(id => supabase.from('transactions').delete().eq('user_id', userId).eq('related_record_id', id)),
          ...Array.from(removedExpenseIds).map(id => supabase.from('transactions').delete().eq('user_id', userId).eq('related_record_id', id))
        ] : [])
      ]);
    }

    const snapshot = db.getUserFinancialSnapshot(userId);
    return {
      success: true,
      disconnected: true,
      connection: null,
      snapshot
    };
  },

  /**
   * Admin-safe summary of FinSight <-> Demo Bank connections and imported transaction volume.
   */
  async getAdminBankConnectionsSummaryAsync() {
    const store = readBankSyncStore();
    const byConnId = new Map();
    for (const c of store.connections || []) {
      if (c?.id) byConnId.set(c.id, sanitizeBankConnection(c));
    }

    let syncedTransactionsCount = (store.importedTransactions || []).length;

    if (supabase) {
      try {
        const [{ data: connRows, error: connErr }, { count: txCount, error: txErr }] = await Promise.all([
          supabase
            .from('bank_connections')
            .select('id, user_id, bank_account_id, consent_id, bank_name, account_holder_name, account_number_masked, account_type, reported_balance, opening_reconciliation_balance, status, last_synced_at, last_sync_summary, created_at, updated_at')
            .order('updated_at', { ascending: false }),
          supabase
            .from('bank_imported_transactions')
            .select('id', { count: 'exact', head: true })
        ]);
        if (!connErr && Array.isArray(connRows)) {
          for (const r of connRows) {
            if (!byConnId.has(r.id)) {
              byConnId.set(r.id, {
                id: r.id,
                userId: r.user_id,
                bankAccountId: r.bank_account_id,
                consentId: r.consent_id,
                bankName: r.bank_name,
                accountHolderName: r.account_holder_name,
                accountNumberMasked: r.account_number_masked,
                accountType: r.account_type,
                reportedBalance: Number(r.reported_balance || 0),
                openingReconciliationBalance: Number(r.opening_reconciliation_balance || 0),
                status: r.status,
                lastSyncedAt: r.last_synced_at,
                lastSyncSummary: r.last_sync_summary || {},
                createdAt: r.created_at,
                updatedAt: r.updated_at,
                isSimulated: true
              });
            }
          }
        }
        if (!txErr && typeof txCount === 'number' && txCount > syncedTransactionsCount) {
          syncedTransactionsCount = txCount;
        }
      } catch {}
    }

    const allConnections = Array.from(byConnId.values());
    const activeConnections = allConnections.filter(c => c.status === 'connected');
    const activeConnectionByUserId = {};
    for (const c of allConnections) {
      if (c.userId && (c.status === 'connected' || !activeConnectionByUserId[c.userId])) {
        activeConnectionByUserId[c.userId] = {
          status: c.status,
          bankName: c.bankName,
          accountNumberMasked: c.accountNumberMasked,
          accountType: c.accountType,
          reportedBalance: Number(c.reportedBalance || 0),
          lastSyncedAt: c.lastSyncedAt || null
        };
      }
    }

    return {
      connectedBankLinks: activeConnections.length,
      revokedBankLinks: allConnections.filter(c => c.status === 'revoked').length,
      totalBankSyncedTransactions: syncedTransactionsCount,
      totalBankReportedBalance: Math.round(activeConnections.reduce((s, c) => s + Number(c.reportedBalance || 0), 0) * 100) / 100,
      connections: activeConnections,
      activeConnectionByUserId
    };
  }
};
