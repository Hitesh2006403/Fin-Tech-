import React, { useState, useMemo, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { formatINR } from '../../services/financialEngine.js';

export function formatINRCompact(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return '₹0';
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2).replace(/\.00$/, '')}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${sign}₹${Math.round(abs)}`;
}

function computeChartScale(values = [], {
  count = 2,
  chartWidth = 720,
  height = 280,
  paddingLeft = 74,
  paddingRight = 24,
  paddingY = 28,
  includeZero = false
} = {}) {
  const numeric = (values || []).map(Number).filter(Number.isFinite);
  let rawMin = numeric.length ? Math.min(...numeric) : 0;
  let rawMax = numeric.length ? Math.max(...numeric) : 50000;
  if (includeZero) {
    rawMin = Math.min(0, rawMin);
    rawMax = Math.max(0, rawMax);
  }
  if (rawMax === rawMin) {
    const pad = Math.max(5000, Math.abs(rawMax) * 0.1);
    rawMin -= pad;
    rawMax += pad;
  } else {
    const span = rawMax - rawMin;
    rawMin -= span * 0.08;
    rawMax += span * 0.1;
  }

  const range = rawMax - rawMin || 1;
  const chartHeight = Math.max(80, height - paddingY * 2);
  const usableWidth = Math.max(120, chartWidth - paddingLeft - paddingRight);
  const getX = (index) => paddingLeft + (index / Math.max(1, count - 1)) * usableWidth;
  const getY = (val) => paddingY + chartHeight - ((Number(val) - rawMin) / range) * chartHeight;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((frac) => {
    const val = rawMin + range * (1 - frac);
    return { val, y: paddingY + chartHeight * frac, label: formatINRCompact(val) };
  });

  return {
    minBal: rawMin,
    maxBal: rawMax,
    paddingLeft,
    paddingRight,
    paddingY,
    chartHeight,
    chartWidth,
    usableWidth,
    getX,
    getY,
    yZero: getY(0),
    ticks
  };
}

function ChartGridAndAxes({ scale, zeroLabel = '₹0' }) {
  const { minBal, maxBal, paddingLeft, paddingRight, chartWidth, ticks, yZero } = scale;
  return (
    <g>
      {ticks.map((tick, idx) => (
        <g key={idx}>
          <line
            x1={paddingLeft}
            y1={tick.y}
            x2={chartWidth - paddingRight}
            y2={tick.y}
            stroke={idx === ticks.length - 1 ? '#CBD5E1' : '#DCE4EB'}
            strokeWidth="1"
          />
          <text
            x={paddingLeft - 8}
            y={tick.y + 3.5}
            fill="#64748B"
            fontSize="10"
            fontWeight="600"
            textAnchor="end"
          >
            {tick.label}
          </text>
        </g>
      ))}
      {minBal < 0 && maxBal > 0 && (
        <g>
          <line
            x1={paddingLeft}
            y1={yZero}
            x2={chartWidth - paddingRight}
            y2={yZero}
            stroke="#EF4444"
            strokeWidth="1.4"
            strokeDasharray="4 4"
          />
          <text x={chartWidth - paddingRight - 4} y={yZero - 5} fill="#EF4444" fontSize="10" fontWeight="700" textAnchor="end">
            {zeroLabel}
          </text>
        </g>
      )}
    </g>
  );
}

export function CashFlowChart({
  forecastData = [],
  safetyBuffer = 0,
  startingBalance = 0,
  height = 290,
  showControls = true,
  timeRange = 30,
  onRangeChange = null,
  showComparisonLines = true,
  baselineForecastData = null
}) {
  const { t } = useTranslation();
  const uid = useId().replace(/:/g, '_');
  const [hoverIndex, setHoverIndex] = useState(null);

  const hasMultiBalanceSeries = Boolean(
    showComparisonLines &&
    !baselineForecastData &&
    forecastData.some(d => d.beforePaymentBalance !== undefined && d.currentBalance !== undefined)
  );
  const hasBaselineSeries = Boolean(
    Array.isArray(baselineForecastData) && baselineForecastData.length === forecastData.length && forecastData.length > 0
  );

  const metrics = useMemo(() => {
    if (!forecastData || forecastData.length === 0) return null;

    const allValues = [
      ...forecastData.map(d => d.afterPaymentBalance ?? d.closingBalance),
      Number(startingBalance || 0),
      Number(safetyBuffer || 0)
    ];
    if (hasMultiBalanceSeries) {
      forecastData.forEach(d => {
        allValues.push(d.beforePaymentBalance, d.currentBalance);
      });
    }
    if (hasBaselineSeries) {
      baselineForecastData.forEach(d => allValues.push(d.afterPaymentBalance ?? d.closingBalance));
    }

    const scale = computeChartScale(allValues, {
      count: forecastData.length,
      chartWidth: 740,
      height,
      paddingLeft: 74,
      paddingRight: 24,
      paddingY: 30,
      includeZero: Math.min(...allValues) < 0 || Number(safetyBuffer || 0) === 0
    });

    const { getX, getY, minBal } = scale;
    const afterVal = (d) => d.afterPaymentBalance ?? d.closingBalance;
    const afterPts = forecastData.map((d, i) => `${getX(i)},${getY(afterVal(d))}`);
    const linePath = afterPts.join(' L ');
    const areaPath = `${linePath} L ${getX(forecastData.length - 1)},${getY(minBal)} L ${getX(0)},${getY(minBal)} Z`;

    const beforeLinePath = hasMultiBalanceSeries
      ? forecastData.map((d, i) => `${getX(i)},${getY(d.beforePaymentBalance)}`).join(' L ')
      : null;

    const currentBalVal = forecastData[0]?.currentBalance ?? startingBalance;
    const yCurrentBal = getY(currentBalVal);

    const baselineLinePath = hasBaselineSeries
      ? baselineForecastData.map((d, i) => `${getX(i)},${getY(afterVal(d))}`).join(' L ')
      : null;

    const yBuffer = getY(safetyBuffer);

    return {
      ...scale,
      yBuffer,
      linePath,
      areaPath,
      beforeLinePath,
      yCurrentBal,
      currentBalVal,
      baselineLinePath
    };
  }, [forecastData, baselineForecastData, safetyBuffer, startingBalance, height, hasMultiBalanceSeries, hasBaselineSeries]);

  if (!forecastData || forecastData.length === 0 || !metrics) {
    return (
      <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748B', background: '#F1F5F9', borderRadius: 14, border: '1px solid #DCE4EB', boxShadow: 'inset 3px 3px 7px rgba(163, 177, 198, 0.25), inset -3px -3px 7px rgba(255, 255, 255, 0.85)' }}>
        {t('forecast.emptyTitle')}
      </div>
    );
  }

  const {
    paddingLeft,
    paddingRight,
    paddingY,
    chartHeight,
    chartWidth,
    usableWidth,
    getX,
    getY,
    yBuffer,
    linePath,
    areaPath,
    beforeLinePath,
    yCurrentBal,
    currentBalVal,
    baselineLinePath
  } = metrics;

  const activeIdx = hoverIndex !== null && forecastData[hoverIndex]
    ? hoverIndex
    : forecastData.length - 1;
  const activePoint = forecastData[activeIdx];
  const activeBaselinePoint = hasBaselineSeries ? baselineForecastData[activeIdx] : null;
  const activeX = getX(activeIdx);
  const activeY = getY(activePoint.afterPaymentBalance ?? activePoint.closingBalance);

  return (
    <div style={{ width: '100%', position: 'relative' }}>
      {/* Top Chart Legend / Controls */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#172033' }}>
            <span style={{ width: 12, height: 3, borderRadius: 2, background: '#059669' }} />
            <span>
              {hasBaselineSeries
                ? t('simulator.simulatedCurve')
                : hasMultiBalanceSeries
                  ? t('forecast.afterPaymentLabel')
                  : t('forecast.chartBalance')}
            </span>
          </div>

          {hasMultiBalanceSeries && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#0284C7' }}>
                <span style={{ width: 12, height: 0, borderTop: '2.5px dashed #0284C7' }} />
                <span>{t('forecast.beforePaymentLabel')}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#475569' }}>
                <span style={{ width: 12, height: 0, borderTop: '2px dotted #475569' }} />
                <span>{t('forecast.currentBalanceLabel')} ({formatINR(currentBalVal)})</span>
              </div>
            </>
          )}

          {hasBaselineSeries && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#0284C7' }}>
              <span style={{ width: 12, height: 0, borderTop: '2.5px dashed #0284C7' }} />
              <span>{t('simulator.baselineCurve')}</span>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#B45309' }}>
            <span style={{ width: 12, height: 2.5, background: '#F59E0B', borderRadius: 2 }} />
            <span>{t('forecast.chartBuffer')} ({formatINR(safetyBuffer)})</span>
          </div>
        </div>

        {showControls && onRangeChange && (
          <div className="status-segmented-bar">
            {[7, 14, 30, 60].map(r => (
              <button
                key={r}
                type="button"
                className={`status-segmented-btn ${timeRange === r ? 'active' : ''}`}
                style={{ fontSize: 11.5, padding: '5px 11px' }}
                onClick={() => onRangeChange(r)}
              >
                {r}{t('common.daysShort')}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SVG Chart Graphic */}
      <div style={{ width: '100%', position: 'relative', overflow: 'hidden', background: '#F1F5F9', borderRadius: 14, border: '1px solid #DCE4EB', padding: '8px 6px', boxShadow: 'inset 3px 3px 7px rgba(163, 177, 198, 0.22), inset -3px -3px 7px rgba(255, 255, 255, 0.8)' }}>
        <svg
          viewBox={`0 0 ${chartWidth} ${height}`}
          style={{ width: '100%', height: 'auto', display: 'block' }}
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id={`balanceAreaGrad_${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#059669" stopOpacity="0.22" />
              <stop offset="65%" stopColor="#10B981" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
            </linearGradient>
          </defs>

          <ChartGridAndAxes scale={metrics} />

          {/* Current Balance Baseline Line */}
          {hasMultiBalanceSeries && (
            <g>
              <line
                data-testid="cashflow-current-balance-line"
                x1={paddingLeft}
                y1={yCurrentBal}
                x2={chartWidth - paddingRight}
                y2={yCurrentBal}
                stroke="#475569"
                strokeWidth="1.6"
                strokeDasharray="2 4"
              />
              <text x={paddingLeft + 6} y={yCurrentBal - 6} fill="#334155" fontSize="9.5" fontWeight="700">
                {t('forecast.currentBalanceLabel')}: {formatINR(currentBalVal)}
              </text>
            </g>
          )}

          {/* Safety Buffer Reference Line */}
          <g>
            <line
              data-testid="cashflow-safety-buffer-line"
              x1={paddingLeft}
              y1={yBuffer}
              x2={chartWidth - paddingRight}
              y2={yBuffer}
              stroke="#F59E0B"
              strokeWidth="1.75"
              strokeDasharray="4 4"
            />
            <text x={chartWidth - paddingRight - 4} y={yBuffer - 6} fill="#B45309" fontSize="9.5" fontWeight="700" textAnchor="end">
              {t('forecast.chartBuffer')} ({formatINR(safetyBuffer)})
            </text>
          </g>

          {/* Shaded Area under After Payment / Simulated Curve */}
          <path d={`M ${areaPath}`} fill={`url(#balanceAreaGrad_${uid})`} />

          {/* Before Payment Curve (or Baseline Curve in Simulator) */}
          {beforeLinePath && (
            <path
              data-testid="cashflow-before-payment-line"
              d={`M ${beforeLinePath}`}
              fill="none"
              stroke="#0284C7"
              strokeWidth="2.2"
              strokeDasharray="6 3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {baselineLinePath && (
            <path
              data-testid="cashflow-baseline-line"
              d={`M ${baselineLinePath}`}
              fill="none"
              stroke="#0284C7"
              strokeWidth="2.2"
              strokeDasharray="6 3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Main After Payment / Projected Curve */}
          <path
            data-testid="cashflow-projected-line"
            d={`M ${linePath}`}
            fill="none"
            stroke="#059669"
            strokeWidth="2.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Event Markers on Curve */}
          {forecastData.map((d, i) => {
            const hasIncome = d.incomes && d.incomes.length > 0;
            const hasExpense = d.expenses && d.expenses.length > 0;
            const cx = getX(i);
            const cy = getY(d.afterPaymentBalance ?? d.closingBalance);

            if (!hasIncome && !hasExpense) return null;

            return (
              <g key={i}>
                {hasIncome && (
                  <circle cx={cx} cy={cy} r="4.5" fill="#10B981" stroke="#FFFFFF" strokeWidth="2" />
                )}
                {hasExpense && !hasIncome && (
                  <circle cx={cx} cy={cy} r="3.5" fill="#EF4444" stroke="#FFFFFF" strokeWidth="1.5" />
                )}
              </g>
            );
          })}

          {/* Active / Hovered Guideline */}
          <g>
            <line
              x1={activeX}
              y1={paddingY}
              x2={activeX}
              y2={paddingY + chartHeight}
              stroke="rgba(5, 150, 105, 0.45)"
              strokeWidth="1.25"
              strokeDasharray="3 3"
            />
            <circle cx={activeX} cy={activeY} r="5.5" fill={activePoint?.isNegative ? '#EF4444' : '#059669'} stroke="#FFFFFF" strokeWidth="2.2" />
          </g>

          {/* Interactive hover zones */}
          {forecastData.map((d, i) => {
            const stepWidth = usableWidth / (forecastData.length || 1);
            return (
              <rect
                key={i}
                x={getX(i) - stepWidth / 2}
                y={0}
                width={stepWidth}
                height={height}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoverIndex(i)}
              />
            );
          })}

          {/* Date Axis Labels */}
          <g fill="#64748B" fontSize="10.5" fontWeight="600">
            <text x={paddingLeft} y={height - 6} textAnchor="start">
              {forecastData[0]?.date?.slice(5)}
            </text>
            <text x={paddingLeft + usableWidth * 0.5} y={height - 6} textAnchor="middle">
              {forecastData[Math.floor(forecastData.length * 0.5)]?.date?.slice(5)}
            </text>
            <text x={chartWidth - paddingRight} y={height - 6} textAnchor="end">
              {forecastData[forecastData.length - 1]?.date?.slice(5)}
            </text>
          </g>
        </svg>
      </div>

      {/* Dynamic Clear Balance Breakdown Strip */}
      {activePoint && (
        <div
          style={{
            marginTop: 14,
            background: '#F1F5F9',
            border: '1px solid #DCE4EB',
            borderRadius: 12,
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '4px 4px 10px rgba(163, 177, 198, 0.25), -4px -4px 10px rgba(255, 255, 255, 0.85)',
            fontSize: 12.5,
            flexWrap: 'wrap',
            gap: 12
          }}
        >
          <div>
            <span style={{ color: '#64748B', fontWeight: 500 }}>{t('common.date')}: </span>
            <strong style={{ color: '#172033' }}>{activePoint.date}</strong>
            {activePoint.isNegative && (
              <span style={{ marginLeft: 8, color: '#B91C1C', fontWeight: 700 }}>• {t('safeToSpend.statusDeficit', { defaultValue: 'Deficit' })}</span>
            )}
            {activePoint.isBelowBuffer && !activePoint.isNegative && (
              <span style={{ marginLeft: 8, color: '#B45309', fontWeight: 600 }}>• {t('forecast.chartBuffer')}</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', fontVariantNumeric: 'tabular-nums' }}>
            {activePoint.incomes?.length > 0 && (
              <span style={{ color: '#047857', fontWeight: 700 }}>
                +{formatINR(activePoint.incomes.reduce((s, i) => s + (i.effectiveAmount || i.amount), 0))}
              </span>
            )}
            {activePoint.expenses?.length > 0 && (
              <span style={{ color: '#B91C1C', fontWeight: 700 }}>
                -{formatINR(activePoint.expenses.reduce((s, e) => s + Number(e.amount), 0))}
              </span>
            )}
            {hasMultiBalanceSeries && (
              <>
                <div>
                  <span style={{ color: '#64748B' }}>{t('forecast.currentBalanceLabel')}: </span>
                  <strong style={{ color: '#334155' }}>{formatINR(activePoint.currentBalance)}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748B' }}>{t('forecast.beforePaymentLabel')}: </span>
                  <strong style={{ color: '#0284C7' }}>{formatINR(activePoint.beforePaymentBalance)}</strong>
                </div>
              </>
            )}
            {hasBaselineSeries && activeBaselinePoint && (
              <div>
                <span style={{ color: '#64748B' }}>{t('simulator.baselineCurve')}: </span>
                <strong style={{ color: '#0284C7' }}>{formatINR(activeBaselinePoint.closingBalance)}</strong>
              </div>
            )}
            <div>
              <span style={{ color: '#64748B' }}>
                {hasBaselineSeries
                  ? t('simulator.simulatedCurve')
                  : hasMultiBalanceSeries
                    ? t('forecast.afterPaymentLabel')
                    : t('forecast.chartBalance')}:
              </span>{' '}
              <strong style={{ color: activePoint.isNegative ? '#B91C1C' : '#059669', fontSize: 14 }}>
                {formatINR(activePoint.afterPaymentBalance ?? activePoint.closingBalance)}
              </strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Reusable Single-Focus Balance Graph Card (Current / Before Payment / After Payment)
 */
export function SingleBalanceGraph({
  forecastData = [],
  valueKey = 'afterPaymentBalance',
  title,
  subtitle,
  accentColor = '#059669',
  safetyBuffer = 0,
  dataTestId,
  badgeText = ''
}) {
  const { t } = useTranslation();
  const uid = useId().replace(/:/g, '_');
  const [hoverIdx, setHoverIdx] = useState(null);
  const height = 200;

  const model = useMemo(() => {
    if (!forecastData || forecastData.length === 0) return null;
    const seriesVals = forecastData.map(d => Number(d[valueKey] ?? d.closingBalance ?? 0));
    const minSeries = Math.min(...seriesVals);
    const maxSeries = Math.max(...seriesVals);

    // Include safetyBuffer only when it is near the curve so changes stay visually clear
    const span = Math.max(1, maxSeries - minSeries);
    const includeBuf = Number(safetyBuffer || 0) >= minSeries - span * 1.2 && Number(safetyBuffer || 0) <= maxSeries + span * 1.2;
    const scaleVals = includeBuf ? [...seriesVals, Number(safetyBuffer || 0)] : seriesVals;

    const scale = computeChartScale(scaleVals, {
      count: forecastData.length,
      chartWidth: 460,
      height,
      paddingLeft: 66,
      paddingRight: 18,
      paddingY: 22,
      includeZero: minSeries < 0
    });

    const pts = seriesVals.map((v, i) => `${scale.getX(i)},${scale.getY(v)}`);
    const linePath = pts.join(' L ');
    const areaPath = `${linePath} L ${scale.getX(seriesVals.length - 1)},${scale.getY(scale.minBal)} L ${scale.getX(0)},${scale.getY(scale.minBal)} Z`;

    return {
      ...scale,
      seriesVals,
      startVal: seriesVals[0],
      endVal: seriesVals[seriesVals.length - 1],
      minVal: minSeries,
      maxVal: maxSeries,
      linePath,
      areaPath,
      yBuffer: scale.getY(safetyBuffer),
      showBufferLine: includeBuf
    };
  }, [forecastData, valueKey, safetyBuffer]);

  if (!model) return null;

  const activeIdx = hoverIdx !== null && forecastData[hoverIdx] ? hoverIdx : forecastData.length - 1;
  const activePoint = forecastData[activeIdx];
  const activeVal = model.seriesVals[activeIdx];
  const activeX = model.getX(activeIdx);
  const activeY = model.getY(activeVal);
  const delta = model.endVal - model.startVal;

  return (
    <div className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }} data-testid={dataTestId}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 180px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: accentColor, flexShrink: 0 }} />
            <h4 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>{title}</h4>
          </div>
          {subtitle && (
            <p style={{ margin: '4px 0 0', fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{subtitle}</p>
          )}
        </div>

        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: activeVal < 0 ? '#B91C1C' : accentColor, fontVariantNumeric: 'tabular-nums' }}>
            {formatINR(model.endVal)}
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, color: delta >= 0 ? '#047857' : '#B91C1C', fontVariantNumeric: 'tabular-nums' }}>
            {badgeText || `${delta >= 0 ? '+' : ''}${formatINR(delta)}`}
          </div>
        </div>
      </div>

      <div style={{ background: '#F1F5F9', borderRadius: 12, border: '1px solid #DCE4EB', padding: '6px 4px', boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.2), inset -2px -2px 5px rgba(255, 255, 255, 0.78)' }}>
        <svg viewBox={`0 0 ${model.chartWidth} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }} onMouseLeave={() => setHoverIdx(null)}>
          <defs>
            <linearGradient id={`singleArea_${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.24" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          <ChartGridAndAxes scale={model} />

          {model.showBufferLine && (
            <g>
              <line
                x1={model.paddingLeft}
                y1={model.yBuffer}
                x2={model.chartWidth - model.paddingRight}
                y2={model.yBuffer}
                stroke="#F59E0B"
                strokeWidth="1.4"
                strokeDasharray="4 3"
              />
              <text x={model.chartWidth - model.paddingRight - 2} y={model.yBuffer - 5} fill="#B45309" fontSize="9.5" fontWeight="700" textAnchor="end">
                {formatINRCompact(safetyBuffer)}
              </text>
            </g>
          )}

          <path d={`M ${model.areaPath}`} fill={`url(#singleArea_${uid})`} />
          <path
            d={`M ${model.linePath}`}
            fill="none"
            stroke={accentColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={valueKey === 'currentBalance' ? '5 4' : undefined}
          />

          <line
            x1={activeX}
            y1={model.paddingY}
            x2={activeX}
            y2={model.paddingY + model.chartHeight}
            stroke={accentColor}
            strokeOpacity="0.35"
            strokeWidth="1.2"
            strokeDasharray="2 3"
          />
          <circle cx={activeX} cy={activeY} r="4.5" fill={activeVal < 0 ? '#EF4444' : accentColor} stroke="#FFFFFF" strokeWidth="2" />

          {forecastData.map((_, i) => {
            const w = model.usableWidth / (forecastData.length || 1);
            return (
              <rect
                key={i}
                x={model.getX(i) - w / 2}
                y={0}
                width={w}
                height={height}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}

          <g fill="#64748B" fontSize="9.5" fontWeight="600">
            <text x={model.paddingLeft} y={height - 5} textAnchor="start">{forecastData[0]?.date?.slice(5)}</text>
            <text x={model.chartWidth - model.paddingRight} y={height - 5} textAnchor="end">{forecastData[forecastData.length - 1]?.date?.slice(5)}</text>
          </g>
        </svg>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums', flexWrap: 'wrap', gap: 6 }}>
        <span>{activePoint?.date}</span>
        <span>
          {t('simulator.minBalanceLabel')}: <strong style={{ color: 'var(--text-primary)' }}>{formatINR(model.minVal)}</strong>
          {' · '}
          <strong style={{ color: activeVal < 0 ? '#B91C1C' : accentColor }}>{formatINR(activeVal)}</strong>
        </span>
      </div>
    </div>
  );
}

/**
 * Buffer-Driven Unexpected Payment & Delay Sensitivity Graph
 */
export function BufferImpactChart({ simResult, unexpectedExpense = 0 }) {
  const { t } = useTranslation();
  const uid = useId().replace(/:/g, '_');
  const [chartMode, setChartMode] = useState('shock'); // 'shock' | 'cushion'
  const [hoverIdx, setHoverIdx] = useState(null);

  const safetyBuffer = Number(simResult?.safetyBuffer || 0);
  const stressCurve = simResult?.bufferStressCurve || [];
  const impactSeries = simResult?.bufferImpactSeries || [];
  const summary = simResult?.bufferCoverageSummary || {};
  const height = 260;

  const shockScale = useMemo(() => {
    if (!stressCurve.length) return null;
    const vals = [...stressCurve.map(p => p.minBalance), safetyBuffer, 0];
    const scale = computeChartScale(vals, {
      count: stressCurve.length,
      chartWidth: 720,
      height,
      paddingLeft: 74,
      paddingRight: 28,
      paddingY: 30,
      includeZero: true
    });
    const pts = stressCurve.map((p, i) => `${scale.getX(i)},${scale.getY(p.minBalance)}`);
    const linePath = pts.join(' L ');
    const areaPath = `${linePath} L ${scale.getX(stressCurve.length - 1)},${scale.getY(scale.minBal)} L ${scale.getX(0)},${scale.getY(scale.minBal)} Z`;
    const activePointIdx = stressCurve.findIndex(p => p.isActivePoint);
    return {
      ...scale,
      linePath,
      areaPath,
      yBuffer: scale.getY(safetyBuffer),
      activePointIdx: activePointIdx >= 0 ? activePointIdx : 0
    };
  }, [stressCurve, safetyBuffer]);

  const cushionScale = useMemo(() => {
    if (!impactSeries.length) return null;
    const vals = [
      ...impactSeries.map(d => d.baselineBufferMargin),
      ...impactSeries.map(d => d.simulatedBufferMargin),
      0
    ];
    const scale = computeChartScale(vals, {
      count: impactSeries.length,
      chartWidth: 720,
      height,
      paddingLeft: 74,
      paddingRight: 28,
      paddingY: 30,
      includeZero: true
    });
    const simPath = impactSeries.map((d, i) => `${scale.getX(i)},${scale.getY(d.simulatedBufferMargin)}`).join(' L ');
    const basePath = impactSeries.map((d, i) => `${scale.getX(i)},${scale.getY(d.baselineBufferMargin)}`).join(' L ');
    const areaPath = `${simPath} L ${scale.getX(impactSeries.length - 1)},${scale.getY(0)} L ${scale.getX(0)},${scale.getY(0)} Z`;
    return { ...scale, simPath, basePath, areaPath };
  }, [impactSeries]);

  if (!simResult || !shockScale || !cushionScale) return null;

  const activeShockIdx = hoverIdx !== null && chartMode === 'shock' && stressCurve[hoverIdx]
    ? hoverIdx
    : shockScale.activePointIdx;
  const activeShock = stressCurve[activeShockIdx];

  const activeCushionIdx = hoverIdx !== null && chartMode === 'cushion' && impactSeries[hoverIdx]
    ? hoverIdx
    : impactSeries.length - 1;
  const activeCushion = impactSeries[activeCushionIdx];

  return (
    <div className="card" data-testid="delay-buffer-impact-chart">
      <div className="card-header-flex" style={{ marginBottom: 14 }}>
        <div>
          <h3 className="card-title-h3">{t('simulator.bufferChartTitle')}</h3>
          <p className="card-subtitle-p">
            {t('simulator.bufferChartSubtitle', { buffer: formatINR(safetyBuffer) })}
          </p>
        </div>

        <div className="status-segmented-bar">
          <button
            type="button"
            className={`status-segmented-btn ${chartMode === 'shock' ? 'active' : ''}`}
            onClick={() => { setChartMode('shock'); setHoverIdx(null); }}
          >
            {t('simulator.tabShockCurve')}
          </button>
          <button
            type="button"
            className={`status-segmented-btn ${chartMode === 'cushion' ? 'active' : ''}`}
            onClick={() => { setChartMode('cushion'); setHoverIdx(null); }}
          >
            {t('simulator.tabDailyCushion')}
          </button>
        </div>
      </div>

      {/* Buffer Capacity Metrics Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10, marginBottom: 16 }}>
        <div className="card-inset" style={{ padding: '10px 14px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)' }}>{t('simulator.maxBeforeBuffer')}</div>
          <div style={{ fontSize: 17, fontWeight: 800, color: '#047857', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
            {formatINR(summary.maxShockBeforeBufferBreach || 0)}
          </div>
        </div>
        <div className="card-inset" style={{ padding: '10px 14px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)' }}>{t('simulator.maxBeforeZero')}</div>
          <div style={{ fontSize: 17, fontWeight: 800, color: '#0284C7', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
            {formatINR(summary.maxShockBeforeDeficit || 0)}
          </div>
        </div>
        <div className="card-inset" style={{ padding: '10px 14px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)' }}>{t('simulator.bufferHeadroom')}</div>
          <div style={{ fontSize: 17, fontWeight: 800, color: (summary.simulatedBufferHeadroom || 0) < 0 ? '#B91C1C' : '#059669', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
            {(summary.simulatedBufferHeadroom || 0) >= 0 ? '+' : ''}{formatINR(summary.simulatedBufferHeadroom || 0)}
          </div>
        </div>
      </div>

      <div style={{ width: '100%', overflow: 'hidden', background: '#F1F5F9', borderRadius: 14, border: '1px solid #DCE4EB', padding: '8px 6px', boxShadow: 'inset 3px 3px 7px rgba(163, 177, 198, 0.22), inset -3px -3px 7px rgba(255, 255, 255, 0.8)' }}>
        {chartMode === 'shock' ? (
          <svg viewBox={`0 0 ${shockScale.chartWidth} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }} onMouseLeave={() => setHoverIdx(null)}>
            <defs>
              <linearGradient id={`shockArea_${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0284C7" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#EF4444" stopOpacity="0.06" />
              </linearGradient>
            </defs>

            <ChartGridAndAxes scale={shockScale} />

            {/* Safety Buffer Line */}
            <line
              x1={shockScale.paddingLeft}
              y1={shockScale.yBuffer}
              x2={shockScale.chartWidth - shockScale.paddingRight}
              y2={shockScale.yBuffer}
              stroke="#F59E0B"
              strokeWidth="1.8"
              strokeDasharray="5 4"
            />
            <text x={shockScale.chartWidth - shockScale.paddingRight - 4} y={shockScale.yBuffer - 6} fill="#B45309" fontSize="10" fontWeight="700" textAnchor="end">
              {t('forecast.chartBuffer')}: {formatINR(safetyBuffer)}
            </text>

            <path d={`M ${shockScale.areaPath}`} fill={`url(#shockArea_${uid})`} />
            <path d={`M ${shockScale.linePath}`} fill="none" stroke="#0284C7" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />

            {/* Active selected shock guide */}
            <line
              x1={shockScale.getX(activeShockIdx)}
              y1={shockScale.paddingY}
              x2={shockScale.getX(activeShockIdx)}
              y2={shockScale.paddingY + shockScale.chartHeight}
              stroke="#6366F1"
              strokeWidth="1.4"
              strokeDasharray="3 3"
            />

            {/* Stress points */}
            {stressCurve.map((pt, i) => {
              const cx = shockScale.getX(i);
              const cy = shockScale.getY(pt.minBalance);
              const fill = pt.status === 'deficit' ? '#EF4444' : pt.status === 'low_buffer' ? '#F59E0B' : '#059669';
              const isSelected = i === activeShockIdx;
              return (
                <g key={i}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 6.5 : 4.5}
                    fill={fill}
                    stroke={pt.isActivePoint ? '#1E293B' : '#FFFFFF'}
                    strokeWidth={pt.isActivePoint ? 2.5 : 2}
                  />
                  <rect
                    x={cx - shockScale.usableWidth / Math.max(2, stressCurve.length * 2)}
                    y={0}
                    width={shockScale.usableWidth / Math.max(1, stressCurve.length)}
                    height={height}
                    fill="transparent"
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoverIdx(i)}
                  />
                </g>
              );
            })}

            <g fill="#64748B" fontSize="10" fontWeight="600">
              {stressCurve.map((pt, i) => (
                <text key={i} x={shockScale.getX(i)} y={height - 6} textAnchor="middle">
                  {formatINRCompact(pt.unexpectedExpense)}
                </text>
              ))}
            </g>
          </svg>
        ) : (
          <svg viewBox={`0 0 ${cushionScale.chartWidth} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }} onMouseLeave={() => setHoverIdx(null)}>
            <defs>
              <linearGradient id={`cushionArea_${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#059669" stopOpacity="0.2" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.1" />
              </linearGradient>
            </defs>

            <ChartGridAndAxes scale={cushionScale} zeroLabel={t('simulator.bufferLineZero')} />

            <path d={`M ${cushionScale.areaPath}`} fill={`url(#cushionArea_${uid})`} />
            <path d={`M ${cushionScale.basePath}`} fill="none" stroke="#0284C7" strokeWidth="2" strokeDasharray="5 4" />
            <path d={`M ${cushionScale.simPath}`} fill="none" stroke="#059669" strokeWidth="2.6" />

            <line
              x1={cushionScale.getX(activeCushionIdx)}
              y1={cushionScale.paddingY}
              x2={cushionScale.getX(activeCushionIdx)}
              y2={cushionScale.paddingY + cushionScale.chartHeight}
              stroke="#059669"
              strokeOpacity="0.45"
              strokeWidth="1.25"
              strokeDasharray="3 3"
            />
            <circle
              cx={cushionScale.getX(activeCushionIdx)}
              cy={cushionScale.getY(activeCushion?.simulatedBufferMargin ?? 0)}
              r="5.5"
              fill={(activeCushion?.simulatedBufferMargin ?? 0) < 0 ? '#EF4444' : '#059669'}
              stroke="#FFFFFF"
              strokeWidth="2"
            />

            {impactSeries.map((_, i) => {
              const w = cushionScale.usableWidth / (impactSeries.length || 1);
              return (
                <rect
                  key={i}
                  x={cushionScale.getX(i) - w / 2}
                  y={0}
                  width={w}
                  height={height}
                  fill="transparent"
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoverIdx(i)}
                />
              );
            })}

            <g fill="#64748B" fontSize="10" fontWeight="600">
              <text x={cushionScale.paddingLeft} y={height - 6} textAnchor="start">{impactSeries[0]?.date?.slice(5)}</text>
              <text x={cushionScale.paddingLeft + cushionScale.usableWidth * 0.5} y={height - 6} textAnchor="middle">
                {impactSeries[Math.floor(impactSeries.length * 0.5)]?.date?.slice(5)}
              </text>
              <text x={cushionScale.chartWidth - cushionScale.paddingRight} y={height - 6} textAnchor="end">
                {impactSeries[impactSeries.length - 1]?.date?.slice(5)}
              </text>
            </g>
          </svg>
        )}
      </div>

      {/* Clear Popover Strip */}
      <div style={{ marginTop: 12, background: '#F1F5F9', border: '1px solid #DCE4EB', borderRadius: 12, padding: '11px 15px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
        {chartMode === 'shock' && activeShock ? (
          <>
            <div>
              <span style={{ color: '#64748B' }}>{t('simulator.activeShockLabel')}: </span>
              <strong style={{ color: '#172033' }}>{formatINR(activeShock.unexpectedExpense)}</strong>
              {Number(activeShock.unexpectedExpense) === Number(unexpectedExpense || 0) && (
                <span className="badge badge-info" style={{ marginLeft: 8, fontSize: 10.5 }}>{t('common.active')}</span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <span>
                <span style={{ color: '#64748B' }}>{t('simulator.minBalanceLabel')}: </span>
                <strong style={{ color: activeShock.minBalance < 0 ? '#B91C1C' : '#059669' }}>{formatINR(activeShock.minBalance)}</strong>
              </span>
              <span>
                <span style={{ color: '#64748B' }}>{t('simulator.bufferHeadroom')}: </span>
                <strong style={{ color: activeShock.bufferHeadroom < 0 ? '#B91C1C' : '#047857' }}>
                  {activeShock.bufferHeadroom >= 0 ? '+' : ''}{formatINR(activeShock.bufferHeadroom)}
                </strong>
              </span>
            </div>
          </>
        ) : activeCushion ? (
          <>
            <div>
              <span style={{ color: '#64748B' }}>{t('common.date')}: </span>
              <strong style={{ color: '#172033' }}>{activeCushion.date}</strong>
            </div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <span>
                <span style={{ color: '#64748B' }}>{t('simulator.baselineCurve')}: </span>
                <strong style={{ color: '#0284C7' }}>{activeCushion.baselineBufferMargin >= 0 ? '+' : ''}{formatINR(activeCushion.baselineBufferMargin)}</strong>
              </span>
              <span>
                <span style={{ color: '#64748B' }}>{t('simulator.simulatedCurve')}: </span>
                <strong style={{ color: activeCushion.simulatedBufferMargin < 0 ? '#B91C1C' : '#059669' }}>
                  {activeCushion.simulatedBufferMargin >= 0 ? '+' : ''}{formatINR(activeCushion.simulatedBufferMargin)}
                </strong>
              </span>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
