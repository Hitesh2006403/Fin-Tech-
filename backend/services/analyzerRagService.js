import { formatINR } from './financialService.js';
import { normalizeLanguage } from './i18nService.js';

const CATEGORY_QUERY_MAP = [
  { key: 'Food', knLabel: 'ಆಹಾರ (Food)', regex: /\b(food|lunch|dinner|breakfast|meal|restaurant|cafe|zomato|swiggy|tiffin|snack)\b|ಆಹಾರ|ಊಟ|ತಿಂಡಿ|ಕಾಫಿ|ಭೋಜನ|ಹೋಟೆಲ್/i },
  { key: 'Groceries', knLabel: 'ದಿನಸಿ (Groceries)', regex: /\b(grocer|kirana|vegetable|fruit|milk|ration|supermarket)\b|ದಿನಸಿ|ಕಿರಾಣಿ|ತರಕಾರಿ|ಹಾಲು/i },
  { key: 'Rent', knLabel: 'ಬಾಡಿಗೆ (Rent)', regex: /\b(rent|housing|flat|lease|pg|hostel)\b|ಬಾಡಿಗೆ|ಮನೆ ಬಾಡಿಗೆ/i },
  { key: 'Utilities', knLabel: 'ಉಪಯುಕ್ತತೆ ಬಿಲ್‌ಗಳು (Utilities)', regex: /\b(utilit|electric|bescom|water|gas|internet|wifi|broadband|recharge)\b|ವಿದ್ಯುತ್|ಕರೆಂಟ್|ನೀರು|ಗ್ಯಾಸ್|ಇಂಟರ್ನೆಟ್/i },
  { key: 'Transport', knLabel: 'ಸಾರಿಗೆ (Transport)', regex: /\b(transport|travel|bus|metro|cab|uber|ola|auto|petrol|diesel|fuel|train|ticket)\b|ಸಾರಿಗೆ|ಪ್ರಯಾಣ|ಬಸ್|ಮೆಟ್ರೋ|ಆಟೋ|ಪೆಟ್ರೋಲ್/i },
  { key: 'Shopping', knLabel: 'ಶಾಪಿಂಗ್ (Shopping)', regex: /\b(shop|shopping|clothes|amazon|flipkart|mall|apparel)\b|ಶಾಪಿಂಗ್|ಖರೀದಿ|ಬಟ್ಟೆ/i },
  { key: 'Medical', knLabel: 'ವೈದ್ಯಕೀಯ (Medical)', regex: /\b(medical|doctor|hospital|medicine|pharmacy|health|clinic)\b|ವೈದ್ಯ|ಆಸ್ಪತ್ರೆ|ಔಷಧಿ|ಆರೋಗ್ಯ/i },
  { key: 'EMI or loan', knLabel: 'ಇಎಂಐ / ಸಾಲ (EMI or loan)', regex: /\b(emi|loan|installment|mortgage)\b|ಇಎಂಐ|ಕಂತು|ಸಾಲ/i },
  { key: 'Insurance', knLabel: 'ವಿಮೆ (Insurance)', regex: /\b(insur|policy|lic|premium)\b|ವಿಮೆ/i },
  { key: 'Subscriptions', knLabel: 'ಚಂದಾದಾರಿಕೆಗಳು (Subscriptions)', regex: /\b(subscri|ott|netflix|spotify|prime|youtube)\b|ಚಂದಾ|ಸಬ್‌ಸ್ಕ್ರಿಪ್ಷನ್/i },
  { key: 'Education', knLabel: 'ಶಿಕ್ಷಣ (Education)', regex: /\b(educat|course|tuition|school|college|book|exam)\b|ಶಿಕ್ಷಣ|ಶಾಲೆ|ಕಾಲೇಜು|ಪುಸ್ತಕ/i },
  { key: 'Other', knLabel: 'ಇತರೆ (Other)', regex: /\b(other|misc|miscellaneous)\b|ಇತರೆ/i }
];

const KANNADA_QUERY_EXPANSIONS = [
  [/ಆಹಾರ|ಊಟ|ತಿಂಡಿ|ಕಾಫಿ|ಹೋಟೆಲ್/i, 'food lunch dinner groceries'],
  [/ದಿನಸಿ|ಕಿರಾಣಿ|ತರಕಾರಿ/i, 'groceries'],
  [/ಬಾಡಿಗೆ/i, 'rent'],
  [/ವಿದ್ಯುತ್|ಕರೆಂಟ್|ನೀರು|ಬಿಲ್/i, 'utilities electricity water bill'],
  [/ಸಾರಿಗೆ|ಪ್ರಯಾಣ|ಬಸ್|ಆಟೋ|ಪೆಟ್ರೋಲ್/i, 'transport travel fuel'],
  [/ಶಾಪಿಂಗ್|ಬಟ್ಟೆ|ಖರೀದಿ/i, 'shopping'],
  [/ವೈದ್ಯ|ಆಸ್ಪತ್ರೆ|ಔಷಧಿ|ಆರೋಗ್ಯ/i, 'medical health score'],
  [/ಉಳಿತಾಯ|ಸುರಕ್ಷಿತ|ಬ್ಯಾಲೆನ್ಸ್|ನಗದು/i, 'savings safe to spend buffer available cash'],
  [/ಆದಾಯ|ಸಂಬಳ|ಗಳಿಕೆ/i, 'income salary revenue'],
  [/ಬ್ಯಾಂಕ್|ಖಾತೆ|ಸಿಂಕ್/i, 'connected bank sync balance'],
  [/ಖರ್ಚು|ವೆಚ್ಚ/i, 'expense spending total'],
  [/ತಿಂಗಳು/i, 'month monthly']
];

function expandMultilingualQuery(query) {
  const base = String(query || '').trim();
  const extra = [];
  for (const [pattern, expansion] of KANNADA_QUERY_EXPANSIONS) {
    if (pattern.test(base)) extra.push(expansion);
  }
  return extra.length > 0 ? `${base} ${extra.join(' ')}` : base;
}

function localizeCategoryDisplay(cat, lang) {
  if (lang !== 'kn') return cat;
  const hit = CATEGORY_QUERY_MAP.find(c => c.key.toLowerCase() === String(cat || '').toLowerCase());
  return hit ? hit.knLabel : cat;
}

/**
 * Splits text into overlapping semantic chunks (adapted from Financial-Analyzer chunking pattern).
 */
export function splitIntoChunks(text, { chunkSize = 900, chunkOverlap = 150, source = 'finsight' } = {}) {
  const cleaned = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return [];

  const chunks = [];
  let start = 0;
  let index = 0;
  while (start < cleaned.length) {
    const end = Math.min(cleaned.length, start + chunkSize);
    const slice = cleaned.slice(start, end).trim();
    if (slice) {
      chunks.push({
        id: `${source}_chunk_${index++}`,
        source,
        text: slice
      });
    }
    if (end >= cleaned.length) break;
    start = Math.max(start + 1, end - chunkOverlap);
  }
  return chunks;
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0C80-\u0CFF]+/gi, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2);
}

/**
 * Lightweight deterministic TF-IDF vector retriever for RAG over verified FinSight records + uploaded statements.
 */
export function retrieveRelevantChunks(chunks, query, topK = 5) {
  if (!Array.isArray(chunks) || chunks.length === 0) return [];
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return chunks.slice(0, topK);

  const docCount = chunks.length;
  const docFreq = new Map();
  const tokenizedDocs = chunks.map(ch => {
    const toks = tokenize(ch.text);
    const unique = new Set(toks);
    for (const t of unique) {
      docFreq.set(t, (docFreq.get(t) || 0) + 1);
    }
    return toks;
  });

  const scored = chunks.map((chunk, idx) => {
    const toks = tokenizedDocs[idx];
    if (toks.length === 0) return { chunk, score: 0 };
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);

    let score = 0;
    for (const q of queryTokens) {
      const freq = tf.get(q) || 0;
      if (freq > 0) {
        const idf = Math.log(1 + docCount / (1 + (docFreq.get(q) || 0)));
        score += (1 + Math.log(freq)) * idf;
      }
    }
    return { chunk, score };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(item => ({ ...item.chunk, score: Math.round(item.score * 100) / 100 }));
}

function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length || vecA.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    const a = Number(vecA[i]) || 0;
    const b = Number(vecB[i]) || 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

async function fetchHuggingFaceEmbeddings(texts) {
  const env = typeof process !== 'undefined' ? (process.env || {}) : {};
  const hfKey = (env.HF_API_KEY || '').trim();
  if (!hfKey || !Array.isArray(texts) || texts.length === 0) return null;

  const model = (env.HF_EMBEDDING_MODEL || 'sentence-transformers/all-MiniLM-L6-v2').trim();
  const endpoint = `https://router.huggingface.co/hf-inference/models/${model}/pipeline/feature-extraction`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${hfKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      inputs: texts.map(t => String(t || '').slice(0, 1000)),
      options: { wait_for_model: true }
    })
  });
  if (!response.ok) {
    throw new Error(`HuggingFace embeddings failed with status ${response.status}`);
  }
  const data = await response.json();
  return Array.isArray(data) && data.length === texts.length ? data : null;
}

/**
 * Hybrid RAG retriever: uses HuggingFace dense embeddings when HF_API_KEY is configured,
 * falling back seamlessly to deterministic TF-IDF retrieval.
 */
export async function retrieveRelevantChunksHybrid(chunks, query, topK = 5) {
  if (!Array.isArray(chunks) || chunks.length === 0) return { chunks: [], retrievalMode: 'tfidf-deterministic' };

  const env = typeof process !== 'undefined' ? (process.env || {}) : {};
  const hfKey = (env.HF_API_KEY || '').trim();
  if (hfKey && chunks.length <= 24) {
    try {
      const inputs = [query, ...chunks.map(c => c.text)];
      const vectors = await fetchHuggingFaceEmbeddings(inputs);
      if (vectors && Array.isArray(vectors[0])) {
        const queryVec = vectors[0];
        const ranked = chunks.map((chunk, idx) => ({
          ...chunk,
          score: Math.round(cosineSimilarity(queryVec, vectors[idx + 1]) * 1000) / 1000
        }));
        ranked.sort((a, b) => b.score - a.score);
        return {
          chunks: ranked.slice(0, topK),
          retrievalMode: 'huggingface-semantic'
        };
      }
    } catch (hfErr) {
      console.warn('[Analyzer HF Embeddings Fallback]:', hfErr.message);
    }
  }

  return {
    chunks: retrieveRelevantChunks(chunks, query, topK),
    retrievalMode: 'tfidf-deterministic'
  };
}

/**
 * Builds structured verified financial chunks from authoritative backend analysis.
 */
export function buildVerifiedContextChunks(analysis, statements = []) {
  const { meta, overview, spendingIntelligence, financialHealth, records, connectedBank } = analysis;
  const chunks = [];

  if (connectedBank?.isConnected || (connectedBank?.syncedTransactionsCount || 0) > 0) {
    const bankTxLines = (connectedBank.recentTransactions || [])
      .map(tx => `BankTx | ${tx.txDate} | ${tx.title} | ${tx.category} | ${tx.classification} | ${tx.direction === 'credit' ? '+' : '-'}${formatINR(tx.amount)}`)
      .join('\n');
    chunks.push({
      id: 'ctx_connected_bank',
      source: 'connected_bank',
      text: [
        `Connected Simulated Bank Account: ${connectedBank.bankName || 'Nexus Demo Bank'} (${connectedBank.accountType || 'Checking'}, Account ${connectedBank.accountNumberMasked || ''}, Holder: ${connectedBank.accountHolderName || 'User'}).`,
        `Verified Bank Reported Balance: ${formatINR(connectedBank.reportedBalance)}.`,
        `Pre-history bank baseline offset: ${formatINR(connectedBank.openingReconciliationBalance)}.`,
        `Last Sync: ${connectedBank.lastSyncedAt || 'N/A'}.`,
        `Synced Transactions: ${connectedBank.syncedTransactionsCount} total (${connectedBank.importedIncomeCount} income payouts, ${connectedBank.importedExpenseCount} expenses, ${connectedBank.reconciledBillsCount} matched manual bills, ${connectedBank.excludedNonIncomeCount} non-income refunds/transfers excluded totaling ${formatINR(connectedBank.excludedNonIncomeTotal)}).`,
        bankTxLines ? `Recent Synced Bank Ledger:\n${bankTxLines}` : ''
      ].filter(Boolean).join(' ')
    });
  }

  chunks.push({
    id: 'ctx_overview',
    source: 'finsight_overview',
    text: [
      `Financial Overview (${meta.timezone}, as of ${meta.currentDateStr}):`,
      `Actual Received Income: ${formatINR(overview.totalIncomeActual)}.`,
      `Actual Paid Expenses (net of refunds): ${formatINR(overview.totalExpensesActual)}.`,
      `Net Savings: ${formatINR(overview.netSavings)}.`,
      `Savings Rate: ${overview.savingsRate !== null ? `${overview.savingsRate}%` : 'Insufficient income'}.`,
      `Expense-to-Income Ratio: ${overview.expenseToIncomeRatio !== null ? `${overview.expenseToIncomeRatio}%` : 'Insufficient income'}.`,
      `Monthly Average Expenses: ${formatINR(overview.monthlyAverageExpenses)}. Daily Average Expenses: ${formatINR(overview.dailyAverageExpenses)}.`,
      `Monthly Surplus/Deficit: ${formatINR(overview.monthlySurplusOrDeficit)}.`,
      `Available Liquid Cash: ${formatINR(overview.availableCash)}. Safety Buffer Target: ${formatINR(overview.safetyBuffer)}. Safe-to-Spend Today: ${formatINR(overview.safeToSpendToday)}.`
    ].join(' ')
  });

  chunks.push({
    id: 'ctx_pipeline_liabilities',
    source: 'finsight_pipeline',
    text: [
      `Upcoming Pipeline & Unpaid Commitments:`,
      `Confirmed Future Income: ${formatINR(overview.confirmedIncomeTotal)}. Uncertain Pipeline Income: ${formatINR(overview.uncertainIncomeTotal)}.`,
      `Unpaid Bills Total: ${formatINR(overview.unpaidExpensesTotal)}. Overdue Bills Total: ${formatINR(overview.overdueExpensesTotal)} across ${meta.recordCounts.overdueExpenses} overdue bill(s).`,
      `Projected Shortfall in Horizon: ${formatINR(overview.projectedShortfall)}.`
    ].join(' ')
  });

  if (spendingIntelligence.categoryBreakdown.length > 0) {
    const catSummary = spendingIntelligence.categoryBreakdown
      .map(c => `${c.category}: ${formatINR(c.amount)} (${c.percentage}%, ${c.count} items, paid ${formatINR(c.paidAmount)}, unpaid ${formatINR(c.unpaidAmount)})`)
      .join('; ');
    chunks.push({
      id: 'ctx_categories',
      source: 'finsight_categories',
      text: `Category-Wise Spending Breakdown (highest category: ${overview.highestSpendingCategory?.category || 'None'} at ${formatINR(overview.highestSpendingCategory?.amount || 0)}): ${catSummary}. Essential vs Discretionary split: Essential ${formatINR(spendingIntelligence.essentialVsDiscretionary.essentialAmount)} (${spendingIntelligence.essentialVsDiscretionary.essentialPct}%), Discretionary ${formatINR(spendingIntelligence.essentialVsDiscretionary.discretionaryAmount)} (${spendingIntelligence.essentialVsDiscretionary.discretionaryPct}%).`
    });
  }

  if (spendingIntelligence.monthlyTrends.length > 0) {
    const trendText = spendingIntelligence.monthlyTrends
      .map(m => `${m.label}: Income ${formatINR(m.actualIncome)}, Paid Expenses ${formatINR(m.actualExpenses)}, Unpaid ${formatINR(m.unpaidExpenses)}, Net Savings ${formatINR(m.netSavings)}`)
      .join('; ');
    chunks.push({
      id: 'ctx_monthly_trends',
      source: 'finsight_trends',
      text: `Monthly Cash-Flow Trends: ${trendText}. Latest Month-over-Month direction: ${spendingIntelligence.spendingChanges.direction} (${formatINR(spendingIntelligence.spendingChanges.deltaAmount)}).`
    });
  }

  if (spendingIntelligence.recurringExpenses.length > 0 || spendingIntelligence.unusualExpenses.length > 0) {
    const recText = spendingIntelligence.recurringExpenses
      .map(r => `${r.title} (${r.category}): ${formatINR(r.amount)} ${r.frequency}`)
      .join('; ');
    const unusualText = spendingIntelligence.unusualExpenses
      .map(u => `${u.title} (${u.category}): ${formatINR(u.amount)} — ${u.reason}`)
      .join('; ');
    chunks.push({
      id: 'ctx_patterns_anomalies',
      source: 'finsight_anomalies',
      text: `Recurring Commitments (est. ${formatINR(spendingIntelligence.monthlyRecurringTotal)}/mo): ${recText || 'None detected'}. Unusual Expenses Detected: ${unusualText || 'None detected'}.`
    });
  }

  chunks.push({
    id: 'ctx_health',
    source: 'finsight_health',
    text: `Financial Health Score: ${financialHealth.overallScore !== null ? `${financialHealth.overallScore}/100 (${financialHealth.status})` : 'Insufficient data'}. ` +
      Object.values(financialHealth.indicators).map(ind => `${ind.label}: ${ind.value} [${ind.status}]`).join('; ')
  });

  if (records?.expenses?.length > 0 || records?.incomes?.length > 0) {
    const txLines = [
      ...(records.incomes || []).slice(0, 20).map(i => `Income | ${i.effectiveDate || 'undated'} | ${i.title} | ${formatINR(i.amount)} | ${i.status}`),
      ...(records.expenses || []).slice(0, 30).map(e => `Expense | ${e.effectiveDate || 'undated'} | ${e.title} | ${e.category} | ${formatINR(e.amount)} | ${e.status}`)
    ].join('\n');
    chunks.push(...splitIntoChunks(txLines, { chunkSize: 800, chunkOverlap: 100, source: 'finsight_records' }));
  }

  for (const stmt of statements || []) {
    if (stmt?.extractedText) {
      chunks.push(...splitIntoChunks(
        `Statement ${stmt.fileName} (${stmt.fileType.toUpperCase()}):\n${stmt.extractedText}`,
        { chunkSize: 900, chunkOverlap: 150, source: `statement:${stmt.fileName}` }
      ));
    }
  }

  return chunks;
}

/**
 * Generates grounded deterministic Personal Finance Insights strictly from backend calculations.
 */
export function generateDeterministicInsights(analysis, statements = [], language = 'en') {
  const { meta, overview, spendingIntelligence, financialHealth, connectedBank } = analysis;
  const lang = normalizeLanguage(language || meta?.language || 'en');
  const isKn = lang === 'kn';

  if (!meta.hasRecords && (!statements || statements.length === 0)) {
    return {
      mode: 'deterministic-verified',
      language: lang,
      agentsUsed: ['Researcher', 'Risk Assessor', 'Strategist'],
      sections: isKn
        ? {
            spendingPatterns: ['ಆಯ್ದ ದಿನಾಂಕ/ತಿಂಗಳ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ಇನ್ನೂ ಯಾವುದೇ ಆದಾಯ ಅಥವಾ ಖರ್ಚಿನ ದಾಖಲೆಗಳಿಲ್ಲ. ವಿಶ್ಲೇಷಣೆ ಆರಂಭಿಸಲು ವಹಿವಾಟುಗಳನ್ನು ಸೇರಿಸಿ ಅಥವಾ ಬ್ಯಾಂಕ್/ಸ್ಟೇಟ್‌ಮೆಂಟ್ ಸಂಪರ್ಕಿಸಿ.'],
            savingsOpportunities: ['ಖರ್ಚುಗಳನ್ನು ದಾಖಲಿಸಿದ ನಂತರ, ಅನಗತ್ಯ ವೆಚ್ಚ ಕಡಿತ ಮತ್ತು ವಾರದ ಉಳಿತಾಯ ಗುರಿಗಳನ್ನು FinSight ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಲೆಕ್ಕಹಾಕುತ್ತದೆ.'],
            overspendingWarnings: ['ಖಾತೆ ಖಾಲಿ ಇರುವುದರಿಂದ ಯಾವುದೇ ಅಧಿಕ ಖರ್ಚಿನ ಎಚ್ಚರಿಕೆಗಳಿಲ್ಲ.'],
            cashFlowRisks: [`ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಲಭ್ಯ ನಗದು ${formatINR(overview.availableCash)} ಮತ್ತು ಸುರಕ್ಷತಾ ಬಫರ್ ಗುರಿ ${formatINR(overview.safetyBuffer)} ಆಗಿದೆ.`],
            recurringObservations: ['ಪುನರಾವರ್ತಿತ ಚಂದಾದಾರಿಕೆಗಳು ಮತ್ತು ಇಎಂಐ ವೇಳಾಪಟ್ಟಿಗಳನ್ನು ಬಿಲ್‌ಗಳನ್ನು ಸೇರಿಸಿದ ನಂತರ ಇಲ್ಲಿ ತೋರಿಸಲಾಗುತ್ತದೆ.'],
            recommendations: ['ವೈಯಕ್ತಿಕ ಒಳನೋಟಗಳನ್ನು ಪಡೆಯಲು ಸ್ಟೇಟ್‌ಮೆಂಟ್ ಅನಲೈಸರ್‌ನಲ್ಲಿ CSV/PDF ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಬ್ಯಾಂಕ್ ಖಾತೆ ಲಿಂಕ್ ಮಾಡಿ.']
          }
        : {
            spendingPatterns: ['No income or expense records exist in the selected filter range yet. Add records or upload a bank statement to begin analysis.'],
            savingsOpportunities: ['Once expenses are recorded, FinSight will quantify discretionary reductions and weekly reserve targets automatically.'],
            overspendingWarnings: ['No overspending triggers detected while the ledger is empty.'],
            cashFlowRisks: [`Current liquid cash is ${formatINR(overview.availableCash)} against a safety buffer target of ${formatINR(overview.safetyBuffer)}.`],
            recurringObservations: ['Recurring subscriptions and EMI schedules will appear here automatically once bills are tracked.'],
            recommendations: ['Upload a CSV/PDF statement in the Statement Analyzer section or add recent bills and invoices to generate personalized insights.']
          }
    };
  }

  const spendingPatterns = [];
  const savingsOpportunities = [];
  const overspendingWarnings = [];
  const cashFlowRisks = [];
  const recurringObservations = [];
  const recommendations = [];

  if (connectedBank?.isConnected) {
    spendingPatterns.push(
      isKn
        ? `ಸಂಪರ್ಕಿತ ಬ್ಯಾಂಕ್ ಫೀಡ್ (${connectedBank.bankName} ${connectedBank.accountNumberMasked}) ${connectedBank.syncedTransactionsCount} ಸಿಂಕ್ ಮಾಡಿದ ವಹಿವಾಟುಗಳೊಂದಿಗೆ ${formatINR(connectedBank.reportedBalance)} ಲಭ್ಯ ಬ್ಯಾಲೆನ್ಸ್ ತೋರಿಸುತ್ತಿದೆ.`
        : `Connected bank feed (${connectedBank.bankName} ${connectedBank.accountNumberMasked}) reports ${formatINR(connectedBank.reportedBalance)} available balance across ${connectedBank.syncedTransactionsCount} synced transaction(s).`
    );
    if (connectedBank.excludedNonIncomeCount > 0) {
      recommendations.push(
        isKn
          ? `ಆದಾಯವಲ್ಲದ ${connectedBank.excludedNonIncomeCount} ಬ್ಯಾಂಕ್ ಜಮೆಗಳನ್ನು (${formatINR(connectedBank.excludedNonIncomeTotal)} — ಮರುಪಾವತಿ/ಸ್ವಂತ ವರ್ಗಾವಣೆ) ನಿಖರ ಮುನ್ಸೂಚನೆಗಾಗಿ ಗಳಿಸಿದ ಆದಾಯದಿಂದ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಹೊರಗಿಡಲಾಗಿದೆ.`
          : `${connectedBank.excludedNonIncomeCount} non-income bank credit(s) totaling ${formatINR(connectedBank.excludedNonIncomeTotal)} (refunds/self-transfers) were automatically excluded from earned income so forecasts stay accurate.`
      );
    }
    if (connectedBank.reconciledBillsCount > 0) {
      recurringObservations.push(
        isKn
          ? `${connectedBank.reconciledBillsCount} FinSight ಬಿಲ್‌ಗಳನ್ನು ಬ್ಯಾಂಕ್ ಡೆಬಿಟ್‌ಗಳೊಂದಿಗೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಹೊಂದಾಣಿಕೆ ಮಾಡಿ ಪಾವತಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.`
          : `${connectedBank.reconciledBillsCount} manual FinSight bill(s) were automatically matched and marked paid from incoming bank debits.`
      );
    }
  }
  if (overview.highestSpendingCategory) {
    const catName = localizeCategoryDisplay(overview.highestSpendingCategory.category, lang);
    spendingPatterns.push(
      isKn
        ? `ಅತಿ ಹೆಚ್ಚು ಖರ್ಚು ಆಗಿರುವ ವರ್ಗ ${catName}: ${formatINR(overview.highestSpendingCategory.amount)} (${overview.highestSpendingCategory.basis === 'actual_paid' ? 'ಪಾವತಿಸಿದ ವಾಸ್ತವ ಖರ್ಚಿನ' : 'ಬಾಕಿ ಸೇರಿ ಒಟ್ಟು ಬದ್ಧತೆಯ'} ${overview.highestSpendingCategory.percentage}%).`
        : `Highest spend category is ${overview.highestSpendingCategory.category} at ${formatINR(overview.highestSpendingCategory.amount)} (${overview.highestSpendingCategory.percentage}% of ${overview.highestSpendingCategory.basis === 'actual_paid' ? 'paid expenses' : 'committed bills'}).`
    );
  }
  const split = spendingIntelligence.essentialVsDiscretionary;
  if (split.essentialAmount + split.discretionaryAmount > 0) {
    spendingPatterns.push(
      isKn
        ? `ಅಗತ್ಯ ಬದ್ಧತೆಗಳು ${split.essentialPct}% (${formatINR(split.essentialAmount)}) ಮತ್ತು ಐಚ್ಛಿಕ ಖರ್ಚುಗಳು ${split.discretionaryPct}% (${formatINR(split.discretionaryAmount)}) ಆಗಿವೆ.`
        : `Essential commitments account for ${split.essentialPct}% (${formatINR(split.essentialAmount)}) vs ${split.discretionaryPct}% (${formatINR(split.discretionaryAmount)}) discretionary.`
    );
  }
  if (spendingIntelligence.spendingChanges.direction === 'up' || spendingIntelligence.spendingChanges.direction === 'down') {
    const ch = spendingIntelligence.spendingChanges;
    spendingPatterns.push(
      isKn
        ? `${ch.previousMonth} ಗೆ ಹೋಲಿಸಿದರೆ ${ch.currentMonth} ರಲ್ಲಿ ಪಾವತಿಸಿದ ಖರ್ಚು ${ch.direction === 'up' ? 'ಹೆಚ್ಚಳವಾಗಿದೆ' : 'ಕಡಿಮೆಯಾಗಿದೆ'}: ${formatINR(Math.abs(ch.deltaAmount))}${ch.deltaPct !== null ? ` (${ch.deltaPct > 0 ? '+' : ''}${ch.deltaPct}%)` : ''}.`
        : `Paid spending moved ${ch.direction} by ${formatINR(Math.abs(ch.deltaAmount))}${ch.deltaPct !== null ? ` (${ch.deltaPct > 0 ? '+' : ''}${ch.deltaPct}%)` : ''} in ${ch.currentMonth} compared to ${ch.previousMonth}.`
    );
  }

  // Savings Opportunities
  if (split.discretionaryAmount > 0) {
    const cut15 = Math.round(split.discretionaryAmount * 0.15);
    savingsOpportunities.push(
      isKn
        ? `ಐಚ್ಛಿಕ ಖರ್ಚು (${formatINR(split.discretionaryAmount)}) ಅನ್ನು 15% ಕಡಿಮೆ ಮಾಡಿದರೆ ನಿಮ್ಮ ಸುರಕ್ಷತಾ ಬಫರ್‌ಗೆ ನೇರವಾಗಿ ${formatINR(cut15)} ಉಳಿಸಬಹುದು.`
        : `Trimming discretionary spending (${formatINR(split.discretionaryAmount)}) by 15% frees ${formatINR(cut15)} directly toward your safety buffer.`
    );
  }
  if (overview.savingsRate !== null) {
    savingsOpportunities.push(
      isKn
        ? (overview.savingsRate >= 20
            ? `ನಿಮ್ಮ ವಾಸ್ತವ ಉಳಿತಾಯ ದರ ಬಲವಾಗಿದ್ದು ${overview.savingsRate}% ಇದೆ (ನಿವ್ವಳ ಉಳಿತಾಯ ${formatINR(overview.netSavings)}).`
            : `ನಿಮ್ಮ ವಾಸ್ತವ ಉಳಿತಾಯ ದರ ${overview.savingsRate}% ಇದೆ (ನಿವ್ವಳ ${formatINR(overview.netSavings)}). ಮಾಸಿಕ ಮಿಗುತಾಯ ಹೆಚ್ಚಿಸುವುದರಿಂದ ಅನಿಶ್ಚಿತ ಆದಾಯದ ದಿನಗಳಲ್ಲಿ ನೆರವಾಗುತ್ತದೆ.`)
        : (overview.savingsRate >= 20
            ? `Actual savings rate is strong at ${overview.savingsRate}% (${formatINR(overview.netSavings)} net surplus).`
            : `Actual savings rate is ${overview.savingsRate}% (${formatINR(overview.netSavings)} net). Increasing monthly surplus helps absorb irregular income gaps.`)
    );
  }

  // Overspending Warnings
  if (spendingIntelligence.unusualExpenses.length > 0) {
    for (const u of spendingIntelligence.unusualExpenses.slice(0, 2)) {
      overspendingWarnings.push(
        isKn
          ? `ಅಸಾಮಾನ್ಯ ಖರ್ಚು: ${u.title} (${formatINR(u.amount)}) — ${u.reason}.`
          : `Unusual expense: ${u.title} (${formatINR(u.amount)}) — ${u.reason}.`
      );
    }
  }
  if (spendingIntelligence.budgetUtilization.hasConfiguredBudget && spendingIntelligence.budgetUtilization.utilizationPct > 90) {
    overspendingWarnings.push(
      isKn
        ? `ಮಾಸಿಕ ಸರಾಸರಿ ಖರ್ಚು (${formatINR(spendingIntelligence.budgetUtilization.actualMonthlySpend)}) ನಿಮ್ಮ ${formatINR(spendingIntelligence.budgetUtilization.monthlyTarget)} ಗುರಿಯ ${spendingIntelligence.budgetUtilization.utilizationPct}% ತಲುಪಿದೆ.`
        : `Monthly average spend (${formatINR(spendingIntelligence.budgetUtilization.actualMonthlySpend)}) has reached ${spendingIntelligence.budgetUtilization.utilizationPct}% of your ${formatINR(spendingIntelligence.budgetUtilization.monthlyTarget)} benchmark.`
    );
  }
  if (overspendingWarnings.length === 0) {
    overspendingWarnings.push(
      isKn
        ? 'ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಖಾತೆಯಲ್ಲಿ ಯಾವುದೇ ಅಸಾಮಾನ್ಯ ಅಧಿಕ ಖರ್ಚು ಪತ್ತೆಯಾಗಿಲ್ಲ.'
        : 'No abnormal spending spikes detected in your current ledger.'
    );
  }

  // Cash-Flow Risks
  if (overview.overdueExpensesTotal > 0) {
    cashFlowRisks.push(
      isKn
        ? `ತಕ್ಷಣದ ಬಾಧ್ಯತೆ: ದಂಡ ತಪ್ಪಿಸಲು ಒಟ್ಟು ${formatINR(overview.overdueExpensesTotal)} ಮೌಲ್ಯದ ${meta.recordCounts.overdueExpenses} ಅವಧಿ ಮೀರಿದ ಬಿಲ್(ಗಳನ್ನು) ಮೊದಲು ಪಾವತಿಸಬೇಕು.`
        : `Immediate obligation: ${meta.recordCounts.overdueExpenses} overdue bill(s) totaling ${formatINR(overview.overdueExpensesTotal)} require settlement to prevent late penalties.`
    );
  }
  if (overview.projectedShortfall > 0) {
    cashFlowRisks.push(
      isKn
        ? `ಮುಂಬರುವ ಬದ್ಧತೆಗಳು ಮತ್ತು ${formatINR(overview.safetyBuffer)} ಬಫರ್ ವಿರುದ್ಧ ${formatINR(overview.projectedShortfall)} ಕೊರತೆ ಇರುವುದರಿಂದ ಖರ್ಚು ಮಾಡಲು ಸುರಕ್ಷಿತ ಮಿತಿ ₹0 ಗೆ ಸೀಮಿತವಾಗಿದೆ.`
        : `Safe-to-Spend is clamped at ₹0 with a ${formatINR(overview.projectedShortfall)} shortfall against upcoming commitments and your ${formatINR(overview.safetyBuffer)} buffer.`
    );
  } else {
    cashFlowRisks.push(
      isKn
        ? `${formatINR(overview.safetyBuffer)} ಸುರಕ್ಷತಾ ಬಫರ್ ಮತ್ತು ಮುಂಬರುವ ಬಿಲ್‌ಗಳನ್ನು ಕಾಯ್ದಿರಿಸಿದ ನಂತರ, ಇಂದು ಖರ್ಚು ಮಾಡಲು ಸುರಕ್ಷಿತ ಮೊತ್ತ ${formatINR(overview.safeToSpendToday)} ಆಗಿದೆ.`
        : `Safe-to-Spend stands at ${formatINR(overview.safeToSpendToday)} after protecting ${formatINR(overview.safetyBuffer)} safety buffer and upcoming obligations.`
    );
  }
  if (overview.uncertainIncomeTotal > 0 && overview.confirmedIncomeTotal === 0) {
    cashFlowRisks.push(
      isKn
        ? `${formatINR(overview.uncertainIncomeTotal)} ಅಂದಾಜು ಆದಾಯ ಇನ್ನೂ ದೃಢಪಟ್ಟಿಲ್ಲ; ಹಣ ಜಮೆಯಾಗುವವರೆಗೆ ಅನಗತ್ಯ ಖರ್ಚುಗಳನ್ನು ಮುಂದೂಡಿ.`
        : `${formatINR(overview.uncertainIncomeTotal)} in pending income is unconfirmed; avoid committing non-essential expenses until payouts convert to confirmed or received.`
    );
  }

  // Recurring Observations
  if (spendingIntelligence.recurringExpenses.length > 0) {
    const topRec = spendingIntelligence.recurringExpenses[0];
    recurringObservations.push(
      isKn
        ? `ತಿಂಗಳಿಗೆ ಸುಮಾರು ${formatINR(spendingIntelligence.monthlyRecurringTotal)} ಮೌಲ್ಯದ ${spendingIntelligence.recurringExpenses.length} ಪುನರಾವರ್ತಿತ ಬಾಧ್ಯತೆ(ಗಳು) ಕಂಡುಬಂದಿವೆ (ಅತಿ ದೊಡ್ಡದು: ${topRec.title} — ${formatINR(topRec.amount)}).`
        : `${spendingIntelligence.recurringExpenses.length} recurring obligation(s) detected totaling approx. ${formatINR(spendingIntelligence.monthlyRecurringTotal)}/mo (largest: ${topRec.title} at ${formatINR(topRec.amount)}).`
    );
  } else {
    recurringObservations.push(
      isKn
        ? 'ಈ ಅವಧಿಯಲ್ಲಿ ಯಾವುದೇ ಪುನರಾವರ್ತಿತ ವೆಚ್ಚಗಳು ಅಥವಾ ಸಕ್ರಿಯ ಇಎಂಐ ವೇಳಾಪಟ್ಟಿಗಳು ಕಂಡುಬಂದಿಲ್ಲ.'
        : 'No repeated recurring expenses or active EMI schedules identified in this period.'
    );
  }

  // Personalized Recommendations
  if (overview.overdueExpensesTotal > 0) {
    recommendations.push(
      isKn
        ? `ಲಭ್ಯ ನಗದು (${formatINR(overview.availableCash)}) ಬಳಸಿ ಮೊದಲು ಅವಧಿ ಮೀರಿದ ಬಾಕಿ (${formatINR(overview.overdueExpensesTotal)}) ಪಾವತಿಸಿ.`
        : `Clear overdue liabilities (${formatINR(overview.overdueExpensesTotal)}) first using Safe-to-Spend / available cash (${formatINR(overview.availableCash)}).`
    );
  }
  const emergency = financialHealth.indicators.emergencySavingsProgress;
  if (emergency.status !== 'insufficient_data' && emergency.numericValue !== null && emergency.numericValue < 100) {
    recommendations.push(
      isKn
        ? `ವಿಳಂಬವಾದ ಪಾವತಿಗಳನ್ನು ತಡೆದುಕೊಳ್ಳಲು ವಾರದ ಕಡಿಮೆ-ಆದಾಯ ಮೀಸಲು ಕೊಡುಗೆಯನ್ನು (${emergency.value}) ಮುಂದುವರಿಸಿ.`
        : `Continue weekly Lean-Week reserve contributions (${emergency.value}) to insulate against delayed client payments.`
    );
  }
  if (overview.safeToSpendToday > 0 && overview.overdueExpensesTotal === 0) {
    recommendations.push(
      isKn
        ? `ಮುಂದಿನ ದೃಢೀಕೃತ ಆದಾಯ ಜಮೆಯಾಗುವವರೆಗೆ ಐಚ್ಛಿಕ ಖರ್ಚನ್ನು ${formatINR(overview.safeToSpendToday)} ಒಳಗೆ ನಿಯಂತ್ರಿಸಿ.`
        : `Keep discretionary spend strictly within ${formatINR(overview.safeToSpendToday)} until your next confirmed invoice clears.`
    );
  }
  if (statements?.length > 0) {
    const latestStmt = statements[statements.length - 1];
    recommendations.push(
      isKn
        ? `ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಸ್ಟೇಟ್‌ಮೆಂಟ್ "${latestStmt.fileName}" (${latestStmt.summary?.totalRows || 0} ಸಾಲುಗಳು) ವಿಶ್ಲೇಷಿಸಲ್ಪಟ್ಟಿದೆ; ಮುನ್ಸೂಚನೆ ನಿಖರವಾಗಿರಲು ಬಾಕಿ ಐಟಂಗಳನ್ನು ಆಮದು ಮಾಡಿ.`
        : `Uploaded statement ${latestStmt.fileName} is indexed (${latestStmt.summary?.totalRows || 0} rows parsed); import any unrecorded valid items to keep your forecast synchronized.`
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      isKn
        ? 'ಹೊಸ ಖರ್ಚುಗಳನ್ನು ಮಾಡುವ ಮೊದಲು ಬಿಲ್ ಆದ್ಯತೆ ವಿಭಾಗದಲ್ಲಿ ಮುಂಬರುವ ಬಿಲ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
        : 'Review upcoming bills in Bill Prioritization before committing new expenses.'
    );
  }

  return {
    mode: 'deterministic-verified',
    language: lang,
    agentsUsed: ['Researcher', 'Analyst', 'Risk Assessor', 'Strategist'],
    sections: {
      spendingPatterns,
      savingsOpportunities,
      overspendingWarnings,
      cashFlowRisks,
      recurringObservations,
      recommendations
    }
  };
}

async function callOpenRouter({ systemPrompt, userPrompt, maxTokens = 550, temperature = 0.2 }) {
  const env = typeof process !== 'undefined' ? (process.env || {}) : {};
  const apiKey = (env.OPENROUTER_API_KEY || '').trim();
  if (!apiKey) return null;

  const model = (env.OPENROUTER_MODEL || 'openai/gpt-4o-mini').trim();
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': env.APP_URL || 'http://localhost:5173',
      'X-Title': 'FinSight Personal Finance Analyzer'
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      max_tokens: maxTokens,
      temperature
    })
  });

  if (!response.ok) {
    throw new Error(`OpenRouter request failed with status ${response.status}`);
  }
  const data = await response.json();
  return data?.choices?.[0]?.message?.content?.trim() || null;
}

/**
 * Generates Insights using Single-Agent or Multi-Agent RAG strategy.
 * Always grounds in verified backend math and falls back cleanly if OpenRouter is unavailable.
 */
export async function generateAnalyzerInsights({ analysis, statements = [], mode = 'multi', language = 'en' }) {
  const lang = normalizeLanguage(language || analysis?.meta?.language || 'en');
  const deterministic = generateDeterministicInsights(analysis, statements, lang);
  const chunks = buildVerifiedContextChunks(analysis, statements);
  const { chunks: retrieved, retrievalMode } = await retrieveRelevantChunksHybrid(
    chunks,
    'spending patterns savings opportunities overspending cash flow risks recurring payments',
    6
  );

  const env = typeof process !== 'undefined' ? (process.env || {}) : {};
  const apiKey = (env.OPENROUTER_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ...deterministic,
      language: lang,
      retrievalMode,
      retrievedSources: retrieved.map(r => r.source),
      strategy: mode === 'single' ? 'single-deterministic' : 'multi-deterministic'
    };
  }

  try {
    const contextText = retrieved.map(r => `[${r.source}] ${r.text}`).join('\n');
    let multiAgentNotes = '';

    if (mode === 'multi') {
      const analystDigest = await callOpenRouter({
        systemPrompt: 'You are the Researcher & Risk Assessor agent. Extract key numeric risks, recurring obligations, and anomalies solely from the verified context in 5 concise bullet points. Do NOT invent figures.',
        userPrompt: `Verified Financial Context:\n${contextText}`,
        maxTokens: 320,
        temperature: 0.1
      });
      if (analystDigest) {
        multiAgentNotes = `\n\nSpecialist Researcher & Risk Assessor Findings:\n${analystDigest}`;
      }
    }

    const langRule = lang === 'kn'
      ? '- Write all sentence values inside the JSON strictly in natural, fluent Kannada (ಕನ್ನಡ) script using ₹ formatting, while preserving brand names and transaction titles intact.'
      : '- Write all sentence values in clear English with Indian Rupee formatting (₹).';

    const systemPrompt = `You are FinSight's ${mode === 'single' ? 'Single-Agent' : 'Multi-Agent'} Personal Finance Strategist.
STRICT RULES:
- Use ONLY numbers present in the Verified Financial Context below.
- NEVER calculate new totals or invent numbers.
${langRule}
- Output ONLY strict JSON matching keys: spendingPatterns, savingsOpportunities, overspendingWarnings, cashFlowRisks, recurringObservations, recommendations (each an array of 1-3 concise plain sentences).`;

    const llmRaw = await callOpenRouter({
      systemPrompt,
      userPrompt: `Verified Financial Context:\n${contextText}${multiAgentNotes}\n\nBaseline Verified Findings:\n${JSON.stringify(deterministic.sections)}`,
      maxTokens: 700,
      temperature: 0.15
    });

    if (llmRaw) {
      const start = llmRaw.indexOf('{');
      const end = llmRaw.lastIndexOf('}');
      if (start !== -1 && end !== -1) {
        const parsed = JSON.parse(llmRaw.slice(start, end + 1));
        return {
          mode: 'ai-openrouter',
          language: lang,
          retrievalMode,
          strategy: mode === 'single' ? 'single-openrouter' : 'multi-openrouter',
          agentsUsed: mode === 'single'
            ? ['Unified Financial Agent']
            : ['Researcher', 'Analyst', 'Risk Assessor', 'Strategist'],
          retrievedSources: retrieved.map(r => r.source),
          sections: {
            spendingPatterns: Array.isArray(parsed.spendingPatterns) ? parsed.spendingPatterns : deterministic.sections.spendingPatterns,
            savingsOpportunities: Array.isArray(parsed.savingsOpportunities) ? parsed.savingsOpportunities : deterministic.sections.savingsOpportunities,
            overspendingWarnings: Array.isArray(parsed.overspendingWarnings) ? parsed.overspendingWarnings : deterministic.sections.overspendingWarnings,
            cashFlowRisks: Array.isArray(parsed.cashFlowRisks) ? parsed.cashFlowRisks : deterministic.sections.cashFlowRisks,
            recurringObservations: Array.isArray(parsed.recurringObservations) ? parsed.recurringObservations : deterministic.sections.recurringObservations,
            recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : deterministic.sections.recommendations
          }
        };
      }
    }
  } catch (err) {
    console.warn('[Analyzer RAG Insights Fallback]:', err.message);
  }

  return {
    ...deterministic,
    language: lang,
    retrievalMode,
    retrievedSources: retrieved.map(r => r.source),
    strategy: mode === 'single' ? 'single-deterministic' : 'multi-deterministic'
  };
}

/**
 * Answers user questions about their real FinSight finances + uploaded statements using RAG retrieval.
 */
export async function answerFinancialQuestion({
  question,
  analysis,
  statements = [],
  conversationHistory = [],
  mode = 'multi',
  language = 'en'
}) {
  const cleanQuestion = String(question || '').trim();
  if (!cleanQuestion) {
    throw new Error('Question is required.');
  }

  const hasKannadaScript = /[\u0C80-\u0CFF]/.test(cleanQuestion);
  const replyLang = hasKannadaScript
    ? 'kn'
    : normalizeLanguage(language || analysis?.meta?.language || 'en');
  const isKn = replyLang === 'kn';

  const expandedQuery = expandMultilingualQuery(cleanQuestion);
  const chunks = buildVerifiedContextChunks(analysis, statements);
  const { chunks: retrieved, retrievalMode } = await retrieveRelevantChunksHybrid(chunks, expandedQuery, 5);
  const qLower = cleanQuestion.toLowerCase();
  const asksPdfReport =
    /\b(pdf|final\s+report|download\s+report|export\s+report|full\s+report|financial\s+report|generate\s+report)\b|ಪಿಡಿಎಫ್|ವರದಿ\s*(ತಯಾರಿಸಿ|ನೀಡಿ|ಡೌನ್|ಬೇಕಾಗಿದೆ)/i.test(
      cleanQuestion
    );
  const reportDownload = asksPdfReport
    ? {
        available: true,
        format: 'pdf',
        endpoint: '/api/reports/financial-pdf',
        fileName: `finsight-final-financial-report-${analysis?.meta?.currentDateStr || new Date().toISOString().slice(0, 10)}.pdf`,
        generatedAt: new Date().toISOString()
      }
    : null;

  // Attempt OpenRouter grounded answer if key is configured
  const env = typeof process !== 'undefined' ? (process.env || {}) : {};
  const apiKey = (env.OPENROUTER_API_KEY || '').trim();
  if (apiKey && !asksPdfReport) {
    try {
      const historySnippet = (conversationHistory || [])
        .slice(-6)
        .map(h => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.message}`)
        .join('\n');
      const contextText = retrieved.map(r => `[${r.source}] ${r.text}`).join('\n\n');

      const langInstruction = isKn
        ? '- Respond strictly in natural, fluent Kannada (ಕನ್ನಡ) script, distinguishing clearly between verified actual amounts and projected/unpaid estimates.'
        : '- Respond in clear, concise English, distinguishing clearly between verified actual amounts and projected/unpaid estimates.';

      const systemPrompt = `You are FinSight's Ask Your Finances Assistant.
STRICT RULES:
- Base EVERY numeric figure solely on the Verified Financial Context below.
- Never extrapolate or invent amounts not shown in the context.
- If the data is missing or zero, state that transparently.
${langInstruction}
- Keep responses concise, structured, and actionable using Indian Rupee formatting (₹).`;

      const aiAnswer = await callOpenRouter({
        systemPrompt,
        userPrompt: `Verified Financial Context:\n${contextText}\n\nRecent Conversation:\n${historySnippet || 'None'}\n\nUser Question: ${cleanQuestion}`,
        maxTokens: 500,
        temperature: 0.15
      });

      if (aiAnswer) {
        return {
          answer: aiAnswer,
          language: replyLang,
          mode: 'ai-openrouter',
          retrievalMode,
          strategy: mode,
          citations: retrieved.map(r => ({ id: r.id, source: r.source, score: r.score }))
        };
      }
    } catch (err) {
      console.warn('[Analyzer Q&A OpenRouter Fallback]:', err.message);
    }
  }

  // Grounded deterministic RAG response using verified backend figures
  const { overview, spendingIntelligence, financialHealth, meta, connectedBank } = analysis;
  const parts = [];

  if (!meta.hasRecords && (!statements || statements.length === 0)) {
    const emptyAnswer = isKn
      ? `ಈ ವೀಕ್ಷಣೆಯಲ್ಲಿ ಪ್ರಸ್ತುತ ಯಾವುದೇ ಆದಾಯ ಅಥವಾ ಖರ್ಚಿನ ದಾಖಲೆಗಳಿಲ್ಲ (ಲಭ್ಯ ನಗದು: ${formatINR(overview.availableCash)}, ಸುರಕ್ಷತಾ ಬಫರ್: ${formatINR(overview.safetyBuffer)}). ನಿಖರ ವಿಶ್ಲೇಷಣೆಗಾಗಿ ಬ್ಯಾಂಕ್ ಖಾತೆ ಲಿಂಕ್ ಮಾಡಿ, ವಹಿವಾಟು ಸೇರಿಸಿ ಅಥವಾ CSV/PDF ಸ್ಟೇಟ್‌ಮೆಂಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`
      : `You currently have no recorded income or expense entries in this view (Available Cash: ${formatINR(overview.availableCash)}, Safety Buffer: ${formatINR(overview.safetyBuffer)}). Connect a bank account, add transactions, or upload a CSV/PDF statement so I can analyze your cash flow accurately.`;
    return {
      answer: asksPdfReport
        ? (isKn
            ? `${emptyAnswer} ಆದರೂ ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಖಾತೆ ಮತ್ತು ಬಫರ್ ಸ್ಥಿತಿಯೊಂದಿಗೆ ಅಂತಿಮ PDF ವರದಿಯನ್ನು ಕೆಳಗಿನ ಬಟನ್ ಮೂಲಕ ಡೌನ್‌ಲೋಡ್ ಮಾಡಬಹುದು.`
            : `${emptyAnswer} Your baseline Final PDF Report is still ready to download using the button below.`)
        : emptyAnswer,
      language: replyLang,
      mode: 'deterministic-verified',
      strategy: mode,
      reportDownload,
      citations: retrieved.map(r => ({ id: r.id, source: r.source, score: r.score }))
    };
  }

  if (asksPdfReport) {
    const bankSnippet = connectedBank?.isConnected
      ? (isKn
          ? `ಸಂಪರ್ಕಿತ ಬ್ಯಾಂಕ್ (${connectedBank.bankName} ${connectedBank.accountNumberMasked}): ${formatINR(connectedBank.reportedBalance)} (${connectedBank.syncedTransactionsCount} ಸಿಂಕ್ ವಹಿವಾಟುಗಳು).`
          : `Connected bank (${connectedBank.bankName} ${connectedBank.accountNumberMasked}): ${formatINR(connectedBank.reportedBalance)} across ${connectedBank.syncedTransactionsCount} synced txns.`)
      : (isKn ? 'ಯಾವುದೇ ಬ್ಯಾಂಕ್ ಖಾತೆ ಸಂಪರ್ಕಿತವಾಗಿಲ್ಲ.' : 'No external bank account connected.');
    const summaryAnswer = isKn
      ? `ನಿಮ್ಮ ಸಂಪೂರ್ಣ FinSight ಅಂತಿಮ PDF ವರದಿಯನ್ನು (${meta.currentDateStr}) ಎಲ್ಲಾ ಪರಿಶೀಲಿಸಿದ ಆರ್ಥಿಕ ಮಾಹಿತಿಯೊಂದಿಗೆ ಸಿದ್ಧಪಡಿಸಲಾಗಿದೆ: ಲಭ್ಯ ನಗದು ${formatINR(overview.availableCash)}, ಇಂದು ಸುರಕ್ಷಿತ ಖರ್ಚು ${formatINR(overview.safeToSpendToday)}, ವಾಸ್ತವ ಆದಾಯ ${formatINR(overview.totalIncomeActual)}, ಪಾವತಿಸಿದ ಖರ್ಚು ${formatINR(overview.totalExpensesActual)}, ಪಾವತಿಸದ ಬಿಲ್‌ಗಳು ${formatINR(overview.unpaidExpensesTotal)}, ನಿವ್ವಳ ಉಳಿತಾಯ ${formatINR(overview.netSavings)}, ಆರೋಗ್ಯ ಸ್ಕೋರ್ ${financialHealth.overallScore !== null ? `${financialHealth.overallScore}/100` : 'ಲಭ್ಯವಿಲ್ಲ'}. ${bankSnippet} ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಸ್ಟೇಟ್‌ಮೆಂಟ್‌ಗಳು: ${statements?.length || 0}. ಕೆಳಗಿನ ಡೌನ್‌ಲೋಡ್ ಬಟನ್ ಕ್ಲಿಕ್ ಮಾಡಿ PDF ಉಳಿಸಿ.`
      : `Your complete FinSight Final PDF Financial Report (${meta.currentDateStr}) is ready with all verified account data: Available Cash ${formatINR(overview.availableCash)}, Safe-to-Spend Today ${formatINR(overview.safeToSpendToday)}, Verified Income ${formatINR(overview.totalIncomeActual)}, Paid Expenses ${formatINR(overview.totalExpensesActual)}, Unpaid Bills ${formatINR(overview.unpaidExpensesTotal)}, Net Savings ${formatINR(overview.netSavings)}, Health Score ${financialHealth.overallScore !== null ? `${financialHealth.overallScore}/100` : 'N/A'}. ${bankSnippet} Uploaded statements included: ${statements?.length || 0}. Click Download Final PDF Report below to save the file.`;
    return {
      answer: summaryAnswer,
      language: replyLang,
      mode: 'deterministic-verified',
      strategy: mode,
      reportDownload,
      citations: retrieved.map(r => ({ id: r.id, source: r.source, score: r.score }))
    };
  }

  // Specific Category + Month query resolution from authoritative analysis records
  const matchedCategories = CATEGORY_QUERY_MAP.filter(c => c.regex.test(cleanQuestion));
  const asksThisMonth = /ಈ ತಿಂಗಳು|ಪ್ರಸಕ್ತ ತಿಂಗಳು|\bthis month\b|\bcurrent month\b/i.test(cleanQuestion);

  if (matchedCategories.length > 0) {
    const primaryCat = matchedCategories[0];
    const sourceBreakdown = asksThisMonth && meta.filters?.month === 'all'
      ? (spendingIntelligence.currentMonthCategoryBreakdown || [])
      : (spendingIntelligence.categoryBreakdown || []);

    const catRow = sourceBreakdown.find(c => String(c.category || '').toLowerCase() === primaryCat.key.toLowerCase());
    const altGroceriesRow = primaryCat.key === 'Food'
      ? sourceBreakdown.find(c => String(c.category || '').toLowerCase() === 'groceries')
      : null;

    const paidAmt = Number(catRow?.paidAmount || 0);
    const unpaidAmt = Number(catRow?.unpaidAmount || 0);
    const txCount = Number(catRow?.count || 0);
    const monthLabel = asksThisMonth && meta.currentMonthKey ? meta.currentMonthKey : (meta.filters?.month !== 'all' ? meta.filters.month : null);

    if (isKn) {
      if (txCount > 0 || paidAmt > 0 || unpaidAmt > 0) {
        parts.push(
          `${monthLabel ? `${monthLabel} ತಿಂಗಳಲ್ಲಿ` : 'ಆಯ್ದ ಅವಧಿಯಲ್ಲಿ'} ${primaryCat.knLabel} ವರ್ಗದಲ್ಲಿ ಪರಿಶೀಲಿಸಿದ ವಾಸ್ತವ ಖರ್ಚು ${formatINR(paidAmt)} ಆಗಿದೆ (${txCount} ವಹಿವಾಟು; ಪಾವತಿಸದ/ಅಂದಾಜು ಬಾಕಿ ${formatINR(unpaidAmt)}).`
        );
      } else {
        parts.push(
          `${monthLabel ? `${monthLabel} ತಿಂಗಳಲ್ಲಿ` : 'ಆಯ್ದ ಅವಧಿಯಲ್ಲಿ'} ${primaryCat.knLabel} ವರ್ಗದಲ್ಲಿ ಯಾವುದೇ ವಾಸ್ತವ ಖರ್ಚು ದಾಖಲಾಗಿಲ್ಲ (₹0).`
        );
      }
      if (altGroceriesRow && (altGroceriesRow.paidAmount > 0 || altGroceriesRow.unpaidAmount > 0)) {
        parts.push(
          `ಇದರೊಂದಿಗೆ ದಿನಸಿ (Groceries) ವರ್ಗದಲ್ಲಿ ವಾಸ್ತವ ಖರ್ಚು ${formatINR(altGroceriesRow.paidAmount)} (ಬಾಕಿ ${formatINR(altGroceriesRow.unpaidAmount)}) ದಾಖಲಾಗಿದೆ.`
        );
      }
    } else {
      if (txCount > 0 || paidAmt > 0 || unpaidAmt > 0) {
        parts.push(
          `In ${monthLabel || 'the selected view'}, your verified actual paid spend on ${primaryCat.key} is ${formatINR(paidAmt)} across ${txCount} item(s) (with ${formatINR(unpaidAmt)} in unpaid/scheduled bills).`
        );
      } else {
        parts.push(
          `No actual or scheduled expenses are recorded under ${primaryCat.key} for ${monthLabel || 'this view'} (₹0).`
        );
      }
      if (altGroceriesRow && (altGroceriesRow.paidAmount > 0 || altGroceriesRow.unpaidAmount > 0)) {
        parts.push(
          `Related Groceries category shows ${formatINR(altGroceriesRow.paidAmount)} actual paid and ${formatINR(altGroceriesRow.unpaidAmount)} unpaid.`
        );
      }
    }
  }

  if ((/\b(bank|nexus|linked|connected|sync|synced|refund|cashback|reconcil)\b|ಬ್ಯಾಂಕ್|ಖಾತೆ|ಸಿಂಕ್|ಮರುಪಾವತಿ/i.test(cleanQuestion)) && connectedBank?.isConnected) {
    parts.push(
      isKn
        ? `ನಿಮ್ಮ ಸಂಪರ್ಕಿತ ಬ್ಯಾಂಕ್ ${connectedBank.bankName} (${connectedBank.accountNumberMasked}, ${connectedBank.accountType}) ${formatINR(connectedBank.reportedBalance)} ಲಭ್ಯ ಬ್ಯಾಲೆನ್ಸ್ ತೋರಿಸುತ್ತಿದೆ.`
        : `Your connected bank ${connectedBank.bankName} (${connectedBank.accountNumberMasked}, ${connectedBank.accountType}) reports ${formatINR(connectedBank.reportedBalance)} available balance (last synced ${connectedBank.lastSyncedAt || 'recently'}).`
    );
    parts.push(
      isKn
        ? `ಸಿಂಕ್ ಆದ ಚಟುವಟಿಕೆಯಲ್ಲಿ ${connectedBank.importedIncomeCount} ಆದಾಯ ಜಮೆ(ಗಳು), ${connectedBank.importedExpenseCount} ವರ್ಗೀಕೃತ ಖರ್ಚು(ಗಳು), ${connectedBank.reconciledBillsCount} ಹೊಂದಾಣಿಕೆಯಾದ ಬಿಲ್‌ಗಳು ಮತ್ತು ಆದಾಯದಿಂದ ಹೊರಗಿಡಲಾದ ${connectedBank.excludedNonIncomeCount} ಆದಾಯವಲ್ಲದ ಜಮೆ (${formatINR(connectedBank.excludedNonIncomeTotal)}) ಸೇರಿವೆ.`
        : `Synced activity includes ${connectedBank.importedIncomeCount} income credit(s), ${connectedBank.importedExpenseCount} categorized expense(s), ${connectedBank.reconciledBillsCount} matched manual bill(s), and ${connectedBank.excludedNonIncomeCount} non-income credit(s) (${formatINR(connectedBank.excludedNonIncomeTotal)}) excluded from income.`
    );
    const sampleBankTx = (connectedBank.recentTransactions || []).slice(0, 4);
    if (sampleBankTx.length > 0) {
      const txSummary = sampleBankTx
        .map(tx => `${tx.txDate}: ${tx.title} (${tx.direction === 'credit' ? '+' : '-'}${formatINR(tx.amount)})`)
        .join('; ');
      parts.push(
        isKn
          ? `ಇತ್ತೀಚಿನ ಸಿಂಕ್ ಆದ ಬ್ಯಾಂಕ್ ವಹಿವಾಟುಗಳು: ${txSummary}.`
          : `Recent synced bank entries: ${txSummary}.`
      );
    }
  }

  if (/\b(safe|spend|afford|buffer|shortfall|left|liquid|cash|balance)\b|ಸುರಕ್ಷಿತ|ಖರ್ಚು ಮಾಡಬಹುದು|ಬ್ಯಾಲೆನ್ಸ್|ನಗದು|ಹಣ ಎಷ್ಟಿದೆ|ಲಭ್ಯ/i.test(cleanQuestion) && matchedCategories.length === 0) {
    parts.push(
      isKn
        ? `ನಿಮ್ಮ ಪರಿಶೀಲಿಸಿದ ಲಭ್ಯ ನಗದು ${formatINR(overview.availableCash)} (ಮೀಸಲು ${formatINR(overview.designatedSavings)} ನಂತರ), ಮತ್ತು ${formatINR(overview.safetyBuffer)} ಸುರಕ್ಷತಾ ಬಫರ್ ಹಾಗೂ ಮುಂಬರುವ ಬಿಲ್‌ಗಳನ್ನು ಕಳೆದ ನಂತರ ಇಂದು ಖರ್ಚು ಮಾಡಲು ಸುರಕ್ಷಿತ ಮೊತ್ತ ${formatINR(overview.safeToSpendToday)} ಆಗಿದೆ.`
        : `Your verified Available Cash is ${formatINR(overview.availableCash)} (after ${formatINR(overview.designatedSavings)} designated reserve), and your Safe-to-Spend Today is ${formatINR(overview.safeToSpendToday)} after protecting your ${formatINR(overview.safetyBuffer)} safety buffer and upcoming obligations.`
    );
    if (overview.overdueExpensesTotal > 0) {
      parts.push(
        isKn
          ? `ಗಮನಿಸಿ: ${meta.recordCounts.overdueExpenses} ಅವಧಿ ಮೀರಿದ ಬಿಲ್‌ಗಳಲ್ಲಿ ${formatINR(overview.overdueExpensesTotal)} ಪಾವತಿಸಲು ಬಾಕಿ ಇದೆ.`
          : `Note: You also have ${formatINR(overview.overdueExpensesTotal)} in unpaid overdue bills (${meta.recordCounts.overdueExpenses} item(s)).`
      );
    }
  }

  if ((/\b(spend|spent|expense|expenses|category|highest|top|where|most|cut|reduce)\b|ಖರ್ಚು|ವೆಚ್ಚ|ವರ್ಗ|ಹೆಚ್ಚು|ಎಲ್ಲಿ/i.test(cleanQuestion)) && matchedCategories.length === 0) {
    if (overview.highestSpendingCategory) {
      parts.push(
        isKn
          ? `ನಿಮ್ಮ ಅತಿ ಹೆಚ್ಚು ಖರ್ಚಿನ ವರ್ಗ ${localizeCategoryDisplay(overview.highestSpendingCategory.category, 'kn')} ಆಗಿದ್ದು ${formatINR(overview.highestSpendingCategory.amount)} (${overview.highestSpendingCategory.percentage}%) ದಾಖಲಾಗಿದೆ.`
          : `Your highest expense category is ${overview.highestSpendingCategory.category} at ${formatINR(overview.highestSpendingCategory.amount)} (${overview.highestSpendingCategory.percentage}%).`
      );
    }
    parts.push(
      isKn
        ? `ಪಾವತಿಸಿದ ಒಟ್ಟು ವಾಸ್ತವ ಖರ್ಚು: ${formatINR(overview.totalExpensesActual)} (ಮಾಸಿಕ ಸರಾಸರಿ ${formatINR(overview.monthlyAverageExpenses)}, ದಿನದ ಸರಾಸರಿ ${formatINR(overview.dailyAverageExpenses)}; ಬಾಕಿ ಅಂದಾಜು ಬಿಲ್‌ಗಳು ${formatINR(overview.unpaidExpensesTotal)}).`
        : `Total actual paid expenses: ${formatINR(overview.totalExpensesActual)} (monthly avg ${formatINR(overview.monthlyAverageExpenses)}, daily avg ${formatINR(overview.dailyAverageExpenses)}; unpaid scheduled bills: ${formatINR(overview.unpaidExpensesTotal)}).`
    );
    if (spendingIntelligence.essentialVsDiscretionary.discretionaryAmount > 0) {
      parts.push(
        isKn
          ? `ಐಚ್ಛಿಕ ಖರ್ಚು ${formatINR(spendingIntelligence.essentialVsDiscretionary.discretionaryAmount)} (${spendingIntelligence.essentialVsDiscretionary.discretionaryPct}%) vs ಅಗತ್ಯ ಖರ್ಚು ${formatINR(spendingIntelligence.essentialVsDiscretionary.essentialAmount)} (${spendingIntelligence.essentialVsDiscretionary.essentialPct}%).`
          : `Discretionary spend is ${formatINR(spendingIntelligence.essentialVsDiscretionary.discretionaryAmount)} (${spendingIntelligence.essentialVsDiscretionary.discretionaryPct}%) vs ${formatINR(spendingIntelligence.essentialVsDiscretionary.essentialAmount)} (${spendingIntelligence.essentialVsDiscretionary.essentialPct}%) essential.`
      );
    }
  }

  if (/\b(save|saving|savings|surplus|deficit|rate|income|earn|salary|invoice|pipeline)\b|ಉಳಿತಾಯ|ಆದಾಯ|ಸಂಬಳ|ಗಳಿಕೆ/i.test(cleanQuestion)) {
    parts.push(
      isKn
        ? `ವಾಸ್ತವವಾಗಿ ಸ್ವೀಕರಿಸಿದ ಆದಾಯ ${formatINR(overview.totalIncomeActual)}, ನಿವ್ವಳ ಉಳಿತಾಯ ${formatINR(overview.netSavings)} (${overview.savingsRate !== null ? `${overview.savingsRate}% ಉಳಿತಾಯ ದರ` : 'ಇನ್ನೂ ಸ್ವೀಕರಿಸಿದ ಆದಾಯವಿಲ್ಲ'}). ದೃಢೀಕೃತ ಅಂದಾಜು ಆದಾಯ ${formatINR(overview.confirmedIncomeTotal)} ಮತ್ತು ಅನಿಶ್ಚಿತ ಆದಾಯ ${formatINR(overview.uncertainIncomeTotal)} ಬಾಕಿ ಇದೆ.`
        : `Actual received income is ${formatINR(overview.totalIncomeActual)}, net savings is ${formatINR(overview.netSavings)} (${overview.savingsRate !== null ? `${overview.savingsRate}% savings rate` : 'no received income yet'}), with ${formatINR(overview.confirmedIncomeTotal)} confirmed and ${formatINR(overview.uncertainIncomeTotal)} uncertain income pending.`
    );
  }

  if (/\b(recurring|subscription|emi|rent|monthly|unusual|anomaly|spike|bill|overdue)\b|ಪುನರಾವರ್ತಿತ|ಬಾಕಿ|ಅವಧಿ ಮೀರಿದ|ಬಿಲ್|ಕಂತು/i.test(cleanQuestion) && matchedCategories.length === 0) {
    parts.push(
      isKn
        ? `ತಿಂಗಳಿಗೆ ಸರಾಸರಿ ${formatINR(spendingIntelligence.monthlyRecurringTotal)} ಮೌಲ್ಯದ ${spendingIntelligence.recurringExpenses.length} ಪುನರಾವರ್ತಿತ ಬಾಧ್ಯತೆ(ಗಳು) ಮತ್ತು ${spendingIntelligence.unusualExpenses.length} ಅಸಾಮಾನ್ಯ ಖರ್ಚು ಏರಿಕೆಗಳು ಕಂಡುಬಂದಿವೆ.`
        : `Detected ${spendingIntelligence.recurringExpenses.length} recurring commitment(s) averaging ${formatINR(spendingIntelligence.monthlyRecurringTotal)}/mo and ${spendingIntelligence.unusualExpenses.length} unusual expense spike(s).`
    );
    if (spendingIntelligence.unusualExpenses.length > 0) {
      parts.push(
        isKn
          ? `ಪ್ರಮುಖ ಅಸಾಮಾನ್ಯ ವೆಚ್ಚ: ${spendingIntelligence.unusualExpenses[0].title} (${formatINR(spendingIntelligence.unusualExpenses[0].amount)}).`
          : `Top anomaly: ${spendingIntelligence.unusualExpenses[0].title} (${formatINR(spendingIntelligence.unusualExpenses[0].amount)} — ${spendingIntelligence.unusualExpenses[0].reason}).`
      );
    }
  }

  if (/\b(health|score|risk|stable|stability|emergency)\b|ಆರ್ಥಿಕ ಆರೋಗ್ಯ|ಸ್ಕೋರ್|ಅಪಾಯ|ತುರ್ತು/i.test(cleanQuestion)) {
    parts.push(
      isKn
        ? `ಆರ್ಥಿಕ ಆರೋಗ್ಯ ಸ್ಕೋರ್: ${financialHealth.overallScore !== null ? `${financialHealth.overallScore}/100 (${financialHealth.status})` : 'ಸಾಕಷ್ಟು ಡೇಟಾ ಇಲ್ಲ'}. ಖರ್ಚು-ಆದಾಯ ಅನುಪಾತ: ${financialHealth.indicators.expenseToIncomeRatio.value}. ತುರ್ತು ಮೀಸಲು: ${financialHealth.indicators.emergencySavingsProgress.value}.`
        : `Financial Health Score: ${financialHealth.overallScore !== null ? `${financialHealth.overallScore}/100 (${financialHealth.status})` : 'Insufficient data'}. Expense-to-Income Ratio: ${financialHealth.indicators.expenseToIncomeRatio.value}. Emergency Reserve: ${financialHealth.indicators.emergencySavingsProgress.value}.`
    );
  }

  if (/\b(statement|csv|pdf|upload|bank|file|document)\b|ಸ್ಟೇಟ್‌ಮೆಂಟ್|ಪಟ್ಟಿ|ದಾಖಲೆ/i.test(cleanQuestion) && statements?.length > 0) {
    const s = statements[statements.length - 1];
    parts.push(
      isKn
        ? `ಇತ್ತೀಚಿನ ಸ್ಟೇಟ್‌ಮೆಂಟ್ "${s.fileName}" (${s.fileType.toUpperCase()}) ನಲ್ಲಿ ${s.summary?.totalRows || 0} ಸಾಲುಗಳಿವೆ: ${formatINR(s.summary?.totalCredits || 0)} ಕ್ರೆಡಿಟ್ ಮತ್ತು ${formatINR(s.summary?.totalDebits || 0)} ಡೆಬಿಟ್ (${s.summary?.duplicateCount || 0} ನಕಲುಗಳು).`
        : `Latest uploaded statement "${s.fileName}" (${s.fileType.toUpperCase()}) contains ${s.summary?.totalRows || 0} parsed rows: ${formatINR(s.summary?.totalCredits || 0)} credits and ${formatINR(s.summary?.totalDebits || 0)} debits (${s.summary?.duplicateCount || 0} duplicate(s) flagged).`
    );
  }

  if (parts.length === 0) {
    parts.push(
      isKn
        ? `ನಿಮ್ಮ ಪರಿಶೀಲಿಸಿದ FinSight ಖಾತೆ ಸಾರಾಂಶ (${meta.currentDateStr}): ವಾಸ್ತವ ಆದಾಯ ${formatINR(overview.totalIncomeActual)}, ಪಾವತಿಸಿದ ವಾಸ್ತವ ಖರ್ಚು ${formatINR(overview.totalExpensesActual)}, ಪಾವತಿಸದ ಅಂದಾಜು ಬಾಕಿ ${formatINR(overview.unpaidExpensesTotal)}, ನಿವ್ವಳ ಉಳಿತಾಯ ${formatINR(overview.netSavings)}, ಇಂದು ಸುರಕ್ಷಿತ ಖರ್ಚು ${formatINR(overview.safeToSpendToday)}, ಮತ್ತು ಆರೋಗ್ಯ ಸ್ಕೋರ್ ${financialHealth.overallScore !== null ? `${financialHealth.overallScore}/100` : 'ಲಭ್ಯವಿಲ್ಲ'}.`
        : `Based on your verified FinSight ledger (${meta.currentDateStr}): Actual Income is ${formatINR(overview.totalIncomeActual)}, Actual Paid Expenses are ${formatINR(overview.totalExpensesActual)}, Unpaid Scheduled Bills are ${formatINR(overview.unpaidExpensesTotal)}, Net Savings is ${formatINR(overview.netSavings)}, Safe-to-Spend Today is ${formatINR(overview.safeToSpendToday)}, and Health Score is ${financialHealth.overallScore !== null ? `${financialHealth.overallScore}/100` : 'N/A'}.`
    );
    const stmtMatch = retrieved.find(r => r.source.startsWith('statement:'));
    if (stmtMatch) {
      parts.push(
        isKn
          ? `ಸಂಬಂಧಿತ ಸ್ಟೇಟ್‌ಮೆಂಟ್ ಉಲ್ಲೇಖ (${stmtMatch.source}): ${stmtMatch.text.slice(0, 260)}...`
          : `Relevant statement excerpt (${stmtMatch.source}): ${stmtMatch.text.slice(0, 260)}...`
      );
    }
  }

  return {
    answer: parts.join(' '),
    language: replyLang,
    mode: 'deterministic-verified',
    strategy: mode,
    reportDownload,
    citations: retrieved.map(r => ({ id: r.id, source: r.source, score: r.score }))
  };
}

export default {
  splitIntoChunks,
  retrieveRelevantChunks,
  buildVerifiedContextChunks,
  generateDeterministicInsights,
  generateAnalyzerInsights,
  answerFinancialQuestion
};
