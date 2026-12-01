import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { supabase } from '../supabase.js';
import { getTodayInTimezone, normalizeISODate, addDays } from './financialService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isServerless = Boolean(process.env.VERCEL || process.env.NOW_REGION || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = isServerless ? '/tmp/finsight-data' : path.resolve(__dirname, '../data');
const MOCK_BANK_FILE = path.join(DATA_DIR, 'mock_bank.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const VALID_SCOPES = ['read_accounts', 'read_balances', 'read_transactions'];
const BANK_TOKEN_SECRET = process.env.MOCK_BANK_TOKEN_SECRET || 'nexus_demo_bank_signing_secret_2026_sandbox';
const EXPECTED_CLIENT_ID = process.env.FINSIGHT_BANK_CLIENT_ID || 'finsight_openbanking_client';
const EXPECTED_CLIENT_SECRET = process.env.FINSIGHT_BANK_CLIENT_SECRET || 'finsight_server_only_bank_secret_2026';

export function getBankOAuthClientConfig() {
  return {
    clientId: EXPECTED_CLIENT_ID,
    clientSecret: EXPECTED_CLIENT_SECRET
  };
}

function emptyBankStore() {
  return {
    accounts: [],
    ledger: [],
    consents: [],
    authCodes: {},
    tokens: {}
  };
}

function readBankStore() {
  try {
    if (!fs.existsSync(MOCK_BANK_FILE)) {
      const init = emptyBankStore();
      fs.writeFileSync(MOCK_BANK_FILE, JSON.stringify(init, null, 2), 'utf8');
      return init;
    }
    const parsed = JSON.parse(fs.readFileSync(MOCK_BANK_FILE, 'utf8'));
    return {
      accounts: Array.isArray(parsed?.accounts) ? parsed.accounts : [],
      ledger: Array.isArray(parsed?.ledger) ? parsed.ledger : [],
      consents: Array.isArray(parsed?.consents) ? parsed.consents : [],
      authCodes: parsed?.authCodes && typeof parsed.authCodes === 'object' ? parsed.authCodes : {},
      tokens: parsed?.tokens && typeof parsed.tokens === 'object' ? parsed.tokens : {}
    };
  } catch {
    return emptyBankStore();
  }
}

function writeBankStore(store) {
  try {
    fs.writeFileSync(MOCK_BANK_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.warn('[mockBank] Failed to write local store:', err.message);
  }
}

function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPin(pin, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const expected = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(String(pin), salt, 32);
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

function sha256(val) {
  return crypto.createHash('sha256').update(String(val)).digest('hex');
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signPortalToken(accountId) {
  const payload = {
    sub: accountId,
    typ: 'mock_bank_portal',
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000
  };
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', BANK_TOKEN_SECRET).update(data).digest('base64url');
  return `mb_sess_${data}.${sig}`;
}

function verifyPortalJwt(token) {
  if (!token || typeof token !== 'string' || !token.startsWith('mb_sess_')) return null;
  try {
    const raw = token.slice(8);
    const [data, sig] = raw.split('.');
    if (!data || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', BANK_TOKEN_SECRET).update(data).digest('base64url');
    if (!safeEqual(sig, expectedSig)) return null;
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!payload?.sub || (payload.exp && Date.now() > payload.exp)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function sanitizeBankAccount(account) {
  if (!account) return null;
  const { pinHash, pin_hash, ...safe } = account;
  return safe;
}

async function syncBankAccountToSupabase(account) {
  if (!supabase || !account) return;
  try {
    const payload = {
      id: account.id,
      owner_user_id: account.ownerUserId || null,
      email: account.email,
      pin_hash: account.pinHash,
      account_holder_name: account.accountHolderName,
      bank_name: account.bankName,
      account_number_masked: account.accountNumberMasked,
      account_type: account.accountType,
      available_balance: Number(account.availableBalance || 0),
      currency: account.currency || 'INR',
      created_at: account.createdAt,
      updated_at: account.updatedAt
    };
    const { error } = await supabase.from('mock_bank_accounts').upsert(payload);
    if (error && error.code === '23503') {
      // Retry without owner_user_id if profile doesn't exist in profiles yet
      await supabase.from('mock_bank_accounts').upsert({ ...payload, owner_user_id: null });
    }
  } catch (err) {
    console.warn('[mockBank] Supabase account upsert notice:', err.message);
  }
}

async function syncBankLedgerToSupabase(entry) {
  if (!supabase || !entry) return;
  try {
    await supabase.from('mock_bank_ledger').upsert({
      id: entry.id,
      account_id: entry.accountId,
      title: entry.title,
      merchant_or_sender: entry.merchantOrSender || null,
      category: entry.category || 'General',
      direction: entry.direction,
      kind: entry.kind || 'standard',
      amount: Number(entry.amount || 0),
      tx_date: entry.txDate,
      reference_code: entry.referenceCode || null,
      created_at: entry.createdAt
    });
  } catch (err) {
    console.warn('[mockBank] Supabase ledger upsert notice:', err.message);
  }
}

async function syncConsentToSupabase(consent) {
  if (!supabase || !consent) return;
  try {
    await supabase.from('bank_consents').upsert({
      id: consent.id,
      user_id: consent.userId,
      bank_account_id: consent.bankAccountId,
      scopes: consent.scopes,
      status: consent.status,
      granted_at: consent.grantedAt || null,
      revoked_at: consent.revokedAt || null,
      expires_at: consent.expiresAt || null,
      created_at: consent.createdAt
    });
  } catch (err) {
    console.warn('[mockBank] Supabase consent upsert notice:', err.message);
  }
}

function hydrateAccountFromSupabaseRow(row) {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id || null,
    email: row.email,
    pinHash: row.pin_hash,
    accountHolderName: row.account_holder_name,
    bankName: row.bank_name || 'Nexus Demo Bank (Simulated)',
    accountNumberMasked: row.account_number_masked,
    accountType: row.account_type || 'Checking',
    availableBalance: Number(row.available_balance || 0),
    currency: row.currency || 'INR',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function hydrateLedgerFromSupabaseRow(row) {
  return {
    id: row.id,
    accountId: row.account_id,
    title: row.title,
    merchantOrSender: row.merchant_or_sender || '',
    category: row.category || 'General',
    direction: row.direction,
    kind: row.kind || 'standard',
    amount: Number(row.amount || 0),
    txDate: normalizeISODate(row.tx_date) || getTodayInTimezone(),
    referenceCode: row.reference_code || '',
    createdAt: row.created_at
  };
}

export const mockBankService = {
  isSimulated: true,
  bankName: 'Nexus Demo Bank (Simulated)',

  async getAccountByIdAsync(accountId) {
    const store = readBankStore();
    const local = store.accounts.find(a => a.id === accountId);
    if (local) return local;
    if (!supabase) return null;
    const { data, error } = await supabase.from('mock_bank_accounts').select('*').eq('id', accountId).maybeSingle();
    if (error || !data) return null;
    const hydrated = hydrateAccountFromSupabaseRow(data);
    store.accounts.push(hydrated);
    writeBankStore(store);
    return hydrated;
  },

  async getAccountByEmailAsync(email) {
    const cleanEmail = String(email || '').toLowerCase().trim();
    const store = readBankStore();
    const local = store.accounts.find(a => a.email.toLowerCase() === cleanEmail);
    if (local) return local;
    if (!supabase) return null;
    const { data, error } = await supabase.from('mock_bank_accounts').select('*').eq('email', cleanEmail).maybeSingle();
    if (error || !data) return null;
    const hydrated = hydrateAccountFromSupabaseRow(data);
    store.accounts.push(hydrated);
    writeBankStore(store);
    return hydrated;
  },

  async getLedgerForAccountAsync(accountId) {
    const store = readBankStore();
    let entries = store.ledger.filter(tx => tx.accountId === accountId);
    if (entries.length === 0 && supabase) {
      const { data, error } = await supabase
        .from('mock_bank_ledger')
        .select('*')
        .eq('account_id', accountId)
        .order('tx_date', { ascending: false });
      if (!error && Array.isArray(data) && data.length > 0) {
        entries = data.map(hydrateLedgerFromSupabaseRow);
        const existingIds = new Set(store.ledger.map(x => x.id));
        store.ledger.push(...entries.filter(e => !existingIds.has(e.id)));
        writeBankStore(store);
      }
    }
    return entries.sort((a, b) => String(b.txDate).localeCompare(String(a.txDate)));
  },

  async registerBankAccount({ holderName, email, pin, accountType = 'Checking', openingBalance = 0, ownerUserId = null }) {
    const cleanName = String(holderName || '').trim();
    const cleanEmail = String(email || '').toLowerCase().trim();
    const cleanPin = String(pin || '').trim();
    const numericBalance = Number(openingBalance);

    if (!cleanName || cleanName.length < 2) {
      throw new Error('Account holder name must be at least 2 characters.');
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('A valid simulated customer email address is required.');
    }
    if (!cleanPin || cleanPin.length < 4) {
      throw new Error('PIN/Passcode must be at least 4 characters.');
    }
    if (!Number.isFinite(numericBalance) || numericBalance < 0) {
      throw new Error('Opening balance must be zero or greater.');
    }

    const existing = await this.getAccountByEmailAsync(cleanEmail);
    if (existing) {
      throw new Error('A simulated bank account with this email already exists. Please sign in.');
    }

    const lastFour = String(Math.floor(1000 + crypto.randomInt(0, 9000)));
    const nowIso = new Date().toISOString();
    const account = {
      id: `mb_acc_${crypto.randomBytes(6).toString('hex')}`,
      ownerUserId: ownerUserId || null,
      email: cleanEmail,
      pinHash: hashPin(cleanPin),
      accountHolderName: cleanName,
      bankName: 'Nexus Demo Bank (Simulated)',
      accountNumberMasked: `•••• •••• ${lastFour}`,
      accountType: ['Checking', 'Savings', 'Current Business'].includes(accountType) ? accountType : 'Checking',
      availableBalance: Math.round(numericBalance * 100) / 100,
      currency: 'INR',
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const store = readBankStore();
    store.accounts.push(account);
    writeBankStore(store);
    await syncBankAccountToSupabase(account);

    return {
      account: sanitizeBankAccount(account),
      portalToken: signPortalToken(account.id),
      isSimulated: true
    };
  },

  async loginBankAccount({ email, pin }) {
    const cleanEmail = String(email || '').toLowerCase().trim();
    const cleanPin = String(pin || '').trim();
    if (!cleanEmail || !cleanPin) {
      throw new Error('Email and PIN/Passcode are required.');
    }
    const account = await this.getAccountByEmailAsync(cleanEmail);
    if (!account || !verifyPin(cleanPin, account.pinHash)) {
      throw new Error('Invalid simulated bank email or PIN.');
    }
    const ledger = await this.getLedgerForAccountAsync(account.id);
    return {
      account: sanitizeBankAccount(account),
      transactions: ledger,
      portalToken: signPortalToken(account.id),
      isSimulated: true
    };
  },

  async authenticatePortalToken(token) {
    const payload = verifyPortalJwt(token);
    if (!payload) return null;
    return this.getAccountByIdAsync(payload.sub);
  },

  async addLedgerEntry(accountId, { title, merchantOrSender = '', category = '', direction, kind = 'standard', amount, txDate }) {
    const cleanTitle = String(title || '').trim();
    const cleanDir = String(direction || '').toLowerCase().trim();
    const cleanAmount = Math.round(Number(amount || 0) * 100) / 100;
    const cleanDate = normalizeISODate(txDate) || getTodayInTimezone();

    if (!cleanTitle) throw new Error('Transaction description is required.');
    if (cleanDir !== 'credit' && cleanDir !== 'debit') {
      throw new Error('Direction must be "credit" or "debit".');
    }
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      throw new Error('Amount must be greater than zero.');
    }
    if (cleanAmount > 100000000) {
      throw new Error('Transaction amount exceeds single-transfer security limit (Rs. 10,00,00,000).');
    }

    const store = readBankStore();
    let accIdx = store.accounts.findIndex(a => a.id === accountId);
    if (accIdx === -1) {
      const hydrated = await this.getAccountByIdAsync(accountId);
      if (!hydrated) throw new Error('Simulated bank account not found.');
      const refreshedStore = readBankStore();
      store.accounts = refreshedStore.accounts;
      accIdx = store.accounts.findIndex(a => a.id === accountId);
    }

    const account = store.accounts[accIdx];
    const currentBal = Number(account.availableBalance || 0);
    if (cleanDir === 'debit' && currentBal < cleanAmount) {
      throw new Error(`Insufficient simulated bank balance (available: ₹${currentBal.toLocaleString('en-IN')}).`);
    }

    const nextBalance = cleanDir === 'credit'
      ? Math.round((currentBal + cleanAmount) * 100) / 100
      : Math.round((currentBal - cleanAmount) * 100) / 100;

    const validKinds = ['income_payout', 'refund', 'transfer_self', 'expense_payment', 'bill_payment', 'standard'];
    const resolvedKind = validKinds.includes(kind)
      ? kind
      : (cleanDir === 'credit' ? 'income_payout' : 'expense_payment');

    const entry = {
      id: `mb_tx_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      accountId,
      title: cleanTitle,
      merchantOrSender: String(merchantOrSender || '').trim(),
      category: String(category || (cleanDir === 'credit' ? 'Deposit' : 'Purchase')).trim(),
      direction: cleanDir,
      kind: resolvedKind,
      amount: cleanAmount,
      txDate: cleanDate,
      referenceCode: `NXB${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      createdAt: new Date().toISOString()
    };

    account.availableBalance = nextBalance;
    account.updatedAt = new Date().toISOString();
    store.accounts[accIdx] = account;
    store.ledger.unshift(entry);
    writeBankStore(store);

    await Promise.all([
      syncBankAccountToSupabase(account),
      syncBankLedgerToSupabase(entry)
    ]);

    return {
      entry,
      account: sanitizeBankAccount(account)
    };
  },

  /**
   * Explicitly triggered from Demo Bank Simulator UI by the user/presenter
   * to generate realistic sample credits & debits on demand.
   */
  async generateSampleActivity(accountId, baseDateStr = getTodayInTimezone()) {
    const account = await this.getAccountByIdAsync(accountId);
    if (!account) throw new Error('Simulated bank account not found.');

    const today = normalizeISODate(baseDateStr) || getTodayInTimezone();
    const samples = [
      {
        title: 'Client UX Design Retainer Payout',
        merchantOrSender: 'KiteLabs Tech Pvt Ltd',
        category: 'Client Retainer',
        direction: 'credit',
        kind: 'income_payout',
        amount: 65000,
        txDate: addDays(today, -3)
      },
      {
        title: 'Merchant Cashback & Fee Refund',
        merchantOrSender: 'Razorpay Settlement Refund',
        category: 'Refund',
        direction: 'credit',
        kind: 'refund',
        amount: 1200,
        txDate: addDays(today, -2)
      },
      {
        title: 'Cloud Infrastructure & Figma Pro',
        merchantOrSender: 'AWS India & Figma',
        category: 'Software & Tools',
        direction: 'debit',
        kind: 'expense_payment',
        amount: 3200,
        txDate: addDays(today, -2)
      },
      {
        title: 'Studio Fiber Broadband Bill',
        merchantOrSender: 'ACT Fibernet',
        category: 'Utilities',
        direction: 'debit',
        kind: 'bill_payment',
        amount: 1800,
        txDate: addDays(today, -1)
      },
      {
        title: 'Coworking Studio Rent Desk',
        merchantOrSender: 'WeWork Bengaluru',
        category: 'Housing & Rent',
        direction: 'debit',
        kind: 'expense_payment',
        amount: 8500,
        txDate: today
      }
    ];

    const created = [];
    for (const s of samples) {
      const res = await this.addLedgerEntry(accountId, s);
      created.push(res.entry);
    }

    const updatedAccount = await this.getAccountByIdAsync(accountId);
    const fullLedger = await this.getLedgerForAccountAsync(accountId);
    return {
      addedCount: created.length,
      account: sanitizeBankAccount(updatedAccount),
      transactions: fullLedger
    };
  },

  /**
   * OAuth2-style Authorization & Consent Step
   */
  async authorizeConsent({ accountId, finSightUserId, scopes = VALID_SCOPES, state = '', approved = true }) {
    if (!finSightUserId) throw new Error('FinSight user authentication required to authorize bank access.');
    const account = await this.getAccountByIdAsync(accountId);
    if (!account) throw new Error('Simulated bank account not found.');

    const cleanScopes = Array.isArray(scopes)
      ? scopes.filter(s => VALID_SCOPES.includes(s))
      : VALID_SCOPES;
    if (cleanScopes.length === 0) {
      throw new Error('At least one valid Open Banking read scope is required.');
    }

    const now = new Date();
    const consentId = `consent_${crypto.randomBytes(6).toString('hex')}`;
    const consent = {
      id: consentId,
      userId: finSightUserId,
      bankAccountId: account.id,
      scopes: cleanScopes,
      status: approved ? 'active' : 'denied',
      grantedAt: approved ? now.toISOString() : null,
      revokedAt: null,
      expiresAt: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: now.toISOString()
    };

    const store = readBankStore();
    store.consents.push(consent);

    if (!approved) {
      writeBankStore(store);
      await syncConsentToSupabase(consent);
      return {
        approved: false,
        error: 'access_denied',
        state,
        consent
      };
    }

    const code = `mb_code_${crypto.randomBytes(20).toString('hex')}`;
    store.authCodes[code] = {
      code,
      consentId,
      bankAccountId: account.id,
      finSightUserId,
      scopes: cleanScopes,
      state,
      expiresAt: Date.now() + 5 * 60 * 1000,
      consumedAt: null
    };

    writeBankStore(store);
    await syncConsentToSupabase(consent);

    return {
      approved: true,
      code,
      state,
      consent
    };
  },

  /**
   * Server-to-Server OAuth2 Authorization Code Exchange
   */
  async exchangeAuthorizationCode({ code, clientId, clientSecret, finSightUserId }) {
    if (!safeEqual(clientId, EXPECTED_CLIENT_ID) || !safeEqual(clientSecret, EXPECTED_CLIENT_SECRET)) {
      const err = new Error('Invalid bank OAuth client credentials.');
      err.status = 401;
      err.code = 'INVALID_CLIENT';
      throw err;
    }

    const store = readBankStore();
    const record = store.authCodes?.[code];
    if (!record) {
      const err = new Error('Invalid or unknown bank authorization code.');
      err.status = 400;
      err.code = 'INVALID_CODE';
      throw err;
    }
    if (record.consumedAt) {
      const err = new Error('Authorization code has already been used.');
      err.status = 400;
      err.code = 'CODE_REUSED';
      throw err;
    }
    if (Date.now() > record.expiresAt) {
      const err = new Error('Authorization code has expired. Please authorize again.');
      err.status = 400;
      err.code = 'CODE_EXPIRED';
      throw err;
    }
    if (record.finSightUserId !== finSightUserId) {
      const err = new Error('Authorization code belongs to a different user session.');
      err.status = 403;
      err.code = 'USER_MISMATCH';
      throw err;
    }

    const consent = store.consents.find(c => c.id === record.consentId);
    if (!consent || consent.status !== 'active') {
      const err = new Error('Bank consent is inactive or has been revoked.');
      err.status = 403;
      err.code = 'CONSENT_INVALID';
      throw err;
    }

    // Consume authorization code immediately (single-use enforcement)
    record.consumedAt = new Date().toISOString();

    const accessToken = `mb_at_${crypto.randomBytes(24).toString('hex')}`;
    const accessTokenHash = sha256(accessToken);
    store.tokens[accessTokenHash] = {
      tokenHash: accessTokenHash,
      consentId: consent.id,
      bankAccountId: record.bankAccountId,
      finSightUserId,
      scopes: record.scopes,
      expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
      revoked: false
    };

    writeBankStore(store);

    const account = await this.getAccountByIdAsync(record.bankAccountId);
    return {
      accessToken,
      accessTokenHash,
      tokenType: 'Bearer',
      scope: record.scopes.join(' '),
      consent,
      account: sanitizeBankAccount(account)
    };
  },

  async verifyAccessToken(accessToken, requiredScope = null) {
    if (!accessToken || typeof accessToken !== 'string') {
      const err = new Error('Missing bank access token.');
      err.status = 401;
      throw err;
    }
    const store = readBankStore();
    const tokenHash = sha256(accessToken);
    const tokenRecord = store.tokens?.[tokenHash];

    if (!tokenRecord) {
      const err = new Error('Invalid or unavailable bank access token.');
      err.status = 401;
      err.code = 'TOKEN_REVOKED';
      throw err;
    }

    const consent = store.consents.find(c => c.id === tokenRecord.consentId);
    if (!consent || consent.status !== 'active') {
      const err = new Error('Bank consent has been revoked or denied.');
      err.status = 403;
      err.code = 'CONSENT_REVOKED';
      throw err;
    }

    if (tokenRecord.revoked) {
      const err = new Error('Invalid or revoked bank access token.');
      err.status = 401;
      err.code = 'TOKEN_REVOKED';
      throw err;
    }
    if (Date.now() > tokenRecord.expiresAt) {
      const err = new Error('Bank access token has expired.');
      err.status = 401;
      err.code = 'TOKEN_EXPIRED';
      throw err;
    }

    if (requiredScope && !tokenRecord.scopes.includes(requiredScope)) {
      const err = new Error(`Insufficient bank consent scope (${requiredScope} required).`);
      err.status = 403;
      err.code = 'INSUFFICIENT_SCOPE';
      throw err;
    }

    return { tokenRecord, consent };
  },

  async fetchAccountsWithToken(accessToken) {
    const { tokenRecord } = await this.verifyAccessToken(accessToken, 'read_accounts');
    const account = await this.getAccountByIdAsync(tokenRecord.bankAccountId);
    if (!account) {
      const err = new Error('Linked simulated bank account not found.');
      err.status = 404;
      throw err;
    }
    return [sanitizeBankAccount(account)];
  },

  async fetchBalancesWithToken(accessToken, accountId) {
    const { tokenRecord } = await this.verifyAccessToken(accessToken, 'read_balances');
    if (accountId && accountId !== tokenRecord.bankAccountId) {
      const err = new Error('Access denied for requested bank account.');
      err.status = 403;
      throw err;
    }
    const account = await this.getAccountByIdAsync(tokenRecord.bankAccountId);
    if (!account) {
      const err = new Error('Linked simulated bank account not found.');
      err.status = 404;
      throw err;
    }
    return {
      accountId: account.id,
      availableBalance: Number(account.availableBalance || 0),
      currency: account.currency || 'INR',
      asOf: new Date().toISOString(),
      isSimulated: true
    };
  },

  async fetchTransactionsWithToken(accessToken, accountId) {
    const { tokenRecord } = await this.verifyAccessToken(accessToken, 'read_transactions');
    if (accountId && accountId !== tokenRecord.bankAccountId) {
      const err = new Error('Access denied for requested bank account.');
      err.status = 403;
      throw err;
    }
    return this.getLedgerForAccountAsync(tokenRecord.bankAccountId);
  },

  async fetchAllWithServerTokenHash(tokenHash, finSightUserId) {
    const store = readBankStore();
    let tokenRecord = store.tokens?.[tokenHash];
    let consent = tokenRecord ? store.consents.find(c => c.id === tokenRecord.consentId) : null;

    if ((!tokenRecord || !consent) && supabase && tokenHash && finSightUserId) {
      const { data: connRow } = await supabase
        .from('bank_connections')
        .select('*')
        .eq('user_id', finSightUserId)
        .eq('bank_access_token_hash', tokenHash)
        .eq('status', 'connected')
        .maybeSingle();

      if (connRow) {
        const { data: consentRow } = await supabase
          .from('bank_consents')
          .select('*')
          .eq('id', connRow.consent_id)
          .eq('user_id', finSightUserId)
          .maybeSingle();
        if (consentRow) {
          consent = {
            id: consentRow.id,
            userId: consentRow.user_id,
            bankAccountId: consentRow.bank_account_id,
            scopes: consentRow.scopes || VALID_SCOPES,
            status: consentRow.status,
            grantedAt: consentRow.granted_at,
            revokedAt: consentRow.revoked_at,
            expiresAt: consentRow.expires_at,
            createdAt: consentRow.created_at
          };
          tokenRecord = {
            tokenHash,
            consentId: consent.id,
            bankAccountId: connRow.bank_account_id,
            finSightUserId,
            scopes: consent.scopes,
            expiresAt: consent.expiresAt ? new Date(consent.expiresAt).getTime() : Date.now() + 86400000,
            revoked: consent.status !== 'active'
          };
        }
      }
    }

    if (!tokenRecord) {
      const err = new Error('Bank connection token unavailable. Reconnect your Demo Bank account.');
      err.status = 401;
      err.code = 'TOKEN_REVOKED';
      throw err;
    }
    if (tokenRecord.finSightUserId !== finSightUserId) {
      const err = new Error('Unauthorized bank token access.');
      err.status = 403;
      throw err;
    }
    if (!consent || consent.status !== 'active') {
      const err = new Error('Bank data sharing consent is revoked or expired.');
      err.status = 403;
      err.code = 'CONSENT_REVOKED';
      throw err;
    }
    if (tokenRecord.revoked) {
      const err = new Error('Bank connection token revoked. Reconnect your Demo Bank account.');
      err.status = 401;
      err.code = 'TOKEN_REVOKED';
      throw err;
    }
    const account = await this.getAccountByIdAsync(tokenRecord.bankAccountId);
    if (!account) {
      const err = new Error('Simulated bank account not found.');
      err.status = 404;
      throw err;
    }
    const transactions = await this.getLedgerForAccountAsync(account.id);
    return {
      account: sanitizeBankAccount(account),
      balance: Number(account.availableBalance || 0),
      transactions,
      consent
    };
  },

  async revokeConsent(consentId, finSightUserId) {
    if (!consentId) return null;
    const store = readBankStore();
    const nowIso = new Date().toISOString();
    let updatedConsent = null;

    store.consents = store.consents.map(c => {
      if (c.id === consentId && (!finSightUserId || c.userId === finSightUserId)) {
        updatedConsent = { ...c, status: 'revoked', revokedAt: nowIso };
        return updatedConsent;
      }
      return c;
    });

    Object.values(store.tokens).forEach(t => {
      if (t.consentId === consentId && (!finSightUserId || t.finSightUserId === finSightUserId)) {
        t.revoked = true;
      }
    });

    writeBankStore(store);
    if (updatedConsent) {
      await syncConsentToSupabase(updatedConsent);
    } else if (supabase) {
      try {
        await supabase
          .from('bank_consents')
          .update({ status: 'revoked', revoked_at: nowIso })
          .eq('id', consentId)
          .eq('user_id', finSightUserId);
      } catch {}
    }
    return updatedConsent;
  },

  /**
   * Checks whether all 5 Mock Bank & Open-Banking tables exist in Supabase PostgreSQL.
   */
  async checkBankSchemaReadyAsync() {
    const requiredTables = [
      'mock_bank_accounts',
      'mock_bank_ledger',
      'bank_consents',
      'bank_connections',
      'bank_imported_transactions'
    ];
    if (!supabase) {
      return { ready: false, missingTables: requiredTables };
    }
    const missingTables = [];
    await Promise.all(
      requiredTables.map(async (tableName) => {
        try {
          const { error } = await supabase.from(tableName).select('id').limit(1);
          if (error) missingTables.push(tableName);
        } catch {
          missingTables.push(tableName);
        }
      })
    );
    return {
      ready: missingTables.length === 0,
      missingTables
    };
  },

  /**
   * Admin-safe summary of registered Demo Bank accounts (strips all PIN hashes & tokens).
   */
  async getAdminBankSummaryAsync() {
    const store = readBankStore();
    const byId = new Map();
    for (const acc of store.accounts || []) {
      if (acc?.id) byId.set(acc.id, sanitizeBankAccount(acc));
    }

    const bankSchema = await this.checkBankSchemaReadyAsync();
    if (supabase && !bankSchema.missingTables.includes('mock_bank_accounts')) {
      try {
        const { data, error } = await supabase
          .from('mock_bank_accounts')
          .select('id, owner_user_id, email, account_holder_name, bank_name, account_number_masked, account_type, available_balance, currency, created_at, updated_at')
          .order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            if (!byId.has(row.id)) {
              byId.set(row.id, {
                id: row.id,
                ownerUserId: row.owner_user_id || null,
                email: row.email,
                accountHolderName: row.account_holder_name,
                bankName: row.bank_name || 'Nexus Demo Bank (Simulated)',
                accountNumberMasked: row.account_number_masked,
                accountType: row.account_type || 'Checking',
                availableBalance: Number(row.available_balance || 0),
                currency: row.currency || 'INR',
                createdAt: row.created_at,
                updatedAt: row.updated_at
              });
            }
          }
        }
      } catch {}
    }

    const accounts = Array.from(byId.values()).sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );

    return {
      totalBankAccounts: accounts.length,
      accounts,
      bankSchema
    };
  }
};
