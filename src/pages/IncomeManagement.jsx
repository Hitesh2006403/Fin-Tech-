import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext.jsx';
import { formatINR, getTodayInTimezone, classifyIncomeStatus } from '../services/financialEngine.js';
import { localizeRecurring, localizeStatus } from '../i18n/helpers.js';
import {
  TrendingUp,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  HelpCircle,
  Trash2,
  Edit3,
  AlertCircle
} from 'lucide-react';

export function IncomeManagement({ embedded = false }) {
  const { t } = useTranslation();
  const { incomes, currentDateStr, editIncome, deleteIncome, markIncomeReceived, openQuickAdd, setQuickAddModalOpen } = useApp();

  const todayStr = currentDateStr || getTodayInTimezone();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'received' | 'confirmed' | 'uncertain' | 'overdue'
  const [editingIncome, setEditingIncome] = useState(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [receiveModalIncome, setReceiveModalIncome] = useState(null);
  const [receiveDate, setReceiveDate] = useState(todayStr);

  const safeIncomes = (Array.isArray(incomes) ? incomes : []).map(inc => classifyIncomeStatus(inc, todayStr)).filter(Boolean);

  // Summary Metrics
  const totalReceived = safeIncomes
    .filter(i => i.status === 'received')
    .reduce((s, i) => s + Number(i.amount || 0), 0);

  const totalConfirmed = safeIncomes
    .filter(i => i.status === 'confirmed' && !i.isOverdue)
    .reduce((s, i) => s + Number(i.amount || 0), 0);

  const totalUncertain = safeIncomes
    .filter(i => i.status === 'uncertain' && !i.isOverdue)
    .reduce((s, i) => s + Number(i.amount || 0), 0);

  const overdueIncomes = safeIncomes.filter(i => i.isOverdue);
  const totalOverdueIncome = overdueIncomes.reduce((s, i) => s + Number(i.amount || 0), 0);

  const totalPipeline = safeIncomes.reduce((s, i) => s + Number(i.amount || 0), 0);

  // Filtered List
  const filteredIncomes = safeIncomes.filter(inc => {
    const matchesSearch = (inc.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (inc.source && inc.source.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesStatus = statusFilter === 'all'
      ? true
      : statusFilter === 'overdue'
      ? inc.isOverdue
      : inc.status === statusFilter && !inc.isOverdue;
    return matchesSearch && matchesStatus;
  });

  const handleSaveEdit = (e) => {
    e.preventDefault();
    if (!editingIncome) return;
    editIncome(editingIncome.id, editingIncome);
    setEditingIncome(null);
  };

  const handleConfirmReceive = () => {
    if (!receiveModalIncome) return;
    markIncomeReceived(receiveModalIncome.id, receiveDate);
    setReceiveModalIncome(null);
  };

  return (
    <div className={embedded ? 'workspace-tab-content' : 'page-container'}>
      
      {/* Page Header */}
      {embedded ? (
        <div className="workspace-subbar">
          <p className="workspace-subbar-desc">
            {t('income.subtitle')}
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={() => (openQuickAdd ? openQuickAdd('income') : setQuickAddModalOpen(true))}
          >
            <Plus size={16} />
            <span>{t('income.addIncome')}</span>
          </button>
        </div>
      ) : (
        <div className="page-header-row">
          <div>
            <h1 className="page-title">{t('income.title')}</h1>
            <p className="page-subtitle">
              {t('income.subtitle')}
            </p>
          </div>

          <button
            type="button"
            className="btn-primary"
            onClick={() => (openQuickAdd ? openQuickAdd('income') : setQuickAddModalOpen(true))}
          >
            <Plus size={16} />
            <span>{t('income.addIncome')}</span>
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="kpi-strip-grid">
        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('income.receivedTotal')}</span>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981', boxShadow: '0 0 8px rgba(16, 185, 129, 0.7)' }}></span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#047857', fontVariantNumeric: 'tabular-nums' }}>
            {formatINR(totalReceived)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            {t('common.actual')}
          </div>
        </div>

        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('income.confirmedTotal')}</span>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--accent-primary)', boxShadow: '0 0 8px var(--accent-primary)' }}></span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#1D4ED8', fontVariantNumeric: 'tabular-nums' }}>
            {formatINR(totalConfirmed)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            {t('common.estimated')}
          </div>
        </div>

        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('income.uncertainTotal')}</span>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#F59E0B', boxShadow: '0 0 8px rgba(245, 158, 11, 0.7)' }}></span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#B45309', fontVariantNumeric: 'tabular-nums' }}>
            {formatINR(totalUncertain)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            {t('common.estimated')}
          </div>
        </div>

        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('income.totalPipeline')}</span>
            <TrendingUp size={15} color="var(--accent-primary)" />
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', fontFeatureSettings: 'tnum' }}>
            {formatINR(totalPipeline)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            {overdueIncomes.length > 0
              ? `${overdueIncomes.length} ${t('statuses.overdue')} (${formatINR(totalOverdueIncome)})`
              : t('income.confidenceHelp')}
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="filter-toolbar">
        <div className="search-input-wrapper">
          <Search size={16} />
          <input
            type="text"
            className="search-input-field"
            placeholder={t('income.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="filter-chips-row status-segmented-bar">
          {[
            { id: 'all', label: t('income.allStatuses') },
            { id: 'received', label: t('statuses.received') },
            { id: 'confirmed', label: t('statuses.confirmed') },
            { id: 'uncertain', label: t('statuses.uncertain') },
            { id: 'overdue', label: `${t('statuses.overdue')} (${overdueIncomes.length})` }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              className={`status-segmented-btn ${statusFilter === tab.id ? 'active' : ''}`}
              onClick={() => setStatusFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Incomes Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table className="custom-table">
            <thead>
              <tr>
                <th>{t('common.title')}</th>
                <th>{t('income.sourceLabel')}</th>
                <th>{t('common.amount')}</th>
                <th>{t('common.date')}</th>
                <th>{t('common.status')}</th>
                <th>{t('income.recurringFreq')}</th>
                <th style={{ textAlign: 'right' }}>{t('common.edit')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredIncomes.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                    {t('income.emptyTitle')}
                  </td>
                </tr>
              ) : (
                filteredIncomes.map(inc => (
                  <tr key={inc.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>{inc.title}</span>
                      </div>
                      {inc.notes && (
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{inc.notes}</div>
                      )}
                    </td>

                    <td style={{ color: 'var(--text-secondary)' }}>{inc.source || '—'}</td>

                    <td className="num-val" style={{ color: inc.status === 'received' ? '#047857' : '#1D4ED8', fontSize: 14, fontWeight: 700 }}>
                      +{formatINR(inc.amount)}
                    </td>

                    <td style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
                      {inc.status === 'received' ? (
                        <span>{inc.actualDate || inc.expectedDate}</span>
                      ) : (
                        <span>{inc.expectedDate}</span>
                      )}
                    </td>

                    <td>
                      {inc.status === 'received' ? (
                        <span className="badge badge-success">
                          <CheckCircle2 size={12} />
                          <span>{t('statuses.received')}</span>
                        </span>
                      ) : inc.isOverdue ? (
                        <span className="badge badge-danger">
                          <AlertCircle size={12} />
                          <span>{t('statuses.overdue')} ({inc.daysOverdue}{t('common.daysShort')})</span>
                        </span>
                      ) : inc.status === 'confirmed' ? (
                        <span className="badge badge-purple">
                          <Clock size={12} />
                          <span>{t('statuses.confirmed')}</span>
                        </span>
                      ) : (
                        <span className="badge badge-warning">
                          <HelpCircle size={12} />
                          <span>{t('statuses.uncertain')}</span>
                        </span>
                      )}
                    </td>

                    <td style={{ textTransform: 'capitalize', color: 'var(--text-secondary)', fontSize: 12.5 }}>
                      {localizeRecurring(t, inc.recurring || 'one-time')}
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {inc.status !== 'received' && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ fontSize: 11.5, padding: '5px 10px', color: '#10B981', borderColor: 'rgba(16, 185, 129, 0.4)', background: 'rgba(16, 185, 129, 0.1)' }}
                            title={t('income.markReceived')}
                            onClick={() => setReceiveModalIncome(inc)}
                          >
                            <CheckCircle2 size={12} />
                            <span>{t('income.markReceived')}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ fontSize: 11.5, padding: '6px 9px' }}
                          onClick={() => setEditingIncome(inc)}
                          title={t('common.edit')}
                        >
                          <Edit3 size={13} />
                        </button>

                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ fontSize: 11.5, padding: '6px 9px', color: '#EF4444' }}
                          onClick={() => setDeleteConfirmId(inc.id)}
                          title={t('common.delete')}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="modal-backdrop" onClick={() => setDeleteConfirmId(null)}>
          <div className="modal-content-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar">
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: '#EF4444' }}>{t('common.delete')}</h3>
            </div>
            <div className="modal-body-area">
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                {t('income.deleteConfirm')}
              </p>
            </div>
            <div className="modal-footer-bar">
              <button type="button" className="btn-secondary" onClick={() => setDeleteConfirmId(null)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={() => {
                  deleteIncome(deleteConfirmId);
                  setDeleteConfirmId(null);
                }}
              >
                {t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mark Received Date Confirmation Modal */}
      {receiveModalIncome && (
        <div className="modal-backdrop" onClick={() => setReceiveModalIncome(null)}>
          <div className="modal-content-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar">
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: '#10B981' }}>{t('income.markReceived')}</h3>
            </div>
            <div className="modal-body-area">
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
                <strong style={{ color: 'var(--text-primary)' }}>{receiveModalIncome.title}</strong> ({formatINR(receiveModalIncome.amount)})
              </p>

              <div className="form-group-item">
                <label className="form-label-title">{t('income.actualDate')}</label>
                <input
                  type="date"
                  className="form-input-control"
                  value={receiveDate}
                  onChange={(e) => setReceiveDate(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer-bar">
              <button type="button" className="btn-secondary" onClick={() => setReceiveModalIncome(null)}>
                {t('common.cancel')}
              </button>
              <button type="button" className="btn-primary" style={{ background: '#10B981', border: '1px solid rgba(16, 185, 129, 0.5)', boxShadow: '0 0 16px rgba(16, 185, 129, 0.3)' }} onClick={handleConfirmReceive}>
                {t('common.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Income Modal */}
      {editingIncome && (
        <div className="modal-backdrop" onClick={() => setEditingIncome(null)}>
          <div className="modal-content-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar">
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>{t('income.editIncome')}</h3>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className="modal-body-area">
                <div className="form-group-item">
                  <label className="form-label-title">{t('common.title')}</label>
                  <input
                    type="text"
                    className="form-input-control"
                    value={editingIncome.title}
                    onChange={(e) => setEditingIncome({ ...editingIncome, title: e.target.value })}
                    required
                  />
                </div>

                <div className="form-grid-2">
                  <div className="form-group-item">
                    <label className="form-label-title">{t('common.amount')} (₹)</label>
                    <input
                      type="number"
                      className="form-input-control"
                      value={editingIncome.amount}
                      onChange={(e) => setEditingIncome({ ...editingIncome, amount: e.target.value })}
                      required
                    />
                  </div>

                  <div className="form-group-item">
                    <label className="form-label-title">{t('income.sourceLabel')}</label>
                    <input
                      type="text"
                      className="form-input-control"
                      value={editingIncome.source || ''}
                      onChange={(e) => setEditingIncome({ ...editingIncome, source: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="form-group-item">
                    <label className="form-label-title">{t('income.expectedDate')}</label>
                    <input
                      type="date"
                      className="form-input-control"
                      value={editingIncome.expectedDate || ''}
                      onChange={(e) => setEditingIncome({ ...editingIncome, expectedDate: e.target.value })}
                      required
                    />
                  </div>

                  <div className="form-group-item">
                    <label className="form-label-title">{t('common.status')}</label>
                    <select
                      className="form-input-control"
                      value={editingIncome.status}
                      onChange={(e) => setEditingIncome({ ...editingIncome, status: e.target.value })}
                    >
                      <option value="confirmed">{t('statuses.confirmed')}</option>
                      <option value="uncertain">{t('statuses.uncertain')}</option>
                      <option value="received">{t('statuses.received')}</option>
                    </select>
                  </div>
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">{t('common.notes')}</label>
                  <input
                    type="text"
                    className="form-input-control"
                    value={editingIncome.notes || ''}
                    onChange={(e) => setEditingIncome({ ...editingIncome, notes: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-footer-bar">
                <button type="button" className="btn-secondary" onClick={() => setEditingIncome(null)}>
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn-primary">
                  {t('common.saveChanges')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
