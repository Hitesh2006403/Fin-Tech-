import React from 'react';
import { Routes, Route, Navigate, useLocation, Outlet } from 'react-router-dom';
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
import { ErrorBoundary } from './components/common/ErrorBoundary.jsx';

const AdminPortal = React.lazy(() => import('./pages/admin/AdminPortal.jsx').then(m => ({ default: m.AdminPortal })));
import { Background3D } from './components/common/Background3D.jsx';
import { navigationTracker } from './services/navigationTracker.js';

import './App.css';

function LoadingScreen({ message = 'Verifying secure session...' }) {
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
        <div style={{ fontSize: 13.5, color: '#64748B', fontWeight: 600 }}>{message}</div>
        {showRetry && (
          <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn-primary"
              onClick={() => window.location.reload()}
            >
              Retry Connection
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
              Return to Login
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

function NavigationWatcher() {
  const location = useLocation();

  React.useEffect(() => {
    navigationTracker.record(location.pathname + location.search);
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
  const { user, authLoading, isBreakdownFallback, fallbackReason, refreshData, isSyncing } = useApp();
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
              <span><strong>Fallback Mode:</strong> {fallbackReason}</span>
              <button
                type="button"
                className="btn-secondary"
                onClick={refreshData}
                disabled={isSyncing}
                style={{ padding: '4px 10px', fontSize: 12, whiteSpace: 'nowrap' }}
              >
                {isSyncing ? 'Retrying...' : 'Retry Sync'}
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

