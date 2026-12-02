import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '../components/common/LanguageSwitcher.jsx';
import {
  Landmark,
  ShieldCheck,
  Lock,
  LogIn,
  UserPlus,
  LogOut,
  Plus,
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  AlertTriangle,
  CheckCircle2,
  ArrowLeft,
  XCircle
} from 'lucide-react';
import { bankService } from '../services/bankService.js';
import { formatINR } from '../services/financialEngine.js';
import { useApp } from '../context/AppContext.jsx';

const SCOPE_DESCRIPTIONS = {
  read_accounts: 'Account holder name, masked account number, and account type',
  read_balances: 'Current available balance for dashboard & Safe-to-Spend',
  read_transactions: 'Credits & debits to detect income, categorize expenses, and match bills'
};

const KIND_LABELS = {
  income_payout: 'Income Payout',
  refund: 'Refund (Non-Income)',
  transfer_self: 'Self Transfer',
  bill_payment: 'Bill Payment',
  expense_payment: 'Merchant Expense',
  standard: 'Standard Spend'
};

export default function DemoBankPortal() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, currentDateStr, bankConnection, syncConnectedBank, refreshData } = useApp();

  const oauthState = searchParams.get('state') || '';
  const rawScopeParam = searchParams.get('scope') || 'read_accounts read_balances read_transactions';
  const requestedScopes = rawScopeParam.split(/\s+/).filter(Boolean);
  const redirectUri = searchParams.get('redirect_uri') || '/bank/callback';
  const isOAuthConsentRequest = Boolean(oauthState);

  const [portalLoading, setPortalLoading] = useState(true);
  const [authMode, setAuthMode] = useState('register'); // 'register' | 'login'
  const [portalTab, setPortalTab] = useState(isOAuthConsentRequest ? 'consent' : 'activity'); // 'consent' | 'activity'
  const [bankAccount, setBankAccount] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });
  const [busyAction, setBusyAction] = useState(false);

  // Registration & login form state (clean empty inputs — zero pre-populated mock user)
  const [regForm, setRegForm] = useState({
    holderName: '',
    email: '',
    pin: '',
    accountType: 'Checking',
    openingBalance: ''
  });
  const [loginForm, setLoginForm] = useState({
    email: '',
    pin: ''
  });

  // Add simulated transaction form
  const [txForm, setTxForm] = useState({
    direction: 'credit',
    kind: 'income_payout',
    title: '',
    merchantOrSender: '',
    category: 'Freelance Income',
    amount: '',
    txDate: currentDateStr || new Date().toISOString().slice(0, 10)
  });

  const loadPortalSession = useCallback(async () => {
    const token = bankService.getPortalToken();
    if (!token) {
      setBankAccount(null);
      setLedger([]);
      setPortalLoading(false);
      return;
    }
    setPortalLoading(true);
    try {
      const data = await bankService.getDemoBankMe();
      setBankAccount(data.account || null);
      setLedger(Array.isArray(data.transactions) ? data.transactions : []);
    } catch {
      bankService.clearPortalToken();
      setBankAccount(null);
      setLedger([]);
    } finally {
      setPortalLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPortalSession();
  }, [loadPortalSession]);

  const handleRegister = async (e) => {
    e.preventDefault();
    setStatusMessage({ type: '', text: '' });
    setBusyAction(true);
    try {
      const res = await bankService.registerDemoBankAccount({
        holderName: regForm.holderName.trim(),
        email: regForm.email.trim(),
        pin: regForm.pin.trim(),
        accountType: regForm.accountType,
        openingBalance: Number(regForm.openingBalance || 0)
      });
      setBankAccount(res.account);
      setLedger(Array.isArray(res.transactions) ? res.transactions : []);
      setStatusMessage({
        type: 'success',
        text: `Opened simulated bank account ${res.account?.accountNumberMasked || ''} in Nexus Demo Bank.`
      });
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Could not create demo bank account.' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setStatusMessage({ type: '', text: '' });
    setBusyAction(true);
    try {
      const res = await bankService.loginDemoBankAccount({
        email: loginForm.email.trim(),
        pin: loginForm.pin.trim()
      });
      setBankAccount(res.account);
      setLedger(Array.isArray(res.transactions) ? res.transactions : []);
      setStatusMessage({
        type: 'success',
        text: `Signed in to simulated account ${res.account?.accountNumberMasked || ''}.`
      });
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Demo bank login failed.' });
    } finally {
      setBusyAction(false);
    }
  };

  const handlePortalSignOut = () => {
    bankService.clearPortalToken();
    setBankAccount(null);
    setLedger([]);
    setStatusMessage({ type: '', text: '' });
  };

  const handleDirectionChange = (dir) => {
    if (dir === 'credit') {
      setTxForm(prev => ({
        ...prev,
        direction: 'credit',
        kind: 'income_payout',
        category: 'Freelance Income'
      }));
    } else {
      setTxForm(prev => ({
        ...prev,
        direction: 'debit',
        kind: 'bill_payment',
        category: 'Software & Tools'
      }));
    }
  };

  const handleAddTransaction = async (e) => {
    e.preventDefault();
    setStatusMessage({ type: '', text: '' });
    setBusyAction(true);
    try {
      const res = await bankService.addDemoBankTransaction({
        direction: txForm.direction,
        kind: txForm.kind,
        title: txForm.title.trim(),
        merchantOrSender: txForm.merchantOrSender.trim() || txForm.title.trim(),
        category: txForm.category.trim(),
        amount: Number(txForm.amount || 0),
        txDate: txForm.txDate
      });
      setBankAccount(res.account);
      setLedger(Array.isArray(res.transactions) ? res.transactions : []);
      setTxForm(prev => ({ ...prev, title: '', merchantOrSender: '', amount: '' }));

      let syncedNote = '';
      if (user?.isAuthenticated && !user?.isGuest && bankConnection?.status === 'connected' && bankConnection?.bankAccountId === res.account?.id && syncConnectedBank) {
        await syncConnectedBank({ silent: true }).catch(() => {});
        syncedNote = ' — synced live to FinSight';
      }

      setStatusMessage({
        type: 'success',
        text: `Recorded ${res.entry?.direction} of ${formatINR(res.entry?.amount || 0)} in demo bank ledger${syncedNote}.`
      });
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Failed to add transaction.' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerateSample = async () => {
    setStatusMessage({ type: '', text: '' });
    setBusyAction(true);
    try {
      const res = await bankService.generateDemoBankSample();
      setBankAccount(res.account);
      setLedger(Array.isArray(res.transactions) ? res.transactions : []);

      let syncedNote = '';
      if (user?.isAuthenticated && !user?.isGuest && bankConnection?.status === 'connected' && bankConnection?.bankAccountId === res.account?.id && syncConnectedBank) {
        await syncConnectedBank({ silent: true }).catch(() => {});
        syncedNote = ' Synced live to FinSight.';
      }

      setStatusMessage({
        type: 'success',
        text: `Generated ${res.addedCount || 0} sample credits & debits (payouts, cashback refund, and bills) in your demo ledger.${syncedNote}`
      });
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Could not generate sample bank activity.' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleConsentDecision = async (approved) => {
    setStatusMessage({ type: '', text: '' });
    setBusyAction(true);
    try {
      const res = await bankService.authorizeDemoBankConsent({
        state: oauthState,
        scopes: requestedScopes,
        approved
      });
      const targetPath = redirectUri.startsWith('/') ? redirectUri : '/bank/callback';
      const nextParams = new URLSearchParams();
      if (res.approved && res.code) {
        nextParams.set('code', res.code);
        nextParams.set('state', res.state || oauthState);
      } else {
        nextParams.set('error', res.error || 'access_denied');
        nextParams.set('state', res.state || oauthState);
      }
      navigate(`${targetPath}?${nextParams.toString()}`, { replace: true });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Consent authorization failed. Ensure you are signed into FinSight.'
      });
      setBusyAction(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#0F172A', color: '#F8FAFC', fontFamily: 'inherit' }}>
      {/* Explicit Simulated Sandbox Notice Bar */}
      <div
        style={{
          background: 'linear-gradient(90deg, #B45309 0%, #D97706 100%)',
          color: '#FFFBEB',
          padding: '8px 16px',
          fontSize: '0.78rem',
          fontWeight: 700,
          textAlign: 'center',
          letterSpacing: '0.02em',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          flexWrap: 'wrap'
        }}
      >
        <ShieldCheck size={15} />
        <span>
          {t('bank.demoPortalBanner')}
        </span>
      </div>

      {/* Bank Header Navigation */}
      <header
        style={{
          borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
          background: 'rgba(15, 23, 42, 0.92)',
          backdropFilter: 'blur(10px)'
        }}
      >
        <div
          style={{
            maxWidth: 1120,
            margin: '0 auto',
            padding: '14px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: 'linear-gradient(135deg, #2563EB 0%, #0EA5E9 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
                boxShadow: '0 6px 16px rgba(37, 99, 235, 0.35)'
              }}
            >
              <Landmark size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 800, fontSize: '1.08rem', color: '#FFFFFF' }}>
                  {t('bank.demoPortalTitle')}
                </span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'rgba(56, 189, 248, 0.16)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    color: '#7DD3FC'
                  }}
                >
                  {t('bank.simulatedBadge')}
                </span>
              </div>
              <div style={{ fontSize: '0.76rem', color: '#94A3B8' }}>
                {t('bank.demoPortalSubtitle')}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <LanguageSwitcher variant="admin" showIcon={false} />
            <Link
              to="/dashboard"
              onClick={() => {
                if (user?.id && !user?.isGuest && refreshData) {
                  refreshData({ syncBank: true }).catch(() => {});
                }
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                borderRadius: 10,
                border: '1px solid rgba(148, 163, 184, 0.28)',
                color: '#E2E8F0',
                fontSize: '0.82rem',
                fontWeight: 600,
                textDecoration: 'none'
              }}
            >
              <ArrowLeft size={14} />
              <span>{t('bank.demoBackToFinSight')}</span>
            </Link>

            {bankAccount && (
              <button
                type="button"
                onClick={handlePortalSignOut}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 10,
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  color: '#FCA5A5',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                <LogOut size={14} />
                <span>{t('bank.demoSignOut')}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Bank Workspace */}
      <main style={{ maxWidth: 1120, margin: '0 auto', padding: '26px 20px 56px' }}>
        {statusMessage.text && (
          <div
            style={{
              marginBottom: 18,
              padding: '12px 16px',
              borderRadius: 12,
              background: statusMessage.type === 'error' ? 'rgba(239, 68, 68, 0.14)' : 'rgba(16, 185, 129, 0.14)',
              border: `1px solid ${statusMessage.type === 'error' ? 'rgba(239, 68, 68, 0.4)' : 'rgba(16, 185, 129, 0.4)'}`,
              color: statusMessage.type === 'error' ? '#FCA5A5' : '#6EE7B7',
              fontSize: '0.86rem',
              display: 'flex',
              alignItems: 'center',
              gap: 10
            }}
          >
            {statusMessage.type === 'error' ? <AlertTriangle size={17} /> : <CheckCircle2 size={17} />}
            <span>{statusMessage.text}</span>
          </div>
        )}

        {portalLoading ? (
          <div style={{ padding: 40, textAlign: 'center', color: '#94A3B8' }}>
            Loading Demo Bank session...
          </div>
        ) : !bankAccount ? (
          /* Demo Bank Auth Screen (Zero Pre-Seeded Accounts) */
          <div style={{ maxWidth: 540, margin: '12px auto', background: '#1E293B', borderRadius: 18, border: '1px solid rgba(148, 163, 184, 0.22)', padding: 26 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 20, background: '#0F172A', padding: 6, borderRadius: 12 }}>
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  padding: '10px 12px',
                  borderRadius: 9,
                  border: 'none',
                  background: authMode === 'register' ? '#2563EB' : 'transparent',
                  color: authMode === 'register' ? '#FFFFFF' : '#94A3B8',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer'
                }}
              >
                <UserPlus size={15} />
                <span>{t('bank.demoOpenAccountTitle')}</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  padding: '10px 12px',
                  borderRadius: 9,
                  border: 'none',
                  background: authMode === 'login' ? '#2563EB' : 'transparent',
                  color: authMode === 'login' ? '#FFFFFF' : '#94A3B8',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer'
                }}
              >
                <LogIn size={15} />
                <span>{t('common.signIn')}</span>
              </button>
            </div>

            {authMode === 'register' ? (
              <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700 }}>{t('bank.demoOpenAccountTitle')}</h2>
                  <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: '#94A3B8' }}>
                    {t('bank.demoPortalSubtitle')}
                  </p>
                </div>

                <div>
                  <label style={labelStyle}>{t('bank.demoNameLabel')}</label>
                  <input
                    type="text"
                    required
                    placeholder={t('auth.namePlaceholder')}
                    value={regForm.holderName}
                    onChange={e => setRegForm(prev => ({ ...prev, holderName: e.target.value }))}
                    style={darkInputStyle}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                  <div>
                    <label style={labelStyle}>{t('bank.demoEmailLabel')}</label>
                    <input
                      type="email"
                      required
                      placeholder="you@example.com"
                      value={regForm.email}
                      onChange={e => setRegForm(prev => ({ ...prev, email: e.target.value }))}
                      style={darkInputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>PIN (4–12)</label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      maxLength={12}
                      placeholder="1234"
                      value={regForm.pin}
                      onChange={e => setRegForm(prev => ({ ...prev, pin: e.target.value }))}
                      style={darkInputStyle}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                  <div>
                    <label style={labelStyle}>{t('bank.demoTypeLabel')}</label>
                    <select
                      value={regForm.accountType}
                      onChange={e => setRegForm(prev => ({ ...prev, accountType: e.target.value }))}
                      style={darkInputStyle}
                    >
                      <option value="Checking">Checking Account</option>
                      <option value="Savings">Savings Account</option>
                      <option value="Current Business">Current Business Account</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>{t('bank.demoInitialBalanceLabel')}</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      placeholder="0"
                      value={regForm.openingBalance}
                      onChange={e => setRegForm(prev => ({ ...prev, openingBalance: e.target.value }))}
                      style={darkInputStyle}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busyAction}
                  style={primaryBankBtnStyle}
                >
                  <UserPlus size={16} />
                  <span>{busyAction ? t('common.loading') : t('bank.demoOpenAccountBtn')}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700 }}>{t('common.signIn')} — {t('bank.demoPortalTitle')}</h2>
                  <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: '#94A3B8' }}>
                    {t('bank.demoPortalSubtitle')}
                  </p>
                </div>

                <div>
                  <label style={labelStyle}>{t('bank.demoEmailLabel')}</label>
                  <input
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={loginForm.email}
                    onChange={e => setLoginForm(prev => ({ ...prev, email: e.target.value }))}
                    style={darkInputStyle}
                  />
                </div>

                <div>
                  <label style={labelStyle}>PIN</label>
                  <input
                    type="password"
                    required
                    placeholder="PIN"
                    value={loginForm.pin}
                    onChange={e => setLoginForm(prev => ({ ...prev, pin: e.target.value }))}
                    style={darkInputStyle}
                  />
                </div>

                <button
                  type="submit"
                  disabled={busyAction}
                  style={primaryBankBtnStyle}
                >
                  <LogIn size={16} />
                  <span>{busyAction ? t('common.loading') : t('common.signIn')}</span>
                </button>
              </form>
            )}
          </div>
        ) : (
          /* Clean 2-Tier Authenticated Portal Architecture:
             1) Full-Width Account Hero Summary Bar (Identity + Balance + Mode Toggle)
             2) Balanced 5fr | 7fr Equal-Height Grid (Consent or Record Activity on Left + Ledger on Right) */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Row 1: Full-Width Account Hero Summary Strip */}
            <section
              style={{
                borderRadius: 18,
                padding: '20px 24px',
                background: 'linear-gradient(135deg, #1E3A8A 0%, #0F172A 100%)',
                border: '1px solid rgba(96, 165, 250, 0.35)',
                boxShadow: '0 14px 32px rgba(0, 0, 0, 0.28)'
              }}
            >
              <div className="demo-bank-hero-bar">
                <div className="demo-bank-hero-meta">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.74rem', color: '#93C5FD', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Nexus Demo Bank · {bankAccount.accountType}
                    </span>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: 'rgba(16, 185, 129, 0.18)',
                        color: '#6EE7B7',
                        border: '1px solid rgba(16, 185, 129, 0.35)'
                      }}
                    >
                      Active
                    </span>
                  </div>
                  <h2 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0, color: '#FFFFFF' }}>
                    {bankAccount.accountHolderName}
                  </h2>
                  <div style={{ fontSize: '0.84rem', color: '#CBD5E1' }}>
                    Account No: <strong style={{ color: '#FFFFFF' }}>{bankAccount.accountNumberMasked}</strong> · {bankAccount.email}
                  </div>
                  {user?.isAuthenticated && !user?.isGuest && bankConnection?.status === 'connected' && (
                    <div style={{ marginTop: 4 }}>
                      {bankConnection.bankAccountId === bankAccount.id ? (
                        <span style={{ fontSize: '0.73rem', fontWeight: 700, color: '#6EE7B7', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.3)', padding: '3px 9px', borderRadius: 999 }}>
                          Linked to FinSight ({bankConnection.accountNumberMasked}) — Live Auto-Sync Active
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.73rem', fontWeight: 700, color: '#FDE68A', background: 'rgba(245, 158, 11, 0.16)', border: '1px solid rgba(245, 158, 11, 0.35)', padding: '3px 9px', borderRadius: 999 }}>
                          Note: FinSight is currently linked to {bankConnection.accountNumberMasked} (sign in or connect this account to sync its transactions)
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="demo-bank-hero-right">
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#93C5FD', fontWeight: 600 }}>Available Balance</div>
                    <div className="num-val" style={{ fontSize: '2.1rem', fontWeight: 800, color: '#FFFFFF', lineHeight: 1.15 }}>
                      {formatINR(bankAccount.availableBalance)}
                    </div>
                  </div>

                  {isOAuthConsentRequest && (
                    <div style={{ display: 'inline-flex', background: 'rgba(15, 23, 42, 0.72)', padding: 4, borderRadius: 10, border: '1px solid rgba(148, 163, 184, 0.24)', gap: 4 }}>
                      <button
                        type="button"
                        onClick={() => setPortalTab('consent')}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 7,
                          border: 'none',
                          background: portalTab === 'consent' ? '#059669' : 'transparent',
                          color: portalTab === 'consent' ? '#FFFFFF' : '#CBD5E1',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Authorize FinSight
                      </button>
                      <button
                        type="button"
                        onClick={() => setPortalTab('activity')}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 7,
                          border: 'none',
                          background: portalTab === 'activity' ? '#2563EB' : 'transparent',
                          color: portalTab === 'activity' ? '#FFFFFF' : '#CBD5E1',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Add Activity ({ledger.length})
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Row 2: Balanced 5fr | 7fr Two-Column Workspace */}
            <div className="demo-bank-grid">
              {/* Left Column (5fr): Either Data Sharing Consent OR Record Bank Activity */}
              {isOAuthConsentRequest && portalTab === 'consent' ? (
                <section
                  style={{
                    borderRadius: 16,
                    background: '#1E293B',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    padding: 22,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 16
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <Lock size={18} style={{ color: '#38BDF8', flexShrink: 0 }} />
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: 0, color: '#FFFFFF' }}>
                        {t('bank.demoConsentTitle')}
                      </h3>
                    </div>

                    <p style={{ fontSize: '0.84rem', color: '#CBD5E1', margin: 0, lineHeight: 1.5 }}>
                      {t('bank.demoConsentDesc')} ({bankAccount.accountNumberMasked})
                    </p>

                    <div
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: '#0F172A',
                        border: '1px solid rgba(148, 163, 184, 0.2)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 9
                      }}
                    >
                      <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Data Included in Sync
                      </div>
                      {requestedScopes.map(scope => (
                        <div key={scope} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '0.82rem', color: '#E2E8F0', lineHeight: 1.4 }}>
                          <CheckCircle2 size={15} style={{ color: '#10B981', flexShrink: 0, marginTop: 2 }} />
                          <span>{SCOPE_DESCRIPTIONS[scope] || 'Read simulated banking data'}</span>
                        </div>
                      ))}
                    </div>

                    {(!user?.isAuthenticated || user?.isGuest) && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'rgba(245, 158, 11, 0.14)',
                          border: '1px solid rgba(245, 158, 11, 0.35)',
                          color: '#FDE68A',
                          fontSize: '0.8rem'
                        }}
                      >
                        Please sign in to your FinSight account first so this bank link attaches to your profile.
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <button
                      type="button"
                      disabled={busyAction || !user?.isAuthenticated || user?.isGuest}
                      onClick={() => handleConsentDecision(true)}
                      style={{
                        width: '100%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        padding: '12px 18px',
                        borderRadius: 10,
                        border: 'none',
                        background: 'linear-gradient(135deg, #059669 0%, #10B981 100%)',
                        color: '#FFFFFF',
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        cursor: busyAction ? 'wait' : 'pointer',
                        opacity: !user?.isAuthenticated || user?.isGuest ? 0.55 : 1
                      }}
                    >
                      <ShieldCheck size={17} />
                      <span>{busyAction ? t('bank.syncing') : `${t('bank.demoApproveBtn')} (${bankAccount.accountNumberMasked})`}</span>
                    </button>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <button
                        type="button"
                        onClick={() => setPortalTab('activity')}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: '#0F172A',
                          border: '1px solid rgba(148, 163, 184, 0.28)',
                          color: '#CBD5E1',
                          fontWeight: 600,
                          fontSize: '0.82rem',
                          cursor: 'pointer'
                        }}
                      >
                        + {t('bank.demoRecordActivityTitle')}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleConsentDecision(false)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'rgba(239, 68, 68, 0.14)',
                          border: '1px solid rgba(239, 68, 68, 0.35)',
                          color: '#FCA5A5',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          cursor: 'pointer'
                        }}
                      >
                        <XCircle size={14} />
                        <span>{t('bank.demoDenyBtn')}</span>
                      </button>
                    </div>
                  </div>
                </section>
              ) : (
                /* Record Bank Activity Panel */
                <section style={{ borderRadius: 16, background: '#1E293B', border: '1px solid rgba(148, 163, 184, 0.2)', padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>{t('bank.demoRecordActivityTitle')}</h3>
                    {isOAuthConsentRequest && (
                      <button
                        type="button"
                        onClick={() => setPortalTab('consent')}
                        style={{
                          padding: '6px 11px',
                          borderRadius: 8,
                          background: 'rgba(16, 185, 129, 0.16)',
                          border: '1px solid rgba(16, 185, 129, 0.35)',
                          color: '#6EE7B7',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {t('bank.demoConsentTitle')} →
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleAddTransaction} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => handleDirectionChange('credit')}
                        style={{
                          padding: '9px 10px',
                          borderRadius: 9,
                          border: `1px solid ${txForm.direction === 'credit' ? '#10B981' : 'rgba(148,163,184,0.25)'}`,
                          background: txForm.direction === 'credit' ? 'rgba(16, 185, 129, 0.16)' : '#0F172A',
                          color: txForm.direction === 'credit' ? '#6EE7B7' : '#94A3B8',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          cursor: 'pointer'
                        }}
                      >
                        {t('bank.demoAddCredit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDirectionChange('debit')}
                        style={{
                          padding: '9px 10px',
                          borderRadius: 9,
                          border: `1px solid ${txForm.direction === 'debit' ? '#EF4444' : 'rgba(148,163,184,0.25)'}`,
                          background: txForm.direction === 'debit' ? 'rgba(239, 68, 68, 0.16)' : '#0F172A',
                          color: txForm.direction === 'debit' ? '#FCA5A5' : '#94A3B8',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          cursor: 'pointer'
                        }}
                      >
                        {t('bank.demoAddDebit')}
                      </button>
                    </div>

                    <div>
                      <label style={labelStyle}>Transaction Classification</label>
                      <select
                        value={txForm.kind}
                        onChange={e => setTxForm(prev => ({ ...prev, kind: e.target.value }))}
                        style={darkInputStyle}
                      >
                        {txForm.direction === 'credit' ? (
                          <>
                            <option value="income_payout">Client Payout / Income</option>
                            <option value="refund">Merchant Refund / Cashback (Not Income)</option>
                            <option value="transfer_self">Self Transfer In (Not Income)</option>
                          </>
                        ) : (
                          <>
                            <option value="bill_payment">Bill Payment / Subscription</option>
                            <option value="standard">General Merchant Expense</option>
                            <option value="transfer_self">Self Transfer Out</option>
                          </>
                        )}
                      </select>
                    </div>

                    <div>
                      <label style={labelStyle}>Description</label>
                      <input
                        type="text"
                        required
                        placeholder={txForm.direction === 'credit' ? 'e.g. Acme Design Milestone' : 'e.g. Figma Pro Monthly'}
                        value={txForm.title}
                        onChange={e => setTxForm(prev => ({ ...prev, title: e.target.value }))}
                        style={darkInputStyle}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <label style={labelStyle}>Sender / Merchant</label>
                        <input
                          type="text"
                          placeholder="e.g. Acme Corp"
                          value={txForm.merchantOrSender}
                          onChange={e => setTxForm(prev => ({ ...prev, merchantOrSender: e.target.value }))}
                          style={darkInputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Category</label>
                        <input
                          type="text"
                          placeholder="e.g. Software"
                          value={txForm.category}
                          onChange={e => setTxForm(prev => ({ ...prev, category: e.target.value }))}
                          style={darkInputStyle}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <label style={labelStyle}>Amount (INR)</label>
                        <input
                          type="number"
                          required
                          min="1"
                          step="1"
                          placeholder="2500"
                          value={txForm.amount}
                          onChange={e => setTxForm(prev => ({ ...prev, amount: e.target.value }))}
                          style={darkInputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Transaction Date</label>
                        <input
                          type="date"
                          required
                          value={txForm.txDate}
                          onChange={e => setTxForm(prev => ({ ...prev, txDate: e.target.value }))}
                          style={darkInputStyle}
                        />
                      </div>
                    </div>

                    <button type="submit" disabled={busyAction} style={primaryBankBtnStyle}>
                      <Plus size={15} />
                      <span>{busyAction ? t('common.loading') : t('bank.demoSubmitTxBtn')}</span>
                    </button>
                  </form>
                </section>
              )}

              {/* Right Column (7fr): Transaction History (Height-Matched Clean Card) */}
              <section
                style={{
                  borderRadius: 16,
                  background: '#1E293B',
                  border: '1px solid rgba(148, 163, 184, 0.2)',
                  padding: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                  minHeight: 360
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                      {t('bank.demoLedgerTitle')} ({ledger.length})
                    </h3>
                    <p style={{ margin: '3px 0 0 0', fontSize: '0.78rem', color: '#94A3B8' }}>
                      {t('bank.demoPortalSubtitle')}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleGenerateSample}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '8px 12px',
                      borderRadius: 9,
                      background: 'rgba(56, 189, 248, 0.14)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      color: '#7DD3FC',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    <Sparkles size={14} />
                    <span>{t('bank.demoLoadSampleBtn')}</span>
                  </button>
                </div>

                {ledger.length === 0 ? (
                  <div
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 28,
                      borderRadius: 12,
                      background: '#0F172A',
                      border: '1px dashed rgba(148, 163, 184, 0.25)',
                      textAlign: 'center',
                      color: '#94A3B8',
                      gap: 10
                    }}
                  >
                    <Landmark size={28} style={{ color: '#475569' }} />
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#CBD5E1' }}>
                      No bank transactions yet
                    </div>
                    <div style={{ fontSize: '0.8rem', maxWidth: 340, lineHeight: 1.5 }}>
                      Click <strong>Load Sample Credits & Debits</strong> above or add a custom deposit/spend to preview realistic activity before syncing.
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 460, overflowY: 'auto', paddingRight: 2 }}>
                    {ledger.map(entry => {
                      const isCredit = entry.direction === 'credit';
                      return (
                        <div
                          key={entry.id}
                          style={{
                            padding: '12px 14px',
                            borderRadius: 12,
                            background: '#0F172A',
                            border: '1px solid rgba(148, 163, 184, 0.16)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#F8FAFC' }}>
                              {entry.title}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: '#94A3B8', marginTop: 2 }}>
                              {entry.txDate} · {entry.merchantOrSender || entry.category} ·{' '}
                              <span style={{ color: '#7DD3FC' }}>{KIND_LABELS[entry.kind] || entry.kind}</span>
                            </div>
                          </div>
                          <div
                            className="num-val"
                            style={{
                              fontWeight: 800,
                              fontSize: '0.94rem',
                              color: isCredit ? '#34D399' : '#F87171',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {isCredit ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                            {isCredit ? '+' : '-'}{formatINR(entry.amount)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

const labelStyle = {
  display: 'block',
  fontSize: '0.76rem',
  fontWeight: 600,
  color: '#CBD5E1',
  marginBottom: 5
};

const darkInputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 12px',
  borderRadius: 10,
  background: '#0F172A',
  border: '1px solid rgba(148, 163, 184, 0.28)',
  color: '#F8FAFC',
  fontSize: '0.86rem',
  outline: 'none'
};

const primaryBankBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '11px 16px',
  borderRadius: 10,
  border: 'none',
  background: 'linear-gradient(135deg, #2563EB 0%, #0EA5E9 100%)',
  color: '#FFFFFF',
  fontWeight: 700,
  fontSize: '0.88rem',
  cursor: 'pointer'
};
