/**
 * UNCERTAIN INCOME PLANNER — CLIENT API SERVICE
 * Connects the frontend to user-isolated backend endpoints (/api/financials, etc.)
 * with automatic fallback to user-scoped local storage when offline.
 */

import { getAuthHeaders } from './authService.js';
import {
  computeFinancialSnapshot,
  analyzeUserFinances,
  generateDeterministicInsights,
  answerFinancialQuestion
} from './financialEngine.js';
import {
  EMPTY_PREFERENCES,
  EMPTY_LEAN_SAVINGS,
  INITIAL_PREFERENCES,
  INITIAL_INCOMES,
  INITIAL_EXPENSES,
  INITIAL_LEAN_SAVINGS,
  INITIAL_NOTIFICATIONS
} from './storageService.js';

function resolveApiBase() {
  let root = (import.meta.env?.VITE_API_URL || '').trim().replace(/\/+$/, '');
  root = root.replace(/\/:path\*?/g, '').replace(/:path\*?/g, '').replace(/\/\*+$/, '').trim().replace(/\/+$/, '');
  if (root.endsWith('/api')) {
    root = root.slice(0, -4);
  }
  return root ? `${root}/api` : `/api`;
}

const API_BASE = resolveApiBase();

function getUserStorageKey(userId, key) {
  return `uip_${userId || 'guest'}_${key}`;
}

function readSavedLocalPartition(userId) {
  try {
    const raw = localStorage.getItem(`uip_partition_${userId || 'guest'}`);
    if (raw) return JSON.parse(raw);
  } catch {}
  return null;
}

function getLocalPartition(userId, { allowDemoFallback = false } = {}) {
  const saved = readSavedLocalPartition(userId);
  if (saved) return saved;

  const isExplicitDemoUser = userId === 'usr_guest_demo' || userId === 'usr_alex_01';
  if (isExplicitDemoUser || allowDemoFallback) {
    return {
      preferences: { ...INITIAL_PREFERENCES },
      incomes: [...INITIAL_INCOMES],
      expenses: [...INITIAL_EXPENSES],
      savingsGoals: { ...INITIAL_LEAN_SAVINGS },
      leanSavings: { ...INITIAL_LEAN_SAVINGS },
      notifications: [...INITIAL_NOTIFICATIONS],
      scenarios: [],
      isBreakdownFallback: !isExplicitDemoUser && allowDemoFallback
    };
  }

  return {
    preferences: { ...EMPTY_PREFERENCES },
    incomes: [],
    expenses: [],
    savingsGoals: { ...EMPTY_LEAN_SAVINGS },
    leanSavings: { ...EMPTY_LEAN_SAVINGS },
    notifications: [],
    scenarios: [],
    isBreakdownFallback: false
  };
}

function saveLocalPartition(userId, data) {
  try {
    localStorage.setItem(`uip_partition_${userId || 'guest'}`, JSON.stringify(data));
  } catch (e) {
    console.warn('Local partition save error:', e);
  }
}

export const apiService = {
  /**
   * Fetches the complete, user-isolated financial dataset.
   * Starts completely empty for new accounts in normal mode; activates demo fallback ONLY
   * for explicit demo/guest sessions or on an actual backend/network breakdown when no saved records exist.
   */
  async getFinancials(userId) {
    let breakdownError = null;
    try {
      const res = await fetch(`${API_BASE}/financials`, {
        method: 'GET',
        headers: getAuthHeaders(),
        credentials: 'include'
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          saveLocalPartition(userId, json.data);
          return {
            ...json.data,
            isBreakdownFallback: false,
            fallbackReason: null
          };
        }
      } else if (res.status >= 500) {
        breakdownError = `Backend service unavailable (HTTP ${res.status}).`;
      }
    } catch (err) {
      breakdownError = `Backend connection unavailable (${err.message || 'Network error'}).`;
      console.warn('API /financials network error, checking local/fallback partition:', err);
    }

    const saved = readSavedLocalPartition(userId);
    const isExplicitDemoUser = userId === 'usr_guest_demo' || userId === 'usr_alex_01';
    const allowDemoFallback = Boolean(breakdownError && !saved);
    const local = getLocalPartition(userId, { allowDemoFallback });
    const baseSavings = local.leanSavings || local.savingsGoals || (isExplicitDemoUser || allowDemoFallback ? INITIAL_LEAN_SAVINGS : EMPTY_LEAN_SAVINGS);
    const computed = computeFinancialSnapshot({
      ...local,
      leanSavings: baseSavings
    });
    return {
      ...local,
      incomes: computed.classifiedIncomes,
      expenses: computed.classifiedExpenses,
      leanSavings: baseSavings,
      savingsGoals: baseSavings,
      notifications: computed.syncedNotifications,
      computed,
      isBreakdownFallback: Boolean(!isExplicitDemoUser && allowDemoFallback),
      fallbackReason: (!isExplicitDemoUser && allowDemoFallback)
        ? `${breakdownError} Displaying resilient fallback data until service recovers.`
        : null
    };
  },

  /**
   * Updates user preferences (starting balance, safety buffer, default horizon)
   */
  async updatePreferences(userId, prefs) {
    let syncError = null;
    try {
      const res = await fetch(`${API_BASE}/preferences`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(prefs)
      });
      if (res.ok) {
        const json = await res.json();
        return { preferences: json.preferences, snapshot: json.snapshot, syncedToBackend: true };
      }
      syncError = `HTTP ${res.status} updating preferences`;
    } catch (err) {
      syncError = err.message || 'Network error updating preferences';
      console.warn('Update preferences network error:', err);
    }
    const part = getLocalPartition(userId);
    part.preferences = { ...part.preferences, ...prefs };
    saveLocalPartition(userId, part);
    return { ...part.preferences, syncedToBackend: false, syncError };
  },

  /**
   * Records a new income item
   */
  async addIncome(userId, incomeData) {
    let syncError = null;
    try {
      const res = await fetch(`${API_BASE}/incomes`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(incomeData)
      });
      if (res.ok) {
        const json = await res.json();
        return { income: json.income, snapshot: json.snapshot, syncedToBackend: true };
      }
      syncError = `Income saved locally only (backend HTTP ${res.status}). Sign in again or retry sync to persist to Supabase.`;
    } catch (err) {
      syncError = `Income saved locally only (${err.message || 'Network error'}). Retry sync to persist to Supabase.`;
      console.warn('Add income network error:', err);
    }
    const part = getLocalPartition(userId);
    const newInc = {
      ...incomeData,
      id: `inc_${Date.now()}`,
      amount: Number(incomeData.amount || 0)
    };
    part.incomes.unshift(newInc);
    saveLocalPartition(userId, part);
    return { ...newInc, syncedToBackend: false, syncError };
  },

  /**
   * Updates an existing income item
   */
  async updateIncome(userId, id, updates) {
    let syncError = null;
    try {
      const res = await fetch(`${API_BASE}/incomes/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(updates)
      });
      if (res.ok) {
        const json = await res.json();
        return { income: json.income, snapshot: json.snapshot, syncedToBackend: true };
      }
      syncError = `Income update cached locally (backend HTTP ${res.status}).`;
    } catch (err) {
      syncError = `Income update cached locally (${err.message || 'Network error'}).`;
      console.warn('Update income network error:', err);
    }
    const part = getLocalPartition(userId);
    part.incomes = part.incomes.map(i => i.id === id ? { ...i, ...updates } : i);
    saveLocalPartition(userId, part);
    const item = part.incomes.find(i => i.id === id);
    return item ? { ...item, syncedToBackend: false, syncError } : { syncedToBackend: false, syncError };
  },

  /**
   * Deletes an income item
   */
  async deleteIncome(userId, id) {
    let syncError = null;
    try {
      const res = await fetch(`${API_BASE}/incomes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include'
      });
      if (res.ok) {
        const json = await res.json();
        return { success: true, snapshot: json.snapshot, syncedToBackend: true };
      }
      syncError = `Income deletion cached locally (backend HTTP ${res.status}).`;
    } catch (err) {
      syncError = `Income deletion cached locally (${err.message || 'Network error'}).`;
      console.warn('Delete income network error:', err);
    }
    const part = getLocalPartition(userId);
    part.incomes = part.incomes.filter(i => i.id !== id);
    saveLocalPartition(userId, part);
    return { success: true, syncedToBackend: false, syncError };
  },

  /**
   * Records a new expense or bill
   */
  async addExpense(userId, expenseData) {
    let syncError = null;
    try {
      const res = await fetch(`${API_BASE}/expenses`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(expenseData)
      });
      if (res.ok) {
        const json = await res.json();
        return { expense: json.expense, snapshot: json.snapshot, syncedToBackend: true };
      }
      syncError = `Expense saved locally only (backend HTTP ${res.status}). Sign in again or retry sync to persist to Supabase.`;
    } catch (err) {
      syncError = `Expense saved locally only (${err.message || 'Network error'}). Retry sync to persist to Supabase.`;
      console.warn('Add expense network error:', err);
    }
    const part = getLocalPartition(userId);
    const newExp = {
      ...expenseData,
      id: `exp_${Date.now()}`,
      amount: Number(expenseData.amount || 0),
      status: expenseData.status || 'unpaid'
    };
    part.expenses.unshift(newExp);
    saveLocalPartition(userId, part);
    return { ...newExp, syncedToBackend: false, syncError };
  },

  /**
   * Updates an existing expense or bill
   */
  async updateExpense(userId, id, updates) {
    let syncError = null;
    try {
      const res = await fetch(`${API_BASE}/expenses/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(updates)
      });
      if (res.ok) {
        const json = await res.json();
        return { expense: json.expense, snapshot: json.snapshot, syncedToBackend: true };
      }
      syncError = `Expense update cached locally (backend HTTP ${res.status}).`;
    } catch (err) {
      syncError = `Expense update cached locally (${err.message || 'Network error'}).`;
      console.warn('Update expense network error:', err);
    }
    const part = getLocalPartition(userId);
    part.expenses = part.expenses.map(e => e.id === id ? { ...e, ...updates } : e);
    saveLocalPartition(userId, part);
    const item = part.expenses.find(e => e.id === id);
    return item ? { ...item, syncedToBackend: false, syncError } : { syncedToBackend: false, syncError };
  },

  /**
   * Deletes an expense or bill
   */
  async deleteExpense(userId, id) {
    let syncError = null;
    try {
      const res = await fetch(`${API_BASE}/expenses/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include'
      });
      if (res.ok) {
        const json = await res.json();
        return { success: true, snapshot: json.snapshot, syncedToBackend: true };
      }
      syncError = `Expense deletion cached locally (backend HTTP ${res.status}).`;
    } catch (err) {
      syncError = `Expense deletion cached locally (${err.message || 'Network error'}).`;
      console.warn('Delete expense network error:', err);
    }
    const part = getLocalPartition(userId);
    part.expenses = part.expenses.filter(e => e.id !== id);
    saveLocalPartition(userId, part);
    return { success: true, syncedToBackend: false, syncError };
  },

  /**
   * Updates lean-week savings targets
   */
  async updateSavings(userId, updates) {
    let syncError = null;
    try {
      const res = await fetch(`${API_BASE}/savings`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(updates)
      });
      if (res.ok) {
        const json = await res.json();
        return { savingsGoals: json.leanSavings || json.savingsGoals, snapshot: json.snapshot, syncedToBackend: true };
      }
      syncError = `Savings update cached locally (backend HTTP ${res.status}).`;
    } catch (err) {
      syncError = `Savings update cached locally (${err.message || 'Network error'}).`;
      console.warn('Update savings network error:', err);
    }
    const part = getLocalPartition(userId);
    part.savingsGoals = { ...part.savingsGoals, ...updates };
    saveLocalPartition(userId, part);
    return { ...part.savingsGoals, syncedToBackend: false, syncError };
  },

  /**
   * Deposits into designated savings reserve
   */
  async contributeSavings(userId, amount) {
    let syncError = null;
    try {
      const res = await fetch(`${API_BASE}/savings/deposit`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ amount })
      });
      if (res.ok) {
        const json = await res.json();
        return { savingsGoals: json.leanSavings || json.savingsGoals, snapshot: json.snapshot, syncedToBackend: true };
      }
      syncError = `Savings deposit cached locally (backend HTTP ${res.status}).`;
    } catch (err) {
      syncError = `Savings deposit cached locally (${err.message || 'Network error'}).`;
      console.warn('Contribute savings network error:', err);
    }
    const part = getLocalPartition(userId);
    part.savingsGoals.currentDesignatedReserve = (part.savingsGoals.currentDesignatedReserve || 0) + Number(amount || 0);
    saveLocalPartition(userId, part);
    return { ...part.savingsGoals, syncedToBackend: false, syncError };
  },

  /**
   * Marks a notification as read
   */
  async markNotificationRead(userId, id) {
    try {
      await fetch(`${API_BASE}/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        credentials: 'include'
      });
    } catch {}
    const part = getLocalPartition(userId);
    part.notifications = part.notifications.map(n => n.id === id ? { ...n, isRead: true } : n);
    saveLocalPartition(userId, part);
  },

  /**
   * Marks all notifications as read
   */
  async markAllNotificationsRead(userId) {
    try {
      await fetch(`${API_BASE}/notifications/read-all`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include'
      });
    } catch {}
    const part = getLocalPartition(userId);
    part.notifications = part.notifications.map(n => ({ ...n, isRead: true }));
    saveLocalPartition(userId, part);
  },

  /**
   * Clears all notifications
   */
  async clearNotifications(userId) {
    try {
      await fetch(`${API_BASE}/notifications`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include'
      });
    } catch {}
    const part = getLocalPartition(userId);
    part.notifications = [];
    saveLocalPartition(userId, part);
  },

  /**
   * Resets current user state to demo data
   */
  async resetToDemo(userId) {
    try {
      const res = await fetch(`${API_BASE}/demo/reset`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include'
      });
      if (res.ok) {
        const json = await res.json();
        return json.data || json.financials;
      }
    } catch (err) {
      console.warn('Demo reset network error:', err);
    }
    const demoData = {
      preferences: { ...INITIAL_PREFERENCES },
      incomes: [...INITIAL_INCOMES],
      expenses: [...INITIAL_EXPENSES],
      savingsGoals: { ...INITIAL_LEAN_SAVINGS },
      notifications: [...INITIAL_NOTIFICATIONS],
      scenarios: []
    };
    saveLocalPartition(userId, demoData);
    return demoData;
  },

  /**
   * Clears user financial data for a fresh start
   */
  async clearUserData(userId) {
    try {
      const res = await fetch(`${API_BASE}/demo/clear`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include'
      });
      if (res.ok) {
        const json = await res.json();
        return json.data || json.financials;
      }
    } catch (err) {
      console.warn('Clear user data network error:', err);
    }
    const emptyData = {
      preferences: { ...EMPTY_PREFERENCES },
      incomes: [],
      expenses: [],
      savingsGoals: { ...EMPTY_LEAN_SAVINGS },
      leanSavings: { ...EMPTY_LEAN_SAVINGS },
      notifications: [],
      scenarios: []
    };
    saveLocalPartition(userId, emptyData);
    return emptyData;
  },

  /**
   * Checks database connectivity & status
   */
  async getDatabaseStatus() {
    try {
      const res = await fetch(`${API_BASE}/database/status`);
      if (res.ok) return await res.json();
    } catch {}
    return {
      status: 'offline',
      activeDatabase: 'Browser Local Storage',
      supabaseConfigured: false
    };
  },

  /**
   * Personal Finance Analyzer API (strictly authenticated & user-isolated, with resilient local proxy retry & client fallback)
   */
  async _analyzerFetch(path, options = {}) {
    const rawHeaders = { ...(options.headers || {}) };
    if (rawHeaders.Authorization && /[\r\n]/.test(rawHeaders.Authorization)) {
      delete rawHeaders.Authorization;
    }

    const reqOpts = {
      ...options,
      headers: rawHeaders,
      credentials: 'include'
    };

    try {
      return await fetch(`${API_BASE}${path}`, reqOpts);
    } catch (primaryErr) {
      // Retry directly against local backend ports if Vite proxy drops or localhost resolves IPv6
      const isLocalHost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

      if (isLocalHost) {
        const directBases = ['http://127.0.0.1:3001/api', 'http://localhost:3001/api'];
        for (const base of directBases) {
          try {
            return await fetch(`${base}${path}`, reqOpts);
          } catch {
            // Try next fallback base
          }
        }
      }
      throw primaryErr;
    }
  },

  _buildClientFallbackAnalysis({ financialData = {}, userProfile = {}, filters = {}, mode = 'multi' } = {}) {
    const analysis = analyzeUserFinances({ financialData, userProfile, filters });
    const insights = {
      ...generateDeterministicInsights(analysis, []),
      strategy: mode === 'single' ? 'single-deterministic' : 'multi-deterministic',
      retrievedSources: ['finsight_overview', 'finsight_categories', 'finsight_health']
    };
    return {
      success: true,
      isLocalFallback: true,
      analysis,
      insights,
      statements: [],
      chatHistory: [],
      aiStatus: {
        openRouterConfigured: false,
        huggingFaceConfigured: false,
        activeMode: insights.mode
      }
    };
  },

  async getAnalyzerOverview({
    startDate = '',
    endDate = '',
    month = 'all',
    scenario = '',
    mode = 'multi',
    fallbackFinancialData = null,
    userProfile = null
  } = {}) {
    const params = new URLSearchParams();
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (month && month !== 'all') params.set('month', month);
    if (scenario) params.set('scenario', scenario);
    if (mode) params.set('mode', mode);

    const qs = params.toString();
    try {
      const res = await this._analyzerFetch(`/analyzer/overview${qs ? `?${qs}` : ''}`, {
        method: 'GET',
        headers: getAuthHeaders()
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        return json;
      }

      const token = typeof localStorage !== 'undefined' ? localStorage.getItem('uip_auth_token') : null;
      const isClientSession = Boolean(
        !token ||
        token.startsWith('offline_') ||
        token.startsWith('demo_') ||
        token.startsWith('guest_') ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('uip_guest_session') === 'true')
      );

      if ((res.status === 401 && isClientSession) || res.status >= 500) {
        if (fallbackFinancialData) {
          const fb = this._buildClientFallbackAnalysis({
            financialData: fallbackFinancialData,
            userProfile,
            filters: { startDate: startDate || null, endDate: endDate || null, month, scenario },
            mode
          });
          fb.fallbackReason = res.status >= 500
            ? `Backend API error (HTTP ${res.status}). Displaying resilient fallback analysis.`
            : 'Using active local/guest session data. Sign in with a backend account to sync uploaded statements to cloud storage.';
          return fb;
        }
      }

      throw new Error(json.error || `Failed to load Personal Finance Analyzer (${res.status}).`);
    } catch (err) {
      const isNetworkErr = err.name === 'TypeError' || /failed to fetch|networkerror|load failed/i.test(err.message || '');
      if (isNetworkErr && fallbackFinancialData) {
        const fb = this._buildClientFallbackAnalysis({
          financialData: fallbackFinancialData,
          userProfile,
          filters: { startDate: startDate || null, endDate: endDate || null, month, scenario },
          mode
        });
        fb.fallbackReason = `Backend API temporarily unreachable (${err.message}). Showing live calculations from your loaded FinSight records.`;
        return fb;
      }
      throw err;
    }
  },

  async generateAnalyzerInsights({
    startDate = '',
    endDate = '',
    month = 'all',
    scenario = '',
    mode = 'multi',
    fallbackFinancialData = null,
    userProfile = null
  } = {}) {
    try {
      const res = await this._analyzerFetch('/analyzer/insights', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ startDate: startDate || null, endDate: endDate || null, month, scenario: scenario || undefined, mode })
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) return json;
      if ((res.status === 401 || res.status >= 500) && fallbackFinancialData) {
        const fb = this._buildClientFallbackAnalysis({
          financialData: fallbackFinancialData,
          userProfile,
          filters: { startDate: startDate || null, endDate: endDate || null, month, scenario },
          mode
        });
        if (res.status >= 500) {
          fb.fallbackReason = `Backend API error (HTTP ${res.status}). Displaying resilient deterministic fallback insights.`;
        }
        return fb;
      }
      throw new Error(json.error || 'Failed to generate AI financial insights.');
    } catch (err) {
      const isNetworkErr = err.name === 'TypeError' || /failed to fetch|networkerror|load failed/i.test(err.message || '');
      if (isNetworkErr && fallbackFinancialData) {
        return this._buildClientFallbackAnalysis({
          financialData: fallbackFinancialData,
          userProfile,
          filters: { startDate: startDate || null, endDate: endDate || null, month, scenario },
          mode
        });
      }
      throw err;
    }
  },

  async askAnalyzerQuestion({
    question,
    startDate = '',
    endDate = '',
    month = 'all',
    scenario = '',
    mode = 'multi',
    fallbackFinancialData = null,
    userProfile = null,
    fallbackChatHistory = []
  }) {
    try {
      const res = await this._analyzerFetch('/analyzer/ask', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ question, startDate: startDate || null, endDate: endDate || null, month, scenario: scenario || undefined, mode })
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) return json;

      const token = typeof localStorage !== 'undefined' ? localStorage.getItem('uip_auth_token') : null;
      const isClientSession = Boolean(
        !token || token.startsWith('offline_') || token.startsWith('demo_') || token.startsWith('guest_') ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('uip_guest_session') === 'true')
      );

      if (((res.status === 401 && isClientSession) || res.status >= 500) && fallbackFinancialData) {
        const analysis = analyzeUserFinances({
          financialData: fallbackFinancialData,
          userProfile,
          filters: { startDate: startDate || null, endDate: endDate || null, month, scenario }
        });
        const reply = await answerFinancialQuestion({
          question,
          analysis,
          statements: [],
          conversationHistory: fallbackChatHistory,
          mode
        });
        const nextHistory = [
          ...(fallbackChatHistory || []),
          { id: `chat_u_${Date.now()}`, role: 'user', message: question, mode, createdAt: new Date().toISOString() },
          { id: `chat_a_${Date.now() + 1}`, role: 'assistant', message: reply.answer, mode: reply.mode, citations: reply.citations, createdAt: new Date().toISOString() }
        ];
        return {
          success: true,
          isLocalFallback: true,
          fallbackReason: res.status >= 500 ? `Backend API error (HTTP ${res.status}). Answered locally from active records.` : undefined,
          reply,
          chatHistory: nextHistory
        };
      }

      throw new Error(json.error || 'Failed to answer financial question.');
    } catch (err) {
      const isNetworkErr = err.name === 'TypeError' || /failed to fetch|networkerror|load failed/i.test(err.message || '');
      if (isNetworkErr && fallbackFinancialData) {
        const analysis = analyzeUserFinances({
          financialData: fallbackFinancialData,
          userProfile,
          filters: { startDate: startDate || null, endDate: endDate || null, month, scenario }
        });
        const reply = await answerFinancialQuestion({
          question,
          analysis,
          statements: [],
          conversationHistory: fallbackChatHistory,
          mode
        });
        const nextHistory = [
          ...(fallbackChatHistory || []),
          { id: `chat_u_${Date.now()}`, role: 'user', message: question, mode, createdAt: new Date().toISOString() },
          { id: `chat_a_${Date.now() + 1}`, role: 'assistant', message: reply.answer, mode: reply.mode, citations: reply.citations, createdAt: new Date().toISOString() }
        ];
        return { success: true, isLocalFallback: true, reply, chatHistory: nextHistory };
      }
      throw err;
    }
  },

  async clearAnalyzerChat() {
    const res = await this._analyzerFetch('/analyzer/chat', {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || 'Failed to clear chat history.');
    }
    return json;
  },

  async uploadAnalyzerStatement(file) {
    const formData = new FormData();
    formData.append('file', file);
    const { 'Content-Type': _ignored, ...authOnlyHeaders } = getAuthHeaders();

    const res = await this._analyzerFetch('/analyzer/statements/upload', {
      method: 'POST',
      headers: authOnlyHeaders,
      body: formData
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || 'Failed to parse uploaded statement.');
    }
    return json;
  },

  async importAnalyzerStatement({ statementId, rows, filters }) {
    const res = await this._analyzerFetch('/analyzer/statements/import', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ statementId, rows, filters })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || 'Failed to import statement records.');
    }
    return json;
  },

  async deleteAnalyzerStatement(statementId) {
    const res = await this._analyzerFetch(`/analyzer/statements/${encodeURIComponent(statementId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || 'Failed to delete statement.');
    }
    return json;
  }
};
