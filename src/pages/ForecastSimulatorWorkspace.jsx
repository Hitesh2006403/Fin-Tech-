import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { WorkspaceTabs } from '../components/common/WorkspaceTabs.jsx';
import { CashFlowForecast } from './CashFlowForecast.jsx';
import { PaymentDelaySimulator } from './PaymentDelaySimulator.jsx';
import { SafeToSpendCalculator } from './SafeToSpendCalculator.jsx';
import { LeanWeekSavings } from './LeanWeekSavings.jsx';
import { LineChart, Sliders, ShieldCheck, PiggyBank } from 'lucide-react';

const TAB_ALIASES = {
  forecast: 'forecast',
  'cash-flow-forecast': 'forecast',
  'delay-simulator': 'delay-simulator',
  simulator: 'delay-simulator',
  'safe-to-spend': 'safe-to-spend',
  'lean-week-savings': 'lean-week-savings',
  savings: 'lean-week-savings'
};

export function ForecastSimulatorWorkspace() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = (searchParams.get('tab') || 'forecast').toLowerCase();
  const activeTab = TAB_ALIASES[rawTab] || 'forecast';

  const tabs = [
    { id: 'forecast', label: t('forecast.title'), icon: LineChart },
    { id: 'delay-simulator', label: t('nav.delaySimulator'), icon: Sliders },
    { id: 'safe-to-spend', label: t('nav.safeToSpend'), icon: ShieldCheck },
    { id: 'lean-week-savings', label: t('nav.savings'), icon: PiggyBank }
  ];

  const handleTabChange = (nextTab) => {
    setSearchParams({ tab: nextTab });
  };

  return (
    <div className="page-container">
      <div className="workspace-header-compact">
        <div>
          <h1 className="page-title">{t('forecast.workspaceTitle')}</h1>
          <p className="page-subtitle">
            {t('forecast.workspaceSubtitle')}
          </p>
        </div>
      </div>

      <WorkspaceTabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={handleTabChange}
        ariaLabel={t('nav.forecast')}
      />

      <div
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
      >
        {activeTab === 'forecast' && <CashFlowForecast embedded />}
        {activeTab === 'delay-simulator' && <PaymentDelaySimulator embedded />}
        {activeTab === 'safe-to-spend' && <SafeToSpendCalculator embedded />}
        {activeTab === 'lean-week-savings' && <LeanWeekSavings embedded />}
      </div>
    </div>
  );
}
