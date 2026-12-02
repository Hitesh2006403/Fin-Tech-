import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { supabase } from './supabase.js';
import { mockBankService } from './services/mockBankService.js';
import {
  computeFinancialSnapshot,
  syncDynamicNotifications,
  resolveDynamicNotification,
  getTodayInTimezone,
  normalizeISODate
} from './services/financialService.js';
import { normalizeLanguage } from './services/i18nService.js';

function isMissingSchemaColumnError(error) {
  if (!error) return false;
  return error.code === 'PGRST204' || /could not find.*column|column .* does not exist/i.test(error.message || '');
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BUNDLED_DATA_DIR = path.join(__dirname, 'data');

// In serverless environments (Vercel), root filesystem is read-only.
// Use /tmp/finsight-data as the writable data directory and seed it from bundled data.
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = isServerless ? path.join('/tmp', 'finsight-data') : BUNDLED_DATA_DIR;

const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const FINANCIALS_FILE = path.join(DATA_DIR, 'financials.json');
const ISSUES_FILE = path.join(DATA_DIR, 'issues.json');
const SECURITY_LOGS_FILE = path.join(DATA_DIR, 'security_logs.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const ADMIN_NOTIFICATIONS_FILE = path.join(DATA_DIR, 'admin_notifications.json');

// Ensure data directory exists and seed initial data if running in serverless /tmp
try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (isServerless && fs.existsSync(BUNDLED_DATA_DIR)) {
    const filesToSeed = [
      'users.json',
      'sessions.json',
      'financials.json',
      'issues.json',
      'security_logs.json',
      'settings.json',
      'admin_notifications.json',
      'bank_connections.json',
      'mock_bank.json'
    ];
    for (const fileName of filesToSeed) {
      const src = path.join(BUNDLED_DATA_DIR, fileName);
      const dest = path.join(DATA_DIR, fileName);
      if (!fs.existsSync(dest) && fs.existsSync(src)) {
        try {
          fs.copyFileSync(src, dest);
        } catch (copyErr) {
          console.warn(`[db] Could not seed ${fileName} to ${dest}:`, copyErr.message);
        }
      }
    }
  }
} catch (dirErr) {
  console.warn('[db] Data directory setup warning:', dirErr.message);
}

const BENCHMARK_STARTER_INCOMES = [
  {
    id: 'inc_101',
    title: 'Client Design Retainer (Acme Fintech)',
    source: 'Acme Corp',
    amount: 65000,
    expectedDate: '2026-10-05',
    actualDate: '2026-10-05',
    status: 'received',
    recurring: 'monthly',
    notes: 'Q4 core banking UX sprint, wire transferred.'
  },
  {
    id: 'inc_102',
    title: 'Mobile App Consulting Payout',
    source: 'Venture Studio',
    amount: 42000,
    expectedDate: '2026-10-12',
    actualDate: '2026-10-12',
    status: 'received',
    recurring: 'one-time',
    notes: 'Design audit payout received into HDFC account.'
  },
  {
    id: 'inc_103',
    title: 'Milestone 2 Backend Deliverable',
    source: 'Stripe Global Partner',
    amount: 55000,
    expectedDate: '2026-10-25',
    actualDate: null,
    status: 'confirmed',
    recurring: 'milestone',
    notes: 'Contract signed. Invoice verified by finance department.'
  },
  {
    id: 'inc_104',
    title: 'Bi-Weekly Architecture Advisory',
    source: 'SaaS Labs',
    amount: 18000,
    expectedDate: '2026-11-04',
    actualDate: null,
    status: 'confirmed',
    recurring: 'bi-weekly',
    notes: 'Ongoing architecture sprint retainer.'
  },
  {
    id: 'inc_105',
    title: 'Brand Identity Pitch (Stealth Co)',
    source: 'Stealth AI Startup',
    amount: 35000,
    expectedDate: '2026-11-12',
    actualDate: null,
    status: 'uncertain',
    recurring: 'one-time',
    notes: 'Shortlisted among 3 finalists. Awaiting board decision.'
  }
];

const BENCHMARK_STARTER_EXPENSES = [
  {
    id: 'exp_201',
    title: 'Studio Workspace & Office Rent',
    category: 'Rent',
    amount: 22000,
    dueDate: '2026-10-22',
    isEssential: true,
    priority: 'critical',
    recurring: 'monthly',
    lateFee: 1500,
    gracePeriod: 3,
    status: 'unpaid',
    notes: 'Landlord requires bank transfer before 25th.'
  },
  {
    id: 'exp_202',
    title: 'Workstation & Hardware Loan EMI',
    category: 'EMI or loan',
    amount: 8500,
    dueDate: '2026-10-20',
    isEssential: true,
    priority: 'critical',
    recurring: 'monthly',
    lateFee: 1200,
    gracePeriod: 0,
    status: 'unpaid',
    emiDetails: { remainingInstallments: 6, totalTenure: 12 },
    notes: 'Auto-debit from primary account. CIBIL impact if missed.'
  },
  {
    id: 'exp_203',
    title: 'Commercial Fiber Internet',
    category: 'Utilities',
    amount: 2400,
    dueDate: '2026-10-24',
    isEssential: true,
    priority: 'high',
    recurring: 'monthly',
    lateFee: 200,
    gracePeriod: 5,
    status: 'unpaid',
    notes: 'Broadband connection for remote client meetings.'
  },
  {
    id: 'exp_204',
    title: 'AWS Cloud Compute & Vercel Hosting',
    category: 'Subscriptions',
    amount: 4800,
    dueDate: '2026-10-26',
    isEssential: true,
    priority: 'high',
    recurring: 'monthly',
    lateFee: 0,
    gracePeriod: 7,
    status: 'unpaid',
    notes: 'Client staging demo environment infrastructure.'
  },
  {
    id: 'exp_205',
    title: 'Health & Critical Medical Insurance',
    category: 'Insurance',
    amount: 5500,
    dueDate: '2026-10-28',
    isEssential: true,
    priority: 'high',
    recurring: 'quarterly',
    lateFee: 500,
    gracePeriod: 10,
    status: 'unpaid',
    notes: 'Family health coverage quarterly premium.'
  },
  {
    id: 'exp_206',
    title: 'Adobe Creative Cloud & Figma Pro',
    category: 'Subscriptions',
    amount: 3200,
    dueDate: '2026-10-29',
    isEssential: false,
    priority: 'low',
    recurring: 'monthly',
    lateFee: 0,
    gracePeriod: 5,
    status: 'unpaid',
    notes: 'Can be downgraded or deferred if cash flow is constrained.'
  },
  {
    id: 'exp_207',
    title: 'Staging Server Backup (Paid)',
    category: 'Subscriptions',
    amount: 1500,
    dueDate: '2026-10-08',
    paidDate: '2026-10-08',
    isEssential: true,
    status: 'paid',
    notes: 'Cleared at beginning of month.'
  },
  {
    id: 'exp_208',
    title: 'Household & Pantry Staples (Paid)',
    category: 'Groceries',
    amount: 12000,
    dueDate: '2026-10-10',
    paidDate: '2026-10-10',
    isEssential: true,
    status: 'paid',
    notes: 'Monthly essential food supplies cleared.'
  }
];

const BENCHMARK_STARTER_NOTIFICATIONS = [
  {
    id: 'notif_01',
    title: 'EMI Due in 3 Days',
    description: 'Workstation Loan EMI of ₹8,500 is due on 20 October. Auto-debit will trigger.',
    relatedRecord: 'exp_202',
    date: '2026-10-17',
    severity: 'critical',
    isRead: false,
    actionPage: 'expenses'
  },
  {
    id: 'notif_02',
    title: 'Confirmed Invoice Approaching',
    description: 'Milestone 2 Deliverable (₹55,000) expected on 25 October. Track in Delay Simulator.',
    relatedRecord: 'inc_103',
    date: '2026-10-16',
    severity: 'info',
    isRead: false,
    actionPage: 'simulator'
  },
  {
    id: 'notif_03',
    title: 'Lean-Week Savings Update',
    description: 'Your designated reserve is ₹14,000 (50% of your 4-week target of ₹28,000).',
    relatedRecord: 'lean_savings',
    date: '2026-10-15',
    severity: 'info',
    isRead: true,
    actionPage: 'savings'
  }
];


// Password hashing utility using Node crypto scrypt
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString('hex')}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), derivedKey);
}

// Default benchmark demo user
const INITIAL_DEMO_USERS = [
  {
    id: 'usr_alex_01',
    email: 'alex@example.com',
    name: 'Alex Vance',
    picture: null,
    avatarInitials: 'AV',
    role: 'Freelance Product Architect',
    authProvider: 'local',
    googleSub: null,
    passwordHash: hashPassword('FinSight2026!Secured'),
    onboardingCompleted: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

function readJSON(file, fallback) {
  try {
    if (!fs.existsSync(file)) {
      writeJSON(file, fallback);
      return fallback;
    }
    const data = fs.readFileSync(file, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    console.error(`Error reading ${file}:`, err);
    return fallback;
  }
}

function writeJSON(file, data) {
  try {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error(`Error writing ${file}:`, err);
  }
}

// Load initial databases
let users = readJSON(USERS_FILE, INITIAL_DEMO_USERS);
let sessions = readJSON(SESSIONS_FILE, {});

// ==========================================
// ASYNC SUPABASE CLOUD MIRRORING HELPERS
// (Non-blocking, resilient, zero-failure guarantee)
// ==========================================

const ensuredSupabaseProfiles = new Set();

export async function ensureProfileInSupabase(userId) {
  if (!supabase || !userId) return false;
  if (ensuredSupabaseProfiles.has(userId)) return true;
  users = readJSON(USERS_FILE, users);
  const localUser = users.find(u => u.id === userId);
  if (!localUser) return false;
  const res = await syncProfileToSupabase(localUser);
  if (res.ok) ensuredSupabaseProfiles.add(userId);
  return res.ok;
}

async function syncProfileToSupabase(user) {
  if (!supabase || !user) return { ok: false, error: null };
  try {
    const profilePayload = {
      id: user.id,
      name: user.name || 'User',
      email: user.email,
      role: user.role || 'Treasury Planner',
      avatar_initials: user.avatarInitials || 'U',
      picture: user.picture || null,
      auth_provider: user.authProvider || 'local',
      google_sub: user.googleSub || null,
      onboarding_completed: Boolean(user.onboardingCompleted),
      preferred_language: normalizeLanguage(user.preferredLanguage || 'en'),
      created_at: user.createdAt || new Date().toISOString(),
      updated_at: user.updatedAt || new Date().toISOString()
    };
    let { error } = await supabase.from('profiles').upsert(profilePayload);
    if (error && isMissingSchemaColumnError(error)) {
      const { preferred_language: _pl, ...legacyProfilePayload } = profilePayload;
      ({ error } = await supabase.from('profiles').upsert(legacyProfilePayload));
    }
    if (error) {
      console.warn('[db] Supabase profile upsert error:', error.message);
    } else if (user.id) {
      ensuredSupabaseProfiles.add(user.id);
    }
    return { ok: !error, error: error?.message || null };
  } catch (err) {
    console.warn('[db] Supabase profile upsert exception:', err.message);
    return { ok: false, error: err.message };
  }
}

async function syncPreferencesToSupabase(userId, prefs) {
  if (!supabase || !userId) return { ok: false, error: null };
  try {
    await ensureProfileInSupabase(userId);
    const prefPayload = {
      user_id: userId,
      starting_balance: prefs.startingBalance ?? 0,
      safety_buffer: prefs.safetyBuffer ?? 0,
      default_horizon_days: prefs.defaultHorizonDays ?? 30,
      default_scenario: prefs.defaultScenario || 'expected',
      income_frequency: prefs.incomeFrequency || 'Irregular / Milestone-based',
      essential_expense_assumptions: prefs.essentialExpenseAssumptions || 'Strict essential only',
      low_balance_alert_threshold: prefs.lowBalanceAlertThreshold ?? 0,
      bill_reminder_lead_days: prefs.billReminderLeadDays ?? 3,
      notifications_enabled: prefs.notificationsEnabled ?? true,
      preferred_language: normalizeLanguage(prefs.preferredLanguage || 'en'),
      daily_spending_limit: Number(prefs.dailySpendingLimit || 0),
      monthly_budget_limit: Number(prefs.monthlyBudgetLimit || 0),
      quiet_hours_start: prefs.quietHoursStart || null,
      quiet_hours_end: prefs.quietHoursEnd || null
    };
    let { error } = await supabase.from('user_preferences').upsert(prefPayload, { onConflict: 'user_id' });
    if (error && isMissingSchemaColumnError(error)) {
      const {
        preferred_language: _pl,
        daily_spending_limit: _dl,
        monthly_budget_limit: _ml,
        quiet_hours_start: _qs,
        quiet_hours_end: _qe,
        ...legacyPrefPayload
      } = prefPayload;
      ({ error } = await supabase.from('user_preferences').upsert(legacyPrefPayload, { onConflict: 'user_id' }));
    }
    if (error) console.warn('[db] Supabase preferences upsert error:', error.message);
    return { ok: !error, error: error?.message || null };
  } catch (err) {
    console.warn('[db] Supabase preferences upsert exception:', err.message);
    return { ok: false, error: err.message };
  }
}

export async function syncIncomeToSupabase(userId, inc) {
  if (!supabase || !userId || !inc) return { ok: false, error: null };
  try {
    await ensureProfileInSupabase(userId);
    const { error } = await supabase.from('income_entries').upsert({
      id: inc.id,
      user_id: userId,
      title: inc.title,
      source: inc.source || null,
      amount: Number(inc.amount || 0),
      expected_date: inc.expectedDate,
      actual_date: inc.actualDate || null,
      status: inc.status,
      recurring: inc.recurring || 'one-time',
      notes: inc.notes || null,
      is_demo: Boolean(inc.isDemo),
      created_at: inc.createdAt || new Date().toISOString()
    });
    if (error) console.warn('[db] Supabase income upsert error:', error.message);
    return { ok: !error, error: error?.message || null };
  } catch (err) {
    console.warn('[db] Supabase income upsert exception:', err.message);
    return { ok: false, error: err.message };
  }
}

async function deleteIncomeFromSupabase(userId, incomeId) {
  if (!supabase || !userId || !incomeId) return { ok: false, error: null };
  try {
    const { error } = await supabase.from('income_entries').delete().eq('id', incomeId).eq('user_id', userId);
    if (error) console.warn('[db] Supabase income delete error:', error.message);
    return { ok: !error, error: error?.message || null };
  } catch (err) {
    console.warn('[db] Supabase income delete exception:', err.message);
    return { ok: false, error: err.message };
  }
}

function normalizeExpensePriority(priority, isEssential = true) {
  const val = String(priority || '').toLowerCase().trim();
  if (val === 'critical' || val === 'high' || val === 'medium' || val === 'low') {
    return val;
  }
  if (val === 'essential' || val === 'urgent') return 'high';
  return isEssential ? 'high' : 'medium';
}

export async function syncExpenseToSupabase(userId, exp) {
  if (!supabase || !userId || !exp) return { ok: false, error: null };
  try {
    await ensureProfileInSupabase(userId);
    const { error } = await supabase.from('expenses').upsert({
      id: exp.id,
      user_id: userId,
      title: exp.title,
      category: exp.category,
      amount: Number(exp.amount || 0),
      due_date: exp.dueDate,
      paid_date: exp.paidDate || null,
      is_essential: Boolean(exp.isEssential),
      priority: normalizeExpensePriority(exp.priority, exp.isEssential),
      recurring: exp.recurring || 'one-time',
      late_fee: Number(exp.lateFee || 0),
      grace_period: Number(exp.gracePeriod || 0),
      status: exp.status || 'unpaid',
      emi_details: exp.emiDetails || null,
      notes: exp.notes || null,
      is_demo: Boolean(exp.isDemo),
      created_at: exp.createdAt || new Date().toISOString()
    });
    if (error) console.warn('[db] Supabase expense upsert error:', error.message);
    return { ok: !error, error: error?.message || null };
  } catch (err) {
    console.warn('[db] Supabase expense upsert exception:', err.message);
    return { ok: false, error: err.message };
  }
}

async function deleteExpenseFromSupabase(userId, expenseId) {
  if (!supabase || !userId || !expenseId) return { ok: false, error: null };
  try {
    const { error } = await supabase.from('expenses').delete().eq('id', expenseId).eq('user_id', userId);
    if (error) console.warn('[db] Supabase expense delete error:', error.message);
    return { ok: !error, error: error?.message || null };
  } catch (err) {
    console.warn('[db] Supabase expense delete exception:', err.message);
    return { ok: false, error: err.message };
  }
}

async function syncSavingsToSupabase(userId, sav) {
  if (!supabase || !userId || !sav) return { ok: false, skipped: true };
  try {
    await ensureProfileInSupabase(userId);
    const { error } = await supabase.from('savings_goals').upsert(
      {
        user_id: userId,
        weeks: sav.weeks ?? 4,
        expected_low_income_per_week: sav.expectedLowIncomePerWeek ?? 0,
        essential_weekly_expenses: sav.essentialWeeklyExpenses ?? 0,
        current_designated_reserve: sav.currentDesignatedReserve ?? 0,
        weekly_contribution: sav.weeklyContribution ?? 0
      },
      { onConflict: 'user_id' }
    );
    if (error) {
      console.error('Supabase syncSavings error:', error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    console.error('Supabase syncSavings exception:', err.message);
    return { ok: false, error: err.message };
  }
}

async function syncScenarioToSupabase(userId, scen) {
  if (!supabase || !userId || !scen) return { ok: false, skipped: true };
  try {
    await ensureProfileInSupabase(userId);
    const { error } = await supabase.from('simulation_scenarios').upsert({
      id: scen.id,
      user_id: userId,
      title: scen.title || 'Saved Scenario',
      income_id: scen.incomeId || null,
      delay_days: scen.delayDays || 0,
      unexpected_expense: scen.unexpectedExpense || 0,
      income_reduction_pct: scen.incomeReductionPct || 0,
      max_shortfall: scen.maxShortfall || 0,
      min_balance: scen.minBalance || 0,
      created_at: scen.createdAt || new Date().toISOString()
    });
    if (error) {
      console.error('Supabase syncScenario error:', error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    console.error('Supabase syncScenario exception:', err.message);
    return { ok: false, error: err.message };
  }
}

export async function syncTransactionToSupabase(userId, tx) {
  if (!supabase || !userId || !tx) return { ok: false, skipped: true };
  try {
    await ensureProfileInSupabase(userId);
    const { error } = await supabase.from('transactions').upsert({
      id: tx.id,
      user_id: userId,
      title: tx.title,
      category: tx.category || 'General',
      amount: Number(tx.amount || 0),
      type: tx.type,
      transaction_date: tx.transactionDate || getTodayInTimezone(),
      related_record_id: tx.relatedRecordId || null,
      is_demo: Boolean(tx.isDemo),
      created_at: tx.createdAt || new Date().toISOString()
    });
    if (error) {
      console.error('Supabase syncTransaction error:', error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    console.error('Supabase syncTransaction exception:', err.message);
    return { ok: false, error: err.message };
  }
}

export const db = {
  // Users
  getUserById(id) {
    users = readJSON(USERS_FILE, users);
    return users.find(u => u.id === id) || null;
  },

  getUserByEmail(email) {
    if (!email) return null;
    users = readJSON(USERS_FILE, users);
    return users.find(u => u.email.toLowerCase() === email.toLowerCase()) || null;
  },

  async findUserByEmailAsync(email) {
    if (!email) return null;
    const localUser = this.getUserByEmail(email);
    if (localUser) return localUser;
    if (!supabase) return null;

    const normalized = email.toLowerCase().trim();
    try {
      const { data: profile, error } = await supabase
        .from('profiles')
        .select('*')
        .ilike('email', normalized)
        .maybeSingle();

      if (error || !profile) return null;

      users = readJSON(USERS_FILE, users);
      const existing = users.find(u => u.email.toLowerCase() === normalized);
      if (existing) return existing;

      const hydratedUser = {
        id: profile.id,
        email: (profile.email || normalized).toLowerCase(),
        name: profile.name || 'FinSight User',
        picture: profile.picture || null,
        avatarInitials: profile.avatar_initials || 'U',
        role: profile.role || 'Treasury Planner',
        authProvider: profile.auth_provider || 'local',
        googleSub: profile.google_sub || null,
        passwordHash: null,
        onboardingCompleted: Boolean(profile.onboarding_completed),
        preferredLanguage: normalizeLanguage(profile.preferred_language || 'en'),
        createdAt: profile.created_at || new Date().toISOString(),
        updatedAt: profile.updated_at || new Date().toISOString()
      };

      users.push(hydratedUser);
      writeJSON(USERS_FILE, users);
      return hydratedUser;
    } catch {
      return null;
    }
  },

  getUserByGoogleSub(googleSub) {
    if (!googleSub) return null;
    users = readJSON(USERS_FILE, users);
    return users.find(u => u.googleSub === googleSub) || null;
  },

  createUser({ email, name, picture = null, authProvider = 'local', googleSub = null, password = null, onboardingCompleted = false }) {
    users = readJSON(USERS_FILE, users);
    const initials = name ? name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() : 'U';
    
    const newUser = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      email: email.toLowerCase(),
      name: name || 'User',
      picture: picture || null,
      avatarInitials: initials,
      role: 'Treasury Planner',
      authProvider,
      googleSub,
      passwordHash: password ? hashPassword(password) : null,
      onboardingCompleted: Boolean(onboardingCompleted),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    users.push(newUser);
    writeJSON(USERS_FILE, users);
    syncProfileToSupabase(newUser);
    return newUser;
  },

  async createUserAsync(userData) {
    const newUser = this.createUser(userData);
    await syncProfileToSupabase(newUser);
    return newUser;
  },

  async syncUserToSupabaseAsync(user) {
    return await syncProfileToSupabase(user);
  },

  updateUser(id, updates) {
    users = readJSON(USERS_FILE, users);
    const index = users.findIndex(u => u.id === id);
    if (index === -1) return null;

    users[index] = {
      ...users[index],
      ...updates,
      updatedAt: new Date().toISOString()
    };

    writeJSON(USERS_FILE, users);
    syncProfileToSupabase(users[index]);
    return users[index];
  },

  async updateUserAsync(id, updates) {
    const updated = this.updateUser(id, updates);
    if (updated) {
      await syncProfileToSupabase(updated);
    }
    return updated;
  },

  updateUserPasswordByEmail(email, newPassword) {
    if (!email || !newPassword) return null;
    const normalized = email.toLowerCase().trim();
    users = readJSON(USERS_FILE, users);
    const user = users.find(u => u.email.toLowerCase() === normalized);
    if (!user) return null;
    return this.updateUser(user.id, {
      passwordHash: hashPassword(newPassword)
    });
  },

  async updateUserPasswordByEmailAsync(email, newPassword) {
    const updated = this.updateUserPasswordByEmail(email, newPassword);
    if (updated) {
      await syncProfileToSupabase(updated);
    }
    return updated;
  },

  invalidatePasswordRecoveryTokensForUser(email, userId = null) {
    if (!email && !userId) return 0;
    const normalized = email ? email.toLowerCase().trim() : null;
    sessions = readJSON(SESSIONS_FILE, sessions);
    const now = Date.now();
    let changed = false;
    let invalidatedCount = 0;

    for (const [key, record] of Object.entries(sessions)) {
      if (!key.startsWith('recovery_') || !record || record.type !== 'recovery') continue;
      // Prune expired records older than 24 hours to prevent unbounded growth
      if (record.expiresAt && now - record.expiresAt > 24 * 60 * 60 * 1000) {
        delete sessions[key];
        changed = true;
        continue;
      }
      const matchesEmail = normalized && record.email === normalized;
      const matchesUser = userId && record.userId && record.userId === userId;
      if ((matchesEmail || matchesUser) && !record.used) {
        record.used = true;
        record.usedAt = now;
        record.invalidatedReason = 'superseded_or_consumed';
        changed = true;
        invalidatedCount += 1;
      }
    }

    if (changed) {
      writeJSON(SESSIONS_FILE, sessions);
    }
    return invalidatedCount;
  },

  createPasswordRecoveryToken(email, userId = null) {
    if (!email) return null;
    const normalized = email.toLowerCase().trim();
    const resolvedUserId = userId || this.getUserByEmail(normalized)?.id || null;

    // Invalidate all previous active tokens for this user/email
    this.invalidatePasswordRecoveryTokensForUser(normalized, resolvedUserId);

    sessions = readJSON(SESSIONS_FILE, sessions);
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000; // 15 minutes

    // Store ONLY the SHA-256 hash; never persist the raw recovery token
    sessions[`recovery_${tokenHash}`] = {
      type: 'recovery',
      tokenHash,
      userId: resolvedUserId,
      email: normalized,
      createdAt: now,
      expiresAt,
      used: false,
      usedAt: null
    };

    writeJSON(SESSIONS_FILE, sessions);
    return { token, tokenHash, expiresAt };
  },

  verifyPasswordRecoveryToken(token, email = null) {
    if (!token || typeof token !== 'string') {
      return { valid: false, error: 'Recovery token is required.' };
    }
    const cleanToken = token.trim();
    if (!cleanToken) {
      return { valid: false, error: 'Recovery token is required.' };
    }
    const tokenHash = crypto.createHash('sha256').update(cleanToken).digest('hex');
    sessions = readJSON(SESSIONS_FILE, sessions);
    const record = sessions[`recovery_${tokenHash}`];

    if (!record || record.type !== 'recovery') {
      return { valid: false, error: 'Invalid or unrecognized recovery token.' };
    }
    if (record.used) {
      return { valid: false, error: 'This recovery link has already been used. Please request a new one.' };
    }
    if (Date.now() > record.expiresAt) {
      return { valid: false, error: 'This recovery link has expired (valid for 15 minutes). Please request a new one.' };
    }
    if (email && record.email !== email.toLowerCase().trim()) {
      return { valid: false, error: 'Email does not match recovery session.' };
    }
    return { valid: true, email: record.email, userId: record.userId || null, expiresAt: record.expiresAt };
  },

  consumePasswordRecoveryToken(token) {
    if (!token || typeof token !== 'string') return false;
    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
    sessions = readJSON(SESSIONS_FILE, sessions);
    const record = sessions[`recovery_${tokenHash}`];
    if (record && !record.used) {
      record.used = true;
      record.usedAt = Date.now();
      writeJSON(SESSIONS_FILE, sessions);
      return true;
    }
    return false;
  },

  async createPasswordRecoveryTokenDistributed(email, userId = null) {
    if (!email) return null;
    const normalized = email.toLowerCase().trim();
    const resolvedUserId = userId || this.getUserByEmail(normalized)?.id || null;

    this.invalidatePasswordRecoveryTokensForUser(normalized, resolvedUserId);

    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000; // 15 minutes
    let profileAnchor = null;

    if (supabase && resolvedUserId) {
      try {
        const { data } = await supabase
          .from('profiles')
          .update({ updated_at: new Date(now).toISOString() })
          .eq('id', resolvedUserId)
          .select('updated_at')
          .maybeSingle();
        if (data?.updated_at) {
          profileAnchor = data.updated_at;
        }
      } catch {
        // Non-blocking fallback
      }
    }

    let token;
    if (isServerless || profileAnchor) {
      const secret = process.env.SESSION_SECRET || 'finsight_uncertain_income_planner_secure_session_secret_2026';
      const payload = {
        e: normalized,
        u: resolvedUserId,
        exp: expiresAt,
        n: crypto.randomBytes(8).toString('hex'),
        pt: profileAnchor
      };
      const payloadHex = Buffer.from(JSON.stringify(payload), 'utf8').toString('hex');
      const sigHex = crypto.createHmac('sha256', secret).update(payloadHex).digest('hex');
      token = `${payloadHex}${sigHex}`;
    } else {
      token = crypto.randomBytes(32).toString('hex');
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    sessions = readJSON(SESSIONS_FILE, sessions);
    sessions[`recovery_${tokenHash}`] = {
      type: 'recovery',
      tokenHash,
      userId: resolvedUserId,
      email: normalized,
      createdAt: now,
      expiresAt,
      used: false,
      usedAt: null
    };
    writeJSON(SESSIONS_FILE, sessions);

    return { token, tokenHash, expiresAt };
  },

  async verifyPasswordRecoveryTokenDistributed(token, email = null) {
    const localResult = this.verifyPasswordRecoveryToken(token, email);
    if (localResult.valid) return localResult;

    // Only fall back to signed cross-lambda validation when local store doesn't recognize the token
    if (localResult.error !== 'Invalid or unrecognized recovery token.') {
      return localResult;
    }

    const cleanToken = typeof token === 'string' ? token.trim() : '';
    if (!/^[a-f0-9]{65,}$/i.test(cleanToken)) {
      return localResult;
    }

    try {
      const secret = process.env.SESSION_SECRET || 'finsight_uncertain_income_planner_secure_session_secret_2026';
      const sigHex = cleanToken.slice(-64);
      const payloadHex = cleanToken.slice(0, -64);
      const expectedSigHex = crypto.createHmac('sha256', secret).update(payloadHex).digest('hex');

      const sigBuf = Buffer.from(sigHex, 'hex');
      const expBuf = Buffer.from(expectedSigHex, 'hex');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return localResult;
      }

      const payload = JSON.parse(Buffer.from(payloadHex, 'hex').toString('utf8'));
      if (!payload?.e || !payload?.exp) return localResult;

      if (Date.now() > payload.exp) {
        return { valid: false, error: 'This recovery link has expired (valid for 15 minutes). Please request a new one.' };
      }

      if (email && payload.e !== email.toLowerCase().trim()) {
        return { valid: false, error: 'Email does not match recovery session.' };
      }

      if (payload.pt && supabase && payload.u) {
        const { data } = await supabase
          .from('profiles')
          .select('updated_at')
          .eq('id', payload.u)
          .maybeSingle();

        if (!data || data.updated_at !== payload.pt) {
          return { valid: false, error: 'This recovery link has expired or already been used. Please request a new one.' };
        }
      }

      return {
        valid: true,
        email: payload.e,
        userId: payload.u || null,
        expiresAt: payload.exp
      };
    } catch {
      return localResult;
    }
  },

  async consumePasswordRecoveryTokenDistributed(token, userId = null) {
    const consumedLocally = this.consumePasswordRecoveryToken(token);
    if (supabase && userId) {
      try {
        await supabase
          .from('profiles')
          .update({ updated_at: new Date().toISOString() })
          .eq('id', userId);
      } catch {
        // Non-blocking
      }
    }
    return consumedLocally;
  },

  // Sessions (30-day HttpOnly cookie session store with stateless cryptographic signature support)
  createSession(userId) {
    sessions = readJSON(SESSIONS_FILE, sessions);
    const user = this.getUserById(userId);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30 days
    const jti = crypto.randomBytes(16).toString('hex');

    const SESSION_SECRET = process.env.SESSION_SECRET || 'finsight_uncertain_income_planner_secure_session_secret_2026';
    const isAdmin = Boolean(user && (user.isAdmin || user.role === 'Super Administrator' || (user.email && this.isAuthorizedAdminEmail(user.email))));

    // Create cryptographically signed, stateless session payload
    const tokenPayload = {
      jti,
      userId,
      email: user?.email || '',
      name: user?.name || '',
      role: isAdmin ? 'Super Administrator' : (user?.role || 'Freelance Planner'),
      isAdmin,
      exp: expiresAt,
      createdAt: Date.now()
    };

    let sessionId;
    try {
      const dataStr = Buffer.from(JSON.stringify(tokenPayload)).toString('base64url');
      const signature = crypto.createHmac('sha256', SESSION_SECRET).update(dataStr).digest('base64url');
      sessionId = `sess_${dataStr}.${signature}`;
    } catch {
      sessionId = crypto.randomBytes(32).toString('hex');
    }

    sessions[sessionId] = {
      sessionId,
      userId,
      createdAt: Date.now(),
      expiresAt,
      user: tokenPayload
    };

    writeJSON(SESSIONS_FILE, sessions);
    if (user && !isAdmin) {
      users = readJSON(USERS_FILE, users);
      const uIdx = users.findIndex(u => u.id === user.id);
      if (uIdx >= 0) {
        users[uIdx].lastLoginAt = new Date().toISOString();
        writeJSON(USERS_FILE, users);
      }
    }
    return { sessionId, expiresAt };
  },

  getSession(sessionId) {
    if (!sessionId) return null;

    sessions = readJSON(SESSIONS_FILE, sessions);
    const revokedMap = sessions.__revokedJtis || {};

    // 1. Verify stateless cryptographically signed token (works across all serverless containers)
    if (typeof sessionId === 'string' && sessionId.startsWith('sess_')) {
      try {
        const raw = sessionId.slice(5);
        const parts = raw.split('.');
        if (parts.length === 2) {
          const [dataStr, signature] = parts;
          const SESSION_SECRET = process.env.SESSION_SECRET || 'finsight_uncertain_income_planner_secure_session_secret_2026';
          const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(dataStr).digest('base64url');
          if (crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig))) {
            const verified = JSON.parse(Buffer.from(dataStr, 'base64url').toString('utf8'));
            if (verified.jti && revokedMap[verified.jti]) {
              return null;
            }
            if (!verified.exp || Date.now() <= verified.exp) {
              // Ensure user is present in memory cache so getUserById succeeds seamlessly
              users = readJSON(USERS_FILE, users);
              const existingUser = verified.userId ? users.find(u => u.id === verified.userId) : null;
              const tokenIssuedAt = Number(verified.createdAt || 0);
              if (existingUser?.sessionRevokedBefore && tokenIssuedAt > 0 && tokenIssuedAt < Number(existingUser.sessionRevokedBefore)) {
                return null;
              }
              if (verified.userId && !existingUser) {
                const restoredUser = {
                  id: verified.userId,
                  email: verified.email,
                  name: verified.name || 'User',
                  role: verified.role,
                  isAdmin: verified.isAdmin,
                  avatarInitials: verified.name ? verified.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() : 'U',
                  authProvider: 'google',
                  onboardingCompleted: true,
                  createdAt: new Date(verified.createdAt || Date.now()).toISOString(),
                  updatedAt: new Date().toISOString()
                };
                users.push(restoredUser);
                try { writeJSON(USERS_FILE, users); } catch {}
              }

              return {
                sessionId,
                userId: verified.userId,
                createdAt: verified.createdAt,
                expiresAt: verified.exp,
                user: verified
              };
            }
          }
        }
      } catch (err) {
        // Fall through to file/memory lookup
      }
    }

    // 2. Legacy / local file-based session lookup
    const session = sessions[sessionId];
    if (!session) return null;

    if (Date.now() > session.expiresAt) {
      delete sessions[sessionId];
      writeJSON(SESSIONS_FILE, sessions);
      return null;
    }

    return session;
  },

  deleteSession(sessionId) {
    if (!sessionId) return;
    sessions = readJSON(SESSIONS_FILE, sessions);
    let mutated = false;
    if (sessions[sessionId]) {
      delete sessions[sessionId];
      mutated = true;
    }
    if (typeof sessionId === 'string' && sessionId.startsWith('sess_')) {
      try {
        const raw = sessionId.slice(5);
        const [dataStr] = raw.split('.');
        if (dataStr) {
          const parsed = JSON.parse(Buffer.from(dataStr, 'base64url').toString('utf8'));
          if (parsed?.jti) {
            if (!sessions.__revokedJtis || typeof sessions.__revokedJtis !== 'object') {
              sessions.__revokedJtis = {};
            }
            const now = Date.now();
            for (const [k, exp] of Object.entries(sessions.__revokedJtis)) {
              if (Number(exp) < now) delete sessions.__revokedJtis[k];
            }
            sessions.__revokedJtis[parsed.jti] = parsed.exp || (now + 30 * 24 * 60 * 60 * 1000);
            mutated = true;
          }
        }
      } catch {}
    }
    if (mutated) {
      writeJSON(SESSIONS_FILE, sessions);
    }
  },

  deleteUserSessions(userId) {
    if (!userId) return 0;
    sessions = readJSON(SESSIONS_FILE, sessions);
    let removed = 0;
    for (const [sid, sess] of Object.entries(sessions)) {
      if (sid.startsWith('__') || sid.startsWith('recovery_')) continue;
      if (sess?.userId === userId || sess?.user?.userId === userId) {
        delete sessions[sid];
        removed += 1;
      }
    }
    if (removed > 0) {
      writeJSON(SESSIONS_FILE, sessions);
    }

    users = readJSON(USERS_FILE, users);
    const target = users.find(u => u.id === userId);
    if (target) {
      target.sessionRevokedBefore = Date.now();
      writeJSON(USERS_FILE, users);
    }
    return removed;
  },

  // ==========================================
  // PER-USER FINANCIAL DATA STORAGE (ISOLATED)
  // ==========================================
  getUserFinancials(userId) {
    let financials = readJSON(FINANCIALS_FILE, {});
    const existing = financials[userId];
    const enableDemoSeed =
      process.env.DISABLE_STARTER_DEMO_DATA !== 'true' &&
      process.env.ENABLE_STARTER_DEMO_DATA === 'true';
    const disableDemoSeed = !enableDemoSeed;

    if (!existing && disableDemoSeed) {
      const userLang = normalizeLanguage(this.getUserById(userId)?.preferredLanguage || 'en');
      financials[userId] = {
        cleared: true,
        preferences: {
          startingBalance: 0,
          safetyBuffer: 0,
          defaultHorizonDays: 30,
          defaultScenario: 'expected',
          incomeFrequency: 'Irregular / Milestone-based',
          essentialExpenseAssumptions: 'Strict essential only',
          lowBalanceAlertThreshold: 0,
          billReminderLeadDays: 3,
          notificationsEnabled: true,
          preferredLanguage: userLang,
          dailySpendingLimit: 0,
          monthlyBudgetLimit: 0,
          quietHoursStart: '',
          quietHoursEnd: ''
        },
        incomes: [],
        expenses: [],
        leanSavings: {
          weeks: 4,
          expectedLowIncomePerWeek: 0,
          essentialWeeklyExpenses: 0,
          currentDesignatedReserve: 0,
          weeklyContribution: 0
        },
        notifications: [],
        transactions: [],
        scenarios: []
      };
      writeJSON(FINANCIALS_FILE, financials);
      return financials[userId];
    }

    if (existing && disableDemoSeed) {
      const hadStarterItems =
        (existing.incomes || []).some(i => this.isStarterBenchmarkTxId(i?.id)) ||
        (existing.expenses || []).some(e => this.isStarterBenchmarkTxId(e?.id));
      if (hadStarterItems) {
        const cleanIncomes = (existing.incomes || []).filter(i => !this.isStarterBenchmarkTxId(i?.id));
        const cleanExpenses = (existing.expenses || []).filter(e => !this.isStarterBenchmarkTxId(e?.id));
        return {
          ...existing,
          incomes: cleanIncomes,
          expenses: cleanExpenses,
          preferences: (cleanIncomes.length === 0 && cleanExpenses.length === 0 && existing.preferences?.startingBalance === 45000)
            ? { ...existing.preferences, startingBalance: 0, safetyBuffer: 0, lowBalanceAlertThreshold: 0 }
            : existing.preferences,
          leanSavings: (cleanIncomes.length === 0 && cleanExpenses.length === 0 && existing.leanSavings?.currentDesignatedReserve === 14000)
            ? { weeks: 4, expectedLowIncomePerWeek: 0, essentialWeeklyExpenses: 0, currentDesignatedReserve: 0, weeklyContribution: 0 }
            : existing.leanSavings
        };
      }
      return existing;
    }

    // Seed starter demo data ONLY for explicit demo accounts or when ENABLE_STARTER_DEMO_DATA=true
    const needsStarterData = enableDemoSeed && (!existing || (
      !existing.cleared && 
      (!existing.incomes || existing.incomes.length === 0) && 
      (!existing.expenses || existing.expenses.length === 0)
    ));

    if (needsStarterData) {
      financials[userId] = {
        cleared: false,
        preferences: {
          startingBalance: existing?.preferences?.startingBalance ?? 45000,
          safetyBuffer: existing?.preferences?.safetyBuffer ?? 25000,
          defaultHorizonDays: existing?.preferences?.defaultHorizonDays ?? 30,
          defaultScenario: existing?.preferences?.defaultScenario ?? 'expected',
          incomeFrequency: existing?.preferences?.incomeFrequency ?? 'Irregular / Milestone-based',
          essentialExpenseAssumptions: existing?.preferences?.essentialExpenseAssumptions ?? 'Strict essential only',
          lowBalanceAlertThreshold: existing?.preferences?.lowBalanceAlertThreshold ?? 20000,
          billReminderLeadDays: existing?.preferences?.billReminderLeadDays ?? 3,
          notificationsEnabled: existing?.preferences?.notificationsEnabled ?? true
        },
        incomes: (existing?.incomes && existing.incomes.length > 0)
          ? existing.incomes
          : BENCHMARK_STARTER_INCOMES.map(i => ({ ...i })),
        expenses: (existing?.expenses && existing.expenses.length > 0)
          ? existing.expenses
          : BENCHMARK_STARTER_EXPENSES.map(e => ({ ...e })),
        leanSavings: (existing?.leanSavings && existing.leanSavings.currentDesignatedReserve > 0)
          ? existing.leanSavings
          : {
            weeks: 4,
            expectedLowIncomePerWeek: 5000,
            essentialWeeklyExpenses: 12000,
            currentDesignatedReserve: 14000,
            weeklyContribution: 3500
          },
      notifications: syncDynamicNotifications({
        preferences: existing?.preferences,
        incomes: (existing?.incomes && existing.incomes.length > 0) ? existing.incomes : BENCHMARK_STARTER_INCOMES,
        expenses: (existing?.expenses && existing.expenses.length > 0) ? existing.expenses : BENCHMARK_STARTER_EXPENSES,
        leanSavings: (existing?.leanSavings && existing.leanSavings.currentDesignatedReserve > 0)
          ? existing.leanSavings
          : {
            weeks: 4,
            expectedLowIncomePerWeek: 5000,
            essentialWeeklyExpenses: 12000,
            currentDesignatedReserve: 14000,
            weeklyContribution: 3500
          },
        notifications: existing?.notifications || []
      }),
      transactions: existing?.transactions || [],
      scenarios: existing?.scenarios || []
      };
      writeJSON(FINANCIALS_FILE, financials);
    }
    return financials[userId];
  },

  saveUserFinancialsRecord(userId, updatedRecord) {
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = updatedRecord;
    writeJSON(FINANCIALS_FILE, financials);
    return financials[userId];
  },

  getUserFinancialSnapshot(userId) {
    const data = this.getUserFinancials(userId);
    const lang = this.getUserPreferredLanguage(userId);
    const userObj = { ...(this.getUserById(userId) || {}), preferredLanguage: lang };
    if (data?.preferences && !data.preferences.preferredLanguage) {
      data.preferences.preferredLanguage = lang;
    }
    const computed = computeFinancialSnapshot(data, userObj);
    return {
      ...data,
      incomes: computed.classifiedIncomes,
      expenses: computed.classifiedExpenses,
      savingsGoals: data.leanSavings,
      notifications: computed.syncedNotifications,
      computed
    };
  },

  async getUserFinancialSnapshotAsync(userId) {
    let financials = readJSON(FINANCIALS_FILE, {});
    const existing = financials[userId];

    // On a fresh deployment / serverless container (or when not yet hydrated from Supabase),
    // hydrate user financial records directly from Supabase PostgreSQL first.
    if ((!existing || (isServerless && !existing._hydratedFromSupabase)) && supabase) {
      try {
        const [prefRes, incRes, expRes, savRes, txRes, notifRes, profRes, bankConnRes] = await Promise.all([
          supabase.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
          supabase.from('income_entries').select('*').eq('user_id', userId),
          supabase.from('expenses').select('*').eq('user_id', userId),
          supabase.from('savings_goals').select('*').eq('user_id', userId).maybeSingle(),
          supabase.from('transactions').select('*').eq('user_id', userId),
          supabase.from('notifications').select('*').eq('user_id', userId),
          supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
          supabase.from('bank_connections').select('id, bank_account_id, consent_id, bank_name, account_holder_name, account_number_masked, account_type, reported_balance, opening_reconciliation_balance, status, last_synced_at, last_sync_summary, created_at, updated_at').eq('user_id', userId).eq('status', 'connected').order('updated_at', { ascending: false }).limit(1).maybeSingle()
        ]);

        const hasSupabaseRecords = Boolean(
          prefRes?.data ||
          (incRes?.data && incRes.data.length > 0) ||
          (expRes?.data && expRes.data.length > 0) ||
          savRes?.data ||
          (txRes?.data && txRes.data.length > 0) ||
          bankConnRes?.data
        );

        if (hasSupabaseRecords) {
          const p = prefRes?.data;
          const s = savRes?.data;
          const includeStarterDemo = process.env.ENABLE_STARTER_DEMO_DATA === 'true';
          const cleanIncRows = (incRes?.data || []).filter(row => includeStarterDemo || (!row.is_demo && !this.isStarterBenchmarkTxId(row.id)));
          const cleanExpRows = (expRes?.data || []).filter(row => includeStarterDemo || (!row.is_demo && !this.isStarterBenchmarkTxId(row.id)));
          const hydrated = {
            cleared: Boolean(!cleanIncRows.length && !cleanExpRows.length),
            preferences: {
              startingBalance: p ? Number(p.starting_balance ?? 0) : 0,
              safetyBuffer: p ? Number(p.safety_buffer ?? 0) : 0,
              defaultHorizonDays: p ? Number(p.default_horizon_days ?? 30) : 30,
              defaultScenario: p?.default_scenario || 'expected',
              incomeFrequency: p?.income_frequency || 'Irregular / Milestone-based',
              essentialExpenseAssumptions: p?.essential_expense_assumptions || 'Strict essential only',
              lowBalanceAlertThreshold: p ? Number(p.low_balance_alert_threshold ?? 0) : 0,
              billReminderLeadDays: p ? Number(p.bill_reminder_lead_days ?? 3) : 3,
              notificationsEnabled: p ? Boolean(p.notifications_enabled ?? true) : true,
              preferredLanguage: normalizeLanguage(profRes?.data?.preferred_language || p?.preferred_language || this.getUserById(userId)?.preferredLanguage || 'en'),
              dailySpendingLimit: p ? Number(p.daily_spending_limit ?? 0) : 0,
              monthlyBudgetLimit: p ? Number(p.monthly_budget_limit ?? 0) : 0,
              quietHoursStart: p?.quiet_hours_start || '',
              quietHoursEnd: p?.quiet_hours_end || ''
            },
            incomes: cleanIncRows.map(row => ({
              id: row.id,
              title: row.title,
              source: row.source || '',
              amount: Number(row.amount || 0),
              expectedDate: normalizeISODate(row.expected_date),
              actualDate: normalizeISODate(row.actual_date),
              status: row.status,
              recurring: row.recurring || 'one-time',
              notes: row.notes || '',
              isDemo: Boolean(row.is_demo),
              createdAt: row.created_at
            })),
            expenses: cleanExpRows.map(row => ({
              id: row.id,
              title: row.title,
              category: row.category,
              amount: Number(row.amount || 0),
              dueDate: normalizeISODate(row.due_date),
              paidDate: normalizeISODate(row.paid_date),
              isEssential: Boolean(row.is_essential),
              priority: row.priority || 'high',
              recurring: row.recurring || 'one-time',
              lateFee: Number(row.late_fee || 0),
              gracePeriod: Number(row.grace_period || 0),
              status: row.status || 'unpaid',
              emiDetails: row.emi_details || null,
              notes: row.notes || '',
              isDemo: Boolean(row.is_demo),
              createdAt: row.created_at
            })),
            leanSavings: {
              weeks: s ? Number(s.weeks ?? 4) : 4,
              expectedLowIncomePerWeek: s ? Number(s.expected_low_income_per_week ?? 0) : 0,
              essentialWeeklyExpenses: s ? Number(s.essential_weekly_expenses ?? 0) : 0,
              currentDesignatedReserve: s ? Number(s.current_designated_reserve ?? 0) : 0,
              weeklyContribution: s ? Number(s.weekly_contribution ?? 0) : 0
            },
            transactions: (txRes?.data || []).map(row => ({
              id: row.id,
              title: row.title,
              category: row.category,
              amount: Number(row.amount || 0),
              type: row.type,
              transactionDate: normalizeISODate(row.transaction_date),
              relatedRecordId: row.related_record_id || null,
              createdAt: row.created_at
            })),
            notifications: (notifRes?.data || []).map(row => ({
              id: row.id,
              title: row.title,
              description: row.description,
              relatedRecord: row.related_record,
              date: normalizeISODate(row.date),
              severity: row.severity || 'info',
              isRead: Boolean(row.is_read),
              actionPage: row.action_page
            })),
            bankConnection: bankConnRes?.data ? {
              id: bankConnRes.data.id,
              bankAccountId: bankConnRes.data.bank_account_id,
              consentId: bankConnRes.data.consent_id,
              bankName: bankConnRes.data.bank_name,
              accountHolderName: bankConnRes.data.account_holder_name,
              accountNumberMasked: bankConnRes.data.account_number_masked,
              accountType: bankConnRes.data.account_type,
              reportedBalance: Number(bankConnRes.data.reported_balance || 0),
              openingReconciliationBalance: Number(bankConnRes.data.opening_reconciliation_balance || 0),
              status: bankConnRes.data.status,
              lastSyncedAt: bankConnRes.data.last_synced_at,
              lastSyncSummary: bankConnRes.data.last_sync_summary || {},
              isSimulated: true
            } : undefined,
            scenarios: []
          };
          const resolvedLang = hydrated.preferences.preferredLanguage;
          if (profRes?.data?.preferred_language && this.getUserById(userId)?.preferredLanguage !== resolvedLang) {
            this.updateUser(userId, { preferredLanguage: resolvedLang });
          }
          hydrated.notifications = syncDynamicNotifications(hydrated, getTodayInTimezone(), resolvedLang);
          hydrated._hydratedFromSupabase = true;
          financials = readJSON(FINANCIALS_FILE, {});
          financials[userId] = hydrated;
          writeJSON(FINANCIALS_FILE, financials);

          const userObj = { ...(this.getUserById(userId) || profRes?.data || {}), preferredLanguage: resolvedLang };
          const computed = computeFinancialSnapshot(hydrated, userObj);
          return {
            ...hydrated,
            incomes: computed.classifiedIncomes,
            expenses: computed.classifiedExpenses,
            savingsGoals: hydrated.leanSavings,
            notifications: computed.syncedNotifications,
            computed
          };
        }
      } catch (supaErr) {
        console.warn('[db] Supabase hydration fallback to local store:', supaErr.message);
      }
    }

    return this.getUserFinancialSnapshot(userId);
  },

  recordUniqueTransaction(data, userId, { title, category, amount, type, transactionDate, relatedRecordId }) {
    if (!Array.isArray(data.transactions)) data.transactions = [];
    const normalizedDate = normalizeISODate(transactionDate) || getTodayInTimezone();
    const deterministicId = relatedRecordId ? `tx_${type}_${relatedRecordId}` : `tx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const existingIdx = data.transactions.findIndex(
      t => t && (t.id === deterministicId || (relatedRecordId && t.relatedRecordId === relatedRecordId && t.type === type))
    );
    const txRecord = {
      id: deterministicId,
      title,
      category: category || 'General',
      amount: Number(amount || 0),
      type,
      transactionDate: normalizedDate,
      relatedRecordId: relatedRecordId || null,
      createdAt: existingIdx >= 0 ? data.transactions[existingIdx].createdAt : new Date().toISOString()
    };
    if (existingIdx >= 0) {
      data.transactions[existingIdx] = txRecord;
    } else {
      data.transactions.unshift(txRecord);
    }
    syncTransactionToSupabase(userId, txRecord);
    return txRecord;
  },

  getUserPreferredLanguage(userId) {
    const user = this.getUserById(userId);
    if (user?.preferredLanguage) {
      return normalizeLanguage(user.preferredLanguage);
    }
    const financials = readJSON(FINANCIALS_FILE, {});
    return normalizeLanguage(financials[userId]?.preferences?.preferredLanguage || 'en');
  },

  async syncUserLanguageFromSupabaseAsync(user) {
    if (!supabase || !user?.id) return normalizeLanguage(user?.preferredLanguage || 'en');
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('preferred_language')
        .eq('id', user.id)
        .maybeSingle();
      if (!error && data?.preferred_language) {
        const lang = normalizeLanguage(data.preferred_language);
        if (user.preferredLanguage !== lang) {
          this.updateUser(user.id, { preferredLanguage: lang });
          const financials = readJSON(FINANCIALS_FILE, {});
          if (financials[user.id]) {
            financials[user.id].preferences = {
              ...(financials[user.id].preferences || {}),
              preferredLanguage: lang
            };
            financials[user.id].notifications = syncDynamicNotifications(financials[user.id], getTodayInTimezone(), lang);
            writeJSON(FINANCIALS_FILE, financials);
          }
        }
        return lang;
      }
    } catch {
      // Fallback to local stored language if profile column is not yet migrated
    }
    return this.getUserPreferredLanguage(user.id);
  },

  async updateUserLanguageAsync(userId, language) {
    const lang = normalizeLanguage(language);
    const updatedUser = this.updateUser(userId, { preferredLanguage: lang });
    if (updatedUser) {
      await syncProfileToSupabase(updatedUser);
    }
    const data = this.getUserFinancials(userId);
    data.preferences = { ...(data.preferences || {}), preferredLanguage: lang };
    data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), lang);
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    await syncPreferencesToSupabase(userId, data.preferences);
    return {
      language: lang,
      user: updatedUser || this.getUserById(userId),
      snapshot: this.getUserFinancialSnapshot(userId)
    };
  },

  updateUserPreferences(userId, prefs) {
    const data = this.getUserFinancials(userId);
    const nextPrefs = { ...data.preferences, ...prefs };
    if (prefs?.preferredLanguage !== undefined) {
      nextPrefs.preferredLanguage = normalizeLanguage(prefs.preferredLanguage);
      this.updateUser(userId, { preferredLanguage: nextPrefs.preferredLanguage });
    }
    data.preferences = nextPrefs;
    const lang = normalizeLanguage(data.preferences.preferredLanguage || this.getUserPreferredLanguage(userId));
    data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), lang);
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    syncPreferencesToSupabase(userId, data.preferences);
    return data.preferences;
  },

  async updateUserPreferencesAsync(userId, prefs) {
    const updated = this.updateUserPreferences(userId, prefs);
    await syncPreferencesToSupabase(userId, updated);
    return updated;
  },

  addIncome(userId, incomeData) {
    const data = this.getUserFinancials(userId);
    const { userId: _u, user_id: _uid, id: _id, ...safeFields } = incomeData || {};
    const newIncome = {
      ...safeFields,
      id: `inc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      amount: Number(safeFields.amount || 0),
      createdAt: new Date().toISOString()
    };
    data.incomes.unshift(newIncome);
    if (newIncome.status === 'received') {
      this.recordUniqueTransaction(data, userId, {
        title: newIncome.title,
        category: newIncome.source || 'Income',
        amount: newIncome.amount,
        type: 'income',
        transactionDate: newIncome.actualDate || newIncome.expectedDate,
        relatedRecordId: newIncome.id
      });
    }
    data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), this.getUserPreferredLanguage(userId));
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    syncIncomeToSupabase(userId, newIncome);
    return newIncome;
  },

  async addIncomeAsync(userId, incomeData) {
    const newIncome = this.addIncome(userId, incomeData);
    await syncIncomeToSupabase(userId, newIncome);
    if (newIncome.status === 'received') {
      const data = this.getUserFinancials(userId);
      const tx = (data.transactions || []).find(t => t.relatedRecordId === newIncome.id && t.type === 'income');
      if (tx) await syncTransactionToSupabase(userId, tx);
    }
    return newIncome;
  },

  updateIncome(userId, incomeId, updates) {
    const data = this.getUserFinancials(userId);
    const idx = data.incomes.findIndex(i => i.id === incomeId);
    if (idx === -1) return null;

    const { id: _id, userId: _uid, user_id: _u_id, createdAt: _cat, importedFromBank: _ifb, bankTransactionId: _btid, bankConnectionId: _bcid, ...safeUpdates } = updates || {};
    data.incomes[idx] = {
      ...data.incomes[idx],
      ...safeUpdates,
      amount: safeUpdates.amount !== undefined ? Number(safeUpdates.amount) : data.incomes[idx].amount,
      updatedAt: new Date().toISOString()
    };
    if (data.incomes[idx].status === 'received') {
      this.recordUniqueTransaction(data, userId, {
        title: data.incomes[idx].title,
        category: data.incomes[idx].source || 'Income',
        amount: data.incomes[idx].amount,
        type: 'income',
        transactionDate: data.incomes[idx].actualDate || data.incomes[idx].expectedDate,
        relatedRecordId: data.incomes[idx].id
      });
      data.notifications = resolveDynamicNotification(data.notifications, incomeId);
    } else if (Array.isArray(data.transactions)) {
      data.transactions = data.transactions.filter(
        t => t && t.relatedRecordId !== incomeId && t.id !== `tx_income_${incomeId}`
      );
    }
    data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), this.getUserPreferredLanguage(userId));
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    syncIncomeToSupabase(userId, data.incomes[idx]);
    return data.incomes[idx];
  },

  async updateIncomeAsync(userId, incomeId, updates) {
    const updated = this.updateIncome(userId, incomeId, updates);
    if (!updated) return null;
    await syncIncomeToSupabase(userId, updated);
    if (updated.status === 'received') {
      const data = this.getUserFinancials(userId);
      const tx = (data.transactions || []).find(t => t.relatedRecordId === updated.id && t.type === 'income');
      if (tx) await syncTransactionToSupabase(userId, tx);
    }
    return updated;
  },

  deleteIncome(userId, incomeId) {
    const data = this.getUserFinancials(userId);
    data.incomes = data.incomes.filter(i => i.id !== incomeId);
    if (Array.isArray(data.transactions)) {
      data.transactions = data.transactions.filter(
        t => t && t.relatedRecordId !== incomeId && t.id !== `tx_income_${incomeId}`
      );
    }
    data.notifications = resolveDynamicNotification(data.notifications, incomeId);
    data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), this.getUserPreferredLanguage(userId));
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    deleteIncomeFromSupabase(userId, incomeId);
    return true;
  },

  async deleteIncomeAsync(userId, incomeId) {
    this.deleteIncome(userId, incomeId);
    await deleteIncomeFromSupabase(userId, incomeId);
    if (supabase) {
      try {
        await supabase.from('transactions').delete().eq('user_id', userId).eq('related_record_id', incomeId);
      } catch {}
    }
    return true;
  },

  addExpense(userId, expenseData) {
    const data = this.getUserFinancials(userId);
    const { userId: _u, user_id: _uid, id: _id, ...safeFields } = expenseData || {};
    const newExpense = {
      ...safeFields,
      id: `exp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      amount: Number(safeFields.amount || 0),
      status: safeFields.status || 'unpaid',
      createdAt: new Date().toISOString()
    };
    data.expenses.unshift(newExpense);
    if (newExpense.status === 'paid') {
      this.recordUniqueTransaction(data, userId, {
        title: newExpense.title,
        category: newExpense.category || 'General',
        amount: newExpense.amount,
        type: 'expense',
        transactionDate: newExpense.paidDate || newExpense.dueDate,
        relatedRecordId: newExpense.id
      });
    }
    data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), this.getUserPreferredLanguage(userId));
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    syncExpenseToSupabase(userId, newExpense);
    return newExpense;
  },

  async addExpenseAsync(userId, expenseData) {
    const newExpense = this.addExpense(userId, expenseData);
    await syncExpenseToSupabase(userId, newExpense);
    if (newExpense.status === 'paid') {
      const data = this.getUserFinancials(userId);
      const tx = (data.transactions || []).find(t => t.relatedRecordId === newExpense.id && t.type === 'expense');
      if (tx) await syncTransactionToSupabase(userId, tx);
    }
    return newExpense;
  },

  updateExpense(userId, expenseId, updates) {
    const data = this.getUserFinancials(userId);
    const idx = data.expenses.findIndex(e => e.id === expenseId);
    if (idx === -1) return null;

    const { id: _id, userId: _uid, user_id: _u_id, createdAt: _cat, importedFromBank: _ifb, bankTransactionId: _btid, bankConnectionId: _bcid, ...safeUpdates } = updates || {};
    data.expenses[idx] = {
      ...data.expenses[idx],
      ...safeUpdates,
      amount: safeUpdates.amount !== undefined ? Number(safeUpdates.amount) : data.expenses[idx].amount,
      updatedAt: new Date().toISOString()
    };
    if (data.expenses[idx].status === 'paid') {
      this.recordUniqueTransaction(data, userId, {
        title: data.expenses[idx].title,
        category: data.expenses[idx].category || 'General',
        amount: data.expenses[idx].amount,
        type: 'expense',
        transactionDate: data.expenses[idx].paidDate || data.expenses[idx].dueDate,
        relatedRecordId: data.expenses[idx].id
      });
      data.notifications = resolveDynamicNotification(data.notifications, expenseId);
    } else if (Array.isArray(data.transactions)) {
      data.transactions = data.transactions.filter(
        t => t && t.relatedRecordId !== expenseId && t.id !== `tx_expense_${expenseId}`
      );
    }
    data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), this.getUserPreferredLanguage(userId));
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    syncExpenseToSupabase(userId, data.expenses[idx]);
    return data.expenses[idx];
  },

  async updateExpenseAsync(userId, expenseId, updates) {
    const updated = this.updateExpense(userId, expenseId, updates);
    if (!updated) return null;
    await syncExpenseToSupabase(userId, updated);
    if (updated.status === 'paid') {
      const data = this.getUserFinancials(userId);
      const tx = (data.transactions || []).find(t => t.relatedRecordId === updated.id && t.type === 'expense');
      if (tx) await syncTransactionToSupabase(userId, tx);
    }
    return updated;
  },

  deleteExpense(userId, expenseId) {
    const data = this.getUserFinancials(userId);
    data.expenses = data.expenses.filter(e => e.id !== expenseId);
    if (Array.isArray(data.transactions)) {
      data.transactions = data.transactions.filter(
        t => t && t.relatedRecordId !== expenseId && t.id !== `tx_expense_${expenseId}`
      );
    }
    data.notifications = resolveDynamicNotification(data.notifications, expenseId);
    data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), this.getUserPreferredLanguage(userId));
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    deleteExpenseFromSupabase(userId, expenseId);
    return true;
  },

  async deleteExpenseAsync(userId, expenseId) {
    this.deleteExpense(userId, expenseId);
    await deleteExpenseFromSupabase(userId, expenseId);
    if (supabase) {
      try {
        await supabase.from('transactions').delete().eq('user_id', userId).eq('related_record_id', expenseId);
      } catch {}
    }
    return true;
  },

  updateSavings(userId, updates) {
    const data = this.getUserFinancials(userId);
    data.leanSavings = { ...data.leanSavings, ...updates };
    data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), this.getUserPreferredLanguage(userId));
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    syncSavingsToSupabase(userId, data.leanSavings);
    return data.leanSavings;
  },

  async updateSavingsAsync(userId, updates) {
    const updated = this.updateSavings(userId, updates);
    await syncSavingsToSupabase(userId, updated);
    return updated;
  },

  contributeSavings(userId, amount) {
    const data = this.getUserFinancials(userId);
    const addAmt = Number(amount || 0);
    if (addAmt > 0) {
      data.leanSavings.currentDesignatedReserve = (data.leanSavings.currentDesignatedReserve || 0) + addAmt;
      this.recordUniqueTransaction(data, userId, {
        title: 'Lean-Week Reserve Deposit',
        category: 'Savings',
        amount: addAmt,
        type: 'savings_deposit',
        transactionDate: getTodayInTimezone()
      });
      data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), this.getUserPreferredLanguage(userId));
      const financials = readJSON(FINANCIALS_FILE, {});
      financials[userId] = data;
      writeJSON(FINANCIALS_FILE, financials);
      syncSavingsToSupabase(userId, data.leanSavings);
    }
    return data.leanSavings;
  },

  async contributeSavingsAsync(userId, amount) {
    const updated = this.contributeSavings(userId, amount);
    await syncSavingsToSupabase(userId, updated);
    if (Number(amount || 0) > 0) {
      const data = this.getUserFinancials(userId);
      const depositTx = (data.transactions || []).find(t => t.type === 'savings_deposit');
      if (depositTx) {
        await syncTransactionToSupabase(userId, depositTx);
      }
    }
    return updated;
  },

  markNotificationRead(userId, notifId) {
    const data = this.getUserFinancials(userId);
    data.notifications = data.notifications.map(n => n.id === notifId ? { ...n, isRead: true } : n);
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    return true;
  },

  markAllNotificationsRead(userId) {
    const data = this.getUserFinancials(userId);
    data.notifications = data.notifications.map(n => ({ ...n, isRead: true }));
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    return true;
  },

  clearNotifications(userId) {
    const data = this.getUserFinancials(userId);
    data.notifications = [];
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    return true;
  },

  saveScenario(userId, scenario) {
    const data = this.getUserFinancials(userId);
    if (!Array.isArray(data.scenarios)) data.scenarios = [];
    const newScenario = {
      ...scenario,
      id: scenario?.id || `scen_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      createdAt: scenario?.createdAt || new Date().toISOString()
    };
    const existingIdx = data.scenarios.findIndex(s => s.id === newScenario.id);
    if (existingIdx >= 0) {
      data.scenarios[existingIdx] = newScenario;
    } else {
      data.scenarios.unshift(newScenario);
    }
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    syncScenarioToSupabase(userId, newScenario);
    return newScenario;
  },

  async saveScenarioAsync(userId, scenario) {
    const newScenario = this.saveScenario(userId, scenario);
    await syncScenarioToSupabase(userId, newScenario);
    return newScenario;
  },

  // Personal Finance Analyzer Statement Previews & Chat History (User-Isolated)
  getAnalyzerStatements(userId) {
    const data = this.getUserFinancials(userId);
    return Array.isArray(data.analyzerStatements) ? data.analyzerStatements : [];
  },

  async getAnalyzerStatementsAsync(userId) {
    const localList = this.getAnalyzerStatements(userId);
    if (localList.length > 0 || !supabase) return localList;
    try {
      const { data: rows, error } = await supabase
        .from('analyzer_statements')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(15);
      if (error || !Array.isArray(rows) || rows.length === 0) return localList;

      const hydrated = rows.map(r => ({
        statementId: r.id,
        fileName: r.file_name,
        fileType: r.file_type,
        importedCount: Number(r.imported_count || 0),
        uploadedAt: r.created_at,
        summary: {
          totalRows: Number(r.row_count || 0),
          totalCredits: Number(r.total_credits || 0),
          totalDebits: Number(r.total_debits || 0),
          ...(r.extracted_summary || {})
        },
        rows: []
      }));
      const data = this.getUserFinancials(userId);
      data.analyzerStatements = hydrated;
      const financials = readJSON(FINANCIALS_FILE, {});
      financials[userId] = data;
      writeJSON(FINANCIALS_FILE, financials);
      return hydrated;
    } catch {
      return localList;
    }
  },

  getAnalyzerStatementById(userId, statementId) {
    if (!statementId) return null;
    const list = this.getAnalyzerStatements(userId);
    return list.find(s => s && s.statementId === statementId) || null;
  },

  saveAnalyzerStatement(userId, statement) {
    const data = this.getUserFinancials(userId);
    if (!Array.isArray(data.analyzerStatements)) data.analyzerStatements = [];
    const existingIdx = data.analyzerStatements.findIndex(s => s && s.statementId === statement.statementId);
    if (existingIdx >= 0) {
      data.analyzerStatements[existingIdx] = statement;
    } else {
      data.analyzerStatements.unshift(statement);
    }
    // Keep most recent 15 statements per user
    if (data.analyzerStatements.length > 15) {
      data.analyzerStatements = data.analyzerStatements.slice(0, 15);
    }
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);

    if (supabase) {
      ensureProfileInSupabase(userId)
        .then(() => supabase.from('analyzer_statements').upsert({
          id: statement.statementId,
          user_id: userId,
          file_name: statement.fileName,
          file_type: statement.fileType,
          row_count: statement.summary?.totalRows || 0,
          imported_count: statement.importedCount || 0,
          total_credits: statement.summary?.totalCredits || 0,
          total_debits: statement.summary?.totalDebits || 0,
          extracted_summary: statement.summary || {},
          created_at: statement.uploadedAt || new Date().toISOString()
        }))
        .catch(() => {});
    }

    return statement;
  },

  deleteAnalyzerStatement(userId, statementId) {
    const data = this.getUserFinancials(userId);
    if (!Array.isArray(data.analyzerStatements)) return { deleted: false, removedIncomeIds: [], removedExpenseIds: [] };
    const targetStmt = data.analyzerStatements.find(s => s && s.statementId === statementId);
    if (!targetStmt) {
      return { deleted: false, removedIncomeIds: [], removedExpenseIds: [] };
    }
    data.analyzerStatements = data.analyzerStatements.filter(s => s && s.statementId !== statementId);

    const importNote = targetStmt.fileName ? `Imported from ${targetStmt.fileName}` : null;
    const isFromStatement = (rec) => Boolean(rec && (rec.statementId === statementId || (importNote && rec.notes === importNote)));

    const removedIncomeIds = (data.incomes || []).filter(isFromStatement).map(i => i.id);
    const removedExpenseIds = (data.expenses || []).filter(isFromStatement).map(e => e.id);
    const removedRelatedSet = new Set([...removedIncomeIds, ...removedExpenseIds]);

    if (removedIncomeIds.length > 0) {
      data.incomes = (data.incomes || []).filter(i => !isFromStatement(i));
    }
    if (removedExpenseIds.length > 0) {
      data.expenses = (data.expenses || []).filter(e => !isFromStatement(e));
    }
    if (removedRelatedSet.size > 0 && Array.isArray(data.transactions)) {
      data.transactions = data.transactions.filter(t => t && !removedRelatedSet.has(t.relatedRecordId) && t.statementId !== statementId);
    }
    if (removedRelatedSet.size > 0) {
      data.notifications = syncDynamicNotifications(data, getTodayInTimezone(), this.getUserPreferredLanguage(userId));
    }

    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);

    if (supabase) {
      supabase.from('analyzer_statements').delete().eq('id', statementId).eq('user_id', userId).then(() => {}).catch(() => {});
    }
    return { deleted: true, removedIncomeIds, removedExpenseIds };
  },

  async deleteAnalyzerStatementAsync(userId, statementId) {
    const result = this.deleteAnalyzerStatement(userId, statementId);
    if (!result.deleted) return result;
    if (supabase) {
      const cleanupOps = [
        supabase.from('analyzer_statements').delete().eq('id', statementId).eq('user_id', userId)
      ];
      for (const incId of result.removedIncomeIds) {
        cleanupOps.push(deleteIncomeFromSupabase(userId, incId));
        cleanupOps.push(supabase.from('transactions').delete().eq('user_id', userId).eq('related_record_id', incId));
      }
      for (const expId of result.removedExpenseIds) {
        cleanupOps.push(deleteExpenseFromSupabase(userId, expId));
        cleanupOps.push(supabase.from('transactions').delete().eq('user_id', userId).eq('related_record_id', expId));
      }
      await Promise.allSettled(cleanupOps);
    }
    return result;
  },

  importAnalyzerStatementRows(userId, statementId, selectedRows = null) {
    const statement = this.getAnalyzerStatementById(userId, statementId);
    if (!statement) return null;

    const data = this.getUserFinancials(userId);
    const existingIncomeFps = new Set(
      (data.incomes || []).map(i => `${i.actualDate || i.expectedDate || ''}|${String(i.title || '').toLowerCase().trim()}|${Math.round(Number(i.amount || 0) * 100) / 100}`)
    );
    const existingExpenseFps = new Set(
      (data.expenses || []).map(e => `${e.paidDate || e.dueDate || ''}|${String(e.title || '').toLowerCase().trim()}|${Math.round(Number(e.amount || 0) * 100) / 100}`)
    );

    const rowsById = new Map((statement.rows || []).map(r => [r.id, r]));
    const rowsToProcess = Array.isArray(selectedRows) && selectedRows.length > 0
      ? selectedRows.map(item => (typeof item === 'string' ? rowsById.get(item) : item)).filter(Boolean)
      : (statement.rows || []).filter(r => r.selectedForImport && r.validationStatus === 'valid');

    let importedCount = 0;
    let skippedDuplicates = 0;
    const importedIds = new Set();

    for (const row of rowsToProcess) {
      if (!row || !row.amount || Number(row.amount) <= 0 || row.validationStatus === 'invalid') continue;
      const dateStr = normalizeISODate(row.date) || getTodayInTimezone();
      const amount = Math.round(Number(row.amount) * 100) / 100;
      const cleanTitle = String(row.title || 'Imported Transaction').trim();
      const fp = `${dateStr}|${cleanTitle.toLowerCase()}|${amount}`;

      if (row.type === 'income') {
        if (existingIncomeFps.has(fp)) {
          skippedDuplicates += 1;
          continue;
        }
        existingIncomeFps.add(fp);
        this.addIncome(userId, {
          title: cleanTitle,
          source: row.category || 'Bank Statement Import',
          amount,
          expectedDate: dateStr,
          actualDate: dateStr,
          status: 'received',
          recurring: 'one-time',
          statementId,
          notes: `Imported from ${statement.fileName}`
        });
        importedCount += 1;
        if (row.id) importedIds.add(row.id);
      } else {
        if (existingExpenseFps.has(fp)) {
          skippedDuplicates += 1;
          continue;
        }
        existingExpenseFps.add(fp);
        this.addExpense(userId, {
          title: cleanTitle,
          category: row.category || 'Uncategorized',
          amount,
          dueDate: dateStr,
          paidDate: dateStr,
          isEssential: Boolean(row.isEssential),
          priority: row.isEssential ? 'high' : 'low',
          recurring: 'one-time',
          status: 'paid',
          statementId,
          notes: `Imported from ${statement.fileName}`
        });
        importedCount += 1;
        if (row.id) importedIds.add(row.id);
      }
    }

    // Update statement row flags on disk cleanly
    const refreshedData = this.getUserFinancials(userId);
    const stmtIdx = (refreshedData.analyzerStatements || []).findIndex(s => s && s.statementId === statementId);
    if (stmtIdx >= 0) {
      const targetStmt = refreshedData.analyzerStatements[stmtIdx];
      targetStmt.importedCount = (targetStmt.importedCount || 0) + importedCount;
      targetStmt.rows = (targetStmt.rows || []).map(r =>
        importedIds.has(r.id) ? { ...r, validationStatus: 'duplicate', selectedForImport: false, warnings: [...(r.warnings || []), 'Imported into FinSight ledger'] } : r
      );
      const financials = readJSON(FINANCIALS_FILE, {});
      financials[userId] = refreshedData;
      writeJSON(FINANCIALS_FILE, financials);
      this.saveAnalyzerStatement(userId, targetStmt);
    }

    return {
      importedCount,
      skippedDuplicates,
      statement: this.getAnalyzerStatementById(userId, statementId)
    };
  },

  async importAnalyzerStatementRowsAsync(userId, statementId, selectedRows = null) {
    const result = this.importAnalyzerStatementRows(userId, statementId, selectedRows);
    if (!result) return null;
    if (supabase && result.importedCount > 0) {
      await ensureProfileInSupabase(userId);
      const data = this.getUserFinancials(userId);
      const recentSyncs = [];
      for (const inc of (data.incomes || []).slice(0, result.importedCount)) {
        recentSyncs.push(syncIncomeToSupabase(userId, inc));
      }
      for (const exp of (data.expenses || []).slice(0, result.importedCount)) {
        recentSyncs.push(syncExpenseToSupabase(userId, exp));
      }
      for (const tx of (data.transactions || []).slice(0, result.importedCount * 2)) {
        recentSyncs.push(syncTransactionToSupabase(userId, tx));
      }
      await Promise.allSettled(recentSyncs);
    }
    return result;
  },

  getAnalyzerChatHistory(userId) {
    const data = this.getUserFinancials(userId);
    return Array.isArray(data.analyzerChatHistory) ? data.analyzerChatHistory : [];
  },

  async getAnalyzerChatHistoryAsync(userId) {
    const localChat = this.getAnalyzerChatHistory(userId);
    if (localChat.length > 0 || !supabase) return localChat;
    try {
      const { data: rows, error } = await supabase
        .from('analyzer_chat_history')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .limit(40);
      if (error || !Array.isArray(rows) || rows.length === 0) return localChat;

      const hydrated = rows.map(r => ({
        id: r.id,
        role: r.role,
        message: r.message,
        mode: r.mode || 'multi',
        citations: Array.isArray(r.citations) ? r.citations : [],
        statementId: r.statement_id || null,
        createdAt: r.created_at
      }));
      const data = this.getUserFinancials(userId);
      data.analyzerChatHistory = hydrated;
      const financials = readJSON(FINANCIALS_FILE, {});
      financials[userId] = data;
      writeJSON(FINANCIALS_FILE, financials);
      return hydrated;
    } catch {
      return localChat;
    }
  },

  appendAnalyzerChatMessage(userId, { role, message, mode = 'multi', citations = [], statementId = null, language = null, reportDownload = null }) {
    const data = this.getUserFinancials(userId);
    if (!Array.isArray(data.analyzerChatHistory)) data.analyzerChatHistory = [];
    const entry = {
      id: `chat_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      role,
      message,
      mode,
      citations,
      statementId,
      ...(language ? { language } : {}),
      ...(reportDownload ? { reportDownload } : {}),
      createdAt: new Date().toISOString()
    };
    data.analyzerChatHistory.push(entry);
    if (data.analyzerChatHistory.length > 40) {
      data.analyzerChatHistory = data.analyzerChatHistory.slice(-40);
    }
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);

    if (supabase) {
      ensureProfileInSupabase(userId)
        .then(() => supabase.from('analyzer_chat_history').insert({
          id: entry.id,
          user_id: userId,
          statement_id: statementId,
          role,
          mode,
          message,
          citations,
          created_at: entry.createdAt
        }))
        .catch(() => {});
    }
    return data.analyzerChatHistory;
  },

  clearAnalyzerChatHistory(userId) {
    const data = this.getUserFinancials(userId);
    data.analyzerChatHistory = [];
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = data;
    writeJSON(FINANCIALS_FILE, financials);
    if (supabase) {
      supabase.from('analyzer_chat_history').delete().eq('user_id', userId).then(() => {}).catch(() => {});
    }
    return [];
  },

  resetUserToDemo(userId) {
    return this.clearUserData(userId);
  },

  async resetUserToDemoAsync(userId) {
    return this.clearUserDataAsync(userId);
  },

  clearUserData(userId) {
    const financials = readJSON(FINANCIALS_FILE, {});
    financials[userId] = {
      cleared: true,
      preferences: {
        startingBalance: 0,
        safetyBuffer: 0,
        defaultHorizonDays: 30,
        defaultScenario: 'expected',
        incomeFrequency: 'Irregular / Milestone-based',
        essentialExpenseAssumptions: 'Strict essential only',
        lowBalanceAlertThreshold: 0,
        billReminderLeadDays: 3,
        notificationsEnabled: true
      },
      incomes: [],
      expenses: [],
      leanSavings: {
        weeks: 4,
        expectedLowIncomePerWeek: 0,
        essentialWeeklyExpenses: 0,
        currentDesignatedReserve: 0,
        weeklyContribution: 0
      },
      notifications: [],
      transactions: [],
      scenarios: []
    };
    writeJSON(FINANCIALS_FILE, financials);
    return financials[userId];
  },

  async clearUserDataAsync(userId) {
    const cleared = this.clearUserData(userId);
    if (supabase) {
      try {
        await Promise.all([
          supabase.from('income_entries').delete().eq('user_id', userId),
          supabase.from('expenses').delete().eq('user_id', userId),
          supabase.from('transactions').delete().eq('user_id', userId),
          supabase.from('simulation_scenarios').delete().eq('user_id', userId),
          supabase.from('notifications').delete().eq('user_id', userId),
          supabase.from('user_preferences').delete().eq('user_id', userId),
          supabase.from('savings_goals').delete().eq('user_id', userId)
        ]);
      } catch (err) {
        console.error('Supabase clearUserDataAsync error:', err.message);
      }
    }
    return cleared;
  },

  // ==========================================
  // ADMIN PANEL BACKEND SUITE
  // ==========================================

  isAuthorizedAdminEmail(email) {
    if (!email) return false;
    const normalized = email.toLowerCase().trim();

    // Built-in authorized administrators (always permitted)
    const builtInAdmins = ['hiteshav2006@gmail.com', 'dishankbs04@gmail.com'];
    if (builtInAdmins.includes(normalized)) {
      return true;
    }

    const primaryAdmin = process.env.ADMIN_EMAIL ? process.env.ADMIN_EMAIL.trim().toLowerCase() : null;
    if (primaryAdmin && normalized === primaryAdmin) {
      return true;
    }
    if (process.env.ADMIN_EMAILS) {
      const list = process.env.ADMIN_EMAILS.split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
      if (list.includes(normalized)) {
        return true;
      }
    }

    // Check stored settings whitelist
    try {
      const settings = readJSON(SETTINGS_FILE, null);
      if (settings?.authorizedAdminEmails && Array.isArray(settings.authorizedAdminEmails)) {
        const settingsList = settings.authorizedAdminEmails.map(e => e.trim().toLowerCase()).filter(Boolean);
        if (settingsList.includes(normalized)) {
          return true;
        }
      }
    } catch (e) {
      // Fallback
    }

    return false;
  },

  isSyntheticOrDemoAccount(u) {
    if (!u || !u.email) return true;
    const email = String(u.email).toLowerCase().trim();
    if (
      email.endsWith('@example.com') ||
      email.endsWith('@regularcustomer.com') ||
      email.endsWith('@test.com') ||
      /^recovery_test_/i.test(email) ||
      email === 'tester@finsight.com'
    ) {
      return u.id === 'usr_alex_01' ? process.env.ENABLE_STARTER_DEMO_DATA !== 'true' : true;
    }
    return false;
  },

  isUserPanelMember(u) {
    if (!u || this.isSyntheticOrDemoAccount(u)) return false;
    const isAdminAccount = Boolean(
      u.isAdmin ||
      u.role === 'Super Administrator' ||
      this.isAuthorizedAdminEmail(u.email)
    );
    return !isAdminAccount;
  },

  _formatAdminUserRecord(u, idx = 0) {
    const joinDate = u.createdAt
      ? new Date(u.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      : '—';
    return {
      id: u.id || `#${1001 + idx}`,
      rawId: u.id,
      name: u.name || 'User',
      email: u.email,
      status: u.status === 'blocked' ? 'Blocked' : 'Active',
      joinedOn: joinDate,
      createdAt: u.createdAt || null,
      lastLoginAt: u.lastLoginAt || null,
      role: u.role || 'Treasury Planner',
      avatarInitials: u.avatarInitials || (u.name ? u.name.slice(0, 2).toUpperCase() : 'U'),
      picture: u.picture || null,
      authProvider: u.authProvider || 'local'
    };
  },

  _buildAdminStatsFromData({ adminUsers, realTransactions, realIssues, realSecurityLogs, bankAdminSummary = null, bankConnectionsSummary = null }) {
    const activeUsersCount = adminUsers.filter(u => u.status !== 'Blocked').length;
    const blockedUsersCount = adminUsers.filter(u => u.status === 'Blocked').length;
    const openIssuesCount = realIssues.filter(i => i.status !== 'resolved').length;
    const totalVolume = realTransactions.reduce((acc, tx) => acc + (Number(tx.amount) || 0), 0);

    const bankAccounts = Array.isArray(bankAdminSummary?.accounts) ? bankAdminSummary.accounts : [];
    const totalBankAccounts = bankAdminSummary?.totalBankAccounts ?? bankAccounts.length;
    const connectedBankLinks = bankConnectionsSummary?.connectedBankLinks ?? 0;
    const totalBankSyncedTransactions = bankConnectionsSummary?.totalBankSyncedTransactions ?? 0;
    const totalBankReportedBalance = bankConnectionsSummary?.totalBankReportedBalance ?? 0;
    const bankSchema = bankAdminSummary?.bankSchema || { ready: false, missingTables: [] };

    // Build chronological growth curve purely from real users
    const byDay = {};
    const sortedUsers = [...adminUsers].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    let runningCount = 0;
    for (const u of sortedUsers) {
      runningCount += 1;
      const label = u.createdAt
        ? new Date(u.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
        : 'Current';
      byDay[label] = runningCount;
    }
    const growthPoints = Object.entries(byDay).map(([date, count]) => ({ date, count }));

    // Build income vs expense chart series strictly from real transactions
    const txByDate = {};
    for (const tx of realTransactions) {
      const dKey = tx.date ? String(tx.date).slice(0, 10) : 'Today';
      if (!txByDate[dKey]) txByDate[dKey] = { date: dKey, income: 0, expenses: 0 };
      if (tx.type === 'income') txByDate[dKey].income += Number(tx.amount) || 0;
      else txByDate[dKey].expenses += Number(tx.amount) || 0;
    }
    const txSeries = Object.values(txByDate).sort((a, b) => a.date.localeCompare(b.date)).slice(-7);

    // Build real activity feed from recent logs, user joins, issues, and transactions
    const realActivity = [];
    for (const u of sortedUsers.slice(-3).reverse()) {
      realActivity.push({
        id: `act_u_${u.rawId || u.id}`,
        type: u.status === 'Blocked' ? 'user_blocked' : 'user_register',
        title: u.status === 'Blocked' ? 'User blocked' : 'Registered user',
        meta: u.email,
        time: u.joinedOn || 'Active',
        color: u.status === 'Blocked' ? '#F59E0B' : '#10B981'
      });
    }
    for (const iss of realIssues.slice(0, 2)) {
      realActivity.push({
        id: `act_i_${iss.id}`,
        type: 'issue_reported',
        title: 'Issue reported',
        meta: iss.title,
        time: iss.createdAt ? new Date(iss.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : 'Recent',
        color: '#EF4444'
      });
    }
    for (const tx of realTransactions.slice(0, 3)) {
      realActivity.push({
        id: `act_t_${tx.id}`,
        type: 'transaction',
        title: tx.type === 'income' ? 'Income recorded' : 'Expense recorded',
        meta: `${tx.title} (${tx.email})`,
        time: tx.date || 'Recent',
        color: '#818CF8'
      });
    }

    for (const acc of bankAccounts.slice(0, 2)) {
      realActivity.push({
        id: `act_b_${acc.id}`,
        type: 'bank_account',
        title: 'Demo bank account added',
        meta: `${acc.accountHolderName} (${acc.accountNumberMasked})`,
        time: acc.createdAt ? new Date(acc.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : 'Recent',
        color: '#38BDF8'
      });
    }

    return {
      totalUsers: adminUsers.length,
      actualUsersCount: adminUsers.length,
      activeUsers: activeUsersCount,
      blockedUsers: blockedUsersCount,
      reportedIssues: realIssues.length,
      openIssues: openIssuesCount,
      totalTransactions: realTransactions.length,
      actualTransactionCount: realTransactions.length,
      totalVolumeINR: totalVolume,
      totalBankAccounts,
      connectedBankLinks,
      totalBankSyncedTransactions,
      totalBankReportedBalance,
      bankAccounts,
      bankSchema,
      userGrowthTrends: {
        percentageChange: 0,
        isPositive: true
      },
      activeUserTrends: {
        percentageChange: 0,
        isPositive: true
      },
      reportedIssuesTrends: {
        percentageChange: 0,
        isPositive: openIssuesCount === 0
      },
      transactionsTrends: {
        percentageChange: 0,
        isPositive: true
      },
      userGrowth: {
        '7days': growthPoints.slice(-7),
        '30days': growthPoints.slice(-30),
        '1year': growthPoints
      },
      incomeVsExpense: {
        thisMonth: txSeries,
        lastMonth: []
      },
      recentActivity: realActivity.slice(0, 6),
      systemStatus: {
        frontend: 'Online',
        backendApi: 'Online',
        database: supabase ? 'Online (Supabase + Local)' : 'Online',
        authentication: 'Online'
      }
    };
  },

  getAdminStats() {
    const adminUsers = this.getAllUsers();
    const realTransactions = this.getAllTransactions();
    const realIssues = this.getIssues();
    const realSecurityLogs = this.getSecurityLogs();
    return this._buildAdminStatsFromData({
      adminUsers,
      realTransactions,
      realIssues,
      realSecurityLogs
    });
  },

  async getAdminStatsAsync() {
    const { bankSyncService } = await import('./services/bankSyncService.js');
    const [adminUsers, realTransactions, bankAdminSummary, bankConnectionsSummary] = await Promise.all([
      this.getAllUsersAsync(),
      this.getAllTransactionsAsync(),
      mockBankService.getAdminBankSummaryAsync().catch(() => ({ totalBankAccounts: 0, accounts: [], bankSchema: { ready: false, missingTables: [] } })),
      bankSyncService.getAdminBankConnectionsSummaryAsync().catch(() => ({ connectedBankLinks: 0, totalBankSyncedTransactions: 0, totalBankReportedBalance: 0 }))
    ]);
    const realIssues = this.getIssues();
    const realSecurityLogs = this.getSecurityLogs();
    return this._buildAdminStatsFromData({
      adminUsers,
      realTransactions,
      realIssues,
      realSecurityLogs,
      bankAdminSummary,
      bankConnectionsSummary
    });
  },

  getAllUsers() {
    users = readJSON(USERS_FILE, users);
    return users
      .filter(u => this.isUserPanelMember(u))
      .map((u, idx) => this._formatAdminUserRecord(u, idx));
  },

  async getAllUsersAsync() {
    users = readJSON(USERS_FILE, users);
    const { bankSyncService } = await import('./services/bankSyncService.js');
    const bankConnectionsSummary = await bankSyncService.getAdminBankConnectionsSummaryAsync().catch(() => ({ activeConnectionByUserId: {} }));
    const bankByUserId = bankConnectionsSummary?.activeConnectionByUserId || {};

    const localMetaByKey = new Map();
    for (const u of users) {
      const emailKey = (u.email || '').toLowerCase().trim();
      if (u.id) localMetaByKey.set(u.id, u);
      if (emailKey) localMetaByKey.set(emailKey, u);
    }

    if (supabase) {
      try {
        const { data: profiles, error } = await supabase
          .from('profiles')
          .select('id, name, email, role, avatar_initials, picture, auth_provider, onboarding_completed, created_at, updated_at')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(profiles)) {
          const supaUsers = [];
          const seenKeys = new Set();
          for (const p of profiles) {
            const emailKey = (p.email || '').toLowerCase().trim();
            const localMeta = localMetaByKey.get(p.id) || (emailKey ? localMetaByKey.get(emailKey) : null);
            const candidate = {
              id: p.id,
              name: p.name,
              email: p.email,
              role: p.role || localMeta?.role || 'Treasury Planner',
              avatarInitials: p.avatar_initials || localMeta?.avatarInitials,
              picture: p.picture || localMeta?.picture || null,
              authProvider: p.auth_provider || localMeta?.authProvider || 'local',
              status: localMeta?.status || 'active',
              lastLoginAt: localMeta?.lastLoginAt || p.updated_at || p.created_at,
              createdAt: p.created_at,
              updatedAt: p.updated_at
            };
            if (!this.isUserPanelMember(candidate)) continue;
            const dedupeKey = emailKey || candidate.id;
            if (seenKeys.has(dedupeKey)) continue;
            seenKeys.add(dedupeKey);
            supaUsers.push(candidate);
          }
          return supaUsers.map((u, idx) => ({
            ...this._formatAdminUserRecord(u, idx),
            bankConnectionSummary: bankByUserId[u.id] || null
          }));
        }
      } catch (err) {
        console.warn('[db] Supabase admin profiles read fallback to local store:', err.message);
      }
    }

    return users
      .filter(u => this.isUserPanelMember(u))
      .map((u, idx) => ({
        ...this._formatAdminUserRecord(u, idx),
        bankConnectionSummary: bankByUserId[u.id] || null
      }));
  },

  updateUserStatus(userIdOrEmail, newStatus, reason = '') {
    users = readJSON(USERS_FILE, users);
    let target = users.find(u => u.id === userIdOrEmail || u.email.toLowerCase() === userIdOrEmail.toLowerCase());
    const normalizedStatus = String(newStatus || 'active').toLowerCase();

    if (target) {
      target.status = normalizedStatus;
      target.statusReason = reason;
      target.updatedAt = new Date().toISOString();
      writeJSON(USERS_FILE, users);
      if (['suspended', 'blocked', 'disabled'].includes(normalizedStatus)) {
        this.deleteUserSessions(target.id);
      }
    }

    // Also record security log
    this.addSecurityLog({
      event: newStatus === 'Blocked' || newStatus === 'blocked' ? 'User Blocked' : 'User Unblocked',
      details: `User status changed to ${newStatus} for ${userIdOrEmail}. Reason: ${reason || 'Admin console action'}`,
      actor: 'Super Administrator',
      ip: '127.0.0.1',
      status: 'warning',
      severity: newStatus === 'Blocked' || newStatus === 'blocked' ? 'high' : 'info'
    });

    return true;
  },

  deleteUser(userIdOrEmail) {
    users = readJSON(USERS_FILE, users);
    const beforeLen = users.length;
    const matchTarget = String(userIdOrEmail || '').toLowerCase();
    const removed = users.filter(u => u.id === userIdOrEmail || (u.email && u.email.toLowerCase() === matchTarget));
    users = users.filter(u => u.id !== userIdOrEmail && (!u.email || u.email.toLowerCase() !== matchTarget));
    writeJSON(USERS_FILE, users);

    if (removed.length > 0) {
      const financials = readJSON(FINANCIALS_FILE, {});
      let changedFin = false;
      for (const u of removed) {
        this.deleteUserSessions(u.id);
        ensuredSupabaseProfiles.delete(u.id);
        if (financials[u.id]) {
          delete financials[u.id];
          changedFin = true;
        }
        if (supabase) {
          supabase.from('profiles').delete().eq('id', u.id).then(() => {}).catch(() => {});
        }
      }
      if (changedFin) writeJSON(FINANCIALS_FILE, financials);
    } else if (supabase && userIdOrEmail) {
      ensuredSupabaseProfiles.delete(userIdOrEmail);
      const column = String(userIdOrEmail).includes('@') ? 'email' : 'id';
      supabase.from('profiles').delete().eq(column, userIdOrEmail).then(() => {}).catch(() => {});
    }

    this.addSecurityLog({
      event: 'User Account Deleted',
      details: `User ${userIdOrEmail} and associated credentials purged from system by administrator.`,
      actor: 'Super Administrator',
      ip: '127.0.0.1',
      status: 'warning',
      severity: 'high'
    });

    return users.length < beforeLen;
  },

  async deleteUserAsync(userIdOrEmail) {
    users = readJSON(USERS_FILE, users);
    const matchTarget = String(userIdOrEmail || '').toLowerCase();
    const matched = users.filter(u => u.id === userIdOrEmail || (u.email && u.email.toLowerCase() === matchTarget));
    const result = this.deleteUser(userIdOrEmail);
    if (supabase) {
      if (matched.length > 0) {
        await Promise.allSettled(
          matched.map(u => supabase.from('profiles').delete().eq('id', u.id))
        );
      } else if (userIdOrEmail) {
        const column = String(userIdOrEmail).includes('@') ? 'email' : 'id';
        await supabase.from('profiles').delete().eq(column, userIdOrEmail);
      }
    }
    return result;
  },

  isStarterBenchmarkTxId(id) {
    return /^inc_10[1-5]$/.test(String(id || '')) || /^exp_20[1-8]$/.test(String(id || ''));
  },

  getAllTransactions() {
    const financials = readJSON(FINANCIALS_FILE, {});
    const usersList = readJSON(USERS_FILE, users);
    const userMap = new Map(usersList.map(u => [u.id, u]));
    const includeStarterDemo = process.env.ENABLE_STARTER_DEMO_DATA === 'true';

    const allTx = [];

    // Collect transactions strictly from real non-synthetic registered user accounts
    Object.entries(financials).forEach(([userId, uData]) => {
      const u = userMap.get(userId);
      if (!u || !this.isUserPanelMember(u)) return;
      if (Array.isArray(uData?.incomes)) {
        uData.incomes.forEach(inc => {
          if (inc.isDemo || (!includeStarterDemo && this.isStarterBenchmarkTxId(inc.id))) return;
          allTx.push({
            id: inc.id,
            type: 'income',
            title: inc.title,
            category: inc.source || 'Income',
            amount: Number(inc.amount || 0),
            date: inc.actualDate || inc.expectedDate || new Date().toISOString().slice(0, 10),
            status: inc.status === 'received' ? 'Completed' : 'Pending',
            userName: u.name,
            email: u.email
          });
        });
      }
      if (Array.isArray(uData?.expenses)) {
        uData.expenses.forEach(exp => {
          if (exp.isDemo || (!includeStarterDemo && this.isStarterBenchmarkTxId(exp.id))) return;
          allTx.push({
            id: exp.id,
            type: 'expense',
            title: exp.title,
            category: exp.category,
            amount: Number(exp.amount || 0),
            date: exp.paidDate || exp.dueDate || new Date().toISOString().slice(0, 10),
            status: exp.status === 'paid' ? 'Completed' : 'Pending',
            userName: u.name,
            email: u.email
          });
        });
      }
    });

    return allTx.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  },

  async getAllTransactionsAsync() {
    const adminUsers = await this.getAllUsersAsync();
    const userById = new Map(adminUsers.map(u => [u.rawId || u.id, u]));

    if (supabase) {
      if (userById.size === 0) {
        return [];
      }
      try {
        const userIds = Array.from(userById.keys());
        const [incRes, expRes, txRes] = await Promise.all([
          supabase.from('income_entries').select('*').in('user_id', userIds),
          supabase.from('expenses').select('*').in('user_id', userIds),
          supabase.from('transactions').select('*').in('user_id', userIds)
        ]);

        if (!incRes?.error && !expRes?.error) {
          const txByKey = new Map();
          const includeStarterDemo = process.env.ENABLE_STARTER_DEMO_DATA === 'true';

          if (Array.isArray(incRes?.data)) {
            for (const row of incRes.data) {
              if (row.is_demo || (!includeStarterDemo && this.isStarterBenchmarkTxId(row.id))) continue;
              const u = userById.get(row.user_id);
              if (!u) continue;
              const tx = {
                id: row.id,
                type: 'income',
                title: row.title,
                category: row.source || 'Income',
                amount: Number(row.amount || 0),
                date: normalizeISODate(row.actual_date || row.expected_date) || new Date().toISOString().slice(0, 10),
                status: row.status === 'received' ? 'Completed' : 'Pending',
                userName: u.name,
                email: u.email
              };
              txByKey.set(`income_${tx.id}_${tx.email}`, tx);
            }
          }

          if (Array.isArray(expRes?.data)) {
            for (const row of expRes.data) {
              if (row.is_demo || (!includeStarterDemo && this.isStarterBenchmarkTxId(row.id))) continue;
              const u = userById.get(row.user_id);
              if (!u) continue;
              const tx = {
                id: row.id,
                type: 'expense',
                title: row.title,
                category: row.category || 'Expense',
                amount: Number(row.amount || 0),
                date: normalizeISODate(row.paid_date || row.due_date) || new Date().toISOString().slice(0, 10),
                status: row.status === 'paid' ? 'Completed' : 'Pending',
                userName: u.name,
                email: u.email
              };
              txByKey.set(`expense_${tx.id}_${tx.email}`, tx);
            }
          }

          if (Array.isArray(txRes?.data)) {
            for (const row of txRes.data) {
              if (row.is_demo || (!includeStarterDemo && this.isStarterBenchmarkTxId(row.related_record_id))) continue;
              if (row.type !== 'savings_deposit' && row.type !== 'savings_withdrawal') continue;
              const u = userById.get(row.user_id);
              if (!u) continue;
              const tx = {
                id: row.id,
                type: 'expense',
                title: row.title,
                category: row.category || 'Savings',
                amount: Number(row.amount || 0),
                date: normalizeISODate(row.transaction_date) || new Date().toISOString().slice(0, 10),
                status: 'Completed',
                userName: u.name,
                email: u.email
              };
              txByKey.set(`tx_${tx.id}_${tx.email}`, tx);
            }
          }

          return Array.from(txByKey.values()).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        }
      } catch (err) {
        console.warn('[db] Supabase admin transactions read fallback to local store:', err.message);
      }
    }

    return this.getAllTransactions();
  },

  getIssues() {
    const rawIssues = readJSON(ISSUES_FILE, []);
    const benchmarkIssueReporters = new Set(['rohan@gmail.com', 'aarav@gmail.com', 'karan@gmail.com', 'priya@gmail.com', 'neha@gmail.com', 'alex@example.com']);
    return rawIssues.filter(i => !benchmarkIssueReporters.has(String(i?.reportedBy || '').toLowerCase().trim()));
  },

  addIssue(issueData) {
    const issues = readJSON(ISSUES_FILE, []);
    const newIssue = {
      ...issueData,
      id: `iss_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      status: issueData.status || 'open',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    issues.unshift(newIssue);
    writeJSON(ISSUES_FILE, issues);

    this.addAdminNotification({
      type: 'issue',
      title: `New Issue: ${newIssue.title || 'User Report'}`,
      description: newIssue.description || `Submitted by ${newIssue.reportedBy || 'user'}`,
      severity: newIssue.severity || 'warning',
      isRead: false
    });
    return newIssue;
  },

  updateIssue(issueId, updates) {
    const issues = readJSON(ISSUES_FILE, []);
    const idx = issues.findIndex(i => i.id === issueId);
    if (idx === -1) return null;
    issues[idx] = {
      ...issues[idx],
      ...updates,
      updatedAt: new Date().toISOString()
    };
    writeJSON(ISSUES_FILE, issues);
    return issues[idx];
  },

  getSecurityLogs() {
    return readJSON(SECURITY_LOGS_FILE, []);
  },

  addSecurityLog(logData) {
    const logs = readJSON(SECURITY_LOGS_FILE, []);
    const newLog = {
      ...logData,
      id: `sec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      timestamp: logData.timestamp || new Date().toISOString()
    };
    logs.unshift(newLog);
    // Keep max 200 logs
    if (logs.length > 200) logs.length = 200;
    writeJSON(SECURITY_LOGS_FILE, logs);
    return newLog;
  },

  getSettings() {
    const defaultEmails = [
      'hiteshav2006@gmail.com',
      'dishankbs04@gmail.com',
      process.env.ADMIN_EMAIL ? process.env.ADMIN_EMAIL.trim().toLowerCase() : null,
      ...(process.env.ADMIN_EMAILS ? process.env.ADMIN_EMAILS.split(',').map(e => e.trim().toLowerCase()) : [])
    ].filter(Boolean);
    const uniqueDefaultEmails = [...new Set(defaultEmails)];

    const settings = readJSON(SETTINGS_FILE, {
      platformName: 'FinSight Treasury Platform',
      maintenanceMode: false,
      allowRegistrations: true,
      authorizedAdminEmails: uniqueDefaultEmails,
      defaultCurrency: 'INR (₹)',
      sessionTimeoutHours: 72,
      systemAlert: 'All backend clusters and authentication services operating nominally.'
    });
    if (!settings.authorizedAdminEmails || settings.authorizedAdminEmails.length === 0) {
      settings.authorizedAdminEmails = uniqueDefaultEmails;
    } else {
      for (const admin of ['hiteshav2006@gmail.com', 'dishankbs04@gmail.com']) {
        if (!settings.authorizedAdminEmails.map(e => e.toLowerCase()).includes(admin)) {
          settings.authorizedAdminEmails.push(admin);
        }
      }
    }
    return settings;
  },

  updateSettings(updates) {
    const current = this.getSettings();
    const updated = {
      ...current,
      ...updates,
      updatedAt: new Date().toISOString()
    };
    writeJSON(SETTINGS_FILE, updated);

    this.addSecurityLog({
      event: 'System Settings Updated',
      details: 'Administrator updated platform configuration and security policies',
      actor: 'Super Administrator',
      ip: '127.0.0.1',
      status: 'info',
      severity: 'medium'
    });

    return updated;
  },

  getAdminNotifications() {
    const items = readJSON(ADMIN_NOTIFICATIONS_FILE, []);
    return Array.isArray(items) ? items : [];
  },

  addAdminNotification({ type = 'info', title, description = '', severity = 'info', isRead = false, meta = null }) {
    const items = this.getAdminNotifications();
    const record = {
      id: `adm_notif_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      type,
      title: title || 'Platform Notice',
      description,
      severity,
      isRead: Boolean(isRead),
      meta,
      createdAt: new Date().toISOString()
    };
    items.unshift(record);
    if (items.length > 100) items.length = 100;
    writeJSON(ADMIN_NOTIFICATIONS_FILE, items);
    return record;
  },

  markAdminNotificationRead(notifId) {
    const items = this.getAdminNotifications();
    const updated = items.map(n => n.id === notifId ? { ...n, isRead: true } : n);
    writeJSON(ADMIN_NOTIFICATIONS_FILE, updated);
    return updated;
  },

  markAllAdminNotificationsRead() {
    const items = this.getAdminNotifications();
    const updated = items.map(n => ({ ...n, isRead: true }));
    writeJSON(ADMIN_NOTIFICATIONS_FILE, updated);
    return updated;
  },

  clearAdminNotifications() {
    writeJSON(ADMIN_NOTIFICATIONS_FILE, []);
    return [];
  },

  broadcastNotification(notificationData) {
    const financials = readJSON(FINANCIALS_FILE, {});
    const realUsers = this.getAllUsers();
    const realUserIds = new Set(realUsers.map(u => u.rawId || u.id));
    const notif = {
      id: `notif_broadcast_${Date.now()}`,
      title: notificationData.title || 'System Announcement',
      description: notificationData.description || notificationData.message || '',
      date: new Date().toISOString().slice(0, 10),
      severity: notificationData.severity || 'info',
      isRead: false,
      isBroadcast: true
    };

    let deliveredCount = 0;
    Object.keys(financials).forEach(userId => {
      if (realUserIds.size > 0 && !realUserIds.has(userId)) return;
      if (!financials[userId].notifications) financials[userId].notifications = [];
      financials[userId].notifications.unshift(notif);
      deliveredCount++;
    });

    writeJSON(FINANCIALS_FILE, financials);

    // Log sent broadcast in admin notification history (already read by admin sender)
    this.addAdminNotification({
      type: 'broadcast',
      title: `Broadcast: ${notif.title}`,
      description: `${notif.description} (Delivered to ${deliveredCount} user(s))`,
      severity: notif.severity,
      isRead: true,
      meta: { deliveredCount }
    });

    this.addSecurityLog({
      event: 'Broadcast Announcement Dispatched',
      details: `Announcement "${notif.title}" delivered to ${deliveredCount} active users`,
      actor: 'Super Administrator',
      ip: '127.0.0.1',
      status: 'success',
      severity: 'info'
    });

    return { success: true, deliveredCount, notification: notif };
  }
};

export default db;
