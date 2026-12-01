import React from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Background3D } from '../components/common/Background3D.jsx';
import { LanguageSwitcher } from '../components/common/LanguageSwitcher.jsx';
import { Compass, Home, LogIn, ArrowLeft, ShieldAlert, Wallet, LineChart, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { checkIsAdmin } from '../App.jsx';
import { navigationTracker } from '../services/navigationTracker.js';

export function NotFoundPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useApp();

  const isAuthenticated = Boolean(user && user.isAuthenticated);
  const isAdmin = checkIsAdmin(user);
  const fallbackRoute = isAuthenticated ? (isAdmin ? '/admin' : '/dashboard') : '/login';
  const currentYear = new Date().getFullYear();

  return (
    <div className="user-portal-root" style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#E9EEF3',
      position: 'relative',
      padding: '24px',
      overflowX: 'clip',
      color: '#172033',
      fontFamily: "'Inter', 'Noto Sans Kannada', sans-serif"
    }}>
      <Background3D />
      <div style={{ position: 'relative', zIndex: 10, marginBottom: 14 }}>
        <LanguageSwitcher />
      </div>

      <div style={{
        position: 'relative',
        zIndex: 10,
        maxWidth: 540,
        width: '100%',
        background: '#E9EEF3',
        border: '1px solid #DCE4EB',
        borderRadius: 22,
        padding: '36px 28px',
        textAlign: 'center',
        boxShadow: '6px 6px 14px rgba(163, 177, 198, 0.35), -6px -6px 14px rgba(255, 255, 255, 0.85)'
      }}>
        {/* 404 Emblem */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          padding: '10px 18px',
          marginBottom: 16,
          borderRadius: 16,
          background: '#F1F5F9',
          border: '1px solid #DCE4EB',
          boxShadow: 'inset 3px 3px 7px rgba(163, 177, 198, 0.25), inset -3px -3px 7px rgba(255, 255, 255, 0.85)'
        }}>
          <Compass size={26} color="#059669" />
          <span style={{ fontSize: 28, fontWeight: 800, color: '#059669', letterSpacing: -1, fontVariantNumeric: 'tabular-nums' }}>
            404
          </span>
        </div>

        <h1 style={{
          fontSize: 26,
          fontWeight: 800,
          margin: '0 0 10px 0',
          letterSpacing: -0.5,
          color: '#172033'
        }}>
          {t('notFound.title')}
        </h1>

        <p style={{
          fontSize: 14,
          lineHeight: 1.6,
          color: '#64748B',
          margin: '0 0 22px 0'
        }}>
          {t('notFound.message')} (<code style={{ background: '#F1F5F9', padding: '2px 7px', borderRadius: 6, color: '#172033', fontSize: 12.5 }}>{location.pathname}</code>)
        </p>

        {/* Primary Action Buttons */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
          {isAuthenticated ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate(fallbackRoute)}
              style={{ width: '100%', padding: '12px 18px' }}
            >
              {isAdmin ? <ShieldAlert size={16} /> : <Home size={16} />}
              <span>{isAdmin ? t('nav.adminPortal') : t('notFound.goDashboard')}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate('/login')}
              style={{ width: '100%', padding: '12px 18px' }}
            >
              <LogIn size={16} />
              <span>{t('notFound.goLogin')}</span>
            </button>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={() => navigationTracker.goBack(navigate, fallbackRoute)}
            style={{ width: '100%', padding: '11px 18px' }}
          >
            <ArrowLeft size={16} />
            <span>{t('common.back')}</span>
          </button>
        </div>

        {/* Helpful Quick Links */}
        <div style={{
          paddingTop: 18,
          borderTop: '1px solid #DCE4EB',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 10
        }}>
          {isAuthenticated ? (
            <>
              <Link to="/dashboard" className="btn-secondary" style={{ textDecoration: 'none', padding: '7px 12px', fontSize: 12.5 }}>
                <Home size={13} />
                <span>{t('nav.dashboardShort')}</span>
              </Link>
              <Link to="/ledger" className="btn-secondary" style={{ textDecoration: 'none', padding: '7px 12px', fontSize: 12.5 }}>
                <Wallet size={13} />
                <span>{t('nav.ledger')}</span>
              </Link>
              <Link to="/forecast" className="btn-secondary" style={{ textDecoration: 'none', padding: '7px 12px', fontSize: 12.5 }}>
                <LineChart size={13} />
                <span>{t('nav.forecast')}</span>
              </Link>
              <Link to="/analyzer" className="btn-secondary" style={{ textDecoration: 'none', padding: '7px 12px', fontSize: 12.5 }}>
                <Sparkles size={13} />
                <span>{t('nav.analyzerShort')}</span>
              </Link>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-secondary" style={{ textDecoration: 'none', padding: '7px 12px', fontSize: 12.5 }}>{t('auth.signInBtn')}</Link>
              <Link to="/register" className="btn-secondary" style={{ textDecoration: 'none', padding: '7px 12px', fontSize: 12.5 }}>{t('auth.createAccountBtn')}</Link>
              <Link to="/forgot-password" className="btn-secondary" style={{ textDecoration: 'none', padding: '7px 12px', fontSize: 12.5 }}>{t('auth.forgotLink')}</Link>
            </>
          )}
        </div>

        <div style={{ marginTop: 18, fontSize: 11.5, color: '#64748B' }}>
          &copy; {currentYear} FinSight
        </div>
      </div>
    </div>
  );
}
