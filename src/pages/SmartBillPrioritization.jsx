import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext.jsx';
import { formatINR } from '../services/financialEngine.js';
import { localizeCategory, localizePriority } from '../i18n/helpers.js';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Zap
} from 'lucide-react';

const PRIORITY_SORT_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

export function SmartBillPrioritization({ embedded = false }) {
  const { t } = useTranslation();
  const { billRanking, balanceDetails, markExpensePaid, setActiveRoute } = useApp();
  const [filterPriority, setFilterPriority] = useState('all');

  const { rankedBills = [], topRecommendations = [] } = billRanking || {};

  const filteredBills = [...rankedBills]
    .filter(b => {
      if (filterPriority === 'all') return true;
      return b.priority === filterPriority;
    })
    .sort((a, b) => {
      const tierDiff = (PRIORITY_SORT_ORDER[a.priority] ?? 3) - (PRIORITY_SORT_ORDER[b.priority] ?? 3);
      if (tierDiff !== 0) return tierDiff;
      return String(a.dueDate || '').localeCompare(String(b.dueDate || ''));
    });

  return (
    <div className={embedded ? 'workspace-tab-content' : 'page-container'}>
      
      {/* Header */}
      {embedded ? (
        <div className="workspace-subbar">
          <p className="workspace-subbar-desc">
            {t('prioritization.subtitle')}
          </p>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setActiveRoute('/ledger?tab=bills')}
          >
            <span>{t('nav.bills')}</span>
          </button>
        </div>
      ) : (
        <div className="page-header-row">
          <div>
            <h1 className="page-title">{t('prioritization.title')}</h1>
            <p className="page-subtitle">
              {t('prioritization.subtitle')}
            </p>
          </div>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => setActiveRoute('/ledger?tab=bills')}
          >
            <span>{t('nav.bills')}</span>
          </button>
        </div>
      )}

      {/* Top 3 Recommended Actions Strip */}
      <div className="recommendations-3col-grid">
        {topRecommendations.map((rec, idx) => (
          <div
            key={idx}
            className="card"
            style={{
              padding: '18px 20px',
              borderLeftWidth: 4,
              borderLeftColor: rec.type === 'critical' ? '#EF4444' : rec.type === 'warning' ? '#F59E0B' : 'var(--accent-primary)',
              boxShadow: rec.type === 'critical' ? '0 10px 30px -4px rgba(239, 68, 68, 0.15)' : rec.type === 'warning' ? '0 10px 30px -4px rgba(245, 158, 11, 0.15)' : '0 10px 30px -4px rgba(56, 189, 248, 0.15)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              {rec.type === 'critical' ? (
                <AlertTriangle size={16} color="#EF4444" />
              ) : rec.type === 'warning' ? (
                <Clock size={16} color="#F59E0B" />
              ) : (
                <Zap size={16} color="var(--accent-primary)" />
              )}
              <h4 style={{ fontSize: 13.5, fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>{rec.title}</h4>
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
              {rec.detail}
            </p>
          </div>
        ))}
      </div>

      {/* Filter Tabs */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div className="filter-chips-row status-segmented-bar" role="tablist" aria-label={t('common.priority')}>
          {[
            { id: 'all', label: t('common.all') },
            { id: 'critical', label: t('priority.critical') },
            { id: 'high', label: t('priority.high') },
            { id: 'medium', label: t('priority.medium') },
            { id: 'low', label: t('priority.low') }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterPriority === tab.id}
              data-testid={`priority-filter-${tab.id}`}
              className={`status-segmented-btn ${filterPriority === tab.id ? 'active' : ''}`}
              onClick={() => setFilterPriority(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
          {t('dashboard.availableCash')}: <strong style={{ color: '#047857', fontSize: 14, marginLeft: 4 }}>{formatINR(balanceDetails.availableCash)}</strong>
        </div>
      </div>

      {/* Ranked Bills Cards List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 28 }}>
        {filteredBills.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
            {t('prioritization.noBillsTitle')}
          </div>
        ) : (
          filteredBills.map((bill, index) => (
            <div
              key={bill.id}
              className="card bill-priority-card-grid"
            >
              {/* Rank Number & Priority Badge */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 18, fontWeight: 800, color: 'var(--accent-primary)' }}>
                  #{index + 1}
                </span>
                <span className={`priority-tier-badge ${bill.priority}`}>
                  {localizePriority(t, bill.priority)}
                </span>
              </div>

              {/* Bill Details */}
              <div>
                <h4 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 4px 0' }}>
                  {bill.title}
                </h4>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {t('expenses.dueDate')}: <strong style={{ color: 'var(--text-primary)' }}>{bill.dueDate}</strong> • {localizeCategory(t, bill.category)}
                </div>
                {bill.lateFee > 0 && (
                  <div style={{ fontSize: 11.5, color: '#EF4444', fontWeight: 600, marginTop: 3 }}>
                    {t('prioritization.latePenaltyRisk')}: {formatINR(bill.lateFee)}
                  </div>
                )}
              </div>

              {/* Explainable Ranking Reason */}
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)', marginBottom: 4 }}>
                  {t('prioritization.urgencyScore')}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  {bill.reasons.join(' • ')}
                </div>
              </div>

              {/* Expected Effect on Balance & Action */}
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)', marginBottom: 2 }}>
                  {t('common.amount')}
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', fontFeatureSettings: 'tnum' }}>
                  {formatINR(bill.amount)}
                </div>
                <div style={{ fontSize: 11, color: bill.postPaymentBalance >= 0 ? '#10B981' : '#EF4444', marginTop: 2, fontWeight: 600 }}>
                  {formatINR(bill.postPaymentBalance)}
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--accent-primary)', marginTop: 4 }}>
                  {bill.suggestedAction}
                </div>
              </div>

              {/* Pay Action Button */}
              <div>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ fontSize: 12, padding: '8px 14px' }}
                  onClick={() => markExpensePaid(bill.id)}
                >
                  <CheckCircle2 size={13} />
                  <span>{t('expenses.markPaid')}</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Disclaimers & Methodology Note */}
      <div className="card-inset" style={{ fontSize: 12.5, color: '#64748B', lineHeight: 1.55 }}>
        {t('prioritization.subtitle')}
      </div>

    </div>
  );
}
