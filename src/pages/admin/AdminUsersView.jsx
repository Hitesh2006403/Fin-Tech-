import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdmin } from '../../context/AdminContext.jsx';
import { localizeStatus } from '../../i18n/helpers.js';
import {
  Users,
  Search,
  Ban,
  Eye,
  Trash2
} from 'lucide-react';

export function AdminUsersView() {
  const { t } = useTranslation();
  const { usersList, toggleUserStatus, deleteUser } = useAdmin();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'blocked'
  const [selectedUser, setSelectedUser] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  // Safe users list
  const safeUsersList = Array.isArray(usersList) ? usersList : [];

  // Filtered users
  const filteredUsers = safeUsersList.filter(user => {
    const matchesSearch =
      user?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user?.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user?.id?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && user?.status?.toLowerCase() === 'active') ||
      (statusFilter === 'blocked' && user?.status?.toLowerCase() === 'blocked');

    return matchesSearch && matchesStatus;
  });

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
            {t('admin.userMgmtTitle')}
          </h2>
          <p style={{ fontSize: 13, color: '#94A3B8', margin: 0 }}>
            {t('admin.userMgmtDesc')}
          </p>
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          background: 'rgba(99, 102, 241, 0.12)',
          border: '1px solid rgba(129, 140, 248, 0.3)',
          padding: '6px 14px',
          borderRadius: 10,
          color: '#818CF8',
          fontSize: 12.5,
          fontWeight: 700
        }}>
          <Users size={16} />
          <span>{t('admin.totalRegisteredBadge', { count: safeUsersList.length })}</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 14,
        flexWrap: 'wrap',
        background: 'rgba(14, 21, 34, 0.78)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.07)',
        borderRadius: 14,
        padding: '14px 18px'
      }}>
        <div style={{ position: 'relative', flex: '1 1 280px' }}>
          <Search size={16} color="#64748B" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={t('admin.searchUsers')}
            style={{
              width: '100%',
              padding: '9px 14px 9px 40px',
              background: 'rgba(10, 15, 25, 0.85)',
              border: '1px solid rgba(255, 255, 255, 0.09)',
              borderRadius: 8,
              color: '#F8FAFC',
              fontSize: 13,
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {[
            { id: 'all', label: t('common.all') },
            { id: 'active', label: t('admin.filterActive') },
            { id: 'blocked', label: t('admin.filterBlocked') }
          ].map(st => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              style={{
                padding: '7px 14px',
                borderRadius: 8,
                border: 'none',
                background: statusFilter === st.id ? 'rgba(99, 102, 241, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                color: statusFilter === st.id ? '#818CF8' : '#94A3B8',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div style={{
        background: 'rgba(14, 21, 34, 0.78)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.07)',
        borderRadius: 16,
        padding: '20px',
        boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.4)'
      }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
                <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>{t('admin.colName')}</th>
                <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>{t('admin.colUserId')}</th>
                <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>{t('admin.colStatus')}</th>
                <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>{t('admin.colLinkedBank')}</th>
                <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>{t('settings.professionalRole')}</th>
                <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>{t('admin.colJoinedOn')}</th>
                <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#94A3B8', textAlign: 'right' }}>{t('admin.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ padding: '36px', textAlign: 'center', color: '#64748B', fontSize: 14 }}>
                    {t('admin.noUsersMatch', { term: searchTerm })}
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isBlocked = u.status === 'Blocked' || u.status === 'blocked';
                  return (
                    <tr
                      key={u.id}
                      style={{
                        borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                        transition: 'background 0.15s ease'
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(99, 102, 241, 0.04)'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                    >
                      <td style={{ padding: '14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div style={{
                            width: 36,
                            height: 36,
                            borderRadius: '50%',
                            background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.3) 0%, rgba(129, 140, 248, 0.15) 100%)',
                            border: '1px solid rgba(129, 140, 248, 0.25)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#F8FAFC',
                            fontWeight: 700,
                            fontSize: 13
                          }}>
                            {u.avatarInitials || (u.name ? u.name.slice(0, 2).toUpperCase() : 'U')}
                          </div>
                          <div>
                            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#F8FAFC' }}>{u.name}</div>
                            <div style={{ fontSize: 12, color: '#94A3B8' }}>{u.email}</div>
                          </div>
                        </div>
                      </td>

                      <td style={{ padding: '14px', fontSize: 13, color: '#94A3B8', fontWeight: 600 }}>
                        {u.id}
                      </td>

                      <td style={{ padding: '14px' }}>
                        <span style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: 6,
                          background: isBlocked ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                          color: isBlocked ? '#F87171' : '#34D399',
                          border: `1px solid ${isBlocked ? 'rgba(239, 68, 68, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`
                        }}>
                          {isBlocked ? t('admin.filterBlocked') : t('admin.filterActive')}
                        </span>
                      </td>

                      <td style={{ padding: '14px', fontSize: 12.5 }}>
                        {u.bankConnectionSummary?.status === 'connected' ? (
                          <span style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            background: 'rgba(56, 189, 248, 0.14)',
                            color: '#7DD3FC',
                            border: '1px solid rgba(56, 189, 248, 0.3)',
                            fontWeight: 700,
                            fontSize: 11
                          }}>
                            {u.bankConnectionSummary.accountNumberMasked} (₹{Number(u.bankConnectionSummary.reportedBalance || 0).toLocaleString('en-IN')})
                          </span>
                        ) : (
                          <span style={{ color: '#64748B', fontSize: 12 }}>{t('admin.notLinked')}</span>
                        )}
                      </td>

                      <td style={{ padding: '14px', fontSize: 13, color: '#F8FAFC' }}>
                        {u.role || t('nav.treasuryPlanner')}
                      </td>

                      <td style={{ padding: '14px', fontSize: 12.5, color: '#94A3B8' }}>
                        {u.joinedOn || '—'}
                      </td>

                      <td style={{ padding: '14px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
                          <button
                            type="button"
                            title={t('admin.userAccountProfile')}
                            onClick={() => setSelectedUser(u)}
                            style={{
                              background: 'rgba(255, 255, 255, 0.05)',
                              border: '1px solid rgba(255, 255, 255, 0.08)',
                              color: '#94A3B8',
                              borderRadius: 6,
                              padding: 6,
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = '#F8FAFC'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = '#94A3B8'; }}
                          >
                            <Eye size={14} />
                          </button>

                          <button
                            type="button"
                            title={isBlocked ? t('admin.activate') : t('admin.suspend')}
                            onClick={() => toggleUserStatus(u, isBlocked ? 'Unblocked by admin' : 'Administrative block')}
                            style={{
                              background: isBlocked ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                              border: `1px solid ${isBlocked ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)'}`,
                              color: isBlocked ? '#34D399' : '#F87171',
                              borderRadius: 6,
                              padding: 6,
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <Ban size={14} />
                          </button>

                          <button
                            type="button"
                            title={t('common.delete')}
                            onClick={() => setConfirmDelete(u)}
                            style={{
                              background: 'rgba(239, 68, 68, 0.08)',
                              border: '1px solid rgba(239, 68, 68, 0.2)',
                              color: '#F87171',
                              borderRadius: 6,
                              padding: 6,
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Details Modal */}
      {selectedUser && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16
        }}>
          <div style={{
            background: 'rgba(14, 21, 34, 0.98)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: 18,
            padding: 24,
            maxWidth: 440,
            width: '100%',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.75)'
          }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#F8FAFC', margin: '0 0 16px 0' }}>
              {t('admin.userAccountProfile')}
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
              <div><span style={{ color: '#94A3B8' }}>{t('admin.colUserId')}:</span> <strong style={{ color: '#F8FAFC' }}>{selectedUser.id}</strong></div>
              <div><span style={{ color: '#94A3B8' }}>{t('admin.colName')}:</span> <strong style={{ color: '#F8FAFC' }}>{selectedUser.name}</strong></div>
              <div><span style={{ color: '#94A3B8' }}>{t('admin.colEmail')}:</span> <strong style={{ color: '#818CF8' }}>{selectedUser.email}</strong></div>
              <div><span style={{ color: '#94A3B8' }}>{t('settings.professionalRole')}:</span> <strong style={{ color: '#F8FAFC' }}>{selectedUser.role}</strong></div>
              <div><span style={{ color: '#94A3B8' }}>{t('admin.colStatus')}:</span> <strong style={{ color: selectedUser.status === 'Blocked' ? '#F87171' : '#34D399' }}>{localizeStatus(t, selectedUser.status)}</strong></div>
              <div><span style={{ color: '#94A3B8' }}>{t('admin.colLinkedBank')}:</span> <strong style={{ color: '#7DD3FC' }}>{selectedUser.bankConnectionSummary?.status === 'connected' ? `${selectedUser.bankConnectionSummary.bankName} (${selectedUser.bankConnectionSummary.accountNumberMasked})` : t('admin.notLinked')}</strong></div>
              <div><span style={{ color: '#94A3B8' }}>{t('admin.colJoinedOn')}:</span> <strong style={{ color: '#F8FAFC' }}>{selectedUser.joinedOn}</strong></div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 24 }}>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                style={{
                  padding: '8px 16px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: 'none',
                  borderRadius: 8,
                  color: '#F8FAFC',
                  fontSize: 13,
                  cursor: 'pointer'
                }}
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16
        }}>
          <div style={{
            background: 'rgba(14, 21, 34, 0.98)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            borderRadius: 18,
            padding: 24,
            maxWidth: 400,
            width: '100%',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.75)'
          }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#F87171', margin: '0 0 12px 0' }}>
              {t('admin.confirmPurgeTitle')}
            </h3>
            <p style={{ fontSize: 13.5, color: '#94A3B8', lineHeight: 1.5, marginBottom: 20 }}>
              {t('admin.confirmPurgeDesc', { name: confirmDelete.name, email: confirmDelete.email })}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                style={{
                  padding: '8px 14px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: 'none',
                  borderRadius: 8,
                  color: '#F8FAFC',
                  fontSize: 13,
                  cursor: 'pointer'
                }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteUser(confirmDelete.rawId || confirmDelete.id);
                  setConfirmDelete(null);
                }}
                style={{
                  padding: '8px 16px',
                  background: '#EF4444',
                  border: 'none',
                  borderRadius: 8,
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {t('admin.deleteAccountBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
