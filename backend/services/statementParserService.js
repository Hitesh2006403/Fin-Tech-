import crypto from 'crypto';
import { PDFParse } from 'pdf-parse';
import { getTodayInTimezone, normalizeISODate } from './financialService.js';

const MONTH_ABBR = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
};

const CATEGORY_RULES = [
  { pattern: /\b(rent|landlord|lease|housing|maintenance|society)\b/i, category: 'Rent', isEssential: true },
  { pattern: /\b(electricity|water|gas|internet|broadband|wifi|jio|airtel|act|utility|bescom|tata power|mobile recharge)\b/i, category: 'Utilities', isEssential: true },
  { pattern: /\b(emi|loan|mortgage|credit card bill|bajaj|hdfc loan|icici loan)\b/i, category: 'EMI / Debt', isEssential: true },
  { pattern: /\b(grocery|groceries|bigbasket|blinkit|zepto|instamart|dmart|supermarket|vegetables|milk)\b/i, category: 'Groceries', isEssential: true },
  { pattern: /\b(hospital|pharmacy|medical|clinic|apollo|1mg|pharmeasy|insurance|lic|health)\b/i, category: 'Healthcare', isEssential: true },
  { pattern: /\b(uber|ola|rapido|metro|fuel|petrol|diesel|irctc|flight|indigo|train|parking|toll)\b/i, category: 'Transport', isEssential: true },
  { pattern: /\b(aws|vercel|github|openai|figma|notion|adobe|google workspace|cloud|hosting|software|saas)\b/i, category: 'Software & Tools', isEssential: true },
  { pattern: /\b(swiggy|zomato|restaurant|cafe|starbucks|coffee|pizza|burger|dining|bar)\b/i, category: 'Dining & Food', isEssential: false },
  { pattern: /\b(netflix|spotify|prime|hotstar|youtube|bookmyshow|cinema|gaming|subscription|entertainment)\b/i, category: 'Entertainment', isEssential: false },
  { pattern: /\b(amazon|flipkart|myntra|ajio|nykaa|shopping|mall|store)\b/i, category: 'Shopping', isEssential: false },
  { pattern: /\b(refund|reversal|cashback|chargeback)\b/i, category: 'Refund', isEssential: false },
  { pattern: /\b(invoice|retainer|freelance|consulting|client|payout|stripe|razorpay|upwork|fiverr|salary|neft cr|imps cr)\b/i, category: 'Client Income', isEssential: false }
];

function inferCategoryAndEssential(description, flowType) {
  const text = String(description || '');
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(text)) {
      if (flowType === 'income' && rule.category !== 'Refund') {
        return { category: rule.category === 'Client Income' ? 'Client Income' : 'Income', isEssential: false };
      }
      return { category: rule.category, isEssential: rule.isEssential };
    }
  }
  return flowType === 'income'
    ? { category: 'Client Income', isEssential: false }
    : { category: 'Uncategorized', isEssential: false };
}

/**
 * Parses flexible date formats: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD-MMM-YYYY, MM/DD/YYYY fallback.
 */
export function parseStatementDate(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }

  // DD-MMM-YYYY or DD MMM YYYY (e.g. 15-Oct-2026 or 15 Oct 2026)
  m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s](\d{2,4})/);
  if (m) {
    const mon = MONTH_ABBR[m[2].slice(0, 3).toLowerCase()];
    if (mon) {
      const year = m[3].length === 2 ? `20${m[3]}` : m[3];
      return `${year}-${mon}-${m[1].padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (Indian standard DD/MM/YYYY priority if first part > 12 or standard)
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    // Assume DD/MM/YYYY unless second number > 12
    const day = b > 12 ? b : a;
    const month = b > 12 ? a : b;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return normalizeISODate(s);
}

/**
 * Parses Indian/US formatted currency strings cleanly (e.g. "₹1,24,500.00", "(2,500)", "-450.50 CR/DR").
 */
export function parseCurrencyNumber(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  let str = String(raw).trim();
  if (!str || str === '-' || str === '--') return null;

  const parenNeg = /^\(.*\)$/.test(str);
  str = str.replace(/[₹$,\s()]/g, '').replace(/\b(INR|RS\.?)\b/gi, '').trim();
  const isDr = /dr$/i.test(str);
  const isCr = /cr$/i.test(str);
  str = str.replace(/(cr|dr)$/i, '').trim();

  if (!str || !/^[+-]?\d+(\.\d+)?$/.test(str)) return null;
  let num = Number(str.replace(/^\+/, ''));
  if (!Number.isFinite(num)) return null;
  if (parenNeg || isDr) num = -Math.abs(num);
  else if (isCr) num = Math.abs(num);
  return Math.round(num * 100) / 100;
}

/**
 * RFC-4180 compliant CSV parser handling quoted fields, escaped quotes, BOM, CRLF/LF.
 */
export function parseCsvRows(csvText) {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some(cell => cell !== '')) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some(cell => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some(cell => cell !== '')) rows.push(row);
  return rows;
}

function findColumnIndex(headers, patterns) {
  for (const pat of patterns) {
    const idx = headers.findIndex(h => pat.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

function normalizeFingerprint(dateStr, title, amount, type) {
  const cleanTitle = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cleanAmt = Math.round(Math.abs(Number(amount || 0)) * 100) / 100;
  return `${dateStr || 'nodate'}|${cleanTitle}|${cleanAmt}|${type}`;
}

function buildExistingFingerprintSet(existingFinancials = {}) {
  const fps = new Set();
  for (const inc of existingFinancials.incomes || []) {
    if (!inc) continue;
    const d = inc.actualDate || inc.expectedDate || '';
    fps.add(normalizeFingerprint(d, inc.title, inc.amount, 'income'));
  }
  for (const exp of existingFinancials.expenses || []) {
    if (!exp) continue;
    const d = exp.paidDate || exp.dueDate || '';
    fps.add(normalizeFingerprint(d, exp.title, exp.amount, 'expense'));
  }
  return fps;
}

function parseCsvTransactions(csvText) {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return {
      rows: [],
      extractedText: csvText || '',
      warnings: ['CSV file must contain a header row and at least one transaction row.']
    };
  }

  const headers = rows[0].map(h => String(h || '').toLowerCase().trim());
  const dateIdx = findColumnIndex(headers, [/^date$/, /txn\s*date/, /transaction\s*date/, /value\s*date/, /posted/]);
  const descIdx = findColumnIndex(headers, [/description/, /narration/, /particulars/, /merchant/, /title/, /memo/, /details/]);
  const debitIdx = findColumnIndex(headers, [/debit/, /withdrawal/, /outflow/, /dr\b/]);
  const creditIdx = findColumnIndex(headers, [/credit/, /deposit/, /inflow/, /cr\b/]);
  const amountIdx = findColumnIndex(headers, [/^amount$/, /amt/, /value/]);
  const typeIdx = findColumnIndex(headers, [/^type$/, /dr\/cr/, /cr\/dr/, /txn\s*type/, /flow/]);
  const catIdx = findColumnIndex(headers, [/category/, /tag/, /group/]);

  const warnings = [];
  if (dateIdx === -1) warnings.push('Date column not explicitly detected; undated rows will default to today for review.');
  if (descIdx === -1) warnings.push('Description column not explicitly detected.');

  const parsed = [];
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    const rawDate = dateIdx >= 0 ? cells[dateIdx] : '';
    const date = parseStatementDate(rawDate);
    const title = (descIdx >= 0 ? cells[descIdx] : cells.find(c => c && !parseCurrencyNumber(c))) || `Statement Row #${i}`;
    const rawCat = catIdx >= 0 ? cells[catIdx] : '';

    let type = null;
    let amount = null;

    const debitVal = debitIdx >= 0 ? parseCurrencyNumber(cells[debitIdx]) : null;
    const creditVal = creditIdx >= 0 ? parseCurrencyNumber(cells[creditIdx]) : null;

    if (creditVal !== null && Math.abs(creditVal) > 0 && (debitVal === null || debitVal === 0)) {
      type = 'income';
      amount = Math.abs(creditVal);
    } else if (debitVal !== null && Math.abs(debitVal) > 0) {
      type = 'expense';
      amount = Math.abs(debitVal);
    } else if (amountIdx >= 0) {
      const signed = parseCurrencyNumber(cells[amountIdx]);
      if (signed !== null && signed !== 0) {
        const typeStr = typeIdx >= 0 ? String(cells[typeIdx] || '').toLowerCase() : '';
        if (/cr|credit|income|deposit/.test(typeStr)) {
          type = 'income';
        } else if (/dr|debit|expense|withdrawal/.test(typeStr)) {
          type = 'expense';
        } else {
          type = signed > 0 ? 'income' : 'expense';
        }
        amount = Math.abs(signed);
      }
    }

    const rowWarnings = [];
    if (!date) rowWarnings.push('Missing or unrecognized date');
    if (amount === null || amount <= 0) rowWarnings.push('Missing or zero amount');

    const inferred = inferCategoryAndEssential(title, type || 'expense');
    const category = rawCat ? rawCat : inferred.category;

    parsed.push({
      rowNumber: i,
      date: date || null,
      title: String(title).trim().slice(0, 140),
      type: type || 'expense',
      amount: amount ?? 0,
      category,
      isEssential: inferred.isEssential,
      validationStatus: rowWarnings.length > 0 ? 'invalid' : 'valid',
      warnings: rowWarnings,
      rawLine: cells.join(' | ')
    });
  }

  return {
    rows: parsed,
    extractedText: rows.map(r => r.join(' | ')).join('\n'),
    warnings
  };
}

function parsePdfTextTransactions(extractedText) {
  const fullText = String(extractedText || '');
  const isFinSightSummaryReport =
    /FINSIGHT\s*[-—]\s*COMPLETE FINAL FINANCIAL REPORT/i.test(fullText) ||
    /FinSight Personal Finance Report\s*\|\s*Generated/i.test(fullText);

  if (isFinSightSummaryReport) {
    return {
      rows: [],
      extractedText: fullText,
      warnings: [
        'Detected an exported FinSight Financial Report PDF rather than an external bank statement. Its text is indexed for Ask Your Finances Q&A, while summary tables, excluded transfers, and unpaid bills were skipped to prevent duplicate records.'
      ]
    };
  }

  const lines = fullText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  const parsed = [];
  const datePrefixRegex = /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[-\s][A-Za-z]{3,9}[-\s]\d{2,4})\s+(.+)$/;
  const amountTokenRegex = /([-+]?\s*(?:₹|Rs\.?|INR)?\s*\d[\d,]*(?:\.\d{1,2})?\s*(?:CR|DR)?)/gi;

  lines.forEach((line, idx) => {
    const dm = line.match(datePrefixRegex);
    if (!dm) return;

    const parsedDate = parseStatementDate(dm[1]);
    const rest = dm[2];

    // Never import unpaid commitments or explicitly excluded non-income transfer/refund audit rows as settled cash transactions
    if (/\b(UNPAID|OVERDUE|UPCOMING)\b|transfer_or_refund|excluded_non_income/i.test(rest)) {
      return;
    }

    const allMatches = [...rest.matchAll(amountTokenRegex)]
      .map(m => ({
        raw: m[1],
        index: m.index,
        num: parseCurrencyNumber(m[1]),
        isExplicitMoney: /(?:₹|Rs\.?|INR|[+-]|,\d{3}|\.\d{1,2}|\b(?:CR|DR)\b)/i.test(m[1])
      }))
      .filter(m => m.num !== null && Math.abs(m.num) > 0);

    if (allMatches.length === 0) return;

    const explicitMatches = allMatches.filter(m => m.isExplicitMoney);
    const matches = explicitMatches.length > 0 ? explicitMatches : allMatches;

    // In multi-column PDF statements, last token is often running balance; pick first transaction amount token
    const selectedToken = matches[0];
    const rawTitle = rest.slice(0, selectedToken.index).trim() || rest.replace(selectedToken.raw, '').trim();
    const cleanTitle = rawTitle.replace(/\s{2,}/g, ' ').slice(0, 140) || `Statement Entry #${idx + 1}`;

    let flowType = 'expense';
    if (/\bcr\b|credit|deposit|salary|refund|payout|received|neft cr|imps cr/i.test(line) || /^\s*\+/.test(selectedToken.raw)) {
      flowType = 'income';
    } else if (/\bdr\b|debit|withdrawal|upi|pos|purchase|payment|emi/i.test(line)) {
      flowType = 'expense';
    } else if (selectedToken.num > 0 && !/[-]/.test(selectedToken.raw)) {
      flowType = 'expense';
    }

    const absAmt = Math.abs(selectedToken.num);
    const inferred = inferCategoryAndEssential(cleanTitle, flowType);

    parsed.push({
      rowNumber: idx + 1,
      date: parsedDate,
      title: cleanTitle,
      type: flowType,
      amount: absAmt,
      category: inferred.category,
      isEssential: inferred.isEssential,
      validationStatus: parsedDate && absAmt > 0 ? 'valid' : 'invalid',
      warnings: !parsedDate ? ['Date could not be parsed cleanly'] : [],
      rawLine: line
    });
  });

  const warnings = [];
  if (parsed.length === 0) {
    warnings.push('No tabular transaction lines matched standard bank statement formats in this PDF. The extracted text is still indexed for Ask Your Finances Q&A.');
  }

  return {
    rows: parsed,
    extractedText,
    warnings
  };
}

/**
 * Extracts text from PDF buffer using pdf-parse v2 PDFParse API.
 */
export async function extractPdfTextFromBuffer(buffer) {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return {
      text: result?.text || '',
      pageCount: result?.total || (Array.isArray(result?.pages) ? result.pages.length : 1)
    };
  } finally {
    try {
      await parser.destroy();
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * Parses an uploaded CSV or PDF bank statement buffer and returns a validated,
 * duplicate-checked preview ready for optional import & RAG indexing.
 */
export async function parseFinancialStatement({
  buffer,
  fileName = 'statement.csv',
  mimeType = '',
  existingFinancials = {}
}) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }

  const ext = String(fileName).toLowerCase().split('.').pop();
  const isPdf = ext === 'pdf' || mimeType.includes('pdf');
  const isCsv = ext === 'csv' || ext === 'txt' || mimeType.includes('csv') || mimeType.includes('text/plain');

  if (!isPdf && !isCsv) {
    throw new Error('Unsupported file type. Please upload a .csv or .pdf bank statement.');
  }

  let parseResult;
  let pageCount = null;
  if (isPdf) {
    const pdfOut = await extractPdfTextFromBuffer(buffer);
    pageCount = pdfOut.pageCount;
    parseResult = parsePdfTextTransactions(pdfOut.text);
  } else {
    const csvText = buffer.toString('utf8');
    parseResult = parseCsvTransactions(csvText);
  }

  const existingFps = buildExistingFingerprintSet(existingFinancials);
  const batchFps = new Set();
  const todayStr = getTodayInTimezone();

  const annotatedRows = parseResult.rows.map((row, idx) => {
    const fp = normalizeFingerprint(row.date || todayStr, row.title, row.amount, row.type);
    const isDuplicateInDb = existingFps.has(fp);
    const isDuplicateInFile = batchFps.has(fp);
    batchFps.add(fp);

    let validationStatus = row.validationStatus;
    const warnings = [...(row.warnings || [])];

    if (isDuplicateInDb) {
      validationStatus = 'duplicate';
      warnings.push('Matches an existing record in your FinSight account');
    } else if (isDuplicateInFile) {
      validationStatus = 'duplicate';
      warnings.push('Duplicate row inside this statement file');
    }

    return {
      id: `stmt_row_${idx + 1}_${crypto.randomBytes(3).toString('hex')}`,
      ...row,
      validationStatus,
      warnings,
      selectedForImport: validationStatus === 'valid'
    };
  });

  const validRows = annotatedRows.filter(r => r.validationStatus === 'valid');
  const duplicateRows = annotatedRows.filter(r => r.validationStatus === 'duplicate');
  const invalidRows = annotatedRows.filter(r => r.validationStatus === 'invalid');

  const totalCredits = Math.round(
    annotatedRows.filter(r => r.validationStatus !== 'invalid' && r.type === 'income').reduce((s, r) => s + r.amount, 0) * 100
  ) / 100;
  const totalDebits = Math.round(
    annotatedRows.filter(r => r.validationStatus !== 'invalid' && r.type === 'expense').reduce((s, r) => s + r.amount, 0) * 100
  ) / 100;

  return {
    statementId: `stmt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    fileName,
    fileType: isPdf ? 'pdf' : 'csv',
    pageCount,
    uploadedAt: new Date().toISOString(),
    summary: {
      totalRows: annotatedRows.length,
      validCount: validRows.length,
      duplicateCount: duplicateRows.length,
      invalidCount: invalidRows.length,
      totalCredits,
      totalDebits
    },
    warnings: parseResult.warnings,
    rows: annotatedRows,
    extractedText: parseResult.extractedText
  };
}

export default {
  parseStatementDate,
  parseCurrencyNumber,
  parseCsvRows,
  extractPdfTextFromBuffer,
  parseFinancialStatement
};
