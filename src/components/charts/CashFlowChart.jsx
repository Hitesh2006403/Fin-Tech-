import React, { useState, useMemo } from 'react';
import { formatINR } from '../../services/financialEngine.js';

export function CashFlowChart({
  forecastData = [],
  safetyBuffer = 25000,
  startingBalance = 0,
  height = 280,
  showControls = true,
  timeRange = 30,
  onRangeChange = null
}) {
  const [hoverIndex, setHoverIndex] = useState(null);

  // Memoize scales, coordinates and SVG paths to avoid recalculating on every hover tick
  const metrics = useMemo(() => {
    if (!forecastData || forecastData.length === 0) return null;

    const balances = forecastData.map(d => d.closingBalance);
    const minBal = Math.min(0, ...balances, safetyBuffer * 0.85);
    const maxBal = Math.max(startingBalance * 1.15, ...balances, safetyBuffer * 1.25, 50000);

    const range = maxBal - minBal || 1;
    const paddingY = 30;
    const chartHeight = height - paddingY * 2;
    const chartWidth = 720;
    const paddingX = 40;
    const usableWidth = chartWidth - paddingX * 2;

    const getX = (index) => paddingX + (index / (forecastData.length - 1 || 1)) * usableWidth;
    const getY = (val) => paddingY + chartHeight - ((val - minBal) / range) * chartHeight;

    const yZero = getY(0);
    const yBuffer = getY(safetyBuffer);

    const points = forecastData.map((d, i) => `${getX(i)},${getY(d.closingBalance)}`);
    const linePath = points.join(' L ');
    const areaPath = `${linePath} L ${getX(forecastData.length - 1)},${getY(minBal)} L ${getX(0)},${getY(minBal)} Z`;

    return {
      minBal,
      maxBal,
      paddingY,
      chartHeight,
      chartWidth,
      paddingX,
      usableWidth,
      getX,
      getY,
      yZero,
      yBuffer,
      linePath,
      areaPath
    };
  }, [forecastData, safetyBuffer, startingBalance, height]);

  if (!forecastData || forecastData.length === 0 || !metrics) {
    return (
      <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748B', background: '#F1F5F9', borderRadius: 14, border: '1px solid #DCE4EB', boxShadow: 'inset 3px 3px 7px rgba(163, 177, 198, 0.25), inset -3px -3px 7px rgba(255, 255, 255, 0.85)' }}>
        No forecast points available
      </div>
    );
  }

  const {
    minBal,
    maxBal,
    paddingY,
    chartHeight,
    chartWidth,
    paddingX,
    usableWidth,
    getX,
    getY,
    yZero,
    yBuffer,
    linePath,
    areaPath
  } = metrics;

  // Hover point details
  const activePoint = hoverIndex !== null && forecastData[hoverIndex] ? forecastData[hoverIndex] : forecastData[Math.floor(forecastData.length / 2)];
  const activeX = hoverIndex !== null ? getX(hoverIndex) : getX(Math.floor(forecastData.length / 2));
  const activeY = hoverIndex !== null ? getY(activePoint.closingBalance) : getY(activePoint.closingBalance);

  return (
    <div style={{ width: '100%', position: 'relative' }}>
      
      {/* Top Chart Header / Controls */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#172033' }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#059669' }}></span>
            <span>Projected Balance</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#B45309' }}>
            <span style={{ width: 12, height: 2.5, background: '#F59E0B', borderRadius: 2 }}></span>
            <span>Safety Buffer ({formatINR(safetyBuffer)})</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#047857' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981' }}></span>
            <span>Income Event</span>
          </div>
        </div>

        {showControls && onRangeChange && (
          <div style={{ display: 'flex', background: '#E9EEF3', border: '1px solid #DCE4EB', padding: 4, borderRadius: 10, gap: 4, boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.28), inset -2px -2px 5px rgba(255, 255, 255, 0.85)' }}>
            {[7, 14, 30, 60].map(r => (
              <button
                key={r}
                type="button"
                style={{
                  border: 'none',
                  background: timeRange === r ? '#059669' : 'transparent',
                  color: timeRange === r ? '#FFFFFF' : '#64748B',
                  fontWeight: timeRange === r ? 700 : 600,
                  fontSize: 11.5,
                  padding: '5px 11px',
                  borderRadius: 7,
                  cursor: 'pointer',
                  boxShadow: timeRange === r ? '2px 2px 6px rgba(5, 150, 105, 0.28)' : 'none',
                  transition: 'all 0.15s ease'
                }}
                onClick={() => onRangeChange(r)}
              >
                {r}D
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SVG Chart Graphic - Fluid Responsive Scaling */}
      <div style={{ width: '100%', position: 'relative', overflow: 'hidden', background: '#F1F5F9', borderRadius: 14, border: '1px solid #DCE4EB', padding: '8px 4px', boxShadow: 'inset 3px 3px 7px rgba(163, 177, 198, 0.22), inset -3px -3px 7px rgba(255, 255, 255, 0.8)' }}>
        <svg
          viewBox={`0 0 ${chartWidth} ${height}`}
          style={{ width: '100%', height: 'auto', display: 'block' }}
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id="balanceAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#059669" stopOpacity="0.22" />
              <stop offset="65%" stopColor="#10B981" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
            </linearGradient>

            <linearGradient id="deficitAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#EF4444" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#EF4444" stopOpacity="0.04" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid lines */}
          <line x1={paddingX} y1={paddingY} x2={chartWidth - paddingX} y2={paddingY} stroke="#DCE4EB" strokeWidth="1" />
          <line x1={paddingX} y1={paddingY + chartHeight * 0.5} x2={chartWidth - paddingX} y2={paddingY + chartHeight * 0.5} stroke="#DCE4EB" strokeWidth="1" />
          <line x1={paddingX} y1={paddingY + chartHeight} x2={chartWidth - paddingX} y2={paddingY + chartHeight} stroke="#CBD5E1" strokeWidth="1" />

          {/* Zero Balance Line (if within range) */}
          {minBal < 0 && (
            <g>
              <line
                x1={paddingX}
                y1={yZero}
                x2={chartWidth - paddingX}
                y2={yZero}
                stroke="#EF4444"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <text x={chartWidth - paddingX - 4} y={yZero + 4} fill="#EF4444" fontSize="10" fontWeight="600" textAnchor="end">
                ₹0
              </text>
            </g>
          )}

          {/* Safety Buffer Reference Line */}
          <g>
            <line
              data-testid="cashflow-safety-buffer-line"
              x1={paddingX}
              y1={yBuffer}
              x2={chartWidth - paddingX}
              y2={yBuffer}
              stroke="#F59E0B"
              strokeWidth="1.75"
              strokeDasharray="4 4"
            />
            <text x={chartWidth - paddingX - 4} y={yBuffer - 6} fill="#B45309" fontSize="10" fontWeight="700" textAnchor="end">
              Safety Buffer ({formatINR(safetyBuffer)})
            </text>
          </g>

          {/* Shaded Area */}
          <path d={`M ${areaPath}`} fill="url(#balanceAreaGrad)" />

          {/* Main Curve */}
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
            const cy = getY(d.closingBalance);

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

          {/* Hover / Active Guideline */}
          {hoverIndex !== null && (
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
              <circle cx={activeX} cy={activeY} r="6" fill="#059669" stroke="#FFFFFF" strokeWidth="2.5" />
            </g>
          )}

          {/* Transparent interactive hover trigger zones */}
          {forecastData.map((d, i) => {
            const stepWidth = (usableWidth || (chartWidth - paddingX * 2)) / (forecastData.length || 1);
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
            <text x={paddingX} y={height - 6} textAnchor="start">
              {forecastData[0]?.date?.slice(5)} (Start)
            </text>
            <text x={chartWidth * 0.5} y={height - 6} textAnchor="middle">
              {forecastData[Math.floor(forecastData.length * 0.5)]?.date?.slice(5)}
            </text>
            <text x={chartWidth - paddingX} y={height - 6} textAnchor="end">
              {forecastData[forecastData.length - 1]?.date?.slice(5)}
            </text>
          </g>
        </svg>
      </div>

      {/* Dynamic Popover Card */}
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
            gap: 10
          }}
        >
          <div>
            <span style={{ color: '#64748B', fontWeight: 500 }}>Selected Date: </span>
            <strong style={{ color: '#172033' }}>{activePoint.date}</strong>
            {activePoint.isNegative && (
              <span style={{ marginLeft: 8, color: '#B91C1C', fontWeight: 700 }}>• Cash Deficit</span>
            )}
            {activePoint.isBelowBuffer && !activePoint.isNegative && (
              <span style={{ marginLeft: 8, color: '#B45309', fontWeight: 600 }}>• Below Safety Buffer</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontVariantNumeric: 'tabular-nums' }}>
            {activePoint.incomes?.length > 0 && (
              <span style={{ color: '#047857', fontWeight: 700 }}>
                Inflow: +{formatINR(activePoint.incomes.reduce((s, i) => s + (i.effectiveAmount || i.amount), 0))}
              </span>
            )}
            {activePoint.expenses?.length > 0 && (
              <span style={{ color: '#B91C1C', fontWeight: 700 }}>
                Outflow: -{formatINR(activePoint.expenses.reduce((s, e) => s + Number(e.amount), 0))}
              </span>
            )}
            <div>
              <span style={{ color: '#64748B' }}>Projected Balance: </span>
              <strong style={{ color: activePoint.isNegative ? '#B91C1C' : '#059669', fontSize: 14.5 }}>
                {formatINR(activePoint.closingBalance)}
              </strong>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
