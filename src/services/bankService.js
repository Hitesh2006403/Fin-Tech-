/**
 * Client service for FinSight Bank Connections and Nexus Demo Bank Portal APIs.
 * Note: All FinSight exchange/sync calls use server-side token storage via /api/bank/*;
 * bank OAuth access tokens are never stored or returned to frontend code.
 */

import { apiService } from './apiService.js';
import { getAuthHeaders } from './authService.js';

const PORTAL_TOKEN_STORAGE_KEY = 'nexus_demo_bank_portal_token';

function readPortalToken() {
  try {
    return sessionStorage.getItem(PORTAL_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function writePortalToken(token) {
  try {
    if (token) {
      sessionStorage.setItem(PORTAL_TOKEN_STORAGE_KEY, String(token));
    } else {
      sessionStorage.removeItem(PORTAL_TOKEN_STORAGE_KEY);
    }
  } catch {}
}

/**
 * Shared HTTP request helper for `/api/bank/*` and `/api/mock-bank/*` endpoints.
 */
async function requestJson(path, { method = 'GET', body, includeFinSightAuth = false, portalToken } = {}) {
  const headers = {
    ...(includeFinSightAuth ? getAuthHeaders() : { 'Content-Type': 'application/json' })
  };

  if (body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const activePortalToken = portalToken ?? readPortalToken();
  if (activePortalToken) {
    headers['x-bank-portal-token'] = activePortalToken;
  }

  const res = await apiService._apiFetch(path, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });

  let payload = {};
  try {
    payload = await res.json();
  } catch {
    payload = {};
  }

  if (!res.ok || payload.success === false) {
    const err = new Error(payload.error || payload.message || `Request failed (HTTP ${res.status})`);
    err.status = res.status;
    err.code = payload.code || null;
    err.payload = payload;
    throw err;
  }

  return payload;
}

export const bankService = {
  getPortalToken() {
    return readPortalToken();
  },

  setPortalToken(token) {
    writePortalToken(token);
  },

  clearPortalToken() {
    writePortalToken('');
  },

  // --- FinSight Authenticated Bank Integration Endpoints (/api/bank/*) ---

  async startConnect() {
    return requestJson('/bank/connect/start', {
      method: 'POST',
      includeFinSightAuth: true
    });
  },

  async exchangeCode(code, state) {
    return requestJson('/bank/exchange', {
      method: 'POST',
      includeFinSightAuth: true,
      body: { code, state }
    });
  },

  async getStatus() {
    return requestJson('/bank/status', {
      method: 'GET',
      includeFinSightAuth: true
    });
  },

  async syncNow() {
    return requestJson('/bank/sync', {
      method: 'POST',
      includeFinSightAuth: true
    });
  },

  async disconnect() {
    return requestJson('/bank/disconnect', {
      method: 'POST',
      includeFinSightAuth: true
    });
  },

  async getAuditTransactions() {
    return requestJson('/bank/transactions', {
      method: 'GET',
      includeFinSightAuth: true
    });
  },

  // --- Simulated Nexus Demo Bank Portal Endpoints (/api/mock-bank/*) ---

  async registerDemoBankAccount(payload) {
    const data = await requestJson('/mock-bank/auth/register', {
      method: 'POST',
      portalToken: '',
      body: payload
    });
    if (data.portalToken) {
      writePortalToken(data.portalToken);
    }
    return data;
  },

  async loginDemoBankAccount({ email, pin }) {
    const data = await requestJson('/mock-bank/auth/login', {
      method: 'POST',
      portalToken: '',
      body: { email, pin }
    });
    if (data.portalToken) {
      writePortalToken(data.portalToken);
    }
    return data;
  },

  async getDemoBankMe() {
    return requestJson('/mock-bank/portal/me', {
      method: 'GET'
    });
  },

  async addDemoBankTransaction(txPayload) {
    return requestJson('/mock-bank/portal/transactions', {
      method: 'POST',
      body: txPayload
    });
  },

  async generateDemoBankSample() {
    return requestJson('/mock-bank/portal/generate-sample', {
      method: 'POST',
      body: {}
    });
  },

  async authorizeDemoBankConsent({ state, scopes, approved }) {
    return requestJson('/mock-bank/oauth/authorize', {
      method: 'POST',
      includeFinSightAuth: true,
      body: { state, scopes, approved }
    });
  }
};
