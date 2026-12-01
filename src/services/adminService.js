/**
 * FINSIGHT ADMIN SERVICE
 * Handles communication with admin authentication & management endpoints
 */

import { decodeGoogleJwt } from './authService.js';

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

const DEMO_FALLBACK_ADMIN_USERS = [
  { id: '#demo_1', name: 'Rohan Mehta', email: 'rohan@gmail.com', status: 'Active', joinedOn: '18 Oct 2025', role: 'Verified Pro User', avatarInitials: 'RM' },
  { id: '#demo_2', name: 'Aarav Sharma', email: 'aarav@gmail.com', status: 'Active', joinedOn: '17 Oct 2025', role: 'Freelance Architect', avatarInitials: 'AS' },
  { id: '#demo_3', name: 'Priya Nair', email: 'priya@gmail.com', status: 'Blocked', joinedOn: '16 Oct 2025', role: 'Client Account', avatarInitials: 'PN' },
  { id: '#demo_4', name: 'Karan Singh', email: 'karan@gmail.com', status: 'Active', joinedOn: '15 Oct 2025', role: 'Senior Consultant', avatarInitials: 'KS' },
  { id: '#demo_5', name: 'Neha Verma', email: 'neha@gmail.com', status: 'Active', joinedOn: '14 Oct 2025', role: 'Financial Planner', avatarInitials: 'NV' },
  { id: '#demo_6', name: 'Siddharth Rao', email: 'siddharth@gmail.com', status: 'Active', joinedOn: '13 Oct 2025', role: 'Product Designer', avatarInitials: 'SR' },
  { id: '#demo_7', name: 'Ananya Kapoor', email: 'ananya@gmail.com', status: 'Active', joinedOn: '12 Oct 2025', role: 'Independent Consultant', avatarInitials: 'AK' },
  { id: '#demo_8', name: 'Vikram Malhotra', email: 'vikram@gmail.com', status: 'Active', joinedOn: '11 Oct 2025', role: 'Treasury Planner', avatarInitials: 'VM' },
  { id: '#demo_9', name: 'Meera Joshi', email: 'meera@gmail.com', status: 'Active', joinedOn: '10 Oct 2025', role: 'Freelance Developer', avatarInitials: 'MJ' },
  { id: '#demo_10', name: 'Kabir Sen', email: 'kabir@gmail.com', status: 'Active', joinedOn: '09 Oct 2025', role: 'Startup Advisor', avatarInitials: 'KS' }
];

const DEMO_FALLBACK_ADMIN_TRANSACTIONS = [
  { id: 'demo_tx_1', type: 'income', title: 'UX Design Retainer Q4', category: 'Client Retainer', amount: 65000, date: '2026-10-20', status: 'Completed', userName: 'Aarav Sharma', email: 'aarav@gmail.com' },
  { id: 'demo_tx_2', type: 'income', title: 'Advisory Consultation Payout', category: 'Consulting', amount: 42000, date: '2026-10-18', status: 'Completed', userName: 'Rohan Mehta', email: 'rohan@gmail.com' },
  { id: 'demo_tx_3', type: 'expense', title: 'Workstation Hardware EMI', category: 'EMI or loan', amount: 8500, date: '2026-10-18', status: 'Pending', userName: 'Neha Verma', email: 'neha@gmail.com' },
  { id: 'demo_tx_4', type: 'expense', title: 'Food & Dining (Work Lunch)', category: 'Dining', amount: 2450, date: '2026-10-17', status: 'Completed', userName: 'Rohan Mehta', email: 'rohan@gmail.com' },
  { id: 'demo_tx_5', type: 'expense', title: 'Commercial Fiber Internet', category: 'Utilities', amount: 2400, date: '2026-10-16', status: 'Completed', userName: 'Karan Singh', email: 'karan@gmail.com' },
  { id: 'demo_tx_6', type: 'income', title: 'Architecture Audit Milestone', category: 'Consulting', amount: 28000, date: '2026-10-15', status: 'Completed', userName: 'Siddharth Rao', email: 'siddharth@gmail.com' },
  { id: 'demo_tx_7', type: 'expense', title: 'Cloud Hosting Subscription', category: 'Subscriptions', amount: 3200, date: '2026-10-14', status: 'Completed', userName: 'Ananya Kapoor', email: 'ananya@gmail.com' },
  { id: 'demo_tx_8', type: 'income', title: 'Mobile App Prototype Sprint', category: 'Freelance', amount: 35000, date: '2026-10-13', status: 'Completed', userName: 'Vikram Malhotra', email: 'vikram@gmail.com' },
  { id: 'demo_tx_9', type: 'expense', title: 'Studio Workspace Utilities', category: 'Utilities', amount: 1800, date: '2026-10-12', status: 'Completed', userName: 'Meera Joshi', email: 'meera@gmail.com' },
  { id: 'demo_tx_10', type: 'income', title: 'Strategy Advisory Retainer', category: 'Retainer', amount: 50000, date: '2026-10-11', status: 'Completed', userName: 'Kabir Sen', email: 'kabir@gmail.com' }
];

function buildDemoFallbackAdminStats(reason = 'Real-time backend fetch failed') {
  return {
    totalUsers: DEMO_FALLBACK_ADMIN_USERS.length,
    activeUsers: DEMO_FALLBACK_ADMIN_USERS.filter(u => u.status === 'Active').length,
    blockedUsers: DEMO_FALLBACK_ADMIN_USERS.filter(u => u.status === 'Blocked').length,
    reportedIssues: 0,
    openIssues: 0,
    totalTransactions: DEMO_FALLBACK_ADMIN_TRANSACTIONS.length,
    totalVolumeINR: DEMO_FALLBACK_ADMIN_TRANSACTIONS.reduce((sum, t) => sum + t.amount, 0),
    userGrowthTrends: { percentageChange: 0, isPositive: true },
    activeUserTrends: { percentageChange: 0, isPositive: true },
    reportedIssuesTrends: { percentageChange: 0, isPositive: true },
    transactionsTrends: { percentageChange: 0, isPositive: true },
    userGrowth: {
      '7days': [
        { date: '10 Oct', count: 2 },
        { date: '12 Oct', count: 4 },
        { date: '14 Oct', count: 6 },
        { date: '16 Oct', count: 8 },
        { date: '18 Oct', count: 10 }
      ],
      '30days': [
        { date: '10 Oct', count: 2 },
        { date: '14 Oct', count: 6 },
        { date: '18 Oct', count: 10 }
      ],
      '1year': [
        { date: '10 Oct', count: 2 },
        { date: '18 Oct', count: 10 }
      ]
    },
    incomeVsExpense: {
      thisMonth: [
        { date: '2026-10-14', income: 35000, expenses: 3200 },
        { date: '2026-10-16', income: 28000, expenses: 2400 },
        { date: '2026-10-18', income: 42000, expenses: 10950 },
        { date: '2026-10-20', income: 65000, expenses: 0 }
      ],
      lastMonth: []
    },
    recentActivity: DEMO_FALLBACK_ADMIN_USERS.slice(0, 3).map((u, idx) => ({
      id: `demo_act_${idx}`,
      type: u.status === 'Blocked' ? 'user_blocked' : 'user_register',
      title: u.status === 'Blocked' ? 'User blocked (Demo Fallback)' : 'Demo fallback profile',
      meta: u.email,
      time: u.joinedOn,
      color: u.status === 'Blocked' ? '#F59E0B' : '#10B981'
    })),
    systemStatus: {
      frontend: 'Online',
      backendApi: 'Degraded (Fallback Active)',
      database: 'Fallback Demo',
      authentication: 'Cached Session'
    },
    isFallbackDemo: true,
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
  async logout() {
    try {
      if (typeof window !== 'undefined') {
        await fetch(`${ADMIN_API_BASE}/logout`, {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          credentials: 'include'
        });
      }
    } catch (e) {
      console.warn('Admin logout network error:', e);
    } finally {
      try {
        localStorage.removeItem('finsight_admin_token');
        localStorage.removeItem('finsight_admin_user');
        localStorage.removeItem('uip_auth_token');
        localStorage.removeItem('uip_fallback_user');
        localStorage.removeItem('uip_guest_session');
        localStorage.removeItem('uip_user_profile');
        sessionStorage.clear();
      } catch {}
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
      const reason = `Real-time Admin data fetch failed (${err?.message || 'Network error'}) — displaying 10-user demo fallback data until live fetch recovers.`;
      console.warn(reason);
      return buildDemoFallbackAdminStats(reason);
    }
  },

  /**
   * Fetch user list (5-user demo fallback activates ONLY if real-time fetch fails)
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
      console.warn('Real-time /api/admin/users fetch failed, returning 5 demo fallback users:', err?.message);
      const fallback = DEMO_FALLBACK_ADMIN_USERS.map(u => ({ ...u }));
      Object.defineProperty(fallback, 'isFallbackDemo', { value: true, enumerable: false });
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
      console.warn('Real-time /api/admin/transactions fetch failed, returning 5-user demo fallback transactions:', err?.message);
      const fallback = DEMO_FALLBACK_ADMIN_TRANSACTIONS.map(t => ({ ...t }));
      Object.defineProperty(fallback, 'isFallbackDemo', { value: true, enumerable: false });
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
