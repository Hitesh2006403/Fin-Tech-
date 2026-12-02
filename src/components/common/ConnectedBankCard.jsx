import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Landmark,
  ShieldCheck,
  RefreshCw,
  Link2,
  Unlink,
  ExternalLink,
  AlertTriangle,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  Lock
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { formatINR } from '../../services/financialEngine.js';
import { localizeCategory } from '../../i18n/helpers.js';

function formatSyncTimestamp(iso, lang = 'en') {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(lang === 'kn' ? 'kn-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getClassificationBadge(tx, t) {
  if (tx.status === 'user_deleted' || tx.classification === 'user_deleted') {
    return { label: t('bank.classificationRemoved'), cls: 'badge badge-neutral' };
  }
  if (tx.status === 'reconciled' || tx.classification === 'reconciled_bill') {
    return { label: t('bank.classificationReconciled'), cls: 'badge badge-info' };
  }
  switch (tx.classification) {
    case 'income':
      return { label: t('bank.classificationIncome'), cls: 'badge badge-success' };
    case 'transfer_or_refund':
      return { label: t('bank.classificationExcluded'), cls: 'badge badge-neutral' };
    case 'expense':
      return { label: t('bank.classificationExpense'), cls: 'badge badge-warning' };
    default:
      return { label: tx.classification || t('common.actual'), cls: 'badge badge-neutral' };
  }
}

export default function ConnectedBankCard({ compact = false, detailed = false }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const {
    user,
    balanceDetails,
    bankConnection,
    recentBankTransactions,
    bankSyncLoading,
    setSettingsModalOpen,
    startBankConnect,
    syncConnectedBank,
    disconnectConnectedBank
  } = useApp();

  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [inlineError, setInlineError] = useState('');

  const isGuest = !user?.isAuthenticated || user?.isGuest;
  const isConnected = bankConnection && bankConnection.status === 'connected';
  const isRevoked = bankConnection && bankConnection.status === 'revoked';

  const handleConnectClick = async () => {
    setInlineError('');
    try {
      await startBankConnect({ redirect: true });
    } catch (err) {
      setInlineError(err.message || 'Unable to start bank connection.');
    }
  };

  const handleSyncClick = async () => {
    setInlineError('');
    try {
      await syncConnectedBank();
    } catch (err) {
      setInlineError(err.message || 'Synchronization failed.');
    }
  };

  const handleDisconnectConfirm = async () => {
    setInlineError('');
    try {
      await disconnectConnectedBank();
      setConfirmDisconnect(false);
    } catch (err) {
      setInlineError(err.message || 'Disconnect failed.');
    }
  };

  // Disconnected State
  if (!isConnected && !isRevoked) {
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card-header-flex" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="kpi-icon-container" style={{ background: 'var(--bg-soft-info)', color: 'var(--color-info-text)', width: 38, height: 38 }}>
              <Landmark size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                {t('bank.connectBtn')}
              </h3>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '2px 0 0 0' }}>
                {t('bank.cardTitle')}
              </p>
            </div>
          </div>
          <span className="badge badge-info">{t('bank.simulatedBadge')}</span>
        </div>

        <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
          {t('bank.notConnectedDesc')}
        </p>

        {inlineError && (
          <div className="badge badge-danger" style={{ justifyContent: 'flex-start', padding: '8px 12px', borderRadius: 10, fontWeight: 500 }}>
            <AlertTriangle size={14} />
            <span>{inlineError}</span>
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          {isGuest ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate('/login')}
            >
              <Lock size={15} />
              <span>{t('common.signIn')}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              onClick={handleConnectClick}
              disabled={bankSyncLoading}
            >
              <Link2 size={15} />
              <span>{bankSyncLoading ? t('bank.openingPortal') : t('bank.connectBtn')}</span>
            </button>
          )}
          <Link
            to="/demo-bank"
            onClick={() => setSettingsModalOpen?.(false)}
            className="btn-secondary"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={14} />
            <span>{t('bank.demoPortalTitle')}</span>
          </Link>
        </div>
      </div>
    );
  }

  const syncSummary = bankConnection.lastSyncSummary || null;
  const activeBankTx = (recentBankTransactions || []).filter(
    tx => tx && tx.status !== 'user_deleted' && tx.classification !== 'user_deleted'
  );
  const importedCount = activeBankTx.length > 0
    ? activeBankTx.filter(tx => tx.classification === 'income' || tx.classification === 'expense' || tx.classification === 'reconciled_bill').length
    : (syncSummary ? (syncSummary.importedIncomeCount || 0) + (syncSummary.importedExpenseCount || 0) : 0);
  const reconciledTotalCount = activeBankTx.length > 0
    ? activeBankTx.filter(tx => tx.status === 'reconciled' || tx.classification === 'reconciled_bill').length
    : (syncSummary?.reconciledBillsCount || 0);
  const excludedTotalCount = activeBankTx.length > 0
    ? activeBankTx.filter(tx => tx.classification === 'transfer_or_refund').length
    : (syncSummary?.excludedNonIncomeCount || 0);
  const visibleTx = detailed ? recentBankTransactions.slice(0, 15) : [];

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card-header-flex" style={{ marginBottom: 0, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div
            className="kpi-icon-container"
            style={{
              background: isRevoked ? 'var(--color-danger-bg)' : 'var(--color-success-bg)',
              color: isRevoked ? 'var(--color-danger-text)' : 'var(--color-success-text)',
              width: 40,
              height: 40,
              flexShrink: 0
            }}
          >
            <Landmark size={19} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                {bankConnection.bankName || 'Nexus Demo Bank'}
              </h3>
              <span className="badge badge-info">{t('bank.simulatedBadge')}</span>
              <span className={`badge ${isRevoked ? 'badge-danger' : 'badge-success'}`}>
                {isRevoked ? t('statuses.revoked') : t('statuses.connected')}
              </span>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '3px 0 0 0' }}>
              {bankConnection.accountHolderName || t('bank.accountHolder')} ·{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{bankConnection.accountNumberMasked || '•••• 0000'}</strong>{' '}
              · <span>{bankConnection.accountType || 'Checking'}</span>
            </p>
          </div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            {t('bank.availableBalance')}
          </div>
          <div className="num-val" style={{ fontSize: '1.18rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            {formatINR(bankConnection.reportedBalance || 0)}
          </div>
        </div>
      </div>

      {/* Sync Meta & Last Summary */}
      <div
        className="card-inset"
        style={{
          padding: '10px 14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
          <Clock size={14} />
          <span>
            {t('bank.lastSynced')}: <strong style={{ color: 'var(--text-primary)' }}>{formatSyncTimestamp(bankConnection.lastSyncedAt, i18n.language)}</strong>
          </span>
        </div>

        {(syncSummary || activeBankTx.length > 0) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <span className="badge badge-success">{importedCount} {t('common.verified')}</span>
            {reconciledTotalCount > 0 && (
              <span className="badge badge-info">{reconciledTotalCount} {t('bank.classificationReconciled')}</span>
            )}
            {excludedTotalCount > 0 && (
              <span className="badge badge-neutral">{excludedTotalCount} {t('bank.classificationExcluded')}</span>
            )}
          </div>
        )}
      </div>

      {!compact && (
        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <ShieldCheck size={14} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>
              {formatINR(balanceDetails?.availableCash ?? bankConnection.reportedBalance ?? 0)}
            </strong>{' '}
            · {t('dashboard.availableCash')}
          </span>
        </div>
      )}

      {(isRevoked || bankConnection.lastSyncError || inlineError) && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            background: 'var(--color-danger-bg)',
            border: '1px solid var(--color-danger-border)',
            color: 'var(--color-danger-text)',
            fontSize: '0.8rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8
          }}
        >
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            {inlineError ||
              bankConnection.lastSyncError ||
              t('statuses.revoked')}
          </span>
        </div>
      )}

      {/* Action Buttons */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {isRevoked ? (
            <button
              type="button"
              className="btn-primary"
              onClick={handleConnectClick}
              disabled={bankSyncLoading}
            >
              <Link2 size={15} />
              <span>{t('bank.connectBtn')}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              onClick={handleSyncClick}
              disabled={bankSyncLoading}
            >
              <RefreshCw size={15} className={bankSyncLoading ? 'spin-animation' : ''} />
              <span>{bankSyncLoading ? t('bank.syncing') : t('bank.syncNowBtn')}</span>
            </button>
          )}

          <Link
            to="/demo-bank"
            onClick={() => setSettingsModalOpen?.(false)}
            className="btn-secondary"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={14} />
            <span>{t('bank.demoPortalTitle')}</span>
          </Link>
        </div>

        {!confirmDisconnect ? (
          <button
            type="button"
            className="btn-danger"
            onClick={() => setConfirmDisconnect(true)}
            disabled={bankSyncLoading}
          >
            <Unlink size={14} />
            <span>{t('bank.disconnectBtn')}</span>
          </button>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--color-danger-text)', fontWeight: 600 }}>
              {t('bank.disconnectConfirm')}
            </span>
            <button
              type="button"
              className="btn-danger"
              onClick={handleDisconnectConfirm}
              disabled={bankSyncLoading}
            >
              {t('common.confirm')}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmDisconnect(false)}
              disabled={bankSyncLoading}
            >
              {t('common.cancel')}
            </button>
          </div>
        )}
      </div>

      {/* Detailed Audit Log Table (shown in Settings -> Connected Bank) */}
      {detailed && (
        <div style={{ marginTop: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <h4 style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              {t('bank.recentImportedTitle')} ({recentBankTransactions.length})
            </h4>
          </div>

          {visibleTx.length === 0 ? (
            <div className="card-inset" style={{ padding: 14, fontSize: '0.8rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
              {t('common.empty')}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>{t('common.date')}</th>
                    <th>{t('common.description')}</th>
                    <th>{t('common.category')}</th>
                    <th style={{ textAlign: 'right' }}>{t('common.amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTx.map(tx => {
                    const isCredit = tx.direction === 'credit';
                    const badge = getClassificationBadge(tx, t);
                    return (
                      <tr key={tx.externalTxId || tx.id}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {tx.txDate}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                            {tx.title}
                          </div>
                          {tx.category && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                              {localizeCategory(t, tx.category)}
                            </div>
                          )}
                        </td>
                        <td>
                          <span className={badge.cls}>
                            {badge.label}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <span
                            className="num-val"
                            style={{
                              fontWeight: 700,
                              color: isCredit ? 'var(--color-success-text)' : 'var(--color-danger-text)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3
                            }}
                          >
                            {isCredit ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                            {isCredit ? '+' : '-'}{formatINR(tx.amount)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
