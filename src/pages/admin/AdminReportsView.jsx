import React from 'react';
import { useTranslation } from 'react-i18next';
import { useAdmin } from '../../context/AdminContext.jsx';
import { formatINR } from '../../services/financialEngine.js';
import { localizeCategory } from '../../i18n/helpers.js';
import {
  Download
} from 'lucide-react';

export function AdminReportsView() {
  const { t } = useTranslation();
  const { stats, transactions, usersList, refreshAdminData, isRefreshing } = useAdmin();

  React.useEffect(() => {
    refreshAdminData?.();
  }, [refreshAdminData]);

  const safeTransactions = Array.isArray(transactions) ? transactions : [];
  const safeUsersList = Array.isArray(usersList) ? usersList : [];

  const totalVolume = safeTransactions.reduce((acc, t) => acc + Number(t?.amount || 0), 0);
  const avgTx = safeTransactions.length > 0 ? Math.round(totalVolume / safeTransactions.length) : 0;
  const incomeTxCount = safeTransactions.filter(t => t?.type === 'income').length;
  const expenseTxCount = safeTransactions.filter(t => t?.type === 'expense').length;
  const activeCount = stats?.activeUsers ?? safeUsersList.filter(u => u?.status !== 'Blocked').length;
  const blockedCount = stats?.blockedUsers ?? safeUsersList.filter(u => u?.status === 'Blocked').length;
  const activePct = safeUsersList.length > 0 ? Math.round((activeCount / safeUsersList.length) * 100) : 0;
  const openIssues = stats?.openIssues ?? 0;
  const dbStatus = stats?.systemStatus?.database || 'Online';

  // Category breakdown
  const categoryMap = {};
  safeTransactions.forEach(t => {
    const cat = t?.category || 'Other';
    categoryMap[cat] = (categoryMap[cat] || 0) + Number(t?.amount || 0);
  });

  const categories = Object.entries(categoryMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const downloadFullReport = () => {
    const reportData = {
      generatedAt: new Date().toISOString(),
      platform: 'FinSight Treasury Platform',
      summary: {
        totalUsers: stats?.totalUsers ?? safeUsersList.length,
        activeUsers: stats?.activeUsers ?? safeUsersList.filter(u => u?.status !== 'Blocked').length,
        totalTransactions: safeTransactions.length,
        totalVolumeINR: totalVolume,
        averageTransactionINR: avgTx
      },
      categoryBreakdown: categoryMap,
      users: safeUsersList.map(u => ({ id: u?.id, name: u?.name, email: u?.email, status: u?.status, joinedOn: u?.joinedOn })),
      transactions: safeTransactions
    };

    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(reportData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `finsight_audit_report_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Title & Controls Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 16
      }}>
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 800, color: '#F8FAFC', margin: '0 0 4px 0' }}>
            {t('admin.reportsTitle')}
          </h2>
          <p style={{ fontSize: 13, color: '#94A3B8', margin: 0 }}>
            {t('admin.reportsDesc')}
          </p>
        </div>

        <button
          type="button"
          onClick={downloadFullReport}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '9px 16px',
            background: 'linear-gradient(135deg, #4F46E5 0%, #6366F1 100%)',
            border: '1px solid rgba(129, 140, 248, 0.3)',
            borderRadius: 10,
            color: '#FFFFFF',
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 4px 16px rgba(99, 102, 241, 0.25)',
            transition: 'all 0.15s ease'
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'linear-gradient(135deg, #4338CA 0%, #4F46E5 100%)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'linear-gradient(135deg, #4F46E5 0%, #6366F1 100%)'; }}
        >
          <Download size={15} />
          <span>{t('admin.exportAuditJson')}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="admin-stat-cards-grid">
        <div style={{
          background: 'rgba(14, 21, 34, 0.78)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255, 255, 255, 0.07)',
          borderRadius: 16,
          padding: '18px 20px',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.4)'
        }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 600 }}>{t('admin.totalHandledVolume')}</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#F8FAFC', marginTop: 4 }}>
            {formatINR(totalVolume)}
          </div>
          <div style={{ fontSize: 11.5, color: '#34D399', marginTop: 4, fontWeight: 700 }}>
            {incomeTxCount} {t('analyzer.metricIncome').toLowerCase()} · {expenseTxCount} {t('analyzer.metricExpenses').toLowerCase()}
          </div>
        </div>

        <div style={{
          background: 'rgba(14, 21, 34, 0.78)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255, 255, 255, 0.07)',
          borderRadius: 16,
          padding: '18px 20px',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.4)'
        }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 600 }}>{t('admin.avgTxSize')}</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#818CF8', marginTop: 4 }}>
            {formatINR(avgTx)}
          </div>
          <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 4 }}>
            {safeTransactions.length} {t('admin.navTransactions').toLowerCase()}
          </div>
        </div>

        <div style={{
          background: 'rgba(14, 21, 34, 0.78)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255, 255, 255, 0.07)',
          borderRadius: 16,
          padding: '18px 20px',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.4)'
        }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 600 }}>{t('admin.activeTreasuryAccounts')}</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#A5B4FC', marginTop: 4 }}>
            {safeUsersList.length}
          </div>
          <div style={{ fontSize: 11.5, color: '#34D399', marginTop: 4, fontWeight: 700 }}>
            {safeUsersList.length > 0 ? `${activePct}% ${t('admin.filterActive')} (${blockedCount} ${t('admin.filterBlocked')})` : t('admin.noRegisteredUsers')}
          </div>
        </div>

        <div style={{
          background: 'rgba(14, 21, 34, 0.78)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255, 255, 255, 0.07)',
          borderRadius: 16,
          padding: '18px 20px',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.4)'
        }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 600 }}>{t('admin.systemSyncStatus')}</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#10B981', marginTop: 6 }}>
            {isRefreshing ? t('settings.syncingDots') : dbStatus}
          </div>
          <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 4 }}>
            {t('admin.openCount', { count: openIssues })}
          </div>
        </div>
      </div>

      {/* Top Categories Distribution */}
      <div style={{
        background: 'rgba(14, 21, 34, 0.78)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.07)',
        borderRadius: 16,
        padding: '22px',
        boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.4)'
      }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: '#F8FAFC', margin: '0 0 16px 0' }}>
          {t('admin.topCategoriesVolume')}
        </h3>

        {categories.length === 0 ? (
          <div style={{ padding: '24px 12px', textAlign: 'center', color: '#64748B', fontSize: 13 }}>
            {t('admin.noRealTxYet')}
          </div>
        ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {categories.map(([category, amount]) => {
            const pct = Math.min(100, Math.round((amount / (totalVolume || 1)) * 100));
            return (
              <div key={category}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                  <span style={{ color: '#F8FAFC', fontWeight: 600 }}>{localizeCategory(t, category)}</span>
                  <span style={{ color: '#818CF8', fontWeight: 700 }}>{formatINR(amount)} ({pct}%)</span>
                </div>
                <div style={{ width: '100%', height: 8, background: 'rgba(255, 255, 255, 0.06)', borderRadius: 99 }}>
                  <div style={{
                    width: `${pct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #4F46E5 0%, #818CF8 100%)',
                    borderRadius: 99,
                    boxShadow: '0 0 10px rgba(99, 102, 241, 0.25)'
                  }} />
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>
    </div>
  );
}
