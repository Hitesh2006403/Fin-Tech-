import { formatINR } from './financialService.js';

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
    .replace(/[^a-z0-9]+/g, ' ')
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
  const { meta, overview, spendingIntelligence, financialHealth, records } = analysis;
  const chunks = [];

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
export function generateDeterministicInsights(analysis, statements = []) {
  const { meta, overview, spendingIntelligence, financialHealth } = analysis;
  if (!meta.hasRecords && (!statements || statements.length === 0)) {
    return {
      mode: 'deterministic-verified',
      agentsUsed: ['Researcher', 'Risk Assessor', 'Strategist'],
      sections: {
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

  if (overview.highestSpendingCategory) {
    spendingPatterns.push(
      `Highest spend category is ${overview.highestSpendingCategory.category} at ${formatINR(overview.highestSpendingCategory.amount)} (${overview.highestSpendingCategory.percentage}% of ${overview.highestSpendingCategory.basis === 'actual_paid' ? 'paid expenses' : 'committed bills'}).`
    );
  }
  const split = spendingIntelligence.essentialVsDiscretionary;
  if (split.essentialAmount + split.discretionaryAmount > 0) {
    spendingPatterns.push(
      `Essential commitments account for ${split.essentialPct}% (${formatINR(split.essentialAmount)}) vs ${split.discretionaryPct}% (${formatINR(split.discretionaryAmount)}) discretionary.`
    );
  }
  if (spendingIntelligence.spendingChanges.direction === 'up' || spendingIntelligence.spendingChanges.direction === 'down') {
    const ch = spendingIntelligence.spendingChanges;
    spendingPatterns.push(
      `Paid spending moved ${ch.direction} by ${formatINR(Math.abs(ch.deltaAmount))}${ch.deltaPct !== null ? ` (${ch.deltaPct > 0 ? '+' : ''}${ch.deltaPct}%)` : ''} in ${ch.currentMonth} compared to ${ch.previousMonth}.`
    );
  }

  // Savings Opportunities
  if (split.discretionaryAmount > 0) {
    const cut15 = Math.round(split.discretionaryAmount * 0.15);
    savingsOpportunities.push(
      `Trimming discretionary spending (${formatINR(split.discretionaryAmount)}) by 15% frees ${formatINR(cut15)} directly toward your safety buffer.`
    );
  }
  if (overview.savingsRate !== null) {
    savingsOpportunities.push(
      overview.savingsRate >= 20
        ? `Actual savings rate is strong at ${overview.savingsRate}% (${formatINR(overview.netSavings)} net surplus).`
        : `Actual savings rate is ${overview.savingsRate}% (${formatINR(overview.netSavings)} net). Increasing monthly surplus helps absorb irregular income gaps.`
    );
  }

  // Overspending Warnings
  if (spendingIntelligence.unusualExpenses.length > 0) {
    for (const u of spendingIntelligence.unusualExpenses.slice(0, 2)) {
      overspendingWarnings.push(`Unusual expense: ${u.title} (${formatINR(u.amount)}) — ${u.reason}.`);
    }
  }
  if (spendingIntelligence.budgetUtilization.hasConfiguredBudget && spendingIntelligence.budgetUtilization.utilizationPct > 90) {
    overspendingWarnings.push(
      `Monthly average spend (${formatINR(spendingIntelligence.budgetUtilization.actualMonthlySpend)}) has reached ${spendingIntelligence.budgetUtilization.utilizationPct}% of your ${formatINR(spendingIntelligence.budgetUtilization.monthlyTarget)} benchmark.`
    );
  }
  if (overspendingWarnings.length === 0) {
    overspendingWarnings.push('No abnormal spending spikes detected in your current ledger.');
  }

  // Cash-Flow Risks
  if (overview.overdueExpensesTotal > 0) {
    cashFlowRisks.push(
      `Immediate obligation: ${meta.recordCounts.overdueExpenses} overdue bill(s) totaling ${formatINR(overview.overdueExpensesTotal)} require settlement to prevent late penalties.`
    );
  }
  if (overview.projectedShortfall > 0) {
    cashFlowRisks.push(
      `Safe-to-Spend is clamped at ₹0 with a ${formatINR(overview.projectedShortfall)} shortfall against upcoming commitments and your ${formatINR(overview.safetyBuffer)} buffer.`
    );
  } else {
    cashFlowRisks.push(
      `Safe-to-Spend stands at ${formatINR(overview.safeToSpendToday)} after protecting ${formatINR(overview.safetyBuffer)} safety buffer and upcoming obligations.`
    );
  }
  if (overview.uncertainIncomeTotal > 0 && overview.confirmedIncomeTotal === 0) {
    cashFlowRisks.push(
      `${formatINR(overview.uncertainIncomeTotal)} in pending income is unconfirmed; avoid committing non-essential expenses until payouts convert to confirmed or received.`
    );
  }

  // Recurring Observations
  if (spendingIntelligence.recurringExpenses.length > 0) {
    const topRec = spendingIntelligence.recurringExpenses[0];
    recurringObservations.push(
      `${spendingIntelligence.recurringExpenses.length} recurring obligation(s) detected totaling approx. ${formatINR(spendingIntelligence.monthlyRecurringTotal)}/mo (largest: ${topRec.title} at ${formatINR(topRec.amount)}).`
    );
  } else {
    recurringObservations.push('No repeated recurring expenses or active EMI schedules identified in this period.');
  }

  // Personalized Recommendations
  if (overview.overdueExpensesTotal > 0) {
    recommendations.push(`Clear overdue liabilities (${formatINR(overview.overdueExpensesTotal)}) first using Safe-to-Spend / available cash (${formatINR(overview.availableCash)}).`);
  }
  const emergency = financialHealth.indicators.emergencySavingsProgress;
  if (emergency.status !== 'insufficient_data' && emergency.numericValue !== null && emergency.numericValue < 100) {
    recommendations.push(`Continue weekly Lean-Week reserve contributions (${emergency.value}) to insulate against delayed client payments.`);
  }
  if (overview.safeToSpendToday > 0 && overview.overdueExpensesTotal === 0) {
    recommendations.push(`Keep discretionary spend strictly within ${formatINR(overview.safeToSpendToday)} until your next confirmed invoice clears.`);
  }
  if (statements?.length > 0) {
    const latestStmt = statements[statements.length - 1];
    recommendations.push(`Uploaded statement ${latestStmt.fileName} is indexed (${latestStmt.summary?.totalRows || 0} rows parsed); import any unrecorded valid items to keep your forecast synchronized.`);
  }
  if (recommendations.length === 0) {
    recommendations.push('Review upcoming bills in Bill Prioritization before committing new expenses.');
  }

  return {
    mode: 'deterministic-verified',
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
export async function generateAnalyzerInsights({ analysis, statements = [], mode = 'multi' }) {
  const deterministic = generateDeterministicInsights(analysis, statements);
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

    const systemPrompt = `You are FinSight's ${mode === 'single' ? 'Single-Agent' : 'Multi-Agent'} Personal Finance Strategist.
STRICT RULES:
- Use ONLY numbers present in the Verified Financial Context below.
- NEVER calculate new totals or invent numbers.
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
  mode = 'multi'
}) {
  const cleanQuestion = String(question || '').trim();
  if (!cleanQuestion) {
    throw new Error('Question is required.');
  }

  const chunks = buildVerifiedContextChunks(analysis, statements);
  const { chunks: retrieved, retrievalMode } = await retrieveRelevantChunksHybrid(chunks, cleanQuestion, 5);
  const qLower = cleanQuestion.toLowerCase();

  // Attempt OpenRouter grounded answer if key is configured
  const env = typeof process !== 'undefined' ? (process.env || {}) : {};
  const apiKey = (env.OPENROUTER_API_KEY || '').trim();
  if (apiKey) {
    try {
      const historySnippet = (conversationHistory || [])
        .slice(-6)
        .map(h => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.message}`)
        .join('\n');
      const contextText = retrieved.map(r => `[${r.source}] ${r.text}`).join('\n\n');

      const systemPrompt = `You are FinSight's Ask Your Finances Assistant.
STRICT RULES:
- Base EVERY numeric figure solely on the Verified Financial Context below.
- Never extrapolate or invent amounts not shown in the context.
- If the data is missing or zero, state that transparently.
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
  const { overview, spendingIntelligence, financialHealth, meta } = analysis;
  const parts = [];

  if (!meta.hasRecords && (!statements || statements.length === 0)) {
    return {
      answer: `You currently have no recorded income or expense entries in this view (Available Cash: ${formatINR(overview.availableCash)}, Safety Buffer: ${formatINR(overview.safetyBuffer)}). Add transactions or upload a CSV/PDF statement so I can analyze your cash flow accurately.`,
      mode: 'deterministic-verified',
      strategy: mode,
      citations: retrieved.map(r => ({ id: r.id, source: r.source, score: r.score }))
    };
  }

  if (/\b(safe|spend|afford|buffer|shortfall|left|liquid|cash|balance)\b/i.test(qLower)) {
    parts.push(
      `Your verified Available Cash is ${formatINR(overview.availableCash)} (after ${formatINR(overview.designatedSavings)} designated reserve), and your Safe-to-Spend Today is ${formatINR(overview.safeToSpendToday)} after protecting your ${formatINR(overview.safetyBuffer)} safety buffer and upcoming obligations.`
    );
    if (overview.overdueExpensesTotal > 0) {
      parts.push(`Note: You also have ${formatINR(overview.overdueExpensesTotal)} in unpaid overdue bills (${meta.recordCounts.overdueExpenses} item(s)).`);
    }
  }

  if (/\b(spend|expense|category|highest|top|where|most|cut|reduce)\b/i.test(qLower)) {
    if (overview.highestSpendingCategory) {
      parts.push(
        `Your highest expense category is ${overview.highestSpendingCategory.category} at ${formatINR(overview.highestSpendingCategory.amount)} (${overview.highestSpendingCategory.percentage}%).`
      );
    }
    parts.push(
      `Total actual paid expenses: ${formatINR(overview.totalExpensesActual)} (monthly avg ${formatINR(overview.monthlyAverageExpenses)}, daily avg ${formatINR(overview.dailyAverageExpenses)}).`
    );
    if (spendingIntelligence.essentialVsDiscretionary.discretionaryAmount > 0) {
      parts.push(
        `Discretionary spend is ${formatINR(spendingIntelligence.essentialVsDiscretionary.discretionaryAmount)} (${spendingIntelligence.essentialVsDiscretionary.discretionaryPct}%) vs ${formatINR(spendingIntelligence.essentialVsDiscretionary.essentialAmount)} (${spendingIntelligence.essentialVsDiscretionary.essentialPct}%) essential.`
      );
    }
  }

  if (/\b(save|saving|surplus|deficit|rate|income|earn|salary|invoice|pipeline)\b/i.test(qLower)) {
    parts.push(
      `Actual received income is ${formatINR(overview.totalIncomeActual)}, net savings is ${formatINR(overview.netSavings)} (${overview.savingsRate !== null ? `${overview.savingsRate}% savings rate` : 'no received income yet'}), with ${formatINR(overview.confirmedIncomeTotal)} confirmed and ${formatINR(overview.uncertainIncomeTotal)} uncertain income pending.`
    );
  }

  if (/\b(recurring|subscription|emi|rent|monthly|unusual|anomaly|spike|bill|overdue)\b/i.test(qLower)) {
    parts.push(
      `Detected ${spendingIntelligence.recurringExpenses.length} recurring commitment(s) averaging ${formatINR(spendingIntelligence.monthlyRecurringTotal)}/mo and ${spendingIntelligence.unusualExpenses.length} unusual expense spike(s).`
    );
    if (spendingIntelligence.unusualExpenses.length > 0) {
      parts.push(`Top anomaly: ${spendingIntelligence.unusualExpenses[0].title} (${formatINR(spendingIntelligence.unusualExpenses[0].amount)} — ${spendingIntelligence.unusualExpenses[0].reason}).`);
    }
  }

  if (/\b(health|score|risk|stable|stability|emergency)\b/i.test(qLower)) {
    parts.push(
      `Financial Health Score: ${financialHealth.overallScore !== null ? `${financialHealth.overallScore}/100 (${financialHealth.status})` : 'Insufficient data'}. Expense-to-Income Ratio: ${financialHealth.indicators.expenseToIncomeRatio.value}. Emergency Reserve: ${financialHealth.indicators.emergencySavingsProgress.value}.`
    );
  }

  if (/\b(statement|csv|pdf|upload|bank|file|document)\b/i.test(qLower) && statements?.length > 0) {
    const s = statements[statements.length - 1];
    parts.push(
      `Latest uploaded statement "${s.fileName}" (${s.fileType.toUpperCase()}) contains ${s.summary?.totalRows || 0} parsed rows: ${formatINR(s.summary?.totalCredits || 0)} credits and ${formatINR(s.summary?.totalDebits || 0)} debits (${s.summary?.duplicateCount || 0} duplicate(s) flagged).`
    );
  }

  if (parts.length === 0) {
    parts.push(
      `Based on your verified FinSight ledger (${meta.currentDateStr}): Actual Income is ${formatINR(overview.totalIncomeActual)}, Actual Paid Expenses are ${formatINR(overview.totalExpensesActual)}, Net Savings is ${formatINR(overview.netSavings)}, Safe-to-Spend Today is ${formatINR(overview.safeToSpendToday)}, and Health Score is ${financialHealth.overallScore !== null ? `${financialHealth.overallScore}/100` : 'N/A'}.`
    );
    const stmtMatch = retrieved.find(r => r.source.startsWith('statement:'));
    if (stmtMatch) {
      parts.push(`Relevant statement excerpt (${stmtMatch.source}): ${stmtMatch.text.slice(0, 260)}...`);
    }
  }

  return {
    answer: parts.join(' '),
    mode: 'deterministic-verified',
    strategy: mode,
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
