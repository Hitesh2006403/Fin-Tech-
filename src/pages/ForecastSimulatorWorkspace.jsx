import React from 'react';
import { useSearchParams } from 'react-router-dom';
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
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = (searchParams.get('tab') || 'forecast').toLowerCase();
  const activeTab = TAB_ALIASES[rawTab] || 'forecast';

  const tabs = [
    { id: 'forecast', label: 'Cash-Flow Forecast', icon: LineChart },
    { id: 'delay-simulator', label: 'Delay Simulator', icon: Sliders, badge: 'Key Feature' },
    { id: 'safe-to-spend', label: 'Safe-to-Spend', icon: ShieldCheck },
    { id: 'lean-week-savings', label: 'Lean-Week Savings', icon: PiggyBank }
  ];

  const handleTabChange = (nextTab) => {
    setSearchParams({ tab: nextTab });
  };

  return (
    <div className="page-container">
      <div className="workspace-header-compact">
        <div>
          <h1 className="page-title">Forecast &amp; Simulator</h1>
          <p className="page-subtitle">
            Project multi-week runway, stress-test late client payouts, calibrate daily spending limits, and build lean-week reserves.
          </p>
        </div>
      </div>

      <WorkspaceTabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={handleTabChange}
        ariaLabel="Forecast and Simulator tools"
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
