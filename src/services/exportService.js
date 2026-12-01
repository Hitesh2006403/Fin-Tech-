/**
 * UNCERTAIN INCOME PLANNER — CSV EXPORT SERVICE
 */

export function exportTransactionsCSV(incomes = [], expenses = []) {
  const rows = [
    ['Type', 'Title', 'Category / Source', 'Amount (INR)', 'Scheduled / Due Date', 'Status', 'Essential', 'Notes']
  ];

  incomes.forEach(inc => {
    rows.push([
      'Income',
      `"${inc.title.replace(/"/g, '""')}"`,
      `"${(inc.source || 'Income').replace(/"/g, '""')}"`,
      inc.amount,
      inc.expectedDate || '',
      inc.status,
      'N/A',
      `"${(inc.notes || '').replace(/"/g, '""')}"`
    ]);
  });

  expenses.forEach(exp => {
    rows.push([
      'Expense',
      `"${exp.title.replace(/"/g, '""')}"`,
      `"${(exp.category || 'Expense').replace(/"/g, '""')}"`,
      exp.amount,
      exp.dueDate || '',
      exp.status,
      exp.isEssential ? 'Yes' : 'No',
      `"${(exp.notes || '').replace(/"/g, '""')}"`
    ]);
  });

  const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(e => e.join(',')).join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `uncertain_income_planner_transactions_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function exportForecastCSV(forecastData = []) {
  const rows = [
    ['Date', 'Projected Closing Balance (INR)', 'Income Events', 'Expense Events', 'Safety Status']
  ];

  forecastData.forEach(day => {
    const incomeStr = day.incomes ? day.incomes.map(i => `${i.title} (+₹${i.amount})`).join('; ') : '';
    const expenseStr = day.expenses ? day.expenses.map(e => `${e.title} (-₹${e.amount})`).join('; ') : '';
    rows.push([
      day.date,
      day.closingBalance,
      `"${incomeStr.replace(/"/g, '""')}"`,
      `"${expenseStr.replace(/"/g, '""')}"`,
      day.status
    ]);
  });

  const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(e => e.join(',')).join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `cashflow_forecast_summary_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Triggers a browser download for a Blob (PDF/CSV) with automatic object URL cleanup.
 */
export function triggerBlobDownload(blob, fileName = 'finsight-final-report.pdf') {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sanitizeAsciiPdf(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const cleaned = String(value)
    .replace(/₹/g, 'Rs. ')
    .replace(/[→]/g, '->')
    .replace(/[•·]/g, '-')
    .replace(/[—–]/g, '-')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function escapePdfString(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function formatAsciiINR(amount) {
  const n = Number(amount || 0);
  if (!Number.isFinite(n)) return 'Rs. 0';
  return `${n < 0 ? '-' : ''}Rs. ${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;
}

/**
 * Client-side binary PDF 1.4 generator used only for Guest / offline sessions
 * when backend /api/reports/financial-pdf is unavailable.
 */
export function exportFinalFinancialPDF({
  user = {},
  analysis = {},
  insights = null,
  incomes = [],
  expenses = [],
  bankConnection = null,
  fileName = `finsight-final-financial-report-${new Date().toISOString().slice(0, 10)}.pdf`
} = {}) {
  const overview = analysis?.overview || {};
  const connected = analysis?.connectedBank || bankConnection || {};
  const health = analysis?.financialHealth || {};
  const bills = expenses.filter(e => e.status !== 'paid');

  const lines = [
    'FINSIGHT - COMPLETE FINAL FINANCIAL REPORT',
    `Account: ${sanitizeAsciiPdf(user.name, 'Guest User')} (${sanitizeAsciiPdf(user.email, 'guest@finsight.local')})`,
    `Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`,
    '----------------------------------------------------------------------------',
    '1. LIQUIDITY & HEALTH SUMMARY',
    `Available Cash: ${formatAsciiINR(overview.availableCash)} | Safe-to-Spend Today: ${formatAsciiINR(overview.safeToSpendToday)}`,
    `Verified Income: ${formatAsciiINR(overview.totalIncomeActual)} | Paid Expenses: ${formatAsciiINR(overview.totalExpensesActual)}`,
    `Net Savings: ${formatAsciiINR(overview.netSavings)} | Unpaid Bills: ${formatAsciiINR(overview.unpaidExpensesTotal)}`,
    `Safety Buffer: ${formatAsciiINR(overview.safetyBuffer)} | Health Score: ${health.overallScore ?? 'N/A'}`,
    '----------------------------------------------------------------------------',
    '2. CONNECTED BANK',
    connected.isConnected || connected.status === 'connected'
      ? `${sanitizeAsciiPdf(connected.bankName, 'Nexus Demo Bank')} (${sanitizeAsciiPdf(connected.accountNumberMasked, '****')}) - Balance: ${formatAsciiINR(connected.reportedBalance)}`
      : 'No connected bank account.',
    '----------------------------------------------------------------------------',
    `3. INCOMES (${incomes.length})`,
    ...(incomes.slice(0, 35).map(i => `${i.actualDate || i.expectedDate || '-'} | ${sanitizeAsciiPdf(i.title, 'Income')} | ${i.status} | ${formatAsciiINR(i.amount)}`)),
    '----------------------------------------------------------------------------',
    `4. EXPENSES & BILLS (${expenses.length}, Unpaid: ${bills.length})`,
    ...(expenses.slice(0, 45).map(e => `${e.paidDate || e.dueDate || '-'} | ${sanitizeAsciiPdf(e.title, 'Expense')} (${sanitizeAsciiPdf(e.category, 'General')}) | ${e.status} | ${formatAsciiINR(e.amount)}`)),
    '----------------------------------------------------------------------------',
    '5. AI RECOMMENDATIONS',
    ...((insights?.sections?.recommendations || []).map(r => `- ${sanitizeAsciiPdf(r)}`))
  ];

  // Paginate lines (52 lines per page)
  const pages = [];
  for (let i = 0; i < lines.length; i += 52) {
    pages.push(lines.slice(i, i + 52));
  }
  if (pages.length === 0) pages.push(['FinSight Financial Report']);

  const objs = new Map();
  objs.set(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
  let nextId = 4;
  const pageIds = [];

  pages.forEach((pageLines, idx) => {
    const ops = [];
    let y = 800;
    pageLines.forEach((ln, lineIdx) => {
      const safe = escapePdfString(sanitizeAsciiPdf(ln, ' '));
      ops.push(`BT /F1 ${lineIdx === 0 && idx === 0 ? 11 : 8.5} Tf 40 ${y.toFixed(1)} Td (${safe.slice(0, 92)}) Tj ET`);
      y -= 14;
    });
    ops.push(`BT /F1 8 Tf 40 28 Td (FinSight Report - Page ${idx + 1} of ${pages.length}) Tj ET`);
    const stream = ops.join('\n');
    const contentId = nextId++;
    const pageId = nextId++;
    objs.set(contentId, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    objs.set(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  });

  objs.set(2, `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  objs.set(1, '<< /Type /Catalog /Pages 2 0 R >>');

  const maxId = nextId - 1;
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id <= maxId; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objs.get(id)}\nendobj\n`;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= maxId; id++) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  const bytes = new TextEncoder().encode(pdf);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  triggerBlobDownload(blob, fileName);
  return { fileName, clientGenerated: true };
}

