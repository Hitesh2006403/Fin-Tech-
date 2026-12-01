import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { app } from './backend/server.js';
import { db } from './backend/db.js';
import { parseVoiceExpenseInput } from './backend/services/voiceExpenseService.js';
import { isWithinQuietHours, normalizeLanguage } from './backend/services/i18nService.js';

const PORT = 3098;
const BASE_URL = `http://localhost:${PORT}`;

function flattenKeys(obj, prefix = '') {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenKeys(v, key));
    } else {
      out[key] = v;
    }
  }
  return out;
}

const hasKannadaScript = (str) => /[\u0C80-\u0CFF]/.test(String(str || ''));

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

const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

test('Multilingual EN-IN & KN-IN Integration — Full E2E Verification', async (t) => {
  let server;
  const createdUserIds = [];

  t.before(async () => {
    await new Promise(resolve => {
      server = app.listen(PORT, () => resolve());
    });
  });

  t.after(async () => {
    for (const uid of createdUserIds) {
      await db.deleteUserAsync(uid).catch(() => {});
    }
    if (server) {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
  });

  await t.test('1. Translation JSON parity, non-empty strings & Kannada Unicode coverage', async () => {
    const enPath = path.resolve(process.cwd(), 'src/i18n/en.json');
    const knPath = path.resolve(process.cwd(), 'src/i18n/kn.json');
    const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
    const kn = JSON.parse(fs.readFileSync(knPath, 'utf8'));

    const flatEn = flattenKeys(en);
    const flatKn = flattenKeys(kn);
    const enKeys = Object.keys(flatEn);
    const knKeys = Object.keys(flatKn);

    assert.deepEqual(enKeys.filter(k => !(k in flatKn)), [], 'Every EN key must exist in KN');
    assert.deepEqual(knKeys.filter(k => !(k in flatEn)), [], 'Every KN key must exist in EN');

    for (const k of enKeys) {
      assert.ok(String(flatEn[k]).trim().length > 0, `EN key ${k} must be non-empty`);
      assert.ok(String(flatKn[k]).trim().length > 0, `KN key ${k} must be non-empty`);
    }

    // Verify major sections contain Kannada Unicode script (except brand/numeric tokens)
    const sections = ['nav', 'auth', 'dashboard', 'income', 'expenses', 'analyzer', 'voice', 'notifications', 'settings', 'admin', 'categories', 'statuses', 'errors', 'toasts'];
    for (const sec of sections) {
      const vals = Object.values(flattenKeys(kn[sec])).join(' ');
      assert.ok(hasKannadaScript(vals), `Section "${sec}" in kn.json must contain natural Kannada script`);
    }

    // Verify strict EN purity: en.json must not leak Kannada script anywhere except the native toggle label common.languageNameKn
    const leakedKnInEn = enKeys.filter(k => k !== 'common.languageNameKn' && hasKannadaScript(flatEn[k]));
    assert.deepEqual(leakedKnInEn, [], 'English locale en.json must stay strictly English without leaked Kannada script');
  });

  await t.test('2. Voice expense extractor handles EN, KN, mixed Kanglish & missing amount safely', async () => {
    const today = '2026-12-02';

    // English
    const resEn = parseVoiceExpenseInput({
      transcript: 'I spent 150 rupees on lunch today.',
      language: 'en',
      currentDateStr: today
    });
    assert.equal(resEn.isValid, true);
    assert.equal(resEn.amount, 150);
    assert.equal(resEn.currency, 'INR');
    assert.equal(resEn.category, 'Food');
    assert.equal(resEn.languageUsed, 'en');
    assert.equal(resEn.txDate, today);

    // Pure Kannada
    const resKn = parseVoiceExpenseInput({
      transcript: 'ನಾನು ಇಂದು ಊಟಕ್ಕೆ 150 ರೂಪಾಯಿ ಖರ್ಚು ಮಾಡಿದೆ.',
      language: 'kn',
      currentDateStr: today
    });
    assert.equal(resKn.isValid, true);
    assert.equal(resKn.amount, 150);
    assert.equal(resKn.currency, 'INR');
    assert.equal(resKn.category, 'Food');
    assert.equal(resKn.languageUsed, 'kn');
    assert.equal(resKn.txDate, today);

    // Mixed Kannada-English
    const resMixed = parseVoiceExpenseInput({
      transcript: 'ನಾನು shopping ಗೆ 500 rupees ಖರ್ಚು ಮಾಡಿದೆ.',
      language: 'kn',
      currentDateStr: today
    });
    assert.equal(resMixed.isValid, true);
    assert.equal(resMixed.amount, 500);
    assert.equal(resMixed.currency, 'INR');
    assert.equal(resMixed.category, 'Shopping');
    assert.equal(resMixed.languageUsed, 'mixed');

    // Kannada numerals & transport
    const resKnDigits = parseVoiceExpenseInput({
      transcript: 'ಇಂದು ಆಟೋಗೆ ೨೫೦ ರೂಪಾಯಿ ಖರ್ಚು ಮಾಡಿದೆ',
      language: 'kn',
      currentDateStr: today
    });
    assert.equal(resKnDigits.isValid, true);
    assert.equal(resKnDigits.amount, 250);
    assert.equal(resKnDigits.category, 'Transport');

    // Kannada word number + yesterday date
    const resKnWords = parseVoiceExpenseInput({
      transcript: 'ನಿನ್ನೆ ದಿನಸಿಗೆ ಐನೂರು ರೂಪಾಯಿ ಖರ್ಚು',
      language: 'kn',
      currentDateStr: today
    });
    assert.equal(resKnWords.isValid, true);
    assert.equal(resKnWords.amount, 500);
    assert.equal(resKnWords.category, 'Groceries');
    assert.equal(resKnWords.txDate, '2026-12-01');

    // Missing amount must NEVER fabricate numbers
    const resMissing = parseVoiceExpenseInput({
      transcript: 'ಇಂದು ಊಟಕ್ಕೆ ಖರ್ಚು ಮಾಡಿದೆ',
      language: 'kn',
      currentDateStr: today
    });
    assert.equal(resMissing.isValid, false);
    assert.equal(resMissing.needsClarification, true);
    assert.ok(resMissing.missingFields.includes('amount'));
    assert.equal(resMissing.amount, null);
    assert.ok(hasKannadaScript(resMissing.clarificationMessage));

    // Normalize helper & quiet hours helper
    assert.equal(normalizeLanguage('kn-IN'), 'kn');
    assert.equal(normalizeLanguage('Kannada'), 'kn');
    assert.equal(normalizeLanguage('en-IN'), 'en');
    const overnight = isWithinQuietHours({ quietHoursStart: '22:00', quietHoursEnd: '07:00' }, new Date('2026-12-02T23:30:00'));
    assert.equal(overnight, true);
    const daytime = isWithinQuietHours({ quietHoursStart: '22:00', quietHoursEnd: '07:00' }, new Date('2026-12-02T14:00:00'));
    assert.equal(daytime, false);
  });

  let tokenA = '';
  let userAId = '';
  let emailA = '';
  let tokenB = '';
  let userBId = '';

  await t.test('3. Unauthenticated language & voice endpoints return 401; authenticated user persists language across login', async () => {
    const unauthLang = await jsonReq('PUT', '/api/user/language', { body: { language: 'kn' } });
    assert.equal(unauthLang.status, 401);

    const unauthVoice = await jsonReq('POST', '/api/expenses/voice-parse', { body: { transcript: 'spent 100 on lunch' } });
    assert.equal(unauthVoice.status, 401);

    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    emailA = `ml_user_a_${suffix}@finsight.test`;
    const regA = await jsonReq('POST', '/api/auth/register', {
      body: { name: 'Kannada User A', email: emailA, password: 'Password@123' }
    });
    assert.equal(regA.status, 200);
    tokenA = regA.data.token;
    userAId = regA.data.user.id;
    createdUserIds.push(userAId);

    const regB = await jsonReq('POST', '/api/auth/register', {
      body: { name: 'English User B', email: `ml_user_b_${suffix}@finsight.test`, password: 'Password@123' }
    });
    assert.equal(regB.status, 200);
    tokenB = regB.data.token;
    userBId = regB.data.user.id;
    createdUserIds.push(userBId);

    // Switch User A language to Kannada
    const langRes = await jsonReq('PUT', '/api/user/language', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { language: 'kn-IN' }
    });
    assert.equal(langRes.status, 200);
    assert.equal(langRes.data.language, 'kn');
    assert.equal(langRes.data.user.preferredLanguage, 'kn');

    // Simulate logout -> login on another device
    const loginAgain = await jsonReq('POST', '/api/auth/login', {
      body: { email: emailA, password: 'Password@123' }
    });
    assert.equal(loginAgain.status, 200);
    assert.equal(loginAgain.data.user.preferredLanguage, 'kn', 'Language preference must persist across logout/login');
    tokenA = loginAgain.data.token;

    // Verify User B remains isolated on English
    const meB = await jsonReq('GET', '/api/auth/me', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.equal(meB.status, 200);
    assert.equal(meB.data.user.preferredLanguage || 'en', 'en');
  });

  await t.test('4. Voice parse extracts without auto-saving; explicit confirmation persists transaction', async () => {
    const parseRes = await jsonReq('POST', '/api/expenses/voice-parse', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { transcript: 'ನಾನು shopping ಗೆ 500 rupees ಖರ್ಚು ಮಾಡಿದೆ.', language: 'kn' }
    });
    assert.equal(parseRes.status, 200);
    assert.equal(parseRes.data.parsed.isValid, true);
    assert.equal(parseRes.data.parsed.amount, 500);
    assert.equal(parseRes.data.parsed.category, 'Shopping');
    assert.equal(parseRes.data.parsed.languageUsed, 'mixed');

    // Nothing should be saved until explicit confirmation
    const beforeFin = await jsonReq('GET', '/api/financials', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(beforeFin.status, 200);
    assert.equal(beforeFin.data.data.expenses.length, 0, 'Voice parse must not save before user confirmation');

    // User edits & confirms
    const saveRes = await jsonReq('POST', '/api/expenses', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: {
        title: 'MG Road Shopping',
        amount: 550,
        category: 'Shopping',
        dueDate: parseRes.data.parsed.txDate,
        paidDate: parseRes.data.parsed.txDate,
        status: 'paid',
        isEssential: false,
        recurring: 'one-time',
        priority: 'medium',
        notes: 'Confirmed from voice entry'
      }
    });
    assert.equal(saveRes.status, 201);

    const afterFin = await jsonReq('GET', '/api/financials', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(afterFin.status, 200);
    assert.equal(afterFin.data.data.expenses.length, 1);
    assert.equal(afterFin.data.data.expenses[0].amount, 550);
    assert.equal(afterFin.data.data.expenses[0].status, 'paid');
  });

  await t.test('5. Dynamic financial notifications generate in Kannada for KN users and English for EN users', async () => {
    const todayStr = todayIST();

    // Configure User A (kn) with income + daily limit + monthly limit + active notifications
    await jsonReq('PUT', '/api/preferences', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: {
        startingBalance: 25000,
        safetyBuffer: 5000,
        dailySpendingLimit: 1000,
        monthlyBudgetLimit: 5000,
        lowBalanceAlertThreshold: 2000,
        billReminderLeadDays: 3,
        notificationsEnabled: true,
        quietHoursStart: '',
        quietHoursEnd: ''
      }
    });

    await jsonReq('POST', '/api/incomes', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { title: 'Salary Credit', amount: 15000, expectedDate: todayStr, status: 'received', category: 'Salary' }
    });

    // Add Food paid expense today (₹200) -> daily spend now 750 <= 1000 (250 remaining)
    await jsonReq('POST', '/api/expenses', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { title: 'Lunch', amount: 200, category: 'Food', dueDate: todayStr, paidDate: todayStr, status: 'paid', isEssential: false, recurring: 'one-time', priority: 'low' }
    });

    const finKn1 = await jsonReq('GET', '/api/financials', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(finKn1.status, 200);
    const knNotifs1 = finKn1.data.data.notifications || [];
    assert.ok(knNotifs1.length > 0, 'Kannada user should receive dynamic notifications');
    const dailyRemNotif = knNotifs1.find(n => String(n.id).startsWith('dyn_limit_daily_'));
    assert.ok(dailyRemNotif, 'Daily spending limit notification should exist');
    assert.ok(hasKannadaScript(dailyRemNotif.title), 'Daily limit title should be in Kannada');
    assert.ok(hasKannadaScript(dailyRemNotif.description), 'Daily limit description should be in Kannada');
    assert.ok(dailyRemNotif.description.includes('250'), `Expected ₹250 remaining, got: ${dailyRemNotif.description}`);

    // Add another expense pushing daily spend > 1000 (550 + 200 + 400 = 1150, over by 150)
    await jsonReq('POST', '/api/expenses', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { title: 'Dinner', amount: 400, category: 'Food', dueDate: todayStr, paidDate: todayStr, status: 'paid', isEssential: false, recurring: 'one-time', priority: 'low' }
    });

    const finKn2 = await jsonReq('GET', '/api/financials', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    const knNotifs2 = finKn2.data.data.notifications || [];
    const dailyExcNotif = knNotifs2.find(n => String(n.id).startsWith('dyn_limit_daily_'));
    assert.ok(dailyExcNotif, 'Daily limit exceeded notification should appear');
    assert.ok(hasKannadaScript(dailyExcNotif.title) && hasKannadaScript(dailyExcNotif.description));
    assert.ok(dailyExcNotif.description.includes('150') || dailyExcNotif.description.includes('1,150'), `Expected exceeded details in description, got: ${dailyExcNotif.description}`);

    // User B (en) gets English notifications
    await jsonReq('PUT', '/api/preferences', {
      headers: { Authorization: `Bearer ${tokenB}` },
      body: { startingBalance: 20000, safetyBuffer: 5000, dailySpendingLimit: 1000, notificationsEnabled: true }
    });
    await jsonReq('POST', '/api/expenses', {
      headers: { Authorization: `Bearer ${tokenB}` },
      body: { title: 'English Lunch', amount: 300, category: 'Food', dueDate: todayStr, paidDate: todayStr, status: 'paid', isEssential: false, recurring: 'one-time', priority: 'low' }
    });
    const finEn = await jsonReq('GET', '/api/financials', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    const enNotifs = finEn.data.data.notifications || [];
    const enDailyNotif = enNotifs.find(n => String(n.id).startsWith('dyn_limit_daily_'));
    assert.ok(enDailyNotif, 'English user should get daily spending limit alert');
    assert.equal(hasKannadaScript(enDailyNotif.title), false, 'English user notification must not contain Kannada');
  });

  await t.test('6. AI Finance Analyzer answers Kannada queries strictly from verified records (separating actual vs unpaid)', async () => {
    const todayStr = todayIST();

    // Add an UNPAID Food bill for User A so we verify actual paid Food (200 + 400 = 600) is NOT polluted by unpaid 900
    await jsonReq('POST', '/api/expenses', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { title: 'Future Food Catering', amount: 900, category: 'Food', dueDate: todayStr, status: 'unpaid', isEssential: false, recurring: 'one-time', priority: 'low' }
    });

    const ovKn = await jsonReq('GET', '/api/analyzer/overview?language=kn', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(ovKn.status, 200);
    assert.ok(ovKn.data.analysis?.spendingIntelligence?.currentMonthCategoryBreakdown, 'Overview should include currentMonthCategoryBreakdown');
    const insightLines = Object.values(ovKn.data.insights?.sections || {}).flat().join(' ');
    assert.ok(hasKannadaScript(insightLines), 'Analyzer insights in kn mode must produce natural Kannada guidance');

    // Ask Kannada food query this month
    const askKn = await jsonReq('POST', '/api/analyzer/ask', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: {
        question: 'ಈ ತಿಂಗಳು ನಾನು ಆಹಾರಕ್ಕಾಗಿ ಎಷ್ಟು ಖರ್ಚು ಮಾಡಿದ್ದೇನೆ?',
        language: 'kn'
      }
    });
    assert.equal(askKn.status, 200);
    const replyText = askKn.data.reply?.answer || askKn.data.chatHistory?.[askKn.data.chatHistory.length - 1]?.message;
    assert.ok(replyText, 'Analyzer must return a reply');
    assert.ok(hasKannadaScript(replyText), 'Kannada food query must be answered in Kannada');
    assert.ok(replyText.includes('600'), `Expected verified paid Food spend ₹600 in reply, got: ${replyText}`);
  });
});
