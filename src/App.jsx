import React from 'react';
import { Routes, Route, Navigate, useLocation, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppProvider, useApp } from './context/AppContext.jsx';
import { Header } from './components/layout/Header.jsx';
import { Sidebar } from './components/layout/Sidebar.jsx';
import { MobileBottomNav } from './components/layout/MobileBottomNav.jsx';
import { QuickAddModal } from './components/common/QuickAddModal.jsx';
import { NotificationsDrawer } from './components/common/NotificationsDrawer.jsx';
import { SettingsModal } from './components/common/SettingsModal.jsx';

// Consolidated Workspaces & Core Pages
import { OverviewDashboard } from './pages/OverviewDashboard.jsx';
import { CashLedgerWorkspace } from './pages/CashLedgerWorkspace.jsx';
import { ForecastSimulatorWorkspace } from './pages/ForecastSimulatorWorkspace.jsx';
import { PersonalFinanceAnalyzer } from './pages/PersonalFinanceAnalyzer.jsx';
import { NotificationsPage } from './pages/NotificationsPage.jsx';
import { ProfileSettings } from './pages/ProfileSettings.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { UpdatePasswordPage } from './pages/UpdatePasswordPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { OAuthCallbackHandler } from './pages/OAuthCallbackHandler.jsx';
import DemoBankPortal from './pages/DemoBankPortal.jsx';
import BankCallbackPage from './pages/BankCallbackPage.jsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.jsx';

const AdminPortal = React.lazy(() => import('./pages/admin/AdminPortal.jsx').then(m => ({ default: m.AdminPortal })));
import { Background3D } from './components/common/Background3D.jsx';
import { navigationTracker } from './services/navigationTracker.js';

import './App.css';

function LoadingScreen({ message }) {
  const { t } = useTranslation();
  const [showRetry, setShowRetry] = React.useState(false);

  React.useEffect(() => {
    const timer = setTimeout(() => setShowRetry(true), 6000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="user-portal-root" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#E9EEF3', position: 'relative' }}>
      <Background3D />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, position: 'relative', zIndex: 1, padding: 28, textAlign: 'center', background: '#E9EEF3', borderRadius: 18, border: '1px solid #DCE4EB', boxShadow: '6px 6px 14px rgba(163, 177, 198, 0.35), -6px -6px 14px rgba(255, 255, 255, 0.85)' }}>
        <div style={{ width: 38, height: 38, border: '3px solid rgba(5, 150, 105, 0.2)', borderTopColor: '#059669', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <div style={{ fontSize: 13.5, color: '#64748B', fontWeight: 600 }}>{message || t('common.verifyingSession')}</div>
        {showRetry && (
          <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn-primary"
              onClick={() => window.location.reload()}
            >
              {t('common.retryConnection')}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                try {
                  localStorage.removeItem('uip_auth_token');
                  localStorage.removeItem('uip_fallback_user');
                } catch {}
                window.location.href = '/login';
              }}
            >
              {t('common.returnToLogin')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const AUTHORIZED_ADMIN_EMAILS = ['hiteshav2006@gmail.com', 'dishankbs04@gmail.com'];

export function checkIsAdmin(user) {
  if (!user) return false;
  if (user.isAdmin || user.role === 'Super Administrator' || user.role === 'admin') return true;
  if (user.email && AUTHORIZED_ADMIN_EMAILS.includes(user.email.toLowerCase().trim())) return true;
  return false;
}

// Route Guard for Landing / Home
function HomeRoute() {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return <LoadingScreen />;
  }

  if (!user || !user.isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (checkIsAdmin(user)) {
    return <Navigate to="/admin" replace />;
  }

  return <Navigate to="/dashboard" replace />;
}

const ROUTE_META = {
  '/dashboard': {
    title: 'Overview | FinSight Treasury',
    description: 'Real-time available balance, safe-to-spend allowance, 30-day cash-flow trajectory, and lean-week savings reserve overview.'
  },
  '/ledger': {
    title: 'Cash & Ledger | FinSight Treasury',
    description: 'Track irregular client income streams, upcoming bills, and priority payment rankings in one consolidated ledger.'
  },
  '/forecast': {
    title: 'Forecast & Simulator | FinSight Treasury',
    description: 'Project multi-week cash runway, stress-test payment delays, calibrate safe-to-spend limits, and fund lean-week reserves.'
  },
  '/analyzer': {
    title: 'AI Advisor | FinSight Treasury',
    description: 'AI-powered spending intelligence, bank statement parsing, and financial insights grounded in your verified ledger.'
  },
  '/login': {
    title: 'Sign In | FinSight Treasury',
    description: 'Sign in to FinSight Uncertain Income Planner to manage cash reserves, bills, and payment delay forecasts.'
  },
  '/register': {
    title: 'Create Account | FinSight Treasury',
    description: 'Create your FinSight Treasury account to track irregular income, protect bills, and monitor cash-flow safety.'
  },
  '/setup': {
    title: 'Account Setup | FinSight Treasury',
    description: 'Configure your opening balance, safety buffer, and irregular income planning horizon.'
  },
  '/forgot-password': {
    title: 'Reset Password | FinSight Treasury',
    description: 'Request a secure password recovery link for your FinSight Treasury account.'
  },
  '/reset-password': {
    title: 'Update Password | FinSight Treasury',
    description: 'Choose a new password for your FinSight Treasury account.'
  },
  '/update-password': {
    title: 'Update Password | FinSight Treasury',
    description: 'Choose a new password for your FinSight Treasury account.'
  },
  '/settings': {
    title: 'Settings & Preferences | FinSight Treasury',
    description: 'Manage your FinSight profile, financial rules, password security, and CSV exports.'
  },
  '/notifications': {
    title: 'Notifications | FinSight Treasury',
    description: 'View upcoming bill reminders, low-balance alerts, and treasury notifications.'
  },
  '/demo-bank': {
    title: 'Nexus Demo Bank (Simulated Portal) | FinSight',
    description: 'Simulated Open Banking login, ledger, and OAuth consent portal for FinSight demonstration.'
  },
  '/bank/callback': {
    title: 'Bank Authorization Callback | FinSight Treasury',
    description: 'Exchange simulated Open Banking authorization code and synchronize your FinSight dashboard.'
  }
};

function getRouteMeta(pathname, search) {
  const params = new URLSearchParams(search || '');
  const tab = (params.get('tab') || '').toLowerCase();
  if (pathname === '/ledger') {
    if (tab === 'bills') return { title: 'Expenses & Bills · Cash & Ledger | FinSight Treasury', description: ROUTE_META['/ledger'].description };
    if (tab === 'prioritization') return { title: 'Bill Prioritization · Cash & Ledger | FinSight Treasury', description: ROUTE_META['/ledger'].description };
    return { title: 'Income · Cash & Ledger | FinSight Treasury', description: ROUTE_META['/ledger'].description };
  }
  if (pathname === '/forecast') {
    if (tab === 'delay-simulator') return { title: 'Delay Simulator · Forecast | FinSight Treasury', description: ROUTE_META['/forecast'].description };
    if (tab === 'safe-to-spend') return { title: 'Safe-to-Spend · Forecast | FinSight Treasury', description: ROUTE_META['/forecast'].description };
    if (tab === 'lean-week-savings') return { title: 'Lean-Week Savings · Forecast | FinSight Treasury', description: ROUTE_META['/forecast'].description };
    return { title: 'Cash-Flow Forecast · Forecast | FinSight Treasury', description: ROUTE_META['/forecast'].description };
  }
  if (pathname.startsWith('/admin')) {
    return {
      title: 'Admin Console | FinSight Treasury',
      description: 'FinSight Super Administrator dashboard for user management, transaction auditing, system reports, and security logs.'
    };
  }
  if (ROUTE_META[pathname]) return ROUTE_META[pathname];
  if (pathname === '/') return ROUTE_META['/dashboard'];
  return {
    title: '404 Page Not Found | FinSight Treasury',
    description: 'The requested FinSight Treasury page could not be found.'
  };
}

function NavigationWatcher() {
  const location = useLocation();

  React.useEffect(() => {
    navigationTracker.record(location.pathname + location.search);
    const meta = getRouteMeta(location.pathname, location.search);
    if (typeof document !== 'undefined') {
      document.title = meta.title;
      let descTag = document.querySelector('meta[name="description"]');
      if (!descTag) {
        descTag = document.createElement('meta');
        descTag.setAttribute('name', 'description');
        document.head.appendChild(descTag);
      }
      descTag.setAttribute('content', meta.description);
    }
  }, [location.pathname, location.search]);

  return null;
}

// Route Guard for Login Page
function LoginRoute() {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return <LoadingScreen />;
  }

  if (user && user.isAuthenticated) {
    if (checkIsAdmin(user)) {
      return <Navigate to="/admin" replace />;
    }
    return <Navigate to="/dashboard" replace />;
  }

  return <AuthPage initialMode="login" />;
}

// Route Guard for Register Page
function RegisterRoute() {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return <LoadingScreen />;
  }

  if (user && user.isAuthenticated) {
    if (checkIsAdmin(user)) {
      return <Navigate to="/admin" replace />;
    }
    return <Navigate to="/dashboard" replace />;
  }

  return <AuthPage initialMode="register" />;
}

// Route Guard for Setup Wizard Page
function SetupWizardRoute() {
  const { authLoading } = useApp();

  if (authLoading) {
    return <LoadingScreen message="Loading setup wizard..." />;
  }

  return <AuthPage initialMode="onboarding" />;
}

// User App Shell Layout
function MainAppShellLayout() {
  const { t } = useTranslation();
  const { user, authLoading, isBreakdownFallback, fallbackReason, refreshData, isSyncing, statusToast, dismissToast } = useApp();
  const location = useLocation();

  if (authLoading) {
    return <LoadingScreen />;
  }

  if (!user || !user.isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return (
    <div className="app-shell user-portal-root">
      <Background3D />
      <Sidebar />
      <div className="app-main-content">
        <Header />
        <main>
          {isBreakdownFallback && fallbackReason && (
            <div
              role="status"
              style={{
                margin: '16px 24px 0',
                padding: '10px 14px',
                borderRadius: 10,
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#92400E',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                fontSize: 13
              }}
            >
              <span><strong>{t('common.cachedMode')}:</strong> {fallbackReason}</span>
              <button
                type="button"
                className="btn-secondary"
                onClick={refreshData}
                disabled={isSyncing}
                style={{ padding: '4px 10px', fontSize: 12, whiteSpace: 'nowrap' }}
              >
                {isSyncing ? t('common.loading') : t('common.retry')}
              </button>
            </div>
          )}
          <Outlet />
        </main>
      </div>
      <QuickAddModal />
      <NotificationsDrawer />
      <SettingsModal />
      <MobileBottomNav />
      {statusToast && (
        <div
          role={statusToast.type === 'error' ? 'alert' : 'status'}
          className={`global-status-toast ${statusToast.type === 'error' ? 'error' : 'success'}`}
        >
          <span>{statusToast.message}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label={t('common.dismiss')}
            style={{ background: 'none', border: 'none', color: 'inherit', fontWeight: 700, cursor: 'pointer', fontSize: 16, lineHeight: 1 }}
          >
            &times;
          </button>
        </div>
      )}
    </div>
  );
}

// Admin Route Guard
function AdminRouteGuard() {
  const { user, authLoading } = useApp();
  const location = useLocation();

  if (authLoading) {
    return <LoadingScreen message="Verifying administrator credentials & session..." />;
  }

  if (!user || !user.isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const isAdmin = checkIsAdmin(user);
  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <React.Suspense fallback={<LoadingScreen message="Loading Administrator Portal..." />}>
      <AdminPortal />
    </React.Suspense>
  );
}

function AppRoutes() {
  return (
    <>
      <NavigationWatcher />
      <Routes>
        {/* Root Route */}
        <Route path="/" element={<HomeRoute />} />

        {/* Common Login, Register, Setup & Password Recovery Routes */}
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/register" element={<RegisterRoute />} />
        <Route path="/setup" element={<SetupWizardRoute />} />
        <Route path="/onboarding" element={<Navigate to="/setup" replace />} />
        <Route path="/forgot-password" element={<AuthPage initialMode="forgot" />} />
        <Route path="/reset-password" element={<UpdatePasswordPage />} />
        <Route path="/update-password" element={<UpdatePasswordPage />} />

        {/* Simulated External Bank Portal (Standalone Chrome) */}
        <Route path="/demo-bank" element={<DemoBankPortal />} />

        {/* OAuth Callback Handlers (Prevents 404 Route Unresolved on OAuth redirect return) */}
        <Route path="/auth/callback" element={<OAuthCallbackHandler />} />
        <Route path="/callback" element={<OAuthCallbackHandler />} />
        <Route path="/login/callback" element={<OAuthCallbackHandler />} />
        <Route path="/oauth/callback" element={<OAuthCallbackHandler />} />
        <Route path="/api/auth/callback" element={<OAuthCallbackHandler />} />

        {/* Protected User Dashboard Routes (4 Consolidated Workspaces + Legacy Redirects) */}
        <Route element={<MainAppShellLayout />}>
          <Route path="/dashboard" element={<OverviewDashboard />} />
          <Route path="/ledger" element={<CashLedgerWorkspace />} />
          <Route path="/forecast" element={<ForecastSimulatorWorkspace />} />
          <Route path="/analyzer" element={<PersonalFinanceAnalyzer />} />
          <Route path="/advisor" element={<Navigate to="/analyzer" replace />} />

          {/* Backwards-compatible Legacy Route Redirects */}
          <Route path="/income" element={<Navigate to="/ledger?tab=income" replace />} />
          <Route path="/expenses" element={<Navigate to="/ledger?tab=bills" replace />} />
          <Route path="/transactions" element={<Navigate to="/ledger?tab=bills" replace />} />
          <Route path="/prioritization" element={<Navigate to="/ledger?tab=prioritization" replace />} />
          <Route path="/simulator" element={<Navigate to="/forecast?tab=delay-simulator" replace />} />
          <Route path="/safe-to-spend" element={<Navigate to="/forecast?tab=safe-to-spend" replace />} />
          <Route path="/savings" element={<Navigate to="/forecast?tab=lean-week-savings" replace />} />

          {/* Utility Routes (also accessible via Top Utility Bar drawer & modal) */}
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/settings" element={<ProfileSettings />} />
          <Route path="/bank/callback" element={<BankCallbackPage />} />
        </Route>

        {/* Protected Admin Routes */}
        <Route path="/admin" element={<AdminRouteGuard />} />
        <Route path="/admin/*" element={<AdminRouteGuard />} />

        {/* 404 Route */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </ErrorBoundary>
  );
}

