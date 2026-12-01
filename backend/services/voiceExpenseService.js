/**
 * FinSight Bilingual Voice Expense Extraction & Validation Engine
 * Supports English (en-IN), Kannada (kn-IN), and mixed Kannada-English transcripts.
 * Strictly avoids fabricating missing amounts — flags incomplete fields for user edit/confirmation.
 */

const KANNADA_DIGITS = {
  '೦': '0',
  '೧': '1',
  '೨': '2',
  '೩': '3',
  '೪': '4',
  '೫': '5',
  '೬': '6',
  '೭': '7',
  '೮': '8',
  '೯': '9'
};

const WORD_NUMBERS = new Map([
  ['zero', 0], ['one', 1], ['two', 2], ['three', 3], ['four', 4], ['five', 5],
  ['six', 6], ['seven', 7], ['eight', 8], ['nine', 9], ['ten', 10],
  ['twenty', 20], ['thirty', 30], ['forty', 40], ['fifty', 50],
  ['sixty', 60], ['seventy', 70], ['eighty', 80], ['ninety', 90],
  ['hundred', 100], ['thousand', 1000],
  ['ನೂರು', 100], ['ಇನ್ನೂರು', 200], ['ಮುನ್ನೂರು', 300], ['ನಾನೂರು', 400],
  ['ಐನೂರು', 500], ['ಆರುನೂರು', 600], ['ಏಳುನೂರು', 700], ['ಎಂಟುನೂರು', 800], ['ಒಂಬೈನೂರು', 900],
  ['ಸಾವಿರ', 1000], ['ಹತ್ತು', 10], ['ಇಪ್ಪತ್ತು', 20], ['ಮೂವತ್ತು', 30], ['ನಲವತ್ತು', 40], ['ಐವತ್ತು', 50],
  ['ಅರವತ್ತು', 60], ['ಎಪ್ಪತ್ತು', 70], ['ಎಂಬತ್ತು', 80], ['ತೊಂಬತ್ತು', 90]
]);

const CATEGORY_RULES = [
  {
    category: 'Groceries',
    isEssential: true,
    priority: 'high',
    defaultTitleEn: 'Groceries',
    defaultTitleKn: 'ಕಿರಾಣಿ / ದಿನಸಿ',
    keywords: [
      'grocery', 'groceries', 'supermarket', 'vegetable', 'vegetables', 'fruits', 'milk', 'ration', 'zepto', 'blinkit', 'bigbasket', 'dmart',
      'ಕಿರಾಣಿ', 'ದಿನಸಿ', 'ತರಕಾರಿ', 'ಹಣ್ಣು', 'ಹಾಲು', 'ಅಕ್ಕಿ', 'ಬೇಳೆ', 'ಕಿರಣಿ'
    ]
  },
  {
    category: 'Food',
    isEssential: false,
    priority: 'low',
    defaultTitleEn: 'Food & Dining',
    defaultTitleKn: 'ಊಟ / ಆಹಾರ',
    keywords: [
      'lunch', 'dinner', 'breakfast', 'snack', 'snacks', 'food', 'meal', 'restaurant', 'cafe', 'coffee', 'tea', 'hotel', 'swiggy', 'zomato', 'tiffin', 'biryani',
      'ಊಟ', 'ತಿಂಡಿ', 'ಆಹಾರ', 'ಕಾಫಿ', 'ಟೀ', 'ಚಹಾ', 'ಹೋಟೆಲ್', 'ಭೋಜನ', 'ಉಪಹಾರ', 'ಬಿರಿಯಾನಿ', 'ಊಟಕ್ಕೆ', 'ತಿಂಡಿಗೆ'
    ]
  },
  {
    category: 'Transport',
    isEssential: true,
    priority: 'medium',
    defaultTitleEn: 'Travel & Transport',
    defaultTitleKn: 'ಪ್ರಯಾಣ ವೆಚ್ಚ',
    keywords: [
      'bus', 'auto', 'rickshaw', 'cab', 'taxi', 'uber', 'ola', 'rapido', 'metro', 'train', 'petrol', 'diesel', 'fuel', 'parking', 'toll', 'flight', 'ticket', 'commute',
      'ಬಸ್', 'ಬಸ್ಗೆ', 'ಬಸ್ಸಿಗೆ', 'ಆಟೋ', 'ಕ್ಯಾಬ್', 'ಮೆಟ್ರೋ', 'ರೈಲು', 'ಪೆಟ್ರೋಲ್', 'ಡೀಸೆಲ್', 'ಇಂಧನ', 'ಪ್ರಯಾಣ', 'ಟಿಕೆಟ್'
    ]
  },
  {
    category: 'Utilities',
    isEssential: true,
    priority: 'high',
    defaultTitleEn: 'Utility Bill',
    defaultTitleKn: 'ಉಪಯುಕ್ತತೆ ಬಿಲ್',
    keywords: [
      'electricity', 'power', 'bescom', 'water', 'gas', 'cylinder', 'internet', 'wifi', 'broadband', 'recharge', 'mobile', 'phone', 'bill', 'utility', 'utilities', 'airtel', 'jio',
      'ವಿದ್ಯುತ್', 'ಕರೆಂಟ್', 'ನೀರು', 'ನೀರಿನ', 'ಗ್ಯಾಸ್', 'ಇಂಟರ್ನೆಟ್', 'ವೈಫೈ', 'ರೀಚಾರ್ಜ್', 'ಮೊಬೈಲ್', 'ಬಿಲ್', 'ಫೋನ್'
    ]
  },
  {
    category: 'Rent',
    isEssential: true,
    priority: 'critical',
    defaultTitleEn: 'Rent',
    defaultTitleKn: 'ಬಾಡಿಗೆ',
    keywords: ['rent', 'house rent', 'room rent', 'office rent', 'lease', 'maintenance', 'ಬಾಡಿಗೆ', 'ಮನೆ ಬಾಡಿಗೆ', 'ರೂಮ್ ಬಾಡಿಗೆ']
  },
  {
    category: 'Medical',
    isEssential: true,
    priority: 'critical',
    defaultTitleEn: 'Medical & Pharmacy',
    defaultTitleKn: 'ವೈದ್ಯಕೀಯ / ಔಷಧಿ',
    keywords: [
      'medical', 'medicine', 'pharmacy', 'hospital', 'doctor', 'clinic', 'tablet', 'tablets', 'health', 'checkup', 'lab',
      'ಆಸ್ಪತ್ರೆ', 'ಔಷಧಿ', 'ಮೆಡಿಕಲ್', 'ಡಾಕ್ಟರ್', 'ವೈದ್ಯ', 'ಮಾತ್ರೆ', 'ಆರೋಗ್ಯ'
    ]
  },
  {
    category: 'EMI or loan',
    isEssential: true,
    priority: 'critical',
    defaultTitleEn: 'EMI / Loan Payment',
    defaultTitleKn: 'ಇಎಂಐ / ಸಾಲ ಪಾವತಿ',
    keywords: ['emi', 'loan', 'credit card', 'installment', 'instalment', 'repayment', 'ಇಎಂಐ', 'ಸಾಲ', 'ಕಂತು']
  },
  {
    category: 'Insurance',
    isEssential: true,
    priority: 'high',
    defaultTitleEn: 'Insurance',
    defaultTitleKn: 'ವಿಮೆ',
    keywords: ['insurance', 'premium', 'policy', 'lic', 'ವಿಮೆ', 'ಪ್ರೀಮಿಯಂ']
  },
  {
    category: 'Education',
    isEssential: true,
    priority: 'medium',
    defaultTitleEn: 'Education & Books',
    defaultTitleKn: 'ಶಿಕ್ಷಣ / ಪುಸ್ತಕ',
    keywords: ['school', 'college', 'tuition', 'fees', 'book', 'books', 'course', 'exam', 'ಶಾಲೆ', 'ಕಾಲೇಜು', 'ಶುಲ್ಕ', 'ಪುಸ್ತಕ', 'ಫೀಸ್']
  },
  {
    category: 'Subscriptions',
    isEssential: false,
    priority: 'low',
    defaultTitleEn: 'Subscription',
    defaultTitleKn: 'ಚಂದಾದಾರಿಕೆ',
    keywords: ['subscription', 'netflix', 'spotify', 'prime', 'youtube', 'figma', 'adobe', 'aws', 'cloud', 'software', 'ಚಂದಾ', 'ಸಾಫ್ಟ್‌ವೇರ್']
  },
  {
    category: 'Shopping',
    isEssential: false,
    priority: 'low',
    defaultTitleEn: 'Shopping',
    defaultTitleKn: 'ಶಾಪಿಂಗ್',
    keywords: ['shopping', 'clothes', 'shirt', 'shoes', 'amazon', 'flipkart', 'myntra', 'mall', 'dress', 'gift', 'ಶಾಪಿಂಗ್', 'ಬಟ್ಟೆ', 'ಶೂ', 'ಉಡುಗೊರೆ', 'ಖರೀದಿ']
  }
];

const KANNADA_TO_CLEAN_DESC = new Map([
  ['ಊಟಕ್ಕೆ', 'ಊಟ (Lunch)'],
  ['ಊಟ', 'ಊಟ (Lunch)'],
  ['ತಿಂಡಿಗೆ', 'ತಿಂಡಿ (Breakfast)'],
  ['ತಿಂಡಿ', 'ತಿಂಡಿ (Breakfast)'],
  ['ಬಸ್ಗೆ', 'ಬಸ್ (Bus)'],
  ['ಬಸ್ಸಿಗೆ', 'ಬಸ್ (Bus)'],
  ['ಬಸ್', 'ಬಸ್ (Bus)'],
  ['ಆಟೋಗೆ', 'ಆಟೋ (Auto)'],
  ['ಆಟೋ', 'ಆಟೋ (Auto)'],
  ['ಕಿರಾಣಿ', 'ಕಿರಾಣಿ (Groceries)'],
  ['ದಿನಸಿ', 'ದಿನಸಿ (Groceries)'],
  ['ತರಕಾರಿ', 'ತರಕಾರಿ (Vegetables)'],
  ['ಕರೆಂಟ್', 'ಕರೆಂಟ್ ಬಿಲ್ (Electricity Bill)'],
  ['ವಿದ್ಯುತ್', 'ವಿದ್ಯುತ್ ಬಿಲ್ (Electricity Bill)'],
  ['ಮನೆ ಬಾಡಿಗೆ', 'ಮನೆ ಬಾಡಿಗೆ (House Rent)'],
  ['ಬಾಡಿಗೆ', 'ಬಾಡಿಗೆ (Rent)'],
  ['ಔಷಧಿ', 'ಔಷಧಿ (Medicine)'],
  ['ಶಾಪಿಂಗ್', 'ಶಾಪಿಂಗ್ (Shopping)']
]);

const NOISE_WORDS = new Set([
  'i', 'me', 'my', 'we', 'today', 'yesterday', 'tomorrow', 'spent', 'spend', 'paid', 'pay', 'bought', 'buy',
  'for', 'on', 'to', 'at', 'in', 'of', 'the', 'a', 'an', 'rs', 'inr', 'rupee', 'rupees', '₹',
  'ನಾನು', 'ನಾವು', 'ಇಂದು', 'ಇವತ್ತು', 'ನಿನ್ನೆ', 'ನಾಳೆ', 'ರೂಪಾಯಿ', 'ರೂಪಾಯಿಗೆ', 'ರೂ', 'ರುಪಾಯಿ',
  'ಖರ್ಚು', 'ಮಾಡಿದೆ', 'ಮಾಡಿದ್ದೇನೆ', 'ಕೊಟ್ಟೆ', 'ಕೊಟ್ಟಿದ್ದೇನೆ', 'ಕಟ್ಟಿದೆ', 'ಕಟ್ಟಿದ್ದೇನೆ', 'ಪಾವತಿಸಿದೆ',
  'ಗೆ', 'ಕ್ಕೆ', 'ಗಾಗಿ', 'ಮೇಲೆ', 'ನಲ್ಲಿ', 'ಇಂದ', 'ಒಂದು', 'ಹಣ'
]);

function normalizeKannadaDigits(str) {
  return String(str || '').replace(/[೦-೯]/g, ch => KANNADA_DIGITS[ch] ?? ch);
}

function addDaysISO(isoDate, deltaDays) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function extractLocalTodayISO(timezone = 'Asia/Kolkata') {
  try {
    const cleanTz = String(timezone || 'Asia/Kolkata').replace(/\s*\(.*\)$/, '').trim() || 'Asia/Kolkata';
    return new Intl.DateTimeFormat('en-CA', { timeZone: cleanTz }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function extractAmount(normalizedText) {
  // Prefer amounts near currency/number expressions, supporting decimals & commas
  const matches = [];
  const regex = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(?:₹|rs\.?|inr|rupees?|ರೂಪಾಯಿ|ರೂ)?/gi;
  let m;
  while ((m = regex.exec(normalizedText)) !== null) {
    const whole = (m[1] || '').replace(/,/g, '');
    const frac = m[2] ? `.${m[2]}` : '';
    const num = Number(`${whole}${frac}`);
    // Ignore obvious 4-digit calendar years like 2026 when a standalone currency amount also exists
    if (Number.isFinite(num) && num > 0) {
      matches.push({ value: num, index: m.index, raw: m[0] });
    }
  }

  if (matches.length > 0) {
    // Filter out pure YYYY year pattern if multiple numbers exist
    const nonYear = matches.filter(x => !(x.value >= 2020 && x.value <= 2035 && matches.length > 1));
    return (nonYear[0] || matches[0]).value;
  }

  // Fallback: check recognized English / Kannada number words
  const tokens = normalizedText.toLowerCase().split(/[\s,।.!?]+/).filter(Boolean);
  let total = 0;
  let foundWord = false;
  for (const tok of tokens) {
    if (WORD_NUMBERS.has(tok)) {
      const val = WORD_NUMBERS.get(tok);
      if (val >= 100 && total > 0 && total < 100) {
        total *= val;
      } else {
        total += val;
      }
      foundWord = true;
    }
  }
  return foundWord && total > 0 ? total : null;
}

function detectLanguageUsed(rawText, explicitLang = 'auto') {
  const hasKannada = /[\u0C80-\u0CFF]/.test(rawText);
  const hasLatin = /[a-zA-Z]/.test(rawText.replace(/\b(rs|inr)\b/gi, ''));
  if (hasKannada && hasLatin) return 'mixed';
  if (hasKannada) return 'kn';
  if (hasLatin) return 'en';
  return explicitLang === 'kn' ? 'kn' : 'en';
}

function cleanDescriptionText(normalizedText, matchedCategoryRule, uiLanguage = 'en') {
  // Remove explicit ISO dates and numeric currency spans
  let cleaned = normalizedText
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*(?:₹|rs\.?|inr|rupees?|ರೂಪಾಯಿ|ರೂ)?/gi, ' ');

  const rawTokens = cleaned
    .replace(/[।.,!?;:"'()]/g, ' ')
    .split(/\s+/)
    .map(t => t.trim())
    .filter(Boolean);

  const keptTokens = [];
  for (const tok of rawTokens) {
    const low = tok.toLowerCase();
    if (NOISE_WORDS.has(low) || NOISE_WORDS.has(tok) || WORD_NUMBERS.has(low) || WORD_NUMBERS.has(tok)) {
      continue;
    }
    if (KANNADA_TO_CLEAN_DESC.has(tok)) {
      keptTokens.push(KANNADA_TO_CLEAN_DESC.get(tok));
      continue;
    }
    // Strip trailing Kannada dative suffix -ಕ್ಕೆ or -ಗೆ cleanly when attached to English/Kannada nouns
    let stem = tok;
    if (tok.endsWith('ಕ್ಕೆ') && tok.length > 3) stem = tok.slice(0, -3);
    else if (tok.endsWith('ಗೆ') && tok.length > 2) stem = tok.slice(0, -2);
    if (stem && !NOISE_WORDS.has(stem) && !NOISE_WORDS.has(stem.toLowerCase())) {
      if (KANNADA_TO_CLEAN_DESC.has(stem)) {
        keptTokens.push(KANNADA_TO_CLEAN_DESC.get(stem));
      } else {
        keptTokens.push(stem);
      }
    }
  }

  let title = keptTokens.join(' ').trim();
  if (title && /^[a-z]/.test(title)) {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }

  if (!title && matchedCategoryRule) {
    title = uiLanguage === 'kn' ? matchedCategoryRule.defaultTitleKn : matchedCategoryRule.defaultTitleEn;
  }

  return title;
}

/**
 * Extracts structured, editable expense candidate from English, Kannada, or mixed speech/text.
 */
export function parseVoiceExpenseInput({
  transcript = '',
  language = 'en',
  currentDateStr = null,
  timezone = 'Asia/Kolkata'
}) {
  const raw = String(transcript || '').trim();
  const normalized = normalizeKannadaDigits(raw);
  const todayISO = currentDateStr || extractLocalTodayISO(timezone);
  const uiLang = String(language || '').toLowerCase().startsWith('kn') ? 'kn' : 'en';
  const languageUsed = detectLanguageUsed(raw, uiLang);

  if (!raw) {
    return {
      isValid: false,
      needsClarification: true,
      missingFields: ['transcript', 'amount', 'title'],
      clarificationMessage: uiLang === 'kn'
        ? 'ದಯವಿಟ್ಟು ಖರ್ಚಿನ ವಿವರವನ್ನು ಮಾತನಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ (ಉದಾ: "ಇಂದು ಊಟಕ್ಕೆ 150 ರೂಪಾಯಿ ಖರ್ಚು ಮಾಡಿದೆ").'
        : 'Please speak or type an expense sentence (e.g. "I spent 150 rupees on lunch today").',
      transcript: '',
      amount: null,
      currency: 'INR',
      title: '',
      category: 'Other',
      txDate: todayISO,
      dateLabel: 'today',
      languageUsed,
      isEssential: false,
      priority: 'medium'
    };
  }

  // Date extraction
  let txDate = todayISO;
  let dateLabel = 'today';
  if (/\b(yesterday|ನಿನ್ನೆ)\b/i.test(normalized) || normalized.includes('ನಿನ್ನೆ')) {
    txDate = addDaysISO(todayISO, -1);
    dateLabel = 'yesterday';
  } else if (/\b(tomorrow|ನಾಳೆ)\b/i.test(normalized) || normalized.includes('ನಾಳೆ')) {
    txDate = addDaysISO(todayISO, 1);
    dateLabel = 'tomorrow';
  } else {
    const isoMatch = normalized.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (isoMatch) {
      txDate = isoMatch[1];
      dateLabel = isoMatch[1];
    }
  }

  // Category matching
  const lowerNorm = normalized.toLowerCase();
  let matchedRule = null;
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some(kw => lowerNorm.includes(kw.toLowerCase()))) {
      matchedRule = rule;
      break;
    }
  }

  const amount = extractAmount(normalized);
  const title = cleanDescriptionText(normalized, matchedRule, uiLang);
  const category = matchedRule?.category || 'Other';
  const isEssential = matchedRule ? matchedRule.isEssential : false;
  const priority = matchedRule ? matchedRule.priority : 'medium';

  const missingFields = [];
  if (!Number.isFinite(amount) || amount <= 0) {
    missingFields.push('amount');
  }
  if (!title || title.length < 2) {
    missingFields.push('title');
  }

  let clarificationMessage = null;
  if (missingFields.includes('amount')) {
    clarificationMessage = uiLang === 'kn'
      ? 'ಖರ್ಚಿನ ಮೊತ್ತ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಕೆಳಗಿನ ಮೊತ್ತದ ಕ್ಷೇತ್ರದಲ್ಲಿ ಸರಿಯಾದ ₹ ಮೌಲ್ಯವನ್ನು ನಮೂದಿಸಿ.'
      : 'Amount could not be clearly detected. Please enter or correct the ₹ amount before saving.';
  } else if (missingFields.includes('title')) {
    clarificationMessage = uiLang === 'kn'
      ? 'ಖರ್ಚಿನ ವಿವರ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಸೇವ್ ಮಾಡುವ ಮೊದಲು ವಿವರವನ್ನು ನಮೂದಿಸಿ.'
      : 'Expense description is unclear. Please enter a brief description before confirming.';
  }

  return {
    isValid: missingFields.length === 0,
    needsClarification: missingFields.length > 0,
    missingFields,
    clarificationMessage,
    transcript: raw,
    amount: Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : null,
    currency: 'INR',
    title,
    category,
    txDate,
    dateLabel,
    languageUsed,
    isEssential,
    priority
  };
}
