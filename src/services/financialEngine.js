/**
 * UNCERTAIN INCOME PLANNER — SHARED FINANCIAL ENGINE BRIDGE
 *
 * Re-exports the single authoritative implementation from backend/services/financialService.js
 * so zero financial calculation or classification logic is duplicated between frontend and backend.
 */
export {
  DEFAULT_TIMEZONE,
  normalizeTimezone,
  getTodayInTimezone,
  normalizeISODate,
  formatINR,
  parseDate,
  toISODate,
  addDays,
  diffInDays,
  classifyBillStatus,
  classifyIncomeStatus,
  calculateCurrentBalance,
  calculateSafeToSpend,
  generateCashFlowForecast,
  simulatePaymentDelay,
  rankBills,
  calculateLeanWeekSavings,
  generateDashboardInsights,
  resolveDynamicNotification,
  syncDynamicNotifications,
  computeFinancialSnapshot
} from '../../backend/services/financialService.js';

export { analyzeUserFinances } from '../../backend/services/analyzerService.js';
export {
  generateDeterministicInsights,
  answerFinancialQuestion
} from '../../backend/services/analyzerRagService.js';
export { parseVoiceExpenseInput } from '../../backend/services/voiceExpenseService.js';
export { normalizeLanguage, SUPPORTED_LANGUAGES } from '../../backend/services/i18nService.js';
