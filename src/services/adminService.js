/**
 * FINSIGHT ADMIN SERVICE
 * Handles communication with admin authentication & management endpoints
 */

import { decodeGoogleJwt, clearAllAuthStorage } from './authService.js';

function resolveAdminApiBase() {
  let root = (import.meta.env?.VITE_API_URL || '').trim().replace(/\/+$/, '');
  root = root.replace(/\/:path\*?/g, '').replace(/:path\*?/g, '').replace(/\/\*+$/, '').trim().replace(/\/+$/, '');
  if (root.endsWith('/api/admin')) {
    root = root.slice(0, -('/api/admin'.length));
  } else if (root.endsWith('/api')) {
    root = root.slice(0, -4);
  } else if (root.endsWith('/admin')) {
    root = root.slice(0, -('/admin'.length));
  }
  return root ? `${root}/api/admin` : `/api/admin`;
}

const ADMIN_API_BASE = resolveAdminApiBase();

function getAdminAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  try {
    const token = localStorage.getItem('uip_auth_token') || localStorage.getItem('finsight_admin_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  } catch (e) {
    // LocalStorage unavailable
  }
  return headers;
}

async function safeJsonParse(res) {
  let text = '';
  try {
    text = await res.text();
  } catch (err) {
    const error = new Error('Network error reading response body');
    error.status = res.status;
    throw error;
  }

  if (!text || !text.trim()) {
    if (!res.ok) {
      const isGatewayError = res.status === 502 || res.status === 503 || res.status === 504;
      const isNotFound = res.status === 404;
      const error = new Error(
        isGatewayError
          ? 'Backend admin server is starting or unreachable (502). Please verify server is running.'
          : isNotFound
          ? 'Admin API endpoint not found (HTTP 404). Backend routing is normalizing.'
          : `Server returned HTTP ${res.status}`
      );
      error.status = res.status;
      error.isServerDown = isGatewayError;
      error.isNotFound = isNotFound;
      throw error;
    }
    return {};
  }

  try {
    return JSON.parse(text);
  } catch (e) {
    if (!res.ok) {
      const isGatewayError = res.status >= 502 && res.status <= 504;
      const isNotFound = res.status === 404;
      const error = new Error(
        isNotFound
          ? 'Admin API endpoint not found (HTTP 404). Backend routing is normalizing.'
          : isGatewayError
          ? 'Admin server is starting or temporarily unavailable (502/504). Please retry.'
          : `Server returned error (${res.status})`
      );
      error.status = res.status;
      error.isServerDown = isGatewayError;
      error.isNotFound = isNotFound;
      throw error;
    }
    throw new Error('Received unexpected non-JSON response from server.');
  }
}

function buildEmptyAdminStats(reason = 'Real-time backend fetch failed') {
  return {
    totalUsers: 0,
    activeUsers: 0,
    blockedUsers: 0,
    reportedIssues: 0,
    openIssues: 0,
    totalTransactions: 0,
    totalVolumeINR: 0,
    totalBankAccounts: 0,
    connectedBankLinks: 0,
    totalBankSyncedTransactions: 0,
    totalBankReportedBalance: 0,
    bankAccounts: [],
    bankSchema: { ready: false, missingTables: [] },
    userGrowthTrends: { percentageChange: 0, isPositive: true },
    activeUserTrends: { percentageChange: 0, isPositive: true },
    reportedIssuesTrends: { percentageChange: 0, isPositive: true },
    transactionsTrends: { percentageChange: 0, isPositive: true },
    userGrowth: {
      '7days': [],
      '30days': [],
      '1year': []
    },
    incomeVsExpense: {
      thisMonth: [],
      lastMonth: []
    },
    recentActivity: [],
    systemStatus: {
      frontend: 'Online',
      backendApi: 'Unavailable',
      database: 'Unavailable',
      authentication: 'Degraded'
    },
    isFallbackDemo: true,
    isFetchError: true,
    fallbackReason: reason
  };
}

export const adminService = {
  /**
   * Authenticate admin using Google Identity Services credential
   * Enforces authorized admin email whitelist check
   */
  async loginWithGoogle(credential) {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/google`, {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ credential })
      });

      const data = await safeJsonParse(res);
      if (!res.ok) {
        const error = new Error(data.error || data.message || 'Google Administrator login failed');
        error.status = res.status;
        throw error;
      }

      if (data.token) {
        try {
          localStorage.setItem('finsight_admin_token', data.token);
          localStorage.setItem('finsight_admin_user', JSON.stringify(data.user));
        } catch {}
      }

      return data;
    } catch (err) {
      throw err;
    }
  },

  /**
   * Authenticate admin with credentials (email & password)
   */
  async loginWithCredentials(email, password) {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/login`, {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ email, password })
      });

      const data = await safeJsonParse(res);
      if (!res.ok) {
        const error = new Error(data.error || 'Invalid administrator credentials');
        error.status = res.status;
        throw error;
      }

      if (data.token) {
        try {
          localStorage.setItem('finsight_admin_token', data.token);
          localStorage.setItem('finsight_admin_user', JSON.stringify(data.user));
        } catch {}
      }

      return data;
    } catch (err) {
      throw err;
    }
  },

  /**
   * Authenticate authorized admin directly via email
   */
  async loginWithAdminEmail(email) {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/email-auth`, {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ email })
      });

      const data = await safeJsonParse(res);
      if (!res.ok) {
        const error = new Error(data.error || 'Access Denied: Email not in authorized administrator whitelist.');
        error.status = res.status;
        throw error;
      }

      if (data.token) {
        try {
          localStorage.setItem('finsight_admin_token', data.token);
          localStorage.setItem('finsight_admin_user', JSON.stringify(data.user));
        } catch {}
      }

      return data;
    } catch (err) {
      throw err;
    }
  },

  /**
   * Check current active admin session
   */
  async getCurrentAdmin() {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/me`, {
        method: 'GET',
        headers: getAdminAuthHeaders(),
        credentials: 'include'
      });

      if (!res.ok) {
        return null;
      }

      const data = await safeJsonParse(res);
      return data.authenticated ? data.user : null;
    } catch {
      return null;
    }
  },

  /**
   * Sign out admin
   */
  async logout(capturedHeaders = null) {
    const headers = capturedHeaders || getAdminAuthHeaders();
    clearAllAuthStorage();
    try {
      if (typeof window !== 'undefined') {
        await fetch(`${ADMIN_API_BASE}/logout`, {
          method: 'POST',
          headers,
          credentials: 'include'
        });
      }
    } catch (e) {
      console.warn('Admin logout network error:', e);
    } finally {
      clearAllAuthStorage();
    }
  },

  /**
   * Fetch aggregate admin dashboard stats
   */
  async getStats() {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/stats`, {
        method: 'GET',
        headers: getAdminAuthHeaders(),
        credentials: 'include'
      });
      const data = await safeJsonParse(res);
      if (!res.ok || !data?.data) {
        throw new Error(data?.error || data?.message || `Failed to fetch admin stats (HTTP ${res.status})`);
      }
      return {
        ...data.data,
        isFallbackDemo: false,
        fallbackReason: null
      };
    } catch (err) {
      const reason = `Real-time Admin data fetch failed (${err?.message || 'Network error'}) — unable to load live records until service recovers.`;
      console.warn(reason);
      return buildEmptyAdminStats(reason);
    }
  },

  /**
   * Fetch user list (returns empty array on failure; never injects hardcoded/demo users)
   */
  async getUsers() {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/users`, {
        method: 'GET',
        headers: getAdminAuthHeaders(),
        credentials: 'include'
      });
      const data = await safeJsonParse(res);
      if (!res.ok || !Array.isArray(data?.users)) {
        throw new Error(data?.error || data?.message || `Failed to fetch admin users (HTTP ${res.status})`);
      }
      return data.users;
    } catch (err) {
      console.warn('Real-time /api/admin/users fetch failed:', err?.message);
      const fallback = [];
      Object.defineProperty(fallback, 'isFallbackDemo', { value: true, enumerable: false });
      Object.defineProperty(fallback, 'isFetchError', { value: true, enumerable: false });
      return fallback;
    }
  },

  /**
   * Update user status (Active vs Blocked)
   */
  async updateUserStatus(userId, status, reason = '') {
    const res = await fetch(`${ADMIN_API_BASE}/users/${encodeURIComponent(userId)}/status`, {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ status, reason })
    });
    return await safeJsonParse(res);
  },

  /**
   * Delete user account
   */
  async deleteUser(userId) {
    const res = await fetch(`${ADMIN_API_BASE}/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: getAdminAuthHeaders(),
      credentials: 'include'
    });
    return await safeJsonParse(res);
  },

  /**
   * Fetch all transactions across platform
   */
  async getTransactions() {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/transactions`, {
        method: 'GET',
        headers: getAdminAuthHeaders(),
        credentials: 'include'
      });
      const data = await safeJsonParse(res);
      if (!res.ok || !Array.isArray(data?.transactions)) {
        throw new Error(data?.error || data?.message || `Failed to fetch transactions (HTTP ${res.status})`);
      }
      return data.transactions;
    } catch (err) {
      console.warn('Real-time /api/admin/transactions fetch failed:', err?.message);
      const fallback = [];
      Object.defineProperty(fallback, 'isFallbackDemo', { value: true, enumerable: false });
      Object.defineProperty(fallback, 'isFetchError', { value: true, enumerable: false });
      return fallback;
    }
  },

  /**
   * Fetch reported issues & feedback
   */
  async getIssues() {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/issues`, {
        method: 'GET',
        headers: getAdminAuthHeaders(),
        credentials: 'include'
      });
      const data = await safeJsonParse(res);
      return data.issues || [];
    } catch {
      return [];
    }
  },

  /**
   * Update issue status or resolution notes
   */
  async updateIssue(issueId, updates) {
    const res = await fetch(`${ADMIN_API_BASE}/issues/${encodeURIComponent(issueId)}`, {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(updates)
    });
    return await safeJsonParse(res);
  },

  /**
   * Fetch security audit logs
   */
  async getSecurityLogs() {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/security-logs`, {
        method: 'GET',
        headers: getAdminAuthHeaders(),
        credentials: 'include'
      });
      const data = await safeJsonParse(res);
      return data.logs || [];
    } catch {
      return [];
    }
  },

  /**
   * Fetch platform settings
   */
  async getSettings() {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/settings`, {
        method: 'GET',
        headers: getAdminAuthHeaders(),
        credentials: 'include'
      });
      const data = await safeJsonParse(res);
      return data.settings;
    } catch {
      return {
        platformName: 'FinSight Treasury Platform',
        maintenanceMode: false,
        allowRegistrations: true,
        authorizedAdminEmails: [],
        defaultCurrency: 'INR (₹)',
        sessionTimeoutHours: 72,
        systemAlert: 'All backend clusters operating nominally.'
      };
    }
  },

  /**
   * Update platform settings (e.g. whitelist new admin email)
   */
  async updateSettings(settings) {
    const res = await fetch(`${ADMIN_API_BASE}/settings`, {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(settings)
    });
    return await safeJsonParse(res);
  },

  async getNotifications() {
    try {
      const res = await fetch(`${ADMIN_API_BASE}/notifications`, {
        method: 'GET',
        headers: getAdminAuthHeaders(),
        credentials: 'include'
      });
      const data = await safeJsonParse(res);
      return {
        notifications: Array.isArray(data.notifications) ? data.notifications : [],
        unreadCount: Number(data.unreadCount || 0)
      };
    } catch {
      return { notifications: [], unreadCount: 0 };
    }
  },

  async markNotificationRead(id) {
    const res = await fetch(`${ADMIN_API_BASE}/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      credentials: 'include'
    });
    return await safeJsonParse(res);
  },

  async markAllNotificationsRead() {
    const res = await fetch(`${ADMIN_API_BASE}/notifications/read-all`, {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      credentials: 'include'
    });
    return await safeJsonParse(res);
  },

  async clearNotifications() {
    const res = await fetch(`${ADMIN_API_BASE}/notifications`, {
      method: 'DELETE',
      headers: getAdminAuthHeaders(),
      credentials: 'include'
    });
    return await safeJsonParse(res);
  },

  /**
   * Broadcast announcement notification to all users
   */
  async broadcastNotification(notification) {
    const res = await fetch(`${ADMIN_API_BASE}/broadcast`, {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(notification)
    });
    return await safeJsonParse(res);
  }
};
