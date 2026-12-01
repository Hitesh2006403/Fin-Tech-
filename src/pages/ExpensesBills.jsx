import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext.jsx';
import { formatINR, getTodayInTimezone, diffInDays } from '../services/financialEngine.js';
import { localizeCategory } from '../i18n/helpers.js';
import {
  Receipt,
  Plus,
  Mic,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Trash2,
  Edit3
} from 'lucide-react';

const EXPENSE_CATEGORIES = [
  'Rent',
  'EMI or loan',
  'Utilities',
  'Food',
  'Groceries',
  'Transport',
  'Shopping',
  'Subscriptions',
  'Insurance',
  'Medical',
  'Education',
  'Other'
];

export function ExpensesBills({ embedded = false }) {
  const { t } = useTranslation();
  const { expenses, preferences, currentDateStr, editExpense, deleteExpense, markExpensePaid, openQuickAdd, setQuickAddModalOpen } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('unpaid'); // 'all' | 'unpaid' | 'overdue' | 'paid'
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [editingExpense, setEditingExpense] = useState(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [payModalExpense, setPayModalExpense] = useState(null);
  const [paymentDate, setPaymentDate] = useState(currentDateStr || getTodayInTimezone());

  const todayStr = currentDateStr || getTodayInTimezone();
  const safeExpenses = Array.isArray(expenses) ? expenses : [];

  // Metrics
  const unpaidBills = safeExpenses.filter(e => e && e.status !== 'paid');
  const totalUnpaid = unpaidBills.reduce((s, e) => s + Number(e.amount || 0), 0);

  const due7Days = unpaidBills.filter(e => {
    if (!e || !e.dueDate || e.isOverdue) return false;
    const diff = diffInDays(todayStr, e.dueDate);
    return diff >= 0 && diff <= 7;
  });
  const totalDue7Days = due7Days.reduce((s, e) => s + Number(e.amount || 0), 0);

  const overdueBills = unpaidBills.filter(e => e && (e.isOverdue ?? (e.dueDate && e.dueDate < todayStr)));
  const totalOverdue = overdueBills.reduce((s, e) => s + Number(e.amount || 0), 0);

  const essentialUnpaid = unpaidBills.filter(e => e && e.isEssential);
  const totalEssentialUnpaid = essentialUnpaid.reduce((s, e) => s + Number(e.amount || 0), 0);

  const todaySpend = safeExpenses
    .filter(e => e && e.status === 'paid' && (e.paidDate || e.dueDate) === todayStr)
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const currentMonth = (todayStr || '').slice(0, 7);
  const monthSpend = safeExpenses
    .filter(e => e && e.status === 'paid' && String(e.paidDate || e.dueDate || '').startsWith(currentMonth))
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const dailyLimit = Number(preferences?.dailySpendingLimit || 0);
  const monthlyBudget = Number(preferences?.monthlyBudgetLimit || 0);

  // Filtered List
  const filteredExpenses = safeExpenses.filter(exp => {
    if (!exp) return false;
    const matchesSearch = (exp.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (exp.category || '').toLowerCase().includes(searchQuery.toLowerCase());
    
    let matchesStatus = true;
    if (statusFilter === 'unpaid') matchesStatus = exp.status !== 'paid';
    else if (statusFilter === 'paid') matchesStatus = exp.status === 'paid';
    else if (statusFilter === 'overdue') matchesStatus = exp.status !== 'paid' && exp.dueDate < todayStr;

    const matchesCategory = categoryFilter === 'all' || exp.category === categoryFilter;

    return matchesSearch && matchesStatus && matchesCategory;
  });

  const handleConfirmPay = () => {
    if (!payModalExpense) return;
    markExpensePaid(payModalExpense.id, paymentDate);
    setPayModalExpense(null);
  };

  const handleSaveEdit = (e) => {
    e.preventDefault();
    if (!editingExpense) return;
    editExpense(editingExpense.id, editingExpense);
    setEditingExpense(null);
  };

  return (
    <div className={embedded ? 'workspace-tab-content' : 'page-container'}>
      
      {/* Header */}
      {embedded ? (
        <div className="workspace-subbar">
          <p className="workspace-subbar-desc">
            {t('expenses.subtitle')}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => openQuickAdd && openQuickAdd('voice')}
              data-testid="expenses-voice-entry-btn"
            >
              <Mic size={15} />
              <span>{t('expenses.voiceEntry')}</span>
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => (openQuickAdd ? openQuickAdd('expense') : setQuickAddModalOpen(true))}
            >
              <Plus size={16} />
              <span>{t('expenses.addExpense')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="page-header-row">
          <div>
            <h1 className="page-title">{t('expenses.title')}</h1>
            <p className="page-subtitle">
              {t('expenses.subtitle')}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => openQuickAdd && openQuickAdd('voice')}
              data-testid="expenses-voice-entry-btn"
            >
              <Mic size={15} />
              <span>{t('expenses.voiceEntry')}</span>
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => (openQuickAdd ? openQuickAdd('expense') : setQuickAddModalOpen(true))}
            >
              <Plus size={16} />
              <span>{t('expenses.addExpense')}</span>
            </button>
          </div>
        </div>
      )}

      {(dailyLimit > 0 || monthlyBudget > 0) && (
        <div className="card-inset" style={{ marginBottom: 16, padding: '10px 14px', display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', fontSize: 12.5 }}>
          {dailyLimit > 0 && (
            <span>
              <strong>{t('expenses.todaySpendLabel')}:</strong> {formatINR(todaySpend)} / {t('expenses.dailyLimitTag', { limit: formatINR(dailyLimit) })}
            </span>
          )}
          {monthlyBudget > 0 && (
            <span>
              <strong>{t('expenses.monthSpendLabel')}:</strong> {formatINR(monthSpend)} / {t('expenses.monthlyLimitTag', { limit: formatINR(monthlyBudget) })}
            </span>
          )}
        </div>
      )}

      {/* Metrics Row */}
      <div className="kpi-strip-grid">
        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('expenses.unpaidTotal')}</span>
            <Receipt size={16} color="var(--accent-primary)" />
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', fontFeatureSettings: 'tnum' }}>
            {formatINR(totalUnpaid)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            {unpaidBills.length} · {t('statuses.unpaid')}
          </div>
        </div>

        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>7 {t('common.daysShort')}</span>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#F59E0B', boxShadow: '0 0 8px rgba(245, 158, 11, 0.7)' }}></span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#B45309', fontVariantNumeric: 'tabular-nums' }}>
            {formatINR(totalDue7Days)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            {due7Days.length} · {t('statuses.upcoming')}
          </div>
        </div>

        <div className="card" style={{ padding: '18px 20px', borderColor: overdueBills.length > 0 ? 'rgba(239, 68, 68, 0.4)' : 'var(--border-color)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: overdueBills.length > 0 ? '#B91C1C' : 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('expenses.overdueTotal')}</span>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#EF4444' }}></span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#B91C1C', fontVariantNumeric: 'tabular-nums' }}>
            {formatINR(totalOverdue)}
          </div>
          <div style={{ fontSize: 11.5, color: overdueBills.length > 0 ? '#B91C1C' : 'var(--text-secondary)', marginTop: 4 }}>
            {overdueBills.length} · {t('statuses.overdue')}
          </div>
        </div>

        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('expenses.essentialBill')}</span>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--accent-secondary)', boxShadow: '0 0 8px rgba(167, 139, 250, 0.7)' }}></span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#172033', fontVariantNumeric: 'tabular-nums' }}>
            {formatINR(totalEssentialUnpaid)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            {t('common.essential')}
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
            placeholder={t('expenses.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {/* Category Select */}
          <select
            className="form-input-control"
            style={{ width: 'auto', padding: '6px 12px' }}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">{t('expenses.allCategories')}</option>
            {EXPENSE_CATEGORIES.map(cat => (
              <option key={cat} value={cat}>{localizeCategory(t, cat)}</option>
            ))}
          </select>

          {/* Status Tabs */}
          <div className="filter-chips-row status-segmented-bar">
            {[
              { id: 'unpaid', label: t('statuses.unpaid') },
              { id: 'overdue', label: t('statuses.overdue') },
              { id: 'paid', label: t('statuses.paid') },
              { id: 'all', label: t('expenses.allStatuses') }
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
      </div>

      {/* Expenses Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table className="custom-table">
            <thead>
              <tr>
                <th>{t('common.title')}</th>
                <th>{t('common.category')}</th>
                <th>{t('common.amount')}</th>
                <th>{t('expenses.dueDate')}</th>
                <th>{t('common.essential')}</th>
                <th>{t('expenses.lateFee')}</th>
                <th>{t('common.status')}</th>
                <th style={{ textAlign: 'right' }}>{t('common.edit')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                    {t('expenses.emptyTitle')}
                  </td>
                </tr>
              ) : (
                filteredExpenses.map(exp => {
                  const isOverdue = exp.status !== 'paid' && exp.dueDate < todayStr;
                  return (
                    <tr key={exp.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{exp.title}</span>
                        </div>
                        {exp.emiDetails && (
                          <div style={{ fontSize: 11.5, color: 'var(--accent-primary)', fontWeight: 600, marginTop: 2 }}>
                            EMI: {exp.emiDetails.remainingInstallments}
                          </div>
                        )}
                        {exp.notes && (
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{exp.notes}</div>
                        )}
                      </td>

                      <td style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{localizeCategory(t, exp.category)}</td>

                      <td className="num-val" style={{ color: 'var(--text-primary)', fontSize: 14, fontWeight: 700 }}>
                        {formatINR(exp.amount)}
                      </td>

                      <td style={{ fontSize: 13 }}>
                        <span style={{ color: isOverdue ? '#B91C1C' : 'var(--text-secondary)', fontWeight: isOverdue ? 700 : 500 }}>
                          {exp.dueDate}
                        </span>
                        {isOverdue && (
                          <div style={{ fontSize: 11, color: '#EF4444', fontWeight: 600 }}>{t('statuses.overdue')}</div>
                        )}
                      </td>

                      <td>
                        {exp.isEssential ? (
                          <span className="badge badge-danger">
                            <span>{t('common.essential')}</span>
                          </span>
                        ) : (
                          <span className="badge badge-neutral">
                            <span>{t('common.discretionary')}</span>
                          </span>
                        )}
                      </td>

                      <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {exp.lateFee > 0 ? (
                          <span style={{ color: '#EF4444', fontWeight: 600 }}>
                            {formatINR(exp.lateFee)}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                        {exp.gracePeriod > 0 && (
                          <div style={{ color: 'var(--text-secondary)' }}>{exp.gracePeriod}{t('common.daysShort')}</div>
                        )}
                      </td>

                      <td>
                        {exp.status === 'paid' ? (
                          <span className="badge badge-success">
                            <CheckCircle2 size={12} />
                            <span>{t('statuses.paid')}</span>
                          </span>
                        ) : isOverdue ? (
                          <span className="badge badge-danger">
                            <AlertTriangle size={12} />
                            <span>{t('statuses.overdue')}</span>
                          </span>
                        ) : (
                          <span className="badge badge-warning">
                            <Clock size={12} />
                            <span>{t('statuses.unpaid')}</span>
                          </span>
                        )}
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {exp.status !== 'paid' && (
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ fontSize: 11.5, padding: '5px 10px', color: '#10B981', borderColor: 'rgba(16, 185, 129, 0.4)', background: 'rgba(16, 185, 129, 0.1)' }}
                              title={t('expenses.markPaid')}
                              onClick={() => setPayModalExpense(exp)}
                            >
                              <CheckCircle2 size={12} />
                              <span>{t('expenses.markPaid')}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ fontSize: 11.5, padding: '6px 9px' }}
                            onClick={() => setEditingExpense(exp)}
                            title={t('common.edit')}
                          >
                            <Edit3 size={13} />
                          </button>

                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ fontSize: 11.5, padding: '6px 9px', color: '#EF4444' }}
                            onClick={() => setDeleteConfirmId(exp.id)}
                            title={t('common.delete')}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pay Confirmation Modal */}
      {payModalExpense && (
        <div className="modal-backdrop" onClick={() => setPayModalExpense(null)}>
          <div className="modal-content-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar">
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: '#10B981' }}>{t('expenses.markPaid')}</h3>
            </div>
            <div className="modal-body-area">
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
                <strong style={{ color: 'var(--text-primary)' }}>{payModalExpense.title}</strong> ({formatINR(payModalExpense.amount)})
              </p>

              <div className="form-group-item">
                <label className="form-label-title">{t('expenses.paidDate')}</label>
                <input
                  type="date"
                  className="form-input-control"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer-bar">
              <button type="button" className="btn-secondary" onClick={() => setPayModalExpense(null)}>
                {t('common.cancel')}
              </button>
              <button type="button" className="btn-primary" style={{ background: '#10B981', border: '1px solid rgba(16, 185, 129, 0.5)', boxShadow: '0 0 16px rgba(16, 185, 129, 0.3)' }} onClick={handleConfirmPay}>
                {t('common.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="modal-backdrop" onClick={() => setDeleteConfirmId(null)}>
          <div className="modal-content-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar">
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: '#EF4444' }}>{t('common.delete')}</h3>
            </div>
            <div className="modal-body-area">
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                {t('expenses.deleteConfirm')}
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
                  deleteExpense(deleteConfirmId);
                  setDeleteConfirmId(null);
                }}
              >
                {t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Bill Modal */}
      {editingExpense && (
        <div className="modal-backdrop" onClick={() => setEditingExpense(null)}>
          <div className="modal-content-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar">
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>{t('expenses.editExpense')}</h3>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className="modal-body-area">
                <div className="form-group-item">
                  <label className="form-label-title">{t('common.title')}</label>
                  <input
                    type="text"
                    className="form-input-control"
                    value={editingExpense.title}
                    onChange={(e) => setEditingExpense({ ...editingExpense, title: e.target.value })}
                    required
                  />
                </div>

                <div className="form-grid-2">
                  <div className="form-group-item">
                    <label className="form-label-title">{t('common.amount')} (₹)</label>
                    <input
                      type="number"
                      className="form-input-control"
                      value={editingExpense.amount}
                      onChange={(e) => setEditingExpense({ ...editingExpense, amount: e.target.value })}
                      required
                    />
                  </div>

                  <div className="form-group-item">
                    <label className="form-label-title">{t('common.category')}</label>
                    <select
                      className="form-input-control"
                      value={editingExpense.category}
                      onChange={(e) => setEditingExpense({ ...editingExpense, category: e.target.value })}
                    >
                      {EXPENSE_CATEGORIES.map(cat => (
                        <option key={cat} value={cat}>{localizeCategory(t, cat)}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="form-group-item">
                    <label className="form-label-title">{t('expenses.dueDate')}</label>
                    <input
                      type="date"
                      className="form-input-control"
                      value={editingExpense.dueDate}
                      onChange={(e) => setEditingExpense({ ...editingExpense, dueDate: e.target.value })}
                      required
                    />
                  </div>

                  <div className="form-group-item">
                    <label className="form-label-title">{t('common.essential')}</label>
                    <select
                      className="form-input-control"
                      value={editingExpense.isEssential ? 'true' : 'false'}
                      onChange={(e) => setEditingExpense({ ...editingExpense, isEssential: e.target.value === 'true' })}
                    >
                      <option value="true">{t('expenses.essentialBill')}</option>
                      <option value="false">{t('expenses.discretionarySpend')}</option>
                    </select>
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="form-group-item">
                    <label className="form-label-title">{t('expenses.lateFee')}</label>
                    <input
                      type="number"
                      className="form-input-control"
                      value={editingExpense.lateFee || 0}
                      onChange={(e) => setEditingExpense({ ...editingExpense, lateFee: Number(e.target.value) })}
                    />
                  </div>

                  <div className="form-group-item">
                    <label className="form-label-title">{t('expenses.gracePeriod')}</label>
                    <input
                      type="number"
                      className="form-input-control"
                      value={editingExpense.gracePeriod || 0}
                      onChange={(e) => setEditingExpense({ ...editingExpense, gracePeriod: Number(e.target.value) })}
                    />
                  </div>
                </div>
              </div>

              <div className="modal-footer-bar">
                <button type="button" className="btn-secondary" onClick={() => setEditingExpense(null)}>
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
