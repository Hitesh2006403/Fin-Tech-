import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  storageService,
  INITIAL_USER,
  EMPTY_PREFERENCES,
  EMPTY_LEAN_SAVINGS,
  INITIAL_PREFERENCES,
  INITIAL_INCOMES,
  INITIAL_EXPENSES,
  INITIAL_LEAN_SAVINGS,
  INITIAL_NOTIFICATIONS
} from '../services/storageService.js';
import {
  computeFinancialSnapshot,
  getTodayInTimezone,
  normalizeTimezone
} from '../services/financialEngine.js';
import { authService, clearAllAuthStorage, getAuthHeaders } from '../services/authService.js';
import { adminService } from '../services/adminService.js';
import { apiService } from '../services/apiService.js';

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
  const [notificationsDrawerOpen, setNotificationsDrawerOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [backendComputed, setBackendComputed] = useState(null);
  const [statusToast, setStatusToast] = useState(null);
  const toastTimerRef = useRef(null);
  const sessionEpochRef = useRef(0);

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
        if (sessionUser) {
          const authUser = {
            ...sessionUser,
            isAuthenticated: true
          };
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
      setPreferencesState(EMPTY_PREFERENCES);
      setIncomes([]);
      setExpenses([]);
      setLeanSavings(EMPTY_LEAN_SAVINGS);
      setNotifications([]);
      try {
        const data = await apiService.getFinancials(user.id);
        if (isCancelled || !data) return;
        if (data.preferences) setPreferencesState(prev => ({ ...prev, ...data.preferences }));
        if (Array.isArray(data.incomes)) setIncomes(data.incomes);
        if (Array.isArray(data.expenses)) setExpenses(data.expenses);
        if (data.leanSavings || data.savingsGoals) {
          setLeanSavings(prev => ({ ...prev, ...(data.leanSavings || data.savingsGoals) }));
        }
        if (Array.isArray(data.notifications)) setNotifications(data.notifications);
        if (data.computed) setBackendComputed(data.computed);
        setIsBreakdownFallback(Boolean(data.isBreakdownFallback));
        setFallbackReason(data.fallbackReason || null);
        setHasLoadedFinancials(true);
      } catch (err) {
        console.warn('Financial data load error:', err);
      }
    }
    loadFinancialData();
    const handleFocus = () => {
      if (user?.id && !user?.isGuest) {
        apiService.getFinancials(user.id)
          .then(data => {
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
            setIsBreakdownFallback(false);
            setFallbackReason(null);
          })
          .catch(() => {});
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleFocus);
    }
    return () => {
      isCancelled = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleFocus);
      }
    };
  }, [user?.id, user?.isGuest]);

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
        notifications
      }));
    } catch {}
  }, [user?.id, hasLoadedFinancials, isBreakdownFallback, preferences, incomes, expenses, leanSavings, notifications]);

  // 2. Authoritative Financial Calculations (Backend snapshot primary, shared engine fallback for offline/guest)
  const safeIncomes = useMemo(() => Array.isArray(incomes) ? incomes : [], [incomes]);
  const safeExpenses = useMemo(() => Array.isArray(expenses) ? expenses : [], [expenses]);
  const safePrefs = preferences || EMPTY_PREFERENCES;
  const safeSavings = leanSavings || EMPTY_LEAN_SAVINGS;

  const fallbackSnapshot = useMemo(() => {
    if (backendComputed) return null;
    return computeFinancialSnapshot(
      {
        preferences: safePrefs,
        incomes: safeIncomes,
        expenses: safeExpenses,
        leanSavings: safeSavings,
        notifications
      },
      user
    );
  }, [backendComputed, safePrefs, safeIncomes, safeExpenses, safeSavings, notifications, user]);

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
      .then(res => handleMutationSync(res, `Added income "${newIncome.title}".`))
      .catch(e => {
        console.warn('Sync addIncome error:', e);
        showToast('Failed to save income entry to server.', 'error');
      });
  }, [userId, handleMutationSync, showToast]);

  const editIncome = useCallback((id, updatedData) => {
    setBackendComputed(null);
    setIncomes(prev => prev.map(inc => inc.id === id ? { ...inc, ...updatedData, amount: Number(updatedData.amount || 0) } : inc));
    apiService.updateIncome(userId, id, updatedData)
      .then(res => handleMutationSync(res, 'Income record updated.'))
      .catch(e => {
        console.warn('Sync editIncome error:', e);
        showToast('Failed to update income entry.', 'error');
      });
  }, [userId, handleMutationSync, showToast]);

  const deleteIncome = useCallback((id) => {
    setBackendComputed(null);
    setIncomes(prev => prev.filter(inc => inc.id !== id));
    apiService.deleteIncome(userId, id)
      .then(res => handleMutationSync(res, 'Income record removed.'))
      .catch(e => {
        console.warn('Sync deleteIncome error:', e);
        showToast('Failed to remove income record.', 'error');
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
      .then(res => handleMutationSync(res, 'Income marked as received in bank.'))
      .catch(e => {
        console.warn('Sync markIncomeReceived error:', e);
        showToast('Failed to mark income received.', 'error');
      });
  }, [userId, currentDateStr, handleMutationSync, showToast]);

  // Expense Actions
  const addExpense = useCallback((expenseData) => {
    const newExpense = {
      ...expenseData,
      id: `exp_${Date.now()}`,
      amount: Number(expenseData.amount || 0),
      status: expenseData.status || 'unpaid'
    };
    setBackendComputed(null);
    setExpenses(prev => [newExpense, ...prev]);
    apiService.addExpense(userId, newExpense)
      .then(res => handleMutationSync(res, `Added bill "${newExpense.title}".`))
      .catch(e => {
        console.warn('Sync addExpense error:', e);
        showToast('Failed to save bill entry to server.', 'error');
      });
  }, [userId, handleMutationSync, showToast]);

  const editExpense = useCallback((id, updatedData) => {
    setBackendComputed(null);
    setExpenses(prev => prev.map(exp => exp.id === id ? { ...exp, ...updatedData, amount: Number(updatedData.amount || 0) } : exp));
    apiService.updateExpense(userId, id, updatedData)
      .then(res => handleMutationSync(res, 'Bill record updated.'))
      .catch(e => {
        console.warn('Sync editExpense error:', e);
        showToast('Failed to update bill record.', 'error');
      });
  }, [userId, handleMutationSync, showToast]);

  const deleteExpense = useCallback((id) => {
    setBackendComputed(null);
    setExpenses(prev => prev.filter(exp => exp.id !== id));
    apiService.deleteExpense(userId, id)
      .then(res => handleMutationSync(res, 'Bill record removed.'))
      .catch(e => {
        console.warn('Sync deleteExpense error:', e);
        showToast('Failed to remove bill record.', 'error');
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
      .then(res => handleMutationSync(res, 'Bill marked as paid.'))
      .catch(e => {
        console.warn('Sync markExpensePaid error:', e);
        showToast('Failed to mark bill as paid.', 'error');
      });
  }, [userId, currentDateStr, handleMutationSync, showToast]);

  // Preferences Actions
  const setPreferences = useCallback((updater) => {
    setBackendComputed(null);
    setPreferencesState(prev => {
      const nextVal = typeof updater === 'function' ? updater(prev) : updater;
      apiService.updatePreferences(userId, nextVal)
        .then(handleMutationSync)
        .catch(e => console.warn('Sync updatePreferences error:', e));
      return nextVal;
    });
  }, [userId, handleMutationSync]);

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
  const refreshData = useCallback(async () => {
    if (!userId) return;
    setIsSyncing(true);
    try {
      const data = await apiService.getFinancials(userId);
      if (data) {
        applySnapshot(data);
      }
      return data;
    } catch (err) {
      console.warn('Live backend sync error:', err);
    } finally {
      setIsSyncing(false);
    }
  }, [userId, applySnapshot]);

  // Reset to benchmark demo data on backend & state
  const resetToDemoData = useCallback(async () => {
    try {
      const reset = await apiService.resetToDemo(userId);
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
    try {
      storageService.set(storageService.KEYS.USER_PROFILE, authUser);
    } catch {}
    setUser(authUser);
    return data;
  }, []);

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
    try {
      storageService.set(storageService.KEYS.USER_PROFILE, authUser);
    } catch {}
    setUser(authUser);
    return data;
  }, []);

  const registerWithEmail = useCallback(async (email, name, password) => {
    sessionEpochRef.current += 1;
    const data = await authService.registerWithEmail(email, name, password);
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
    const guestComputed = computeFinancialSnapshot(
      {
        preferences: INITIAL_PREFERENCES,
        incomes: INITIAL_INCOMES,
        expenses: INITIAL_EXPENSES,
        leanSavings: INITIAL_LEAN_SAVINGS,
        notifications: []
      },
      authUser
    );
    setBackendComputed(guestComputed);
    setUser(authUser);
    setPreferencesState(INITIAL_PREFERENCES);
    setIncomes(guestComputed.classifiedIncomes);
    setExpenses(guestComputed.classifiedExpenses);
    setLeanSavings(INITIAL_LEAN_SAVINGS);
    setNotifications(guestComputed.syncedNotifications);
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
    notificationsDrawerOpen,
    settingsModalOpen,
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

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
