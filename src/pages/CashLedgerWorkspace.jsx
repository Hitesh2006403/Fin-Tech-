import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { incomes, expenses, billRanking } = useApp();

  const rawTab = (searchParams.get('tab') || 'income').toLowerCase();
  const activeTab = TAB_ALIASES[rawTab] || 'income';

  const safeIncomes = Array.isArray(incomes) ? incomes : [];
  const safeExpenses = Array.isArray(expenses) ? expenses : [];
  const unpaidCount = safeExpenses.filter(e => e && e.status !== 'paid').length;
  const rankedCount = Array.isArray(billRanking?.rankedBills) ? billRanking.rankedBills.length : unpaidCount;

  const tabs = [
    { id: 'income', label: t('nav.income'), icon: TrendingUp, count: safeIncomes.length },
    { id: 'bills', label: t('nav.bills'), icon: Receipt, count: unpaidCount },
    { id: 'prioritization', label: t('nav.prioritization'), icon: ArrowDownUp, count: rankedCount }
  ];

  const handleTabChange = (nextTab) => {
    setSearchParams({ tab: nextTab });
  };

  return (
    <div className="page-container">
      <div className="workspace-header-compact">
        <div>
          <h1 className="page-title">{t('nav.ledger')}</h1>
          <p className="page-subtitle">
            {t('income.subtitle')}
          </p>
        </div>
      </div>

      <WorkspaceTabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={handleTabChange}
        ariaLabel={t('nav.ledger')}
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
