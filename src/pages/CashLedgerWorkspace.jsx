import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { WorkspaceTabs } from '../components/common/WorkspaceTabs.jsx';
import { IncomeManagement } from './IncomeManagement.jsx';
import { ExpensesBills } from './ExpensesBills.jsx';
import { SmartBillPrioritization } from './SmartBillPrioritization.jsx';
import { TrendingUp, Receipt, ArrowDownUp } from 'lucide-react';

const TAB_ALIASES = {
  income: 'income',
  bills: 'bills',
  expenses: 'bills',
  transactions: 'bills',
  prioritization: 'prioritization',
  'bill-prioritization': 'prioritization'
};

export function CashLedgerWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { incomes, expenses, billRanking } = useApp();

  const rawTab = (searchParams.get('tab') || 'income').toLowerCase();
  const activeTab = TAB_ALIASES[rawTab] || 'income';

  const safeIncomes = Array.isArray(incomes) ? incomes : [];
  const safeExpenses = Array.isArray(expenses) ? expenses : [];
  const unpaidCount = safeExpenses.filter(e => e && e.status !== 'paid').length;
  const rankedCount = Array.isArray(billRanking?.rankedBills) ? billRanking.rankedBills.length : unpaidCount;

  const tabs = [
    { id: 'income', label: 'Income', icon: TrendingUp, count: safeIncomes.length },
    { id: 'bills', label: 'Expenses & Bills', icon: Receipt, count: unpaidCount },
    { id: 'prioritization', label: 'Bill Prioritization', icon: ArrowDownUp, count: rankedCount }
  ];

  const handleTabChange = (nextTab) => {
    setSearchParams({ tab: nextTab });
  };

  return (
    <div className="page-container">
      <div className="workspace-header-compact">
        <div>
          <h1 className="page-title">Cash &amp; Ledger</h1>
          <p className="page-subtitle">
            Manage irregular income streams, recurring bills, and priority obligations in one unified workspace.
          </p>
        </div>
      </div>

      <WorkspaceTabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={handleTabChange}
        ariaLabel="Cash and Ledger sections"
      />

      <div
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
      >
        {activeTab === 'income' && <IncomeManagement embedded />}
        {activeTab === 'bills' && <ExpensesBills embedded />}
        {activeTab === 'prioritization' && <SmartBillPrioritization embedded />}
      </div>
    </div>
  );
}
