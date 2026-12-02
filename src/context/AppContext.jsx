import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  storageService,
  INITIAL_USER,
  EMPTY_PREFERENCES,
  EMPTY_LEAN_SAVINGS
} from '../services/storageService.js';
import {
  computeFinancialSnapshot,
  getTodayInTimezone,
  normalizeTimezone
} from '../services/financialEngine.js';
import { authService, clearAllAuthStorage, getAuthHeaders } from '../services/authService.js';
import { adminService } from '../services/adminService.js';
import { apiService } from '../services/apiService.js';
import { bankService, subscribeBankLedgerChanged } from '../services/bankService.js';
import i18n, { getStoredLanguage, normalizeAppLanguage, persistStoredLanguage } from '../i18n/index.js';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  // 1. Core State with LocalStorage & Session Check
  const [user, setUser] = useState(() => 
    storageService.get(storageService.KEYS.USER_PROFILE, INITIAL_USER)
  );

  const [authLoading, setAuthLoading] = useState(true);

  const [preferences, setPreferencesState] = useState(EMPTY_PREFERENCES);

  const [incomes, setIncomes] = useState([]);

  const [expenses, setExpenses] = useState([]);

  const [leanSavings, setLeanSavings] = useState(EMPTY_LEAN_SAVINGS);

  const [notifications, setNotifications] = useState([]);

  const [hasLoadedFinancials, setHasLoadedFinancials] = useState(false);
  const [isBreakdownFallback, setIsBreakdownFallback] = useState(false);
  const [fallbackReason, setFallbackReason] = useState(null);

  const [dismissedAlertIds, setDismissedAlertIds] = useState(() => {
    try {
      const raw = localStorage.getItem(`uip_dismissed_alerts_${user?.id || 'default'}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const navigate = useNavigate();
  const location = useLocation();

  // Dynamically derive activeRoute from browser pathname
  const activeRoute = useMemo(() => {
    const raw = location.pathname.replace(/^\//, '');
    if (!raw || raw === '/') return 'dashboard';
    return raw;
  }, [location.pathname]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickAddModalOpen, setQuickAddModalOpen] = useState(false);
  const [quickAddInitialTab, setQuickAddInitialTab] = useState('income');
  const [notificationsDrawerOpen, setNotificationsDrawerOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [language, setLanguageState] = useState(() => getStoredLanguage());
  const languageMutationRef = useRef(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [backendComputed, setBackendComputed] = useState(null);
  const [bankConnection, setBankConnection] = useState(null);
  const [recentBankTransactions, setRecentBankTransactions] = useState([]);
  const [bankSyncLoading, setBankSyncLoading] = useState(false);
  const [statusToast, setStatusToast] = useState(null);
  const toastTimerRef = useRef(null);
  const sessionEpochRef = useRef(0);

  const openQuickAdd = useCallback((tab = 'income') => {
    setQuickAddInitialTab(tab || 'income');
    setQuickAddModalOpen(true);
  }, []);

  const syncUiLanguage = useCallback((nextLang) => {
    const normalized = persistStoredLanguage(nextLang);
    setLanguageState(normalized);
    if (i18n.language !== normalized) {
      i18n.changeLanguage(normalized);
    }
    return normalized;
  }, []);

  useEffect(() => {
    syncUiLanguage(language);
  }, [language, syncUiLanguage]);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setStatusToast(null);
  }, []);

  const showToast = useCallback((message, type = 'success') => {
    if (!message) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setStatusToast({ id: Date.now(), type, message });
    toastTimerRef.current = setTimeout(() => {
      setStatusToast(null);
    }, 3600);
  }, []);

  const setActiveRoute = useCallback((route) => {
    if (!route) return;
    const normalized = String(route).replace(/^\//, '').toLowerCase();
    if (normalized === 'notifications') {
      setNotificationsDrawerOpen(true);
      return;
    }
    if (normalized === 'settings') {
      setSettingsModalOpen(true);
      return;
    }
    const routeAliasMap = {
      dashboard: '/dashboard',
      ledger: '/ledger',
      income: '/ledger?tab=income',
      expenses: '/ledger?tab=bills',
      transactions: '/ledger?tab=bills',
      bills: '/ledger?tab=bills',
      prioritization: '/ledger?tab=prioritization',
      forecast: '/forecast?tab=forecast',
      simulator: '/forecast?tab=delay-simulator',
      'delay-simulator': '/forecast?tab=delay-simulator',
      'safe-to-spend': '/forecast?tab=safe-to-spend',
      savings: '/forecast?tab=lean-week-savings',
      'lean-week-savings': '/forecast?tab=lean-week-savings',
      analyzer: '/analyzer',
      advisor: '/analyzer'
    };
    const dest = routeAliasMap[normalized] || (route.startsWith('/') ? route : `/${route}`);
    navigate(dest);
  }, [navigate]);

  // Check HttpOnly session on initial load from backend with timeout guard
  useEffect(() => {
    let isCancelled = false;

    // Safety timeout: Never leave authLoading true indefinitely
    const safetyTimer = setTimeout(() => {
      if (!isCancelled) {
        setAuthLoading(false);
      }
    }, 5000);

    async function checkSession() {
      const startEpoch = sessionEpochRef.current;
      try {
        const sessionUser = await authService.getCurrentUser();
        if (isCancelled || sessionEpochRef.current !== startEpoch) return;
        if (sessionUser?.__sessionInvalid) {
          setUser(null);
          clearAllAuthStorage();
        } else if (sessionUser) {
          const authUser = {
            ...sessionUser,
            isAuthenticated: true
          };
          if (sessionUser.preferredLanguage) {
            syncUiLanguage(sessionUser.preferredLanguage);
          }
          setUser(prev => ({
            ...prev,
            ...authUser
          }));
          try {
            storageService.set(storageService.KEYS.USER_PROFILE, authUser);
          } catch {}
        }
      } catch (err) {
        console.warn('Session verification check notice:', err);
      } finally {
        if (!isCancelled) {
          setAuthLoading(false);
          clearTimeout(safetyTimer);
        }
      }
    }
    checkSession();

    return () => {
      isCancelled = true;
      clearTimeout(safetyTimer);
    };
  }, []);

  // Load user-specific dataset from backend / user-scoped storage when user.id changes
  useEffect(() => {
    let isCancelled = false;
    async function loadFinancialData() {
      if (!user?.id) {
        setHasLoadedFinancials(false);
        setIsBreakdownFallback(false);
        setFallbackReason(null);
        setBackendComputed(null);
        setBankConnection(null);
        setRecentBankTransactions([]);
        setPreferencesState(EMPTY_PREFERENCES);
        setIncomes([]);
        setExpenses([]);
        setLeanSavings(EMPTY_LEAN_SAVINGS);
        setNotifications([]);
        return;
      }
      // Immediately clear previous user's records before loading next user's verified data
      setHasLoadedFinancials(false);
      setIsBreakdownFallback(false);
      setFallbackReason(null);
      setBackendComputed(null);
      setBankConnection(null);
      setRecentBankTransactions([]);
      setPreferencesState(EMPTY_PREFERENCES);
      setIncomes([]);
      setExpenses([]);
      setLeanSavings(EMPTY_LEAN_SAVINGS);
      setNotifications([]);
      const startLangEpoch = languageMutationRef.current;
      try {
        // Sequential sync-then-status ensures post-sync bank balance & recent transactions never get overwritten by stale parallel reads
        const data = await apiService.getFinancials(user.id, { syncBank: true });
        if (isCancelled || !data) return;
        const bankRes = user?.isGuest ? null : await bankService.getStatus().catch(() => null);
        if (isCancelled) return;
        if (!data.isBreakdownFallback && !user?.isGuest && languageMutationRef.current === startLangEpoch) {
          const serverLang = data.preferences?.preferredLanguage || data.computed?.language || user?.preferredLanguage;
          if (serverLang) {
            syncUiLanguage(serverLang);
          }
        }
        if (data.preferences) setPreferencesState(prev => ({ ...prev, ...data.preferences }));
        if (Array.isArray(data.incomes)) setIncomes(data.incomes);
        if (Array.isArray(data.expenses)) setExpenses(data.expenses);
        if (data.leanSavings || data.savingsGoals) {
          setLeanSavings(prev => ({ ...prev, ...(data.leanSavings || data.savingsGoals) }));
        }
        if (Array.isArray(data.notifications)) setNotifications(data.notifications);
        if (data.computed) setBackendComputed(data.computed);
        if (bankRes?.connection) {
          setBankConnection(bankRes.connection);
          setRecentBankTransactions(Array.isArray(bankRes.recentBankTransactions) ? bankRes.recentBankTransactions : []);
        } else if ('bankConnection' in data) {
          setBankConnection(data.bankConnection || null);
        }
        setIsBreakdownFallback(Boolean(data.isBreakdownFallback));
        setFallbackReason(data.fallbackReason || null);
        setHasLoadedFinancials(true);
      } catch (err) {
        console.warn('Financial data load error:', err);
      }
    }
    loadFinancialData();
    const handleFocus = async () => {
      if (user?.id && !user?.isGuest) {
        try {
          const data = await apiService.getFinancials(user.id, { syncBank: true });
          if (isCancelled || !data) return;
          if (data.isBreakdownFallback) {
            setIsBreakdownFallback(true);
            setFallbackReason(prev => prev || data.fallbackReason || null);
            return;
          }
          if (data.preferences) setPreferencesState(prev => ({ ...prev, ...data.preferences }));
          if (Array.isArray(data.incomes)) setIncomes(data.incomes);
          if (Array.isArray(data.expenses)) setExpenses(data.expenses);
          if (data.leanSavings || data.savingsGoals) {
            setLeanSavings(prev => ({ ...prev, ...(data.leanSavings || data.savingsGoals) }));
          }
          if (Array.isArray(data.notifications)) setNotifications(data.notifications);
          if (data.computed) setBackendComputed(data.computed);
          const bankRes = await bankService.getStatus().catch(() => null);
          if (isCancelled) return;
          if (bankRes?.connection) {
            setBankConnection(bankRes.connection);
            setRecentBankTransactions(Array.isArray(bankRes.recentBankTransactions) ? bankRes.recentBankTransactions : []);
          } else if ('bankConnection' in data) {
            setBankConnection(data.bankConnection || null);
          }
          setIsBreakdownFallback(false);
          setFallbackReason(null);
        } catch {}
      }
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        handleFocus();
      }
    };
    const unsubscribeBankBroadcast = subscribeBankLedgerChanged(() => {
      handleFocus();
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleFocus);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    return () => {
      isCancelled = true;
      unsubscribeBankBroadcast();
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleFocus);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [user?.id, user?.isGuest]);

  // Silent periodic background sync when connected bank is active so cross-tab/portal bank edits sync automatically
  useEffect(() => {
    if (!user?.id || user?.isGuest || bankConnection?.status !== 'connected') return;
    if (typeof window === 'undefined') return;
    const timer = window.setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const data = await apiService.getFinancials(user.id, { syncBank: true });
        if (!data || data.isBreakdownFallback) return;
        const bankRes = await bankService.getStatus().catch(() => null);
        if (data.preferences) setPreferencesState(prev => ({ ...prev, ...data.preferences }));
        if (Array.isArray(data.incomes)) setIncomes(data.incomes);
        if (Array.isArray(data.expenses)) setExpenses(data.expenses);
        if (data.leanSavings || data.savingsGoals) {
          setLeanSavings(prev => ({ ...prev, ...(data.leanSavings || data.savingsGoals) }));
        }
        if (Array.isArray(data.notifications)) setNotifications(data.notifications);
        if (data.computed) setBackendComputed(data.computed);
        if (bankRes?.connection) {
          setBankConnection(bankRes.connection);
          setRecentBankTransactions(Array.isArray(bankRes.recentBankTransactions) ? bankRes.recentBankTransactions : []);
        }
      } catch {}
    }, 15000);
    return () => window.clearInterval(timer);
  }, [user?.id, user?.isGuest, bankConnection?.status]);

  // Sync ONLY user profile and strictly user-scoped partition cache (never global unscoped financial keys)
  useEffect(() => {
    storageService.set(storageService.KEYS.USER_PROFILE, user);
  }, [user]);

  useEffect(() => {
    if (!user?.id || !hasLoadedFinancials || isBreakdownFallback) return;
    try {
      const scopedKey = `uip_partition_${user.id}`;
      const existing = JSON.parse(localStorage.getItem(scopedKey) || '{}');
      localStorage.setItem(scopedKey, JSON.stringify({
        ...existing,
        preferences,
        incomes,
        expenses,
        leanSavings,
        savingsGoals: leanSavings,
        notifications,
        bankConnection
      }));
    } catch {}
  }, [user?.id, hasLoadedFinancials, isBreakdownFallback, preferences, incomes, expenses, leanSavings, notifications, bankConnection]);

  // 2. Authoritative Financial Calculations (Backend snapshot primary, shared engine fallback for offline/guest)
  const safeIncomes = useMemo(() => Array.isArray(incomes) ? incomes : [], [incomes]);
  const safeExpenses = useMemo(() => Array.isArray(expenses) ? expenses : [], [expenses]);
  const safePrefs = preferences || EMPTY_PREFERENCES;
  const safeSavings = leanSavings || EMPTY_LEAN_SAVINGS;

  const fallbackSnapshot = useMemo(() => {
    if (backendComputed) return null;
    return computeFinancialSnapshot(
      {
        preferences: { ...safePrefs, preferredLanguage: language },
        incomes: safeIncomes,
        expenses: safeExpenses,
        leanSavings: safeSavings,
        notifications,
        bankConnection
      },
      { ...(user || {}), preferredLanguage: language }
    );
  }, [backendComputed, safePrefs, safeIncomes, safeExpenses, safeSavings, notifications, bankConnection, user, language]);

  const activeSnapshot = backendComputed || fallbackSnapshot;
  const currentDateStr = activeSnapshot?.currentDateStr || getTodayInTimezone(normalizeTimezone(user?.timezone));
  const classifiedIncomes = activeSnapshot?.classifiedIncomes || safeIncomes;
  const classifiedExpenses = activeSnapshot?.classifiedExpenses || safeExpenses;
  const balanceDetails = activeSnapshot?.balanceDetails;
  const safeToSpend = activeSnapshot?.safeToSpend;
  const standardForecast = activeSnapshot?.standardForecast;
  const rawDashboardInsights = activeSnapshot?.dashboardInsights;
  const billRanking = activeSnapshot?.billRanking;
  const leanWeekCalculations = activeSnapshot?.leanWeekCalculations;
  const upcomingBills = activeSnapshot?.upcomingBills || [];
  const overdueBills = activeSnapshot?.overdueBills || [];
  const confirmedUpcomingIncome = activeSnapshot?.confirmedUpcomingIncome ?? 0;
  const upcomingBillsNext7Days = activeSnapshot?.upcomingBillsNext7Days ?? 0;

  const dashboardInsights = useMemo(() => {
    const rawAlerts = rawDashboardInsights?.alerts || [];
    return {
      ...rawDashboardInsights,
      alerts: rawAlerts.filter(a => !dismissedAlertIds.includes(a.id))
    };
  }, [rawDashboardInsights, dismissedAlertIds]);

  const unreadNotificationCount = useMemo(() => {
    const safeNotifications = Array.isArray(notifications) ? notifications : [];
    return safeNotifications.filter(n => !n.isRead).length;
  }, [notifications]);

  // 3. Mutating Actions (Wrapped in useCallback to maintain reference equality)
  const userId = user?.id;

  const applySnapshot = useCallback((snapshot) => {
    if (!snapshot) return;
    if (snapshot.preferences) setPreferencesState(snapshot.preferences);
    if (Array.isArray(snapshot.incomes)) setIncomes(snapshot.incomes);
    if (Array.isArray(snapshot.expenses)) setExpenses(snapshot.expenses);
    if (snapshot.leanSavings || snapshot.savingsGoals) {
      setLeanSavings(snapshot.leanSavings || snapshot.savingsGoals);
    }
    if (Array.isArray(snapshot.notifications)) setNotifications(snapshot.notifications);
    if (snapshot.computed) setBackendComputed(snapshot.computed);
    if ('bankConnection' in snapshot) setBankConnection(snapshot.bankConnection || null);
    setIsBreakdownFallback(Boolean(snapshot.isBreakdownFallback));
    setFallbackReason(snapshot.fallbackReason || null);
  }, []);

  const handleMutationSync = useCallback((res, successMessage = null) => {
    if (!res) return;
    if (res.snapshot) {
      applySnapshot(res.snapshot);
      if (successMessage) showToast(successMessage, 'success');
      return;
    }
    if (user?.isGuest) {
      if (successMessage) showToast(successMessage, 'success');
      return;
    }
    if (res.syncedToBackend === false && res.syncError) {
      setIsBreakdownFallback(true);
      setFallbackReason(res.syncError);
      showToast(res.syncError, 'error');
      return;
    }
    if (successMessage) showToast(successMessage, 'success');
  }, [applySnapshot, showToast, user?.isGuest]);

  // Income Actions
  const addIncome = useCallback((incomeData) => {
    const newIncome = {
      ...incomeData,
      id: `inc_${Date.now()}`,
      amount: Number(incomeData.amount || 0)
    };
    setBackendComputed(null);
    setIncomes(prev => [newIncome, ...prev]);
    apiService.addIncome(userId, newIncome)
      .then(res => handleMutationSync(res, i18n.t('toasts.addedIncome', { title: newIncome.title })))
      .catch(e => {
        console.warn('Sync addIncome error:', e);
        showToast(i18n.t('toasts.saveIncomeError'), 'error');
      });
  }, [userId, handleMutationSync, showToast]);

  const editIncome = useCallback((id, updatedData) => {
    setBackendComputed(null);
    setIncomes(prev => prev.map(inc => inc.id === id ? { ...inc, ...updatedData, amount: Number(updatedData.amount || 0) } : inc));
    apiService.updateIncome(userId, id, updatedData)
      .then(res => handleMutationSync(res, i18n.t('toasts.updatedIncome')))
      .catch(e => {
        console.warn('Sync editIncome error:', e);
        showToast(i18n.t('toasts.updateIncomeError'), 'error');
      });
  }, [userId, handleMutationSync, showToast]);

  const deleteIncome = useCallback((id) => {
    setBackendComputed(null);
    setIncomes(prev => prev.filter(inc => inc.id !== id));
    apiService.deleteIncome(userId, id)
      .then(res => handleMutationSync(res, i18n.t('toasts.removedIncome')))
      .catch(e => {
        console.warn('Sync deleteIncome error:', e);
        showToast(i18n.t('toasts.removeIncomeError'), 'error');
      });
  }, [userId, handleMutationSync, showToast]);

  const markIncomeReceived = useCallback((id, actualDate = currentDateStr) => {
    setBackendComputed(null);
    setIncomes(prev => prev.map(inc => {
      if (inc.id === id && inc.status !== 'received') {
        return {
          ...inc,
          status: 'received',
          actualDate
        };
      }
      return inc;
    }));
    apiService.updateIncome(userId, id, { status: 'received', actualDate })
      .then(res => handleMutationSync(res, i18n.t('toasts.markedIncomeReceived')))
      .catch(e => {
        console.warn('Sync markIncomeReceived error:', e);
        showToast(i18n.t('toasts.markIncomeError'), 'error');
      });
  }, [userId, currentDateStr, handleMutationSync, showToast]);

  // Expense Actions
  const addExpense = useCallback((expenseData, options = {}) => {
    const newExpense = {
      ...expenseData,
      id: `exp_${Date.now()}`,
      amount: Number(expenseData.amount || 0),
      status: expenseData.status || 'unpaid'
    };
    const customMsg = options?.successMessage;
    setBackendComputed(null);
    setExpenses(prev => [newExpense, ...prev]);
    apiService.addExpense(userId, newExpense)
      .then(res => handleMutationSync(res, customMsg || i18n.t('toasts.addedBill', { title: newExpense.title })))
      .catch(e => {
        console.warn('Sync addExpense error:', e);
        showToast(i18n.t('toasts.saveBillError'), 'error');
      });
  }, [userId, handleMutationSync, showToast]);

  const editExpense = useCallback((id, updatedData) => {
    setBackendComputed(null);
    setExpenses(prev => prev.map(exp => exp.id === id ? { ...exp, ...updatedData, amount: Number(updatedData.amount || 0) } : exp));
    apiService.updateExpense(userId, id, updatedData)
      .then(res => handleMutationSync(res, i18n.t('toasts.updatedBill')))
      .catch(e => {
        console.warn('Sync editExpense error:', e);
        showToast(i18n.t('toasts.updateBillError'), 'error');
      });
  }, [userId, handleMutationSync, showToast]);

  const deleteExpense = useCallback((id) => {
    setBackendComputed(null);
    setExpenses(prev => prev.filter(exp => exp.id !== id));
    apiService.deleteExpense(userId, id)
      .then(res => handleMutationSync(res, i18n.t('toasts.removedBill')))
      .catch(e => {
        console.warn('Sync deleteExpense error:', e);
        showToast(i18n.t('toasts.removeBillError'), 'error');
      });
  }, [userId, handleMutationSync, showToast]);

  const markExpensePaid = useCallback((id, paidDate = currentDateStr) => {
    setBackendComputed(null);
    setExpenses(prev => prev.map(exp => {
      if (exp.id === id && exp.status !== 'paid') {
        return {
          ...exp,
          status: 'paid',
          paidDate
        };
      }
      return exp;
    }));
    apiService.updateExpense(userId, id, { status: 'paid', paidDate })
      .then(res => handleMutationSync(res, i18n.t('toasts.markedBillPaid')))
      .catch(e => {
        console.warn('Sync markExpensePaid error:', e);
        showToast(i18n.t('toasts.markBillError'), 'error');
      });
  }, [userId, currentDateStr, handleMutationSync, showToast]);

  const changeLanguage = useCallback(async (nextLang) => {
    languageMutationRef.current += 1;
    const normalized = syncUiLanguage(nextLang);
    setPreferencesState(prev => ({ ...prev, preferredLanguage: normalized }));
    setUser(prev => {
      const updated = prev ? { ...prev, preferredLanguage: normalized } : prev;
      try {
        if (updated?.isAuthenticated) {
          storageService.set(storageService.KEYS.USER_PROFILE, updated);
        }
      } catch {}
      return updated;
    });
    if (userId && !user?.isGuest) {
      setBackendComputed(null);
      try {
        const res = await apiService.updateUserLanguage(userId, normalized);
        if (res?.snapshot) {
          applySnapshot(res.snapshot);
        }
        return res;
      } catch (e) {
        console.warn('Language backend sync notice:', e);
      }
    } else {
      setBackendComputed(null);
    }
    return { language: normalized };
  }, [syncUiLanguage, userId, user?.isGuest, applySnapshot]);

  // Preferences Actions
  const setPreferences = useCallback((updater) => {
    setBackendComputed(null);
    setPreferencesState(prev => {
      const nextVal = typeof updater === 'function' ? updater(prev) : updater;
      if (nextVal?.preferredLanguage && normalizeAppLanguage(nextVal.preferredLanguage) !== language) {
        syncUiLanguage(nextVal.preferredLanguage);
      }
      apiService.updatePreferences(userId, nextVal)
        .then(handleMutationSync)
        .catch(e => console.warn('Sync updatePreferences error:', e));
      return nextVal;
    });
  }, [userId, handleMutationSync, language, syncUiLanguage]);

  // Lean-Week Savings Actions
  const updateLeanSavings = useCallback((newData) => {
    setBackendComputed(null);
    setLeanSavings(prev => {
      const updated = { ...prev, ...newData };
      apiService.updateSavings(userId, updated)
        .then(handleMutationSync)
        .catch(e => console.warn('Sync updateSavings error:', e));
      return updated;
    });
  }, [userId, handleMutationSync]);

  const contributeToSavings = useCallback((amount) => {
    const addAmt = Number(amount || 0);
    if (addAmt <= 0) return;
    setBackendComputed(null);
    setLeanSavings(prev => {
      const updated = {
        ...prev,
        currentDesignatedReserve: prev.currentDesignatedReserve + addAmt
      };
      apiService.contributeSavings(userId, addAmt)
        .then(handleMutationSync)
        .catch(e => console.warn('Sync contributeSavings error:', e));
      return updated;
    });
  }, [userId, handleMutationSync]);

  // Notification Actions
  const markNotificationRead = useCallback((id) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
    apiService.markNotificationRead(userId, id).catch(e => console.warn('Sync markNotificationRead error:', e));
  }, [userId]);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    apiService.markAllNotificationsRead(userId).catch(e => console.warn('Sync markAllNotificationsRead error:', e));
  }, [userId]);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
    apiService.clearNotifications(userId).catch(e => console.warn('Sync clearNotifications error:', e));
  }, [userId]);

  // Dismiss alert helper
  const dismissAlert = useCallback((alertId) => {
    setDismissedAlertIds(prev => {
      const next = [...new Set([...prev, alertId])];
      try {
        localStorage.setItem(`uip_dismissed_alerts_${userId || 'default'}`, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [userId]);

  // Live Cloud Synchronization: Directly pulls user financial dataset from backend REST API
  const refreshData = useCallback(async ({ syncBank = true, forceBank = false, silent = false } = {}) => {
    if (!userId) return null;
    if (!silent) setIsSyncing(true);
    try {
      const data = await apiService.getFinancials(userId, { syncBank, forceBank });
      if (data) {
        applySnapshot(data);
      }
      if (!user?.isGuest) {
        const bankRes = await bankService.getStatus().catch(() => null);
        if (bankRes?.connection) {
          setBankConnection(bankRes.connection);
          setRecentBankTransactions(Array.isArray(bankRes.recentBankTransactions) ? bankRes.recentBankTransactions : []);
        } else if (data && 'bankConnection' in data) {
          setBankConnection(data.bankConnection || null);
          if (!data.bankConnection) setRecentBankTransactions([]);
        }
      }
      return data;
    } catch (err) {
      console.warn('Live backend sync error:', err);
      return null;
    } finally {
      if (!silent) setIsSyncing(false);
    }
  }, [userId, user?.isGuest, applySnapshot]);

  // Bank Integration Actions (Simulated Open-Banking OAuth + Reconciliation)
  const refreshBankStatus = useCallback(async () => {
    if (!userId || user?.isGuest) return null;
    try {
      const res = await bankService.getStatus();
      setBankConnection(res.connection || null);
      setRecentBankTransactions(Array.isArray(res.recentBankTransactions) ? res.recentBankTransactions : []);
      return res;
    } catch (err) {
      console.warn('Bank status fetch error:', err);
      return null;
    }
  }, [userId, user?.isGuest]);

  const startBankConnect = useCallback(async ({ redirect = true } = {}) => {
    if (!userId || user?.isGuest) {
      const msg = i18n.t('toasts.bankConnectGuestError');
      showToast(msg, 'error');
      throw new Error(msg);
    }
    setBankSyncLoading(true);
    try {
      const res = await bankService.startConnect();
      if (redirect && res?.authorizeUrl) {
        navigate(res.authorizeUrl);
      }
      return res;
    } catch (err) {
      showToast(err.message || i18n.t('toasts.bankConnectStartError'), 'error');
      throw err;
    } finally {
      setBankSyncLoading(false);
    }
  }, [userId, user?.isGuest, navigate, showToast]);

  const exchangeBankCode = useCallback(async (code, state) => {
    setBankSyncLoading(true);
    try {
      const res = await bankService.exchangeCode(code, state);
      if (res.connection) setBankConnection(res.connection);
      if (Array.isArray(res.recentBankTransactions)) {
        setRecentBankTransactions(res.recentBankTransactions);
      }
      if (res.snapshot) applySnapshot(res.snapshot);
      const summary = res.summary || {};
      const newCount = (summary.importedIncomeCount || 0) + (summary.importedExpenseCount || 0);
      showToast(
        i18n.t('toasts.bankSyncCompleteDetails', {
          details: `${res.connection?.bankName || 'Demo Bank'} · ${newCount}`
        }),
        'success'
      );
      return res;
    } catch (err) {
      showToast(err.message || i18n.t('toasts.bankCallbackFailed'), 'error');
      throw err;
    } finally {
      setBankSyncLoading(false);
    }
  }, [applySnapshot, showToast]);

  const syncConnectedBank = useCallback(async ({ silent = false } = {}) => {
    if (!userId || user?.isGuest) return null;
    setBankSyncLoading(true);
    try {
      const res = await bankService.syncNow();
      if (res.connection) setBankConnection(res.connection);
      if (Array.isArray(res.recentBankTransactions)) {
        setRecentBankTransactions(res.recentBankTransactions);
      }
      if (res.snapshot) applySnapshot(res.snapshot);
      if (!silent) {
        const summary = res.summary || {};
        const parts = [];
        if (summary.importedIncomeCount) parts.push(i18n.t('toasts.incomeCount', { count: summary.importedIncomeCount }));
        if (summary.importedExpenseCount) parts.push(i18n.t('toasts.expenseCount', { count: summary.importedExpenseCount }));
        if (summary.reconciledBillsCount) parts.push(i18n.t('toasts.reconciledCount', { count: summary.reconciledBillsCount }));
        showToast(
          parts.length > 0
            ? i18n.t('toasts.bankSyncCompleteDetails', { details: parts.join(', ') })
            : i18n.t('toasts.bankSyncComplete'),
          'success'
        );
      }
      return res;
    } catch (err) {
      if (err.code === 'CONSENT_REVOKED' || err.status === 403) {
        await refreshBankStatus();
      }
      if (!silent) {
        showToast(err.message || i18n.t('toasts.bankSyncFailed'), 'error');
      }
      throw err;
    } finally {
      setBankSyncLoading(false);
    }
  }, [userId, user?.isGuest, applySnapshot, refreshBankStatus, showToast]);

  const disconnectConnectedBank = useCallback(async () => {
    if (!userId || user?.isGuest) return null;
    setBankSyncLoading(true);
    try {
      const res = await bankService.disconnect();
      setBankConnection(null);
      setRecentBankTransactions([]);
      if (res.snapshot) applySnapshot(res.snapshot);
      showToast(i18n.t('toasts.bankDisconnected'), 'success');
      return res;
    } catch (err) {
      showToast(err.message || i18n.t('toasts.bankDisconnectFailed'), 'error');
      throw err;
    } finally {
      setBankSyncLoading(false);
    }
  }, [userId, user?.isGuest, applySnapshot, showToast]);

  // Reset to clean empty ledger on backend & state
  const resetToDemoData = useCallback(async () => {
    try {
      const reset = await apiService.clearUserData(userId);
      if (reset) applySnapshot(reset);
    } catch {
      await refreshData();
    }
    setDismissedAlertIds([]);
    try {
      localStorage.removeItem(`uip_dismissed_alerts_${userId || 'default'}`);
    } catch {}
    setActiveRoute('dashboard');
  }, [refreshData, applySnapshot, setActiveRoute, userId]);

  const clearUserData = useCallback(async () => {
    try {
      const cleared = await apiService.clearUserData(userId);
      if (cleared) {
        applySnapshot(cleared);
      }
    } catch {
      setBackendComputed(null);
      setPreferencesState(EMPTY_PREFERENCES);
      setIncomes([]);
      setExpenses([]);
      setLeanSavings(EMPTY_LEAN_SAVINGS);
      setNotifications([]);
    }
    setDismissedAlertIds([]);
    try {
      localStorage.removeItem(`uip_dismissed_alerts_${userId || 'default'}`);
    } catch {}
    setActiveRoute('dashboard');
  }, [setActiveRoute, userId]);

  // Real backend authentication methods with synchronous storage persistence
  const loginWithGoogle = useCallback(async (credential) => {
    sessionEpochRef.current += 1;
    const data = await authService.verifyGoogleCredential(credential);
    const authUser = {
      ...INITIAL_USER,
      ...data.user,
      isAuthenticated: true
    };
    if (authUser.preferredLanguage) {
      syncUiLanguage(authUser.preferredLanguage);
    }
    try {
      storageService.set(storageService.KEYS.USER_PROFILE, authUser);
    } catch {}
    setUser(authUser);
    return data;
  }, [syncUiLanguage]);

  const linkGoogleAccount = useCallback(async ({ email, password, credential }) => {
    const data = await authService.linkGoogleAccount({ email, password, credential });
    const authUser = {
      ...INITIAL_USER,
      ...data.user,
      isAuthenticated: true
    };
    try {
      storageService.set(storageService.KEYS.USER_PROFILE, authUser);
    } catch {}
    setUser(authUser);
    return data;
  }, []);

  const loginWithEmail = useCallback(async (email, password) => {
    sessionEpochRef.current += 1;
    const data = await authService.loginWithEmail(email, password);
    const authUser = {
      ...INITIAL_USER,
      ...data.user,
      isAuthenticated: true
    };
    if (authUser.preferredLanguage) {
      syncUiLanguage(authUser.preferredLanguage);
    }
    try {
      storageService.set(storageService.KEYS.USER_PROFILE, authUser);
    } catch {}
    setUser(authUser);
    return data;
  }, [syncUiLanguage]);

  const registerWithEmail = useCallback(async (email, name, password) => {
    sessionEpochRef.current += 1;
    const chosenLang = getStoredLanguage();
    const data = await authService.registerWithEmail(email, name, password);
    const authUser = {
      ...INITIAL_USER,
      ...data.user,
      preferredLanguage: data.user?.preferredLanguage || chosenLang,
      isAuthenticated: true
    };
    if (chosenLang && chosenLang !== 'en' && authUser.id) {
      apiService.updateUserLanguage(authUser.id, chosenLang).catch(() => {});
    }
    try {
      storageService.set(storageService.KEYS.USER_PROFILE, authUser);
    } catch {}
    setUser(authUser);
    return data;
  }, []);

  const logout = useCallback(async () => {
    sessionEpochRef.current += 1;
    const prevUserId = user?.id;
    const capturedAuthHeaders = getAuthHeaders();
    let capturedAdminHeaders = capturedAuthHeaders;
    try {
      const adminTok = localStorage.getItem('finsight_admin_token');
      if (adminTok) {
        capturedAdminHeaders = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminTok}`
        };
      }
    } catch {}

    // Reset ALL React state and local storage synchronously BEFORE any navigation or await
    // so /login never observes stale authenticated user state during logout.
    clearAllAuthStorage();
    try {
      storageService.set(storageService.KEYS.USER_PROFILE, INITIAL_USER);
      if (prevUserId) {
        localStorage.removeItem(`uip_partition_${prevUserId}`);
        localStorage.removeItem(`uip_dismissed_alerts_${prevUserId}`);
      }
      localStorage.removeItem(storageService.KEYS.INCOMES);
      localStorage.removeItem(storageService.KEYS.EXPENSES);
      localStorage.removeItem(storageService.KEYS.PREFERENCES);
      localStorage.removeItem(storageService.KEYS.SAVINGS_GOALS);
      localStorage.removeItem(storageService.KEYS.NOTIFICATIONS);
      localStorage.removeItem(storageService.KEYS.SAVED_SIMULATIONS);
    } catch {}

    setHasLoadedFinancials(false);
    setIsBreakdownFallback(false);
    setFallbackReason(null);
    setBackendComputed(null);
    setBankConnection(null);
    setRecentBankTransactions([]);
    setNotificationsDrawerOpen(false);
    setSettingsModalOpen(false);
    setUser(INITIAL_USER);
    setPreferencesState(EMPTY_PREFERENCES);
    setIncomes([]);
    setExpenses([]);
    setLeanSavings(EMPTY_LEAN_SAVINGS);
    setNotifications([]);
    setDismissedAlertIds([]);

    await Promise.allSettled([
      authService.logout(capturedAuthHeaders),
      adminService.logout(capturedAdminHeaders)
    ]);

    navigate('/login', { replace: true });
  }, [navigate, user?.id]);

  const loginAsGuest = useCallback(() => {
    const data = authService.loginAsGuest();
    const authUser = {
      ...INITIAL_USER,
      ...data.user,
      isAuthenticated: true
    };
    try {
      storageService.set(storageService.KEYS.USER_PROFILE, authUser);
    } catch {}
    const guestLang = getStoredLanguage();
    const guestComputed = computeFinancialSnapshot(
      {
        preferences: { ...EMPTY_PREFERENCES, preferredLanguage: guestLang },
        incomes: [],
        expenses: [],
        leanSavings: EMPTY_LEAN_SAVINGS,
        notifications: []
      },
      { ...authUser, preferredLanguage: guestLang }
    );
    setBackendComputed(guestComputed);
    setUser(authUser);
    setPreferencesState(EMPTY_PREFERENCES);
    setIncomes([]);
    setExpenses([]);
    setLeanSavings(EMPTY_LEAN_SAVINGS);
    setNotifications([]);
    setBankConnection(null);
    setRecentBankTransactions([]);
    navigate('/dashboard', { replace: true });
    return data;
  }, [navigate]);

  const completeOnboarding = useCallback(async () => {
    try {
      await authService.completeOnboarding();
    } catch (e) {
      console.warn('Backend onboarding sync error:', e);
    }
    setUser(prev => ({
      ...prev,
      onboardingCompleted: true
    }));
  }, []);

  // Memoize the context value to eliminate cascading child component re-renders
  const contextValue = useMemo(() => ({
    // State
    user,
    setUser,
    authLoading,
    preferences,
    setPreferences,
    incomes: classifiedIncomes,
    expenses: classifiedExpenses,
    leanSavings,
    notifications,
    dismissedAlertIds,
    activeRoute,
    setActiveRoute,
    mobileMenuOpen,
    setMobileMenuOpen,
    quickAddModalOpen,
    setQuickAddModalOpen,
    quickAddInitialTab,
    setQuickAddInitialTab,
    openQuickAdd,
    language,
    changeLanguage,
    notificationsDrawerOpen,
    setNotificationsDrawerOpen,
    settingsModalOpen,
    setSettingsModalOpen,

    // Calculated values (from authoritative backend snapshot)
    currentDateStr,
    balanceDetails,
    safeToSpend,
    standardForecast,
    dashboardInsights,
    billRanking,
    leanWeekCalculations,
    upcomingBills,
    overdueBills,
    confirmedUpcomingIncome,
    upcomingBillsNext7Days,
    unreadNotificationCount,

    // Action methods
    addIncome,
    editIncome,
    deleteIncome,
    markIncomeReceived,

    addExpense,
    editExpense,
    deleteExpense,
    markExpensePaid,

    updateLeanSavings,
    contributeToSavings,

    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    dismissAlert,

    resetToDemoData,
    refreshData,
    isSyncing,
    bankConnection,
    recentBankTransactions,
    bankSyncLoading,
    refreshBankStatus,
    startBankConnect,
    exchangeBankCode,
    syncConnectedBank,
    disconnectConnectedBank,
    isBreakdownFallback,
    fallbackReason,
    statusToast,
    showToast,
    dismissToast,
    clearUserData,
    loginWithGoogle,
    linkGoogleAccount,
    loginWithEmail,
    registerWithEmail,
    loginAsGuest,
    completeOnboarding,
    logout
  }), [
    user,
    authLoading,
    preferences,
    setPreferences,
    incomes,
    expenses,
    leanSavings,
    notifications,
    dismissedAlertIds,
    activeRoute,
    setActiveRoute,
    mobileMenuOpen,
    quickAddModalOpen,
    quickAddInitialTab,
    openQuickAdd,
    language,
    changeLanguage,
    notificationsDrawerOpen,
    settingsModalOpen,
    user,
    balanceDetails,
    safeToSpend,
    standardForecast,
    dashboardInsights,
    billRanking,
    leanWeekCalculations,
    confirmedUpcomingIncome,
    upcomingBillsNext7Days,
    unreadNotificationCount,
    addIncome,
    editIncome,
    deleteIncome,
    markIncomeReceived,
    addExpense,
    editExpense,
    deleteExpense,
    markExpensePaid,
    updateLeanSavings,
    contributeToSavings,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    dismissAlert,
    resetToDemoData,
    refreshData,
    isSyncing,
    bankConnection,
    recentBankTransactions,
    bankSyncLoading,
    refreshBankStatus,
    startBankConnect,
    exchangeBankCode,
    syncConnectedBank,
    disconnectConnectedBank,
    isBreakdownFallback,
    fallbackReason,
    statusToast,
    showToast,
    dismissToast,
    clearUserData,
    loginWithGoogle,
    linkGoogleAccount,
    loginWithEmail,
    registerWithEmail,
    loginAsGuest,
    completeOnboarding,
    logout
  ]);

  return (
    <AppContext.Provider value={contextValue}>
      {children}
    </AppContext.Provider>
  );
}

export { AppContext };

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
