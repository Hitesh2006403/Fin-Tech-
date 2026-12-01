import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Landmark,
  ArrowRight,
  XCircle
} from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { formatINR } from '../services/financialEngine.js';

// Deduplicates OAuth code exchange across React 19 StrictMode double-mounts without dropping state updates
const inFlightExchangeCache = new Map();

export default function BankCallbackPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { exchangeBankCode, refreshBankStatus, user, authLoading } = useApp();

  const code = searchParams.get('code') || '';
  const state = searchParams.get('state') || '';
  const oauthError = searchParams.get('error') || '';
  const oauthErrorDesc = searchParams.get('error_description') || '';

  const [status, setStatus] = useState('exchanging'); // 'exchanging' | 'success' | 'denied' | 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (authLoading) return;
    let isMounted = true;

    if (oauthError) {
      setStatus('denied');
      setErrorMessage(
        oauthErrorDesc ||
          (oauthError === 'access_denied'
            ? 'Consent was denied in Nexus Demo Bank. No bank account or transactions were imported.'
            : `Bank authorization stopped (${oauthError}).`)
      );
      return () => {
        isMounted = false;
      };
    }

    if (!code || !state) {
      setStatus('error');
      setErrorMessage('Missing OAuth authorization code or security state parameter.');
      return () => {
        isMounted = false;
      };
    }

    if (!user?.isAuthenticated || user?.isGuest) {
      setStatus('error');
      setErrorMessage('You must be signed into an authenticated FinSight account to complete bank authorization.');
      return () => {
        isMounted = false;
      };
    }

    const requestKey = `${user.id || 'u'}|${code}|${state}`;
    let exchangePromise = inFlightExchangeCache.get(requestKey);
    if (!exchangePromise) {
      exchangePromise = exchangeBankCode(code, state).catch(async (err) => {
        // Recover gracefully if user refreshed callback URL after initial single-use code exchange already connected
        if (/already been used|expired/i.test(err?.message || '')) {
          const statusRes = await refreshBankStatus();
          if (statusRes?.connected && statusRes.connection) {
            return {
              success: true,
              connection: statusRes.connection,
              summary: statusRes.connection.lastSyncSummary || {}
            };
          }
        }
        throw err;
      });
      inFlightExchangeCache.set(requestKey, exchangePromise);
      setTimeout(() => inFlightExchangeCache.delete(requestKey), 30000);
    }

    setStatus('exchanging');
    exchangePromise
      .then(res => {
        if (!isMounted) return;
        setResult(res);
        setStatus('success');
      })
      .catch(err => {
        inFlightExchangeCache.delete(requestKey);
        if (!isMounted) return;
        setStatus('error');
        setErrorMessage(err.message || 'Authorization code exchange failed.');
      });

    return () => {
      isMounted = false;
    };
  }, [authLoading, code, state, oauthError, oauthErrorDesc, user?.id, user?.isAuthenticated, user?.isGuest, exchangeBankCode, refreshBankStatus]);

  useEffect(() => {
    if (status !== 'success') return undefined;
    const timer = setTimeout(() => {
      navigate('/dashboard', { replace: true });
    }, 900);
    return () => clearTimeout(timer);
  }, [status, navigate]);

  return (
    <div className="page-container" style={{ maxWidth: 680, margin: '24px auto' }}>
      <div className="card" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="kpi-icon-container" style={{ background: 'var(--bg-soft-info)', color: 'var(--color-info-text)', width: 44, height: 44 }}>
            <Landmark size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                {t('bank.callbackTitle')}
              </h2>
              <span className="badge badge-info">{t('bank.simulatedBadge')}</span>
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '3px 0 0 0' }}>
              {t('bank.callbackSubtitle')}
            </p>
          </div>
        </div>

        {status === 'exchanging' && (
          <div className="card-inset" style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
            <RefreshCw size={20} className="spin-animation" style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                {t('bank.callbackVerifying')}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                {t('bank.callbackSubtitle')}
              </div>
            </div>
          </div>
        )}

        {status === 'success' && result && (
          <>
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: 'var(--color-success-bg)',
                border: '1px solid var(--color-success-border)',
                color: 'var(--color-success-text)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10
              }}
            >
              <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                  {result.connection?.bankName || 'Nexus Demo Bank'} ({result.connection?.accountNumberMasked || ''}) — {t('bank.connectedStatus')}
                </div>
                <div style={{ fontSize: '0.82rem', marginTop: 4 }}>
                  {t('bank.notConnectedDesc')}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
              <div className="card-inset" style={{ padding: 12 }}>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{t('bank.availableBalance')}</div>
                <div className="num-val" style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: 3 }}>
                  {formatINR(result.connection?.reportedBalance || 0)}
                </div>
              </div>
              <div className="card-inset" style={{ padding: 12 }}>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{t('bank.classificationIncome')}</div>
                <div className="num-val" style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--color-success-text)', marginTop: 3 }}>
                  {(result.summary?.importedIncomeCount || 0) + (result.summary?.importedExpenseCount || 0)}
                </div>
              </div>
              <div className="card-inset" style={{ padding: 12 }}>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{t('bank.classificationReconciled')}</div>
                <div className="num-val" style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--color-info-text)', marginTop: 3 }}>
                  {result.summary?.reconciledBillsCount || 0}
                </div>
              </div>
              <div className="card-inset" style={{ padding: 12 }}>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{t('bank.classificationExcluded')}</div>
                <div className="num-val" style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-secondary)', marginTop: 3 }}>
                  {result.summary?.duplicateSkippedCount || 0}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => navigate('/dashboard', { replace: true })}
              >
                <span>{t('bank.backToDashboard')}</span>
                <ArrowRight size={15} />
              </button>
              <Link to="/settings" className="btn-secondary" style={{ textDecoration: 'none' }}>
                {t('nav.settings')}
              </Link>
            </div>
          </>
        )}

        {(status === 'denied' || status === 'error') && (
          <>
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: status === 'denied' ? 'var(--color-warning-bg)' : 'var(--color-danger-bg)',
                border: `1px solid ${status === 'denied' ? 'var(--color-warning-border)' : 'var(--color-danger-border)'}`,
                color: status === 'denied' ? 'var(--color-warning-text)' : 'var(--color-danger-text)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10
              }}
            >
              {status === 'denied' ? <XCircle size={20} style={{ flexShrink: 0, marginTop: 2 }} /> : <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />}
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>
                  {t('bank.callbackErrorTitle')}
                </div>
                <div style={{ fontSize: '0.82rem', marginTop: 4 }}>
                  {errorMessage}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => navigate('/dashboard', { replace: true })}
              >
                {t('bank.backToDashboard')}
              </button>
              <Link to="/settings" className="btn-secondary" style={{ textDecoration: 'none' }}>
                {t('nav.settings')}
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
