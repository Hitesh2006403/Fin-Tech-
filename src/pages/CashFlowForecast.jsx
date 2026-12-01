import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext.jsx';
import { formatINR, generateCashFlowForecast } from '../services/financialEngine.js';
import { CashFlowChart, SingleBalanceGraph } from '../components/charts/CashFlowChart.jsx';
import { exportForecastCSV } from '../services/exportService.js';
import {
  Download,
  AlertTriangle,
  CheckCircle2
} from 'lucide-react';

export function CashFlowForecast({ embedded = false }) {
  const { t } = useTranslation();
  const { balanceDetails, incomes, expenses, preferences, currentDateStr } = useApp();

  const [timeRange, setTimeRange] = useState(preferences?.defaultHorizonDays ?? 30); // 7, 14, 30, 60, 90
  const [scenario, setScenario] = useState(preferences?.defaultScenario ?? 'expected'); // 'conservative' | 'expected' | 'optimistic'

  useEffect(() => {
    if (preferences?.defaultHorizonDays !== undefined) {
      setTimeRange(Number(preferences.defaultHorizonDays));
    }
    if (preferences?.defaultScenario) {
      setScenario(preferences.defaultScenario);
    }
  }, [preferences?.defaultHorizonDays, preferences?.defaultScenario]);

  const forecastResult = generateCashFlowForecast({
    availableCash: balanceDetails.availableCash,
    incomes,
    expenses,
    safetyBuffer: preferences.safetyBuffer,
    days: timeRange,
    startDateStr: currentDateStr,
    scenario
  });

  const handleExportCSV = () => {
    exportForecastCSV(forecastResult.forecast);
  };

  return (
    <div className={embedded ? 'workspace-tab-content' : 'page-container'}>
      
      {/* Header */}
      {embedded ? (
        <div className="workspace-subbar">
          <p className="workspace-subbar-desc">
            {t('forecast.subtitle', { days: timeRange })}
          </p>
          <div className="page-actions-group">
            <button
              type="button"
              className="btn-secondary"
              onClick={handleExportCSV}
            >
              <Download size={15} />
              <span>{t('common.download')} CSV</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="page-header-row">
          <div>
            <h1 className="page-title">{t('forecast.title')}</h1>
            <p className="page-subtitle">
              {t('forecast.subtitle', { days: timeRange })}
            </p>
          </div>

          <div className="page-actions-group">
            <button
              type="button"
              className="btn-secondary"
              onClick={handleExportCSV}
            >
              <Download size={15} />
              <span>{t('common.download')} CSV</span>
            </button>
          </div>
        </div>
      )}

      {/* Scenario & Horizon Controls Strip */}
      <div className="card" style={{ padding: '16px 20px', marginBottom: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
        {/* Scenario Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, maxWidth: '100%' }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', flexShrink: 0 }}>{t('forecast.scenarioLabel')}:</span>
          <div className="filter-chips-row" style={{ display: 'flex', background: '#E9EEF3', padding: 4, borderRadius: 11, border: '1px solid #DCE4EB', gap: 4, maxWidth: '100%', boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.28), inset -2px -2px 5px rgba(255, 255, 255, 0.85)' }}>
            {[
              { id: 'conservative', label: t('forecast.pessimisticScenario') },
              { id: 'expected', label: t('forecast.expectedScenario') },
              { id: 'optimistic', label: t('forecast.optimisticScenario') }
            ].map(sc => (
              <button
                key={sc.id}
                type="button"
                style={{
                  border: 'none',
                  background: scenario === sc.id ? '#059669' : 'transparent',
                  color: scenario === sc.id ? '#FFFFFF' : '#64748B',
                  fontWeight: scenario === sc.id ? 700 : 600,
                  fontSize: 12.5,
                  padding: '7px 14px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                  boxShadow: scenario === sc.id ? '3px 3px 8px rgba(5, 150, 105, 0.25)' : 'none'
                }}
                onClick={() => setScenario(sc.id)}
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>

        {/* Time Horizon Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, maxWidth: '100%' }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', flexShrink: 0 }}>{t('forecast.horizonDays')}:</span>
          <div className="filter-chips-row" style={{ display: 'flex', background: '#E9EEF3', padding: 4, borderRadius: 11, border: '1px solid #DCE4EB', gap: 4, maxWidth: '100%', boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.28), inset -2px -2px 5px rgba(255, 255, 255, 0.85)' }}>
            {[7, 14, 30, 60, 90].map(d => (
              <button
                key={d}
                type="button"
                style={{
                  border: 'none',
                  background: timeRange === d ? '#059669' : 'transparent',
                  color: timeRange === d ? '#FFFFFF' : '#64748B',
                  fontWeight: timeRange === d ? 700 : 600,
                  fontSize: 12.5,
                  padding: '7px 12px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                  boxShadow: timeRange === d ? '3px 3px 8px rgba(5, 150, 105, 0.25)' : 'none'
                }}
                onClick={() => setTimeRange(d)}
              >
                {d}{t('common.daysShort')}
              </button>
            ))}
          </div>
        </div>
      </div>

        {/* Main Interactive Chart */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header-flex">
          <div>
            <h3 className="card-title-h3">{t('forecast.title')} ({timeRange}{t('common.daysShort')})</h3>
            <p className="card-subtitle-p">
              {t('forecast.baselineBalance')}: {formatINR(balanceDetails.availableCash)}
            </p>
          </div>
          
          {forecastResult.firstNegativeDate ? (
            <span className="badge badge-danger">
              <AlertTriangle size={12} />
              <span>{t('forecast.shortfallWarning', { amount: forecastResult.firstNegativeDate })}</span>
            </span>
          ) : forecastResult.firstLowBufferDate ? (
            <span className="badge badge-warning">
              <span>{t('forecast.chartBuffer')}: {forecastResult.firstLowBufferDate}</span>
            </span>
          ) : (
            <span className="badge badge-success">
              <CheckCircle2 size={12} />
              <span>{t('forecast.healthyRunway', { days: timeRange })}</span>
            </span>
          )}
        </div>

        {/* Clear Balance Comparison Summary Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12, marginBottom: 18 }}>
          <div className="card-inset" style={{ padding: '12px 14px' }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569' }}>{t('forecast.currentBalanceLabel')}</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#172033', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
              {formatINR(forecastResult.currentBalance)}
            </div>
          </div>
          <div className="card-inset" style={{ padding: '12px 14px' }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#0284C7' }}>{t('forecast.beforePaymentLabel')} ({timeRange}{t('common.daysShort')})</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#0284C7', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
              {formatINR(forecastResult.endingBeforePaymentBalance)}
            </div>
          </div>
          <div className="card-inset" style={{ padding: '12px 14px' }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#059669' }}>{t('forecast.afterPaymentLabel')} ({timeRange}{t('common.daysShort')})</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: forecastResult.endingAfterPaymentBalance < 0 ? '#B91C1C' : '#059669', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
              {formatINR(forecastResult.endingAfterPaymentBalance)}
            </div>
          </div>
          <div className="card-inset" style={{ padding: '12px 14px' }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#B91C1C' }}>{t('forecast.scheduledBillsLabel')}</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#B91C1C', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
              -{formatINR(forecastResult.totalScheduledBills)}
            </div>
          </div>
        </div>

        <CashFlowChart
          forecastData={forecastResult.forecast}
          safetyBuffer={preferences.safetyBuffer}
          startingBalance={balanceDetails.availableCash}
          height={320}
          showControls={false}
          showComparisonLines
        />
      </div>

      {/* 3 Dedicated Graphs: Current Balance vs Before Payment vs After Payment */}
      <div style={{ marginBottom: 24 }} data-testid="forecast-split-graphs">
        <div style={{ marginBottom: 14 }}>
          <h3 className="card-title-h3">{t('forecast.splitGraphsTitle')}</h3>
          <p className="card-subtitle-p">{t('forecast.splitGraphsSubtitle')}</p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 18 }}>
          <SingleBalanceGraph
            forecastData={forecastResult.forecast}
            valueKey="currentBalance"
            title={t('forecast.currentBalanceLabel')}
            subtitle={t('forecast.currentGraphDesc')}
            accentColor="#475569"
            safetyBuffer={preferences.safetyBuffer}
            dataTestId="graph-current-balance"
            badgeText={`${t('forecast.chartBuffer')}: ${formatINR(preferences.safetyBuffer)}`}
          />
          <SingleBalanceGraph
            forecastData={forecastResult.forecast}
            valueKey="beforePaymentBalance"
            title={t('forecast.beforePaymentLabel')}
            subtitle={t('forecast.beforePaymentGraphDesc')}
            accentColor="#0284C7"
            safetyBuffer={preferences.safetyBuffer}
            dataTestId="graph-before-payment"
          />
          <SingleBalanceGraph
            forecastData={forecastResult.forecast}
            valueKey="afterPaymentBalance"
            title={t('forecast.afterPaymentLabel')}
            subtitle={t('forecast.afterPaymentGraphDesc')}
            accentColor="#059669"
            safetyBuffer={preferences.safetyBuffer}
            dataTestId="graph-after-payment"
          />
        </div>
      </div>

      {/* Detailed Day-by-Day Forecast Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '18px 24px', borderBottom: '1px solid #DCE4EB', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h3 className="card-title-h3">{t('forecast.dailyProjection')}</h3>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{forecastResult.forecast.length} {t('common.daysShort')}</span>
        </div>

        <div className="table-responsive" style={{ maxHeight: 420 }}>
          <table className="custom-table">
            <thead>
              <tr>
                <th>{t('common.date')}</th>
                <th>{t('nav.income')}</th>
                <th>{t('nav.bills')}</th>
                <th style={{ textAlign: 'right' }}>{t('forecast.beforePaymentLabel')}</th>
                <th style={{ textAlign: 'right' }}>{t('forecast.afterPaymentLabel')}</th>
                <th>{t('common.status')}</th>
              </tr>
            </thead>
            <tbody>
              {forecastResult.forecast.map((day, idx) => {
                const totalIn = day.incomes?.reduce((s, i) => s + (i.effectiveAmount || i.amount), 0) || 0;
                const totalOut = day.expenses?.reduce((s, e) => s + Number(e.amount), 0) || 0;

                return (
                  <tr
                    key={day.date}
                    style={{
                      background: day.isNegative ? 'rgba(239, 68, 68, 0.08)' : day.isBelowBuffer ? 'rgba(245, 158, 11, 0.08)' : idx % 2 === 0 ? '#E9EEF3' : '#F1F5F9'
                    }}
                  >
                    <td style={{ fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                      {day.date} {idx === 0 && <span style={{ color: 'var(--accent-primary)', fontSize: 11, fontWeight: 700 }}>({t('common.today')})</span>}
                    </td>

                    <td>
                      {totalIn > 0 ? (
                        <div>
                          <strong style={{ color: '#047857', fontSize: 13 }}>+{formatINR(totalIn)}</strong>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {day.incomes.map(i => i.title).join(', ')}
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>

                    <td>
                      {totalOut > 0 ? (
                        <div>
                          <strong style={{ color: '#B91C1C', fontSize: 13 }}>-{formatINR(totalOut)}</strong>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {day.expenses.map(e => e.title).join(', ')}
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>

                    <td className="num-val" style={{ color: '#0284C7', fontSize: 13.5, fontWeight: 700 }}>
                      {formatINR(day.beforePaymentBalance)}
                    </td>

                    <td className="num-val" style={{ color: day.isNegative ? '#B91C1C' : 'var(--text-primary)', fontSize: 14, fontWeight: 700 }}>
                      {formatINR(day.afterPaymentBalance ?? day.closingBalance)}
                    </td>

                    <td>
                      {day.isNegative ? (
                        <span className="badge badge-danger">{t('safeToSpend.statusDeficit', { defaultValue: 'Deficit' })}</span>
                      ) : day.isBelowBuffer ? (
                        <span className="badge badge-warning">{t('forecast.chartBuffer')}</span>
                      ) : (
                        <span className="badge badge-success">{t('common.verified')}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
