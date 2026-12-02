import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext.jsx';
import { X, TrendingUp, Receipt, Mic, AlertCircle } from 'lucide-react';
import { toISODate } from '../../services/financialEngine.js';
import { localizeCategory } from '../../i18n/helpers.js';
import { VoiceExpensePanel } from './VoiceExpensePanel.jsx';

const CATEGORY_KEYS = [
  'Rent',
  'Utilities',
  'Groceries',
  'Food',
  'Transport',
  'Shopping',
  'Insurance',
  'EMI or loan',
  'Medical',
  'Subscriptions',
  'Education',
  'Other'
];

export function QuickAddModal() {
  const { t } = useTranslation();
  const {
    user,
    language,
    currentDateStr,
    quickAddModalOpen,
    setQuickAddModalOpen,
    quickAddInitialTab,
    addIncome,
    addExpense,
    showToast
  } = useApp();

  const [tab, setTab] = useState('income'); // 'income' | 'expense' | 'voice'
  const [formError, setFormError] = useState('');

  // Income fields
  const [incomeTitle, setIncomeTitle] = useState('');
  const [incomeSource, setIncomeSource] = useState('');
  const [incomeAmount, setIncomeAmount] = useState('');
  const [incomeDate, setIncomeDate] = useState(toISODate(new Date()));
  const [incomeStatus, setIncomeStatus] = useState('confirmed');
  const [incomeNotes, setIncomeNotes] = useState('');

  // Expense fields
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('Rent');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(toISODate(new Date()));
  const [expenseEssential, setExpenseEssential] = useState(true);
  const [expenseIsPaid, setExpenseIsPaid] = useState(false);
  const [expenseLateFee, setExpenseLateFee] = useState('');
  const [expenseGrace, setExpenseGrace] = useState('0');

  useEffect(() => {
    if (quickAddModalOpen) {
      const todayIso = currentDateStr || toISODate(new Date());
      setTab(quickAddInitialTab || 'income');
      setIncomeTitle('');
      setIncomeSource('');
      setIncomeAmount('');
      setIncomeDate(todayIso);
      setIncomeStatus('confirmed');
      setIncomeNotes('');
      setExpenseTitle('');
      setExpenseCategory('Rent');
      setExpenseAmount('');
      setExpenseDate(todayIso);
      setExpenseEssential(true);
      setExpenseIsPaid(false);
      setExpenseLateFee('');
      setExpenseGrace('0');
      setFormError('');
    }
  }, [quickAddModalOpen, quickAddInitialTab, currentDateStr]);

  if (!quickAddModalOpen) return null;

  const handleIncomeSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    const amt = Number(incomeAmount);
    if (!incomeTitle.trim()) {
      setFormError(t('errors.validation'));
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError(t('errors.validation'));
      return;
    }

    addIncome({
      title: incomeTitle.trim(),
      source: incomeSource.trim() || 'Client Direct',
      amount: amt,
      expectedDate: incomeDate,
      actualDate: incomeStatus === 'received' ? incomeDate : null,
      status: incomeStatus,
      notes: incomeNotes.trim()
    });

    setIncomeTitle('');
    setIncomeAmount('');
    setIncomeSource('');
    setIncomeDate(currentDateStr || toISODate(new Date()));
    setIncomeNotes('');
    setFormError('');
    setQuickAddModalOpen(false);
  };

  const handleExpenseSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    const amt = Number(expenseAmount);
    if (!expenseTitle.trim()) {
      setFormError(t('errors.validation'));
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError(t('errors.validation'));
      return;
    }

    addExpense({
      title: expenseTitle.trim(),
      category: expenseCategory,
      amount: amt,
      dueDate: expenseDate,
      paidDate: expenseIsPaid ? expenseDate : null,
      isEssential: expenseEssential,
      priority: expenseEssential ? 'high' : 'low',
      lateFee: Number(expenseLateFee || 0),
      gracePeriod: Number(expenseGrace || 0),
      status: expenseIsPaid ? 'paid' : 'unpaid'
    });

    setExpenseTitle('');
    setExpenseAmount('');
    setExpenseDate(currentDateStr || toISODate(new Date()));
    setExpenseLateFee('');
    setExpenseGrace('0');
    setExpenseIsPaid(false);
    setFormError('');
    setQuickAddModalOpen(false);
  };

  const handleVoiceExpenseSave = (expensePayload) => {
    const confirmMsg = t('voice.confirmSuccess', { title: expensePayload.title, amount: `₹${expensePayload.amount}` });
    addExpense(expensePayload, { successMessage: confirmMsg });
    setQuickAddModalOpen(false);
  };

  const tabButtonStyle = (isActive) => ({
    border: 'none',
    background: isActive ? '#059669' : 'transparent',
    color: isActive ? '#FFFFFF' : '#64748B',
    fontWeight: isActive ? 700 : 600,
    fontSize: 12.5,
    padding: '7px 12px',
    borderRadius: 8,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    boxShadow: isActive ? '3px 3px 8px rgba(5, 150, 105, 0.25)' : 'none',
    transition: 'all 0.15s ease'
  });

  return (
    <div className="modal-backdrop" onClick={() => setQuickAddModalOpen(false)}>
      <div className="modal-content-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: tab === 'voice' ? 620 : 540 }}>
        {/* Modal Header */}
        <div className="modal-header-bar">
          <div className="modal-tab-group" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, background: '#E9EEF3', padding: 4, borderRadius: 11, border: '1px solid #DCE4EB', boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.28), inset -2px -2px 5px rgba(255, 255, 255, 0.85)' }}>
            <button
              type="button"
              style={tabButtonStyle(tab === 'income')}
              onClick={() => setTab('income')}
            >
              <TrendingUp size={14} />
              <span>{t('nav.income')}</span>
            </button>

            <button
              type="button"
              style={tabButtonStyle(tab === 'expense')}
              onClick={() => setTab('expense')}
            >
              <Receipt size={14} />
              <span>{t('nav.bills')}</span>
            </button>

            <button
              type="button"
              style={tabButtonStyle(tab === 'voice')}
              onClick={() => setTab('voice')}
              data-testid="quickadd-voice-tab"
            >
              <Mic size={14} />
              <span>{t('nav.voiceExpense')}</span>
            </button>
          </div>

          <button
            type="button"
            style={{ background: '#E9EEF3', border: '1px solid #DCE4EB', color: '#64748B', cursor: 'pointer', padding: 8, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '3px 3px 7px rgba(163, 177, 198, 0.28), -3px -3px 7px rgba(255, 255, 255, 0.85)' }}
            onClick={() => setQuickAddModalOpen(false)}
            aria-label={t('common.close')}
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="modal-body-area">
          {formError && (
            <div role="alert" style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#B91C1C', padding: '10px 14px', borderRadius: 10, marginBottom: 14, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertCircle size={15} />
              <span>{formError}</span>
            </div>
          )}

          {tab === 'voice' ? (
            <VoiceExpensePanel
              userId={user?.id}
              defaultLanguage={language}
              currentDateStr={currentDateStr}
              onSaveConfirmed={handleVoiceExpenseSave}
              onCancel={() => setQuickAddModalOpen(false)}
            />
          ) : tab === 'income' ? (
            <form onSubmit={handleIncomeSubmit}>
              <div className="form-group-item">
                <label className="form-label-title">{t('common.title')} *</label>
                <input
                  type="text"
                  className="form-input-control"
                  placeholder={t('income.titlePlaceholder')}
                  value={incomeTitle}
                  onChange={(e) => setIncomeTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-grid-2">
                <div className="form-group-item">
                  <label className="form-label-title">{t('common.amount')} (₹) *</label>
                  <input
                    type="number"
                    min="1"
                    className="form-input-control"
                    placeholder="5000"
                    value={incomeAmount}
                    onChange={(e) => setIncomeAmount(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">{t('income.sourceLabel')}</label>
                  <input
                    type="text"
                    className="form-input-control"
                    placeholder={t('income.sourcePlaceholder')}
                    value={incomeSource}
                    onChange={(e) => setIncomeSource(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group-item">
                  <label className="form-label-title">{t('income.expectedDate')} *</label>
                  <input
                    type="date"
                    className="form-input-control"
                    value={incomeDate}
                    onChange={(e) => setIncomeDate(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">{t('common.status')} *</label>
                  <select
                    className="form-input-control"
                    value={incomeStatus}
                    onChange={(e) => setIncomeStatus(e.target.value)}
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
                  placeholder={t('common.notes')}
                  value={incomeNotes}
                  onChange={(e) => setIncomeNotes(e.target.value)}
                />
              </div>

              <div className="modal-footer-bar" style={{ margin: '16px -24px -24px -24px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setQuickAddModalOpen(false)}
                >
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn-primary">
                  {t('income.addIncome')}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleExpenseSubmit}>
              <div className="form-group-item">
                <label className="form-label-title">{t('common.title')} *</label>
                <input
                  type="text"
                  className="form-input-control"
                  placeholder={t('common.description')}
                  value={expenseTitle}
                  onChange={(e) => setExpenseTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-grid-2">
                <div className="form-group-item">
                  <label className="form-label-title">{t('common.amount')} (₹) *</label>
                  <input
                    type="number"
                    min="1"
                    className="form-input-control"
                    placeholder="500"
                    value={expenseAmount}
                    onChange={(e) => setExpenseAmount(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">{t('common.category')} *</label>
                  <select
                    className="form-input-control"
                    value={expenseCategory}
                    onChange={(e) => setExpenseCategory(e.target.value)}
                  >
                    {CATEGORY_KEYS.map(cat => (
                      <option key={cat} value={cat}>{localizeCategory(t, cat)}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group-item">
                  <label className="form-label-title">{t('expenses.dueDate')} *</label>
                  <input
                    type="date"
                    className="form-input-control"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">{t('common.priority')}</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={expenseEssential}
                        onChange={(e) => setExpenseEssential(e.target.checked)}
                      />
                      <span>{t('expenses.essentialBill')}</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={expenseIsPaid}
                        onChange={(e) => setExpenseIsPaid(e.target.checked)}
                      />
                      <span>{t('statuses.paid')}</span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group-item">
                  <label className="form-label-title">{t('expenses.lateFee')}</label>
                  <input
                    type="number"
                    min="0"
                    className="form-input-control"
                    placeholder="0"
                    value={expenseLateFee}
                    onChange={(e) => setExpenseLateFee(e.target.value)}
                  />
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">{t('expenses.gracePeriod')}</label>
                  <input
                    type="number"
                    min="0"
                    className="form-input-control"
                    placeholder="0"
                    value={expenseGrace}
                    onChange={(e) => setExpenseGrace(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer-bar" style={{ margin: '16px -24px -24px -24px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setQuickAddModalOpen(false)}
                >
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn-primary">
                  {t('common.save')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
