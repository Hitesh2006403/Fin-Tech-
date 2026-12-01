import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { X, TrendingUp, Receipt, AlertCircle } from 'lucide-react';
import { toISODate } from '../../services/financialEngine.js';

export function QuickAddModal() {
  const { quickAddModalOpen, setQuickAddModalOpen, addIncome, addExpense } = useApp();
  const [tab, setTab] = useState('income'); // 'income' | 'expense'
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

  if (!quickAddModalOpen) return null;

  const handleIncomeSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    const amt = Number(incomeAmount);
    if (!incomeTitle.trim()) {
      setFormError('Please enter a title for this income stream.');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Please enter a positive income amount greater than ₹0.');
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

    // Reset & close
    setIncomeTitle('');
    setIncomeAmount('');
    setIncomeSource('');
    setIncomeNotes('');
    setFormError('');
    setQuickAddModalOpen(false);
  };

  const handleExpenseSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    const amt = Number(expenseAmount);
    if (!expenseTitle.trim()) {
      setFormError('Please enter a bill or expense title.');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Please enter a positive bill amount greater than ₹0.');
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

    // Reset & close
    setExpenseTitle('');
    setExpenseAmount('');
    setExpenseLateFee('');
    setExpenseIsPaid(false);
    setFormError('');
    setQuickAddModalOpen(false);
  };

  return (
    <div className="modal-backdrop" onClick={() => setQuickAddModalOpen(false)}>
      <div className="modal-content-card" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="modal-header-bar">
          <div className="modal-tab-group" style={{ display: 'flex', gap: 6, background: '#E9EEF3', padding: 4, borderRadius: 11, border: '1px solid #DCE4EB', boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.28), inset -2px -2px 5px rgba(255, 255, 255, 0.85)' }}>
            <button
              type="button"
              style={{
                border: 'none',
                background: tab === 'income' ? '#059669' : 'transparent',
                color: tab === 'income' ? '#FFFFFF' : '#64748B',
                fontWeight: tab === 'income' ? 700 : 600,
                fontSize: 12.5,
                padding: '7px 14px',
                borderRadius: 8,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: tab === 'income' ? '3px 3px 8px rgba(5, 150, 105, 0.25)' : 'none',
                transition: 'all 0.15s ease'
              }}
              onClick={() => setTab('income')}
            >
              <TrendingUp size={14} />
              <span>Income</span>
            </button>

            <button
              type="button"
              style={{
                border: 'none',
                background: tab === 'expense' ? '#059669' : 'transparent',
                color: tab === 'expense' ? '#FFFFFF' : '#64748B',
                fontWeight: tab === 'expense' ? 700 : 600,
                fontSize: 12.5,
                padding: '7px 14px',
                borderRadius: 8,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: tab === 'expense' ? '3px 3px 8px rgba(5, 150, 105, 0.25)' : 'none',
                transition: 'all 0.15s ease'
              }}
              onClick={() => setTab('expense')}
            >
              <Receipt size={14} />
              <span>Bill / Expense</span>
            </button>
          </div>

          <button
            type="button"
            style={{ background: '#E9EEF3', border: '1px solid #DCE4EB', color: '#64748B', cursor: 'pointer', padding: 8, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '3px 3px 7px rgba(163, 177, 198, 0.28), -3px -3px 7px rgba(255, 255, 255, 0.85)' }}
            onClick={() => setQuickAddModalOpen(false)}
            aria-label="Close modal"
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
          {tab === 'income' ? (
            <form onSubmit={handleIncomeSubmit}>
              <div className="form-group-item">
                <label className="form-label-title">Income Description / Milestone Title *</label>
                <input
                  type="text"
                  className="form-input-control"
                  placeholder="e.g. Website Redesign Milestone 1"
                  value={incomeTitle}
                  onChange={(e) => setIncomeTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-grid-2">
                <div className="form-group-item">
                  <label className="form-label-title">Amount (₹ INR) *</label>
                  <input
                    type="number"
                    min="1"
                    className="form-input-control"
                    placeholder="Enter amount in ₹"
                    value={incomeAmount}
                    onChange={(e) => setIncomeAmount(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">Client / Source</label>
                  <input
                    type="text"
                    className="form-input-control"
                    placeholder="e.g. Acme Corp"
                    value={incomeSource}
                    onChange={(e) => setIncomeSource(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group-item">
                  <label className="form-label-title">Expected Payment Date *</label>
                  <input
                    type="date"
                    className="form-input-control"
                    value={incomeDate}
                    onChange={(e) => setIncomeDate(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">Income Reliability Status *</label>
                  <select
                    className="form-input-control"
                    value={incomeStatus}
                    onChange={(e) => setIncomeStatus(e.target.value)}
                  >
                    <option value="confirmed">Confirmed (Signed Contract / Invoice)</option>
                    <option value="uncertain">Uncertain (Pitch / Proposal / Pipeline)</option>
                    <option value="received">Received (Already in Bank Account)</option>
                  </select>
                </div>
              </div>

              <div className="form-group-item">
                <label className="form-label-title">Notes / Terms</label>
                <input
                  type="text"
                  className="form-input-control"
                  placeholder="e.g. Net-15 terms after approval"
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
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save Income
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleExpenseSubmit}>
              <div className="form-group-item">
                <label className="form-label-title">Bill / Obligation Name *</label>
                <input
                  type="text"
                  className="form-input-control"
                  placeholder="e.g. Studio Workspace Rent"
                  value={expenseTitle}
                  onChange={(e) => setExpenseTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-grid-2">
                <div className="form-group-item">
                  <label className="form-label-title">Amount (₹ INR) *</label>
                  <input
                    type="number"
                    min="1"
                    className="form-input-control"
                    placeholder="e.g. 22000"
                    value={expenseAmount}
                    onChange={(e) => setExpenseAmount(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">Category *</label>
                  <select
                    className="form-input-control"
                    value={expenseCategory}
                    onChange={(e) => setExpenseCategory(e.target.value)}
                  >
                    <option value="Rent">Rent</option>
                    <option value="Utilities">Utilities</option>
                    <option value="Groceries">Groceries</option>
                    <option value="Transport">Transport</option>
                    <option value="Insurance">Insurance</option>
                    <option value="EMI or loan">EMI or loan</option>
                    <option value="Medical">Medical</option>
                    <option value="Subscriptions">Subscriptions</option>
                    <option value="Education">Education</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group-item">
                  <label className="form-label-title">Due Date *</label>
                  <input
                    type="date"
                    className="form-input-control"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">Obligation Type</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={expenseEssential}
                        onChange={(e) => setExpenseEssential(e.target.checked)}
                      />
                      <span>Essential Living Expense</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={expenseIsPaid}
                        onChange={(e) => setExpenseIsPaid(e.target.checked)}
                      />
                      <span>Already Paid / Cash Expense (Immediate deduction)</span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group-item">
                  <label className="form-label-title">Late Fee Penalty (₹)</label>
                  <input
                    type="number"
                    min="0"
                    className="form-input-control"
                    placeholder="e.g. 500"
                    value={expenseLateFee}
                    onChange={(e) => setExpenseLateFee(e.target.value)}
                  />
                </div>

                <div className="form-group-item">
                  <label className="form-label-title">Grace Period (Days)</label>
                  <input
                    type="number"
                    min="0"
                    className="form-input-control"
                    placeholder="e.g. 3"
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
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save Bill
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
