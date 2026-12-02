/**
 * FinSight Final PDF Financial Report Service
 * Pure-Node, zero-external-dependency PDF 1.4 generator producing a
 * complete, multi-page audit report covering ALL user financial data:
 * profile & metadata, liquidity & Safe-to-Spend, Connected Bank telemetry & ledger,
 * Health Score & 6 diagnostics, Category Breakdown & Monthly Trends,
 * time-gated prioritized unpaid bills, 30-day Cash-Flow Forecast checkpoints,
 * complete Incomes & Expenses ledgers, Lean-Week Reserve, AI Insights, and Statements.
 */

import { generateCashFlowForecast, calculateLeanWeekSavings } from './financialService.js';

const PAGE_WIDTH = 595.28; // A4 pt
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 40;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 515.28 pt
const TOP_Y = 795;
const BOTTOM_Y = 56;

const KANNADA_DIGITS = {
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4',
  '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9'
};

/**
 * Normalizes arbitrary Unicode (including INR symbol, dashes, Kannada digits)
 * into clean printable ASCII safe for Type1 Helvetica PDF streams.
 */
export function sanitizePdfText(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  let str = String(value);
  str = str.replace(/[೦-೯]/g, ch => KANNADA_DIGITS[ch] || ch);
  str = str
    .replace(/₹/g, 'Rs. ')
    .replace(/[→➔➜]/g, '->')
    .replace(/[•·●]/g, '-')
    .replace(/[—–−]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    .replace(/±/g, '+/-')
    .replace(/[\r\n\t]+/g, ' ');

  // Keep printable ASCII 0x20-0x7E
  const cleaned = str.replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();
  if (cleaned) return cleaned;
  return str.trim() ? '[Localized Entry]' : fallback;
}

export function formatPdfINR(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 'Rs. 0';
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(Math.round(num));
  return `${sign}Rs. ${abs.toLocaleString('en-IN')}`;
}

function escapePdfLiteral(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text, maxChars = 90) {
  const safe = sanitizePdfText(text, '');
  if (!safe) return [''];
  const words = safe.split(' ');
  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
      }
      continue;
    }

    if (`${current} ${word}`.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          const slice = word.slice(i, i + maxChars);
          if (i + maxChars >= word.length) {
            current = slice;
          } else {
            lines.push(slice);
          }
        }
      }
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

function padCell(val, width, alignRight = false) {
  const text = sanitizePdfText(val, '-');
  const sliced = text.length > width ? `${text.slice(0, Math.max(1, width - 2))}..` : text;
  if (sliced.length >= width) return sliced;
  const pad = ' '.repeat(width - sliced.length);
  return alignRight ? `${pad}${sliced}` : `${sliced}${pad}`;
}

class PdfCanvas {
  constructor(reportTitle) {
    this.reportTitle = sanitizePdfText(reportTitle, 'FinSight Final Financial Report');
    this.pages = [];
    this.currentOps = [];
    this.cursorY = TOP_Y;
    this.startPage(true);
  }

  startPage(isFirst = false) {
    if (this.currentOps.length > 0) {
      this.pages.push(this.currentOps);
    }
    this.currentOps = [];
    if (isFirst) {
      this.cursorY = TOP_Y;
    } else {
      // Running header on continuation pages
      this.drawText(this.reportTitle, MARGIN_X, PAGE_HEIGHT - 28, {
        font: 'F2',
        size: 8.5,
        color: [0.39, 0.45, 0.55]
      });
      this.drawLine(MARGIN_X, PAGE_HEIGHT - 34, PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 34, [0.85, 0.89, 0.92], 0.6);
      this.cursorY = PAGE_HEIGHT - 54;
    }
  }

  ensureSpace(neededHeight) {
    if (this.cursorY - neededHeight < BOTTOM_Y) {
      this.startPage(false);
    }
  }

  drawRect(x, y, w, h, rgb) {
    this.currentOps.push(
      `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`,
      `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`
    );
  }

  drawLine(x1, y1, x2, y2, rgb = [0.85, 0.89, 0.92], width = 0.7) {
    this.currentOps.push(
      `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG`,
      `${width.toFixed(2)} w`,
      `${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`
    );
  }

  drawText(text, x, y, { font = 'F1', size = 9.5, color = [0.09, 0.13, 0.2] } = {}) {
    const safe = escapePdfLiteral(sanitizePdfText(text, ''));
    this.currentOps.push(
      'BT',
      `/${font} ${size.toFixed(1)} Tf`,
      `${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} rg`,
      `${x.toFixed(2)} ${y.toFixed(2)} Td`,
      `(${safe}) Tj`,
      'ET'
    );
  }

  addBanner({ title, subtitle, metaLine }) {
    this.ensureSpace(78);
    const boxH = 68;
    const boxY = this.cursorY - boxH;
    this.drawRect(MARGIN_X, boxY, CONTENT_WIDTH, boxH, [0.02, 0.37, 0.27]); // Deep FinSight emerald
    this.drawText(title, MARGIN_X + 16, boxY + 44, { font: 'F2', size: 15, color: [1, 1, 1] });
    this.drawText(subtitle, MARGIN_X + 16, boxY + 26, { font: 'F1', size: 9.2, color: [0.82, 0.98, 0.9] });
    this.drawText(metaLine, MARGIN_X + 16, boxY + 11, { font: 'F1', size: 8.3, color: [0.68, 0.93, 0.82] });
    this.cursorY = boxY - 14;
  }

  addSectionHeader(title, badge = '') {
    this.ensureSpace(34);
    const barY = this.cursorY - 20;
    this.drawRect(MARGIN_X, barY, CONTENT_WIDTH, 20, [0.94, 0.96, 0.98]);
    this.drawRect(MARGIN_X, barY, 4, 20, [0.02, 0.59, 0.41]);
    this.drawText(title, MARGIN_X + 10, barY + 6, { font: 'F2', size: 10.5, color: [0.09, 0.13, 0.2] });
    if (badge) {
      this.drawText(badge, MARGIN_X + CONTENT_WIDTH - Math.min(200, sanitizePdfText(badge).length * 5.2) - 8, barY + 6.5, {
        font: 'F2',
        size: 8.2,
        color: [0.02, 0.47, 0.34]
      });
    }
    this.cursorY = barY - 10;
  }

  addKeyValuePairs(items = [], columns = 2) {
    const colWidth = CONTENT_WIDTH / columns;
    for (let i = 0; i < items.length; i += columns) {
      this.ensureSpace(16);
      for (let c = 0; c < columns; c++) {
        const item = items[i + c];
        if (!item) continue;
        const x = MARGIN_X + c * colWidth;
        const label = `${sanitizePdfText(item.label)}: `;
        const val = sanitizePdfText(item.value, '-');
        this.drawText(label, x, this.cursorY, { font: 'F2', size: 8.8, color: [0.32, 0.39, 0.49] });
        const valX = x + Math.min(colWidth * 0.55, label.length * 4.8 + 4);
        this.drawText(val.slice(0, 44), valX, this.cursorY, {
          font: item.bold ? 'F2' : 'F1',
          size: 8.8,
          color: item.color || [0.09, 0.13, 0.2]
        });
      }
      this.cursorY -= 14;
    }
    this.cursorY -= 4;
  }

  addParagraph(text, { indent = 0, size = 8.8, color = [0.2, 0.26, 0.34], maxChars = 94, font = 'F1' } = {}) {
    const lines = wrapText(text, maxChars);
    for (const line of lines) {
      this.ensureSpace(13);
      this.drawText(line, MARGIN_X + indent, this.cursorY, { font, size, color });
      this.cursorY -= 12.2;
    }
  }

  addBulletList(items = [], emptyLabel = 'No entries recorded.') {
    if (!items || items.length === 0) {
      this.addParagraph(`- ${emptyLabel}`, { indent: 6, color: [0.45, 0.52, 0.61] });
      return;
    }
    for (const item of items) {
      const lines = wrapText(item, 88);
      lines.forEach((line, idx) => {
        this.ensureSpace(13);
        const prefix = idx === 0 ? '- ' : '  ';
        this.drawText(`${prefix}${line}`, MARGIN_X + 6, this.cursorY, { font: 'F1', size: 8.6, color: [0.16, 0.22, 0.3] });
        this.cursorY -= 11.8;
      });
    }
    this.cursorY -= 4;
  }

  addMonoTable(columns, rows, emptyLabel = 'No rows available in this section.') {
    if (!rows || rows.length === 0) {
      this.addParagraph(emptyLabel, { indent: 6, color: [0.45, 0.52, 0.61] });
      return;
    }

    const headerStr = columns.map(col => padCell(col.header, col.width, col.alignRight)).join(' ');
    this.ensureSpace(26);
    this.drawRect(MARGIN_X, this.cursorY - 3, CONTENT_WIDTH, 13, [0.95, 0.97, 0.99]);
    this.drawText(headerStr, MARGIN_X + 4, this.cursorY, { font: 'F3', size: 7.4, color: [0.2, 0.26, 0.35] });
    this.cursorY -= 13;

    rows.forEach((row, idx) => {
      if (this.cursorY - 12 < BOTTOM_Y) {
        this.startPage(false);
        this.drawRect(MARGIN_X, this.cursorY - 3, CONTENT_WIDTH, 13, [0.95, 0.97, 0.99]);
        this.drawText(headerStr, MARGIN_X + 4, this.cursorY, { font: 'F3', size: 7.4, color: [0.2, 0.26, 0.35] });
        this.cursorY -= 13;
      }
      if (idx % 2 === 1) {
        this.drawRect(MARGIN_X, this.cursorY - 2.5, CONTENT_WIDTH, 11, [0.985, 0.99, 0.995]);
      }
      const lineStr = columns
        .map(col => padCell(row[col.key], col.width, col.alignRight))
        .join(' ');
      this.drawText(lineStr, MARGIN_X + 4, this.cursorY, { font: 'F3', size: 7.2, color: [0.12, 0.16, 0.24] });
      this.cursorY -= 11.2;
    });
    this.cursorY -= 6;
  }

  buildBuffer(generatedAtIso) {
    if (this.currentOps.length > 0) {
      this.pages.push(this.currentOps);
      this.currentOps = [];
    }

    const totalPages = this.pages.length;
    const footerDate = sanitizePdfText(generatedAtIso);

    // Stamp page footers onto every page before serializing objects
    const finalizedStreams = this.pages.map((ops, index) => {
      const pageNum = index + 1;
      const footerOps = [
        ...ops,
        '0.850 0.890 0.920 RG 0.60 w 40.00 40.00 m 555.28 40.00 l S',
        `BT /F1 7.8 Tf 0.450 0.520 0.610 rg 40.00 28.00 Td (FinSight Personal Finance Report | Generated ${escapePdfLiteral(footerDate)} | Verified Data) Tj ET`,
        `BT /F2 7.8 Tf 0.320 0.390 0.490 rg 482.00 28.00 Td (Page ${pageNum} of ${totalPages}) Tj ET`
      ];
      return footerOps.join('\n');
    });

    // Allocate PDF Objects cleanly:
    // 1: Catalog
    // 2: Pages
    // 3: Helvetica
    // 4: Helvetica-Bold
    // 5: Courier
    // Then 2 objects per page: Page obj + Content Stream obj
    const objects = new Map();
    const pageObjIds = [];

    objects.set(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objects.set(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    objects.set(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');

    let nextObjId = 6;
    for (const streamBody of finalizedStreams) {
      const contentId = nextObjId++;
      const pageId = nextObjId++;
      const byteLen = Buffer.byteLength(streamBody, 'latin1');

      objects.set(contentId, `<< /Length ${byteLen} >>\nstream\n${streamBody}\nendstream`);
      objects.set(
        pageId,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH.toFixed(2)} ${PAGE_HEIGHT.toFixed(2)}] ` +
          `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageObjIds.push(pageId);
    }

    objects.set(2, `<< /Type /Pages /Kids [${pageObjIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>`);
    objects.set(1, '<< /Type /Catalog /Pages 2 0 R >>');

    const totalObjects = nextObjId - 1;
    let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offsets = [0];

    for (let id = 1; id <= totalObjects; id++) {
      offsets[id] = Buffer.byteLength(pdf, 'latin1');
      pdf += `${id} 0 obj\n${objects.get(id)}\nendobj\n`;
    }

    const xrefOffset = Buffer.byteLength(pdf, 'latin1');
    pdf += `xref\n0 ${totalObjects + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let id = 1; id <= totalObjects; id++) {
      pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
    }

    pdf += `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(pdf, 'latin1');
  }
}

/**
 * Builds the complete FinSight Final PDF Financial Report containing ALL user data.
 */
export function generateFinancialReportPdfBuffer({
  user = {},
  financialData = {},
  snapshot = null,
  analysis = {},
  insights = null,
  statements = []
}) {
  const generatedAtIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const meta = analysis?.meta || {};
  const overview = analysis?.overview || {};
  const connectedBank = analysis?.connectedBank || {};
  const spending = analysis?.spendingIntelligence || {};
  const health = analysis?.financialHealth || {};
  const prefs = financialData?.preferences || {};

  const incomes = Array.isArray(financialData?.incomes) ? financialData.incomes : [];
  const expenses = Array.isArray(financialData?.expenses) ? financialData.expenses : [];
  const bankAudit = Array.isArray(financialData?.bankAuditTransactions) ? financialData.bankAuditTransactions : [];

  const computed = snapshot?.computed || {};
  const billRanking = computed?.billRanking || {};
  const prioritizedBills = Array.isArray(billRanking?.rankedBills) ? billRanking.rankedBills : [];

  const leanReserve = calculateLeanWeekSavings(financialData?.leanSavings || {});
  const standardForecast = computed?.standardForecast || generateCashFlowForecast({
    availableCash: overview.availableCash ?? 0,
    incomes,
    expenses,
    safetyBuffer: overview.safetyBuffer ?? Number(prefs.safetyBuffer ?? 25000),
    days: 30,
    startDateStr: meta.currentDateStr,
    scenario: prefs.defaultScenario || 'expected'
  });

  const canvas = new PdfCanvas('FinSight Final Financial Report');

  // Top Executive Banner
  canvas.addBanner({
    title: 'FINSIGHT - COMPLETE FINAL FINANCIAL REPORT',
    subtitle: `Account: ${sanitizePdfText(user.name, 'FinSight User')} (${sanitizePdfText(user.email, 'N/A')}) | Role: ${sanitizePdfText(user.role, 'Planner')}`,
    metaLine: `Reporting Date: ${sanitizePdfText(meta.currentDateStr, generatedAtIso.slice(0, 10))} | Timezone: ${sanitizePdfText(meta.timezone, 'Asia/Kolkata')} | Language Pref: ${sanitizePdfText(meta.language || user.preferredLanguage, 'en').toUpperCase()} | Generated: ${generatedAtIso}`
  });

  // 1. Account Identity & Liquidity Overview
  canvas.addSectionHeader(
    '1. Executive Liquidity, Safe-to-Spend & Health Summary',
    health?.overallScore !== null && health?.overallScore !== undefined
      ? `Health Score: ${health.overallScore}/100 (${String(health.status || '').toUpperCase()})`
      : 'Verified Snapshot'
  );

  canvas.addKeyValuePairs([
    { label: 'Available Cash', value: formatPdfINR(overview.availableCash), bold: true, color: [0.02, 0.47, 0.34] },
    { label: 'Safe-to-Spend Today', value: formatPdfINR(overview.safeToSpendToday), bold: true, color: [0.02, 0.47, 0.34] },
    { label: 'Starting Balance Pref', value: formatPdfINR(overview.startingBalance ?? prefs.startingBalance ?? 0) },
    { label: 'Bank Reconciliation Offset', value: formatPdfINR(overview.bankBalanceOffset ?? 0) },
    { label: 'Safety Buffer Protection', value: formatPdfINR(overview.safetyBuffer ?? prefs.safetyBuffer ?? 25000) },
    { label: 'Designated Lean Reserve', value: formatPdfINR(overview.designatedSavings ?? leanReserve.currentDesignatedReserve ?? 0) },
    { label: 'Verified Actual Income', value: formatPdfINR(overview.totalIncomeActual), bold: true },
    { label: 'Verified Paid Expenses', value: formatPdfINR(overview.totalExpensesActual), bold: true },
    { label: 'Net Actual Savings', value: `${formatPdfINR(overview.netSavings)} (${overview.savingsRate !== null && overview.savingsRate !== undefined ? `${overview.savingsRate}%` : 'N/A'})`, bold: true },
    { label: 'Unpaid / Overdue Bills', value: `${formatPdfINR(overview.unpaidExpensesTotal)} (${formatPdfINR(overview.overdueExpensesTotal)} overdue)` },
    { label: 'Confirmed Pipeline Income', value: formatPdfINR(overview.confirmedIncomeTotal) },
    { label: 'Uncertain Pipeline Income', value: formatPdfINR(overview.uncertainIncomeTotal) },
    { label: 'Monthly Avg Income / Spend', value: `${formatPdfINR(overview.monthlyAverageIncome)} / ${formatPdfINR(overview.monthlyAverageExpenses)}` },
    { label: 'Projected 30d Shortfall', value: formatPdfINR(overview.projectedShortfall ?? 0) }
  ], 2);

  // 2. Connected Demo Bank & Audit Ledger
  canvas.addSectionHeader(
    '2. Connected Bank Account & Live Sync Reconciliation',
    connectedBank?.isConnected ? 'LIVE CONNECTED' : 'NOT CONNECTED'
  );

  if (connectedBank?.isConnected) {
    canvas.addKeyValuePairs([
      { label: 'Bank Institution', value: connectedBank.bankName || 'Nexus Demo Bank', bold: true },
      { label: 'Account Holder / Number', value: `${sanitizePdfText(connectedBank.accountHolderName, 'Holder')} (${sanitizePdfText(connectedBank.accountNumberMasked, '****')})` },
      { label: 'Account Type', value: String(connectedBank.accountType || 'Checking').toUpperCase() },
      { label: 'Reported Bank Balance', value: formatPdfINR(connectedBank.reportedBalance), bold: true, color: [0.02, 0.47, 0.34] },
      { label: 'Last Synced At', value: connectedBank.lastSyncedAt || 'Just synced' },
      { label: 'Synced Feed Totals', value: `${connectedBank.syncedTransactionsCount || bankAudit.length} txns (In: ${formatPdfINR(connectedBank.bankInflowTotal)} / Out: ${formatPdfINR(connectedBank.bankOutflowTotal)})` },
      { label: 'Categorized Imports', value: `${connectedBank.importedIncomeCount || 0} income, ${connectedBank.importedExpenseCount || 0} expenses, ${connectedBank.reconciledBillsCount || 0} reconciled bills` },
      { label: 'Excluded Non-Income Credits', value: `${connectedBank.excludedNonIncomeCount || 0} item(s) (${formatPdfINR(connectedBank.excludedNonIncomeTotal || 0)})` }
    ], 2);

    canvas.addMonoTable(
      [
        { key: 'date', header: 'DATE', width: 11 },
        { key: 'title', header: 'BANK TRANSACTION DESCRIPTION', width: 32 },
        { key: 'direction', header: 'DIR', width: 7 },
        { key: 'classification', header: 'SYNC CLASSIFICATION', width: 20 },
        { key: 'amount', header: 'AMOUNT', width: 15, alignRight: true }
      ],
      bankAudit.slice(0, 40).map(tx => ({
        date: String(tx.txDate || tx.date || '').slice(0, 10) || '-',
        title: tx.title || tx.merchantOrSender || 'Bank Entry',
        direction: String(tx.direction || '').toUpperCase(),
        classification: String(tx.classification || 'posted'),
        amount: formatPdfINR(tx.amount)
      })),
      'No synced bank transactions recorded.'
    );
  } else {
    canvas.addParagraph('No external or Nexus Demo Bank account is currently linked. Connect an account via Demo Bank Portal or Settings -> Connected Bank to sync live feeds.', {
      color: [0.42, 0.48, 0.57]
    });
  }

  // 3. Financial Health Score Indicators
  canvas.addSectionHeader('3. Financial Health Diagnostics (6 Core Pillars)');
  const healthRows = Object.values(health?.indicators || {}).map(ind => ({
    label: ind.label || '-',
    value: ind.value || '-',
    status: String(ind.status || '-').toUpperCase().replace(/_/g, ' ')
  }));
  canvas.addMonoTable(
    [
      { key: 'label', header: 'HEALTH INDICATOR', width: 36 },
      { key: 'value', header: 'MEASURED READING', width: 32 },
      { key: 'status', header: 'RATING', width: 16 }
    ],
    healthRows,
    'Add income and expense entries to unlock health indicators.'
  );

  // 4. Category Breakdown & Monthly Trends
  canvas.addSectionHeader('4. Spending Intelligence, Category Breakdown & Monthly Trends');
  const essDisc = spending?.essentialVsDiscretionary || {};
  canvas.addKeyValuePairs([
    { label: 'Essential Paid Spend', value: `${formatPdfINR(essDisc.essentialAmount || 0)} (${essDisc.essentialPct || 0}%)` },
    { label: 'Discretionary Paid Spend', value: `${formatPdfINR(essDisc.discretionaryAmount || 0)} (${essDisc.discretionaryPct || 0}%)` },
    { label: 'Monthly Recurring Total', value: formatPdfINR(spending?.monthlyRecurringTotal || 0) },
    { label: 'Highest Spending Category', value: overview.highestSpendingCategory ? `${overview.highestSpendingCategory.category} (${formatPdfINR(overview.highestSpendingCategory.amount)})` : 'None' }
  ], 2);

  canvas.addMonoTable(
    [
      { key: 'category', header: 'CATEGORY', width: 22 },
      { key: 'paid', header: 'PAID ACTUAL', width: 16, alignRight: true },
      { key: 'unpaid', header: 'UNPAID BILLS', width: 16, alignRight: true },
      { key: 'total', header: 'COMMITTED', width: 16, alignRight: true },
      { key: 'share', header: 'SHARE', width: 8, alignRight: true }
    ],
    (spending?.categoryBreakdown || []).map(cat => ({
      category: cat.category,
      paid: formatPdfINR(cat.paidAmount),
      unpaid: formatPdfINR(cat.unpaidAmount),
      total: formatPdfINR(cat.totalAmount ?? cat.totalCommitted),
      share: `${cat.percentage ?? 0}%`
    })),
    'No category spending recorded in this period.'
  );

  canvas.addMonoTable(
    [
      { key: 'month', header: 'MONTH', width: 16 },
      { key: 'income', header: 'ACTUAL INCOME', width: 16, alignRight: true },
      { key: 'paid', header: 'PAID SPEND', width: 16, alignRight: true },
      { key: 'unpaid', header: 'UNPAID BILLS', width: 15, alignRight: true },
      { key: 'savings', header: 'NET SAVINGS', width: 15, alignRight: true },
      { key: 'mom', header: 'MOM%', width: 9, alignRight: true }
    ],
    (spending?.monthlyTrends || []).map(m => ({
      month: m.label || m.month,
      income: formatPdfINR(m.actualIncome),
      paid: formatPdfINR(m.actualExpenses),
      unpaid: formatPdfINR(m.unpaidExpenses),
      savings: formatPdfINR(m.netSavings),
      mom: m.expenseMoMChangePct !== null && m.expenseMoMChangePct !== undefined ? `${m.expenseMoMChangePct > 0 ? '+' : ''}${m.expenseMoMChangePct}%` : 'Base'
    })),
    'No monthly trend data available.'
  );

  // 5. Smart Time-Gated Prioritized Unpaid Bills
  canvas.addSectionHeader(
    '5. Smart Bill Prioritization (Time-Gated Urgency)',
    `${prioritizedBills.length} Unpaid Bill(s)`
  );
  canvas.addMonoTable(
    [
      { key: 'rank', header: '#', width: 4 },
      { key: 'tier', header: 'TIER', width: 9 },
      { key: 'due', header: 'DUE DATE', width: 11 },
      { key: 'title', header: 'BILL / OBLIGATION', width: 28 },
      { key: 'category', header: 'CATEGORY', width: 15 },
      { key: 'amount', header: 'AMOUNT', width: 15, alignRight: true }
    ],
    prioritizedBills.map((b, idx) => ({
      rank: `${idx + 1}`,
      tier: String(b.priority || b.priorityLevel || 'low').toUpperCase(),
      due: String(b.dueDate || '').slice(0, 10) || '-',
      title: b.title || 'Bill',
      category: b.category || 'General',
      amount: formatPdfINR(b.amount)
    })),
    'All bills are paid - zero unpaid obligations remaining.'
  );

  // 6. 30-Day Daily Cash-Flow Forecast & Lean-Week Savings
  canvas.addSectionHeader(
    '6. 30-Day Cash-Flow Forecast & Lean-Week Reserve',
    `Scenario: ${String(prefs.defaultScenario || 'expected').toUpperCase()}`
  );
  const forecastSeries = Array.isArray(standardForecast?.forecast) ? standardForecast.forecast : [];
  canvas.addKeyValuePairs([
    { label: 'Starting Cash Projection', value: formatPdfINR(standardForecast?.startingBalance ?? overview.availableCash ?? 0) },
    { label: 'Lowest Projected Balance', value: formatPdfINR(standardForecast?.minimumBalance ?? standardForecast?.minBalance ?? 0), bold: true },
    { label: 'Day 30 Ending Balance', value: formatPdfINR(standardForecast?.endingAfterPaymentBalance ?? standardForecast?.endBalance ?? 0), bold: true },
    { label: 'Buffer Breach Risk Days', value: `${standardForecast?.daysBelowBuffer ?? standardForecast?.breachDays ?? 0} day(s) | First Breach: ${standardForecast?.firstLowBufferDate || 'None'}` },
    { label: 'Lean-Week Reserve Balance', value: formatPdfINR(leanReserve.currentDesignatedReserve || 0) },
    { label: 'Lean Reserve Target / Progress', value: `${formatPdfINR(leanReserve.targetReserve ?? 0)} (${leanReserve.progressPct ?? 0}% funded | ${formatPdfINR(leanReserve.weeklyDeficit ?? 0)}/wk deficit)` }
  ], 2);

  // Sample forecast checkpoints (every 3 days + day 1 + day 30 + any event day)
  const checkpointRows = forecastSeries.filter((pt, idx) => {
    const hasActivity = Number(pt.dayIncomeTotal || 0) > 0 || Number(pt.dayBillTotal || 0) > 0 || Boolean(pt.isBelowBuffer);
    return idx === 0 || idx === forecastSeries.length - 1 || idx % 3 === 0 || hasActivity;
  }).slice(0, 22);

  canvas.addMonoTable(
    [
      { key: 'day', header: 'DAY', width: 5 },
      { key: 'date', header: 'DATE', width: 11 },
      { key: 'beforePay', header: 'BEFORE PAYMENT', width: 17, alignRight: true },
      { key: 'inflow', header: 'INFLOW(+)', width: 15, alignRight: true },
      { key: 'outflow', header: 'OUTFLOW(-)', width: 15, alignRight: true },
      { key: 'afterPay', header: 'AFTER PAYMENT', width: 17, alignRight: true },
      { key: 'flag', header: 'STATUS', width: 7 }
    ],
    checkpointRows.map(pt => ({
      day: `D${pt.dayIndex ?? pt.dayOffset ?? 0}`,
      date: String(pt.date || '').slice(0, 10),
      beforePay: formatPdfINR(pt.beforePaymentBalance ?? pt.balance),
      inflow: Number(pt.dayIncomeTotal || 0) > 0 ? `+${formatPdfINR(pt.dayIncomeTotal)}` : '-',
      outflow: Number(pt.dayBillTotal || 0) > 0 ? `-${formatPdfINR(pt.dayBillTotal)}` : '-',
      afterPay: formatPdfINR(pt.afterPaymentBalance ?? pt.balance),
      flag: pt.isNegative ? 'NEG' : (pt.isBelowBuffer ? 'LOWBUF' : 'SAFE')
    })),
    'Forecast series unavailable.'
  );

  // 7. Complete Income Ledger
  canvas.addSectionHeader('7. Complete Income Ledger', `${incomes.length} Record(s)`);
  canvas.addMonoTable(
    [
      { key: 'date', header: 'DATE', width: 11 },
      { key: 'title', header: 'INCOME SOURCE / DESCRIPTION', width: 34 },
      { key: 'source', header: 'CATEGORY', width: 15 },
      { key: 'status', header: 'STATUS', width: 11 },
      { key: 'amount', header: 'AMOUNT', width: 15, alignRight: true }
    ],
    incomes.map(inc => ({
      date: String(inc.actualDate || inc.expectedDate || '').slice(0, 10) || '-',
      title: inc.title || 'Income',
      source: inc.source || 'Client',
      status: String(inc.status || 'expected').toUpperCase(),
      amount: formatPdfINR(inc.amount)
    })),
    'No income entries recorded.'
  );

  // 8. Complete Expenses & Bills Ledger
  canvas.addSectionHeader('8. Complete Expenses & Bills Ledger', `${expenses.length} Record(s)`);
  canvas.addMonoTable(
    [
      { key: 'date', header: 'DATE', width: 11 },
      { key: 'title', header: 'EXPENSE / BILL TITLE', width: 32 },
      { key: 'category', header: 'CATEGORY', width: 16 },
      { key: 'status', header: 'STATUS', width: 9 },
      { key: 'amount', header: 'AMOUNT', width: 15, alignRight: true }
    ],
    expenses.map(exp => ({
      date: String(exp.paidDate || exp.dueDate || '').slice(0, 10) || '-',
      title: exp.title || 'Expense',
      category: exp.category || 'General',
      status: String(exp.status || 'unpaid').toUpperCase(),
      amount: formatPdfINR(exp.amount)
    })),
    'No expense or bill entries recorded.'
  );

  // 9. Uploaded Bank Statements & AI Financial Insights
  canvas.addSectionHeader(
    '9. AI Insights & Uploaded Statement Audits',
    `${statements.length} Statement(s)`
  );
  if (statements.length > 0) {
    canvas.addMonoTable(
      [
        { key: 'name', header: 'STATEMENT FILE', width: 34 },
        { key: 'type', header: 'TYPE', width: 6 },
        { key: 'rows', header: 'ROWS', width: 7, alignRight: true },
        { key: 'credits', header: 'CREDITS', width: 16, alignRight: true },
        { key: 'debits', header: 'DEBITS', width: 16, alignRight: true }
      ],
      statements.map(st => ({
        name: st.fileName || 'Statement',
        type: String(st.fileType || 'csv').toUpperCase(),
        rows: `${st.summary?.totalRows || 0}`,
        credits: formatPdfINR(st.summary?.totalCredits || 0),
        debits: formatPdfINR(st.summary?.totalDebits || 0)
      }))
    );
  }

  const insightSections = insights?.sections || {};
  const combinedInsights = [
    ...(insightSections.spendingPatterns || []).map(s => `[Pattern] ${s}`),
    ...(insightSections.savingsOpportunities || []).map(s => `[Savings] ${s}`),
    ...(insightSections.overspendingWarnings || []).map(s => `[Warning] ${s}`),
    ...(insightSections.cashFlowRisks || []).map(s => `[Cash Risk] ${s}`),
    ...(insightSections.recommendations || []).map(s => `[Action] ${s}`)
  ];
  canvas.addBulletList(combinedInsights, 'No AI recommendations generated yet.');

  return canvas.buildBuffer(generatedAtIso);
}

export default {
  sanitizePdfText,
  formatPdfINR,
  generateFinancialReportPdfBuffer
};
