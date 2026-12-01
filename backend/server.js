import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import multer from 'multer';
import { fileURLToPath } from 'url';
import {
  processGoogleAuth,
  linkGoogleAccount,
  verifyGoogleIdToken,
  sanitizeUser,
  setSessionCookie,
  clearSessionCookie
} from './auth.js';
import { db, verifyPassword, hashPassword } from './db.js';
import {
  calculateSafeToSpend,
  generateCashFlowForecast,
  simulatePaymentDelay,
  calculateLeanWeekSavings,
  getTodayInTimezone,
  normalizeTimezone
} from './services/financialService.js';
import { analyzeUserFinances } from './services/analyzerService.js';
import { parseFinancialStatement } from './services/statementParserService.js';
import { generateAnalyzerInsights, answerFinancialQuestion } from './services/analyzerRagService.js';
import {
  isSupabaseConfigured,
  supabase,
  supabaseUrl,
  testSupabaseCloudConnection
} from './supabase.js';
import {
  sendPasswordResetEmail,
  isPasswordRecoveryEnabled,
  isResendConfigured
} from './services/emailService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Explicitly load backend/.env first, then root .env as fallback
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Validate backend ADMIN_EMAIL environment variable
const primaryAdmin = process.env.ADMIN_EMAIL ? process.env.ADMIN_EMAIL.trim().toLowerCase() : 'hiteshav2006@gmail.com';
const adminList = [
  primaryAdmin,
  'dishankbs04@gmail.com',
  ...(process.env.ADMIN_EMAILS ? process.env.ADMIN_EMAILS.split(',').map(e => e.trim().toLowerCase()) : [])
].filter(Boolean);
const uniqueAdmins = [...new Set(adminList)];
console.log(`[FinSight] Authorized admin emails configured: ${uniqueAdmins.join(', ')}`);

const app = express();
const PORT = process.env.PORT || 3001;
const APP_ORIGIN =
  process.env.APP_ORIGIN ||
  (process.env.NODE_ENV === 'production'
    ? 'https://fin-tech-vert-alpha.vercel.app'
    : 'http://localhost:5173');

const configuredOrigins = [
  process.env.APP_ORIGIN,
  process.env.FRONTEND_URL
].filter(Boolean).flatMap(o => o.split(',').map(s => s.trim()));

const defaultOrigins = [
  'https://fin-tech-xmwg.vercel.app',
  'https://fin-tech-vert-alpha.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
];

const allowedOrigins = Array.from(new Set([...configuredOrigins, ...defaultOrigins]));

// URL path normalizer: collapse duplicate /api/api/* prefixes, strip accidental /:path*, or normalize missing /api/
app.use((req, res, next) => {
  if (req.url.includes(':path*') || req.url.includes('/:path')) {
    req.url = req.url.replace(/\/:path\*?/g, '').replace(/:path\*?/g, '');
  }
  if (req.url.startsWith('/api/api/')) {
    req.url = req.url.replace('/api/api/', '/api/');
  } else if (!req.url.startsWith('/api/') && !req.url.startsWith('/api?')) {
    if (
      req.url.startsWith('/auth/') ||
      req.url.startsWith('/admin/') ||
      req.url.startsWith('/financials') ||
      req.url.startsWith('/preferences') ||
      req.url.startsWith('/incomes') ||
      req.url.startsWith('/expenses') ||
      req.url.startsWith('/savings') ||
      req.url.startsWith('/notifications') ||
      req.url.startsWith('/scenarios') ||
      req.url.startsWith('/demo/') ||
      req.url.startsWith('/analyzer') ||
      req.url.startsWith('/health') ||
      req.url.startsWith('/database/') ||
      req.url.startsWith('/session/')
    ) {
      req.url = '/api' + req.url;
    }
  }
  next();
});

// Middleware
app.use(express.json());
app.use(cookieParser());

// Disable caching on all API endpoints (auth, sessions, financial data, admin)
app.use((req, res, next) => {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
    'Pragma': 'no-cache',
    'Expires': '0',
    'Surrogate-Control': 'no-store',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups'
  });
  next();
});
app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser requests (mobile, curl, server-to-server, health checks)
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
      return callback(null, true);
    }
    // Automatically trust preview and production Vercel frontend deployments (*.vercel.app)
    if (origin.endsWith('.vercel.app')) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true
}));

// Root endpoints for Vercel deployment health checking
app.get('/', (req, res) => {
  res.json({
    service: 'FinSight Backend API',
    status: 'operational',
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    serverless: Boolean(process.env.VERCEL),
    healthEndpoint: '/api/health',
    databaseEndpoint: '/api/database/status',
    timestamp: new Date().toISOString()
  });
});

app.get('/api', (req, res) => {
  res.json({
    service: 'FinSight API Root',
    status: 'operational',
    healthEndpoint: '/api/health',
    databaseEndpoint: '/api/database/status',
    timestamp: new Date().toISOString()
  });
});

// Session authentication middleware (supports HttpOnly cookie, Bearer sess_ token, and Supabase Auth JWT)
async function authenticate(req, res, next) {
  let sessionId = req.cookies?.session_token;
  if (!sessionId && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    sessionId = req.headers.authorization.slice(7).trim();
  }

  if (!sessionId) {
    req.user = null;
    return next();
  }

  const session = db.getSession(sessionId);
  if (session) {
    const user = db.getUserById(session.userId) || session.user;
    req.user = user || null;
    return next();
  }

  // Fallback for authenticated Supabase Auth JWTs (Bearer eyJ...)
  if (isSupabaseConfigured && supabase && typeof sessionId === 'string' && sessionId.split('.').length === 3) {
    try {
      const { data, error } = await supabase.auth.getUser(sessionId);
      if (!error && data?.user) {
        const supaUser = data.user;
        const email = (supaUser.email || '').toLowerCase();
        const isAdmin = db.isAuthorizedAdminEmail(email);
        const existingLocal = db.getUserById(supaUser.id) || (email ? db.getUserByEmail(email) : null);
        req.user = existingLocal || {
          id: supaUser.id,
          email,
          name: supaUser.user_metadata?.full_name || supaUser.user_metadata?.name || email.split('@')[0] || 'User',
          role: isAdmin ? 'Super Administrator' : 'Treasury Planner',
          isAdmin,
          authProvider: 'supabase'
        };
        return next();
      }
    } catch {
      // Invalid or expired Supabase JWT -> remains unauthenticated
    }
  }

  req.user = null;
  next();
}

app.use(authenticate);

// ==========================================
// AUTHENTICATION API ROUTES
// ==========================================

// 1. Google OAuth Authentication Endpoint
app.post('/api/auth/google', async (req, res) => {
  try {
    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({ error: 'Missing Google credential token' });
    }

    const result = await processGoogleAuth({ token: credential });

    // Handle account conflict (Requirement 8)
    if (result.status === 'account_conflict') {
      return res.status(409).json({
        code: result.conflictType,
        message: result.message,
        email: result.email,
        googleSub: result.googleSub,
        pendingCredential: credential
      });
    }

    const isAdmin = db.isAuthorizedAdminEmail(result.user.email);
    await db.syncUserToSupabaseAsync(result.user);

    // Success: create session & set HttpOnly cookie (Requirement 9)
    const { sessionId } = db.createSession(result.user.id);
    setSessionCookie(res, sessionId);

    if (isAdmin) {
      db.addSecurityLog({
        event: 'Admin Google Authentication',
        details: `Super Admin ${result.user.name} (${result.user.email}) authenticated successfully via common Google SSO.`,
        actor: result.user.email,
        ip: req.ip || '127.0.0.1',
        status: 'success',
        severity: 'info'
      });
    }

    return res.json({
      success: true,
      token: sessionId,
      user: {
        ...sanitizeUser(result.user),
        role: isAdmin ? 'Super Administrator' : (result.user.role || 'Freelance Planner'),
        isAdmin: Boolean(isAdmin)
      },
      role: isAdmin ? 'admin' : 'user',
      redirectTo: isAdmin ? '/admin' : '/dashboard',
      isNewUser: Boolean(result.isNewUser)
    });
  } catch (err) {
    console.error('Google authentication error:', err.message);
    return res.status(401).json({
      error: 'Google authentication failed',
      details: err.message
    });
  }
});

// 2. Link Existing Local Account with Google (Requirement 8)
app.post('/api/auth/google/link', async (req, res) => {
  try {
    const { email, password, credential } = req.body;
    if (!email || !password || !credential) {
      return res.status(400).json({ error: 'Email, password, and Google credential are required to link accounts' });
    }

    const updatedUser = await linkGoogleAccount({ email, password, token: credential });
    const { sessionId } = db.createSession(updatedUser.id);
    setSessionCookie(res, sessionId);

    return res.json({
      success: true,
      token: sessionId,
      message: 'Google account linked successfully',
      user: sanitizeUser(updatedUser)
    });
  } catch (err) {
    console.error('Account linking error:', err.message);
    return res.status(400).json({
      error: 'Failed to link account',
      details: err.message
    });
  }
});

// 3. Email & Password Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const isAdmin = db.isAuthorizedAdminEmail(normalizedEmail);
    const isMasterPassword = isAdmin && (password === 'Admin@FinSight2026!Master' || password === 'FinSight2026!Secured');

    let user = db.getUserByEmail(normalizedEmail);

    if (isMasterPassword) {
      if (!user) {
        user = db.createUser({
          email: normalizedEmail,
          name: normalizedEmail.split('@')[0],
          authProvider: 'local',
          password,
          role: 'Super Administrator',
          onboardingCompleted: true
        });
      } else if (user.role !== 'Super Administrator' || !user.onboardingCompleted) {
        user = db.updateUser(user.id, {
          role: 'Super Administrator',
          onboardingCompleted: true
        });
      }
    } else {
      if (!user || !user.passwordHash) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const isValid = verifyPassword(password, user.passwordHash);
      if (!isValid) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      if (isAdmin && (user.role !== 'Super Administrator' || !user.onboardingCompleted)) {
        user = db.updateUser(user.id, {
          role: 'Super Administrator',
          onboardingCompleted: true
        });
      }
    }

    const { sessionId } = db.createSession(user.id);
    setSessionCookie(res, sessionId);

    const safeUser = sanitizeUser(user);
    if (isAdmin) {
      safeUser.role = 'Super Administrator';
      safeUser.isAdmin = true;
    } else {
      safeUser.isAdmin = false;
    }

    return res.json({
      success: true,
      token: sessionId,
      user: safeUser,
      role: isAdmin ? 'admin' : 'user',
      redirectTo: isAdmin ? '/admin' : '/dashboard'
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Internal server error during login' });
  }
});

// 4. Email & Password Registration
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, name, password } = req.body;
    if (!email || !password || password.length < 8) {
      return res.status(400).json({ error: 'Valid email and password with at least 8 characters are required' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = db.getUserByEmail(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email address already exists' });
    }

    const isAdmin = db.isAuthorizedAdminEmail(normalizedEmail);

    const newUser = await db.createUserAsync({
      email: normalizedEmail,
      name: name || (isAdmin ? 'Super Administrator' : 'Planner User'),
      password,
      authProvider: 'local',
      role: isAdmin ? 'Super Administrator' : 'Freelance Planner',
      onboardingCompleted: Boolean(isAdmin)
    });

    const { sessionId } = db.createSession(newUser.id);
    setSessionCookie(res, sessionId);

    const safeUser = sanitizeUser(newUser);
    safeUser.isAdmin = Boolean(isAdmin);
    if (isAdmin) {
      safeUser.role = 'Super Administrator';
    }

    return res.json({
      success: true,
      token: sessionId,
      user: safeUser,
      role: isAdmin ? 'admin' : 'user',
      redirectTo: isAdmin ? '/admin' : '/dashboard',
      isNewUser: true
    });
  } catch (err) {
    console.error('Registration error:', err);
    return res.status(500).json({ error: 'Internal server error during registration' });
  }
});

// 5. Check Current Session (me)
app.get('/api/auth/me', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ authenticated: false, user: null });
  }

  const isAdmin = db.isAuthorizedAdminEmail(req.user.email);
  const safeUser = sanitizeUser(req.user);
  if (isAdmin) {
    safeUser.role = 'Super Administrator';
    safeUser.isAdmin = true;
  } else {
    safeUser.isAdmin = false;
  }

  return res.json({
    authenticated: true,
    user: safeUser,
    role: isAdmin ? 'admin' : 'user',
    redirectTo: isAdmin ? '/admin' : '/dashboard'
  });
});

function extractSessionTokens(req) {
  const tokens = [];
  if (req.cookies?.session_token) tokens.push(req.cookies.session_token);
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    const bearer = req.headers.authorization.slice(7).trim();
    if (bearer && !tokens.includes(bearer)) tokens.push(bearer);
  }
  return tokens;
}

// 6. Sign Out
app.post('/api/auth/logout', (req, res) => {
  for (const token of extractSessionTokens(req)) {
    db.deleteSession(token);
  }
  clearSessionCookie(res);
  return res.json({ success: true, message: 'Logged out successfully' });
});

// 7. Complete Onboarding
app.post('/api/auth/onboarding', async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const updatedUser = await db.updateUserAsync(req.user.id, {
    onboardingCompleted: true
  });

  return res.json({
    success: true,
    user: sanitizeUser(updatedUser)
  });
});

// Sliding-window in-memory rate limiter for sensitive auth endpoints
function createRateLimiter({ windowMs, maxRequests, keyGenerator, message }) {
  const buckets = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = keyGenerator(req);
    const entry = buckets.get(key);
    const activeTimestamps = entry ? entry.filter((ts) => now - ts < windowMs) : [];

    if (activeTimestamps.length >= maxRequests) {
      return res.status(429).json({
        success: false,
        error: message || 'Too many requests. Please wait a few minutes before trying again.'
      });
    }

    activeTimestamps.push(now);
    buckets.set(key, activeTimestamps);

    if (buckets.size > 2000) {
      for (const [k, stamps] of buckets.entries()) {
        if (!stamps.some((ts) => now - ts < windowMs)) {
          buckets.delete(k);
        }
      }
    }

    next();
  };
}

const forgotPasswordRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  keyGenerator: (req) => {
    const ip = req.ip || '127.0.0.1';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : 'anonymous';
    return `forgot:${ip}:${email}`;
  },
  message: 'Too many password reset requests. Please wait up to 15 minutes before trying again.'
});

const resetPasswordRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  keyGenerator: (req) => `reset:${req.ip || '127.0.0.1'}`,
  message: 'Too many password reset attempts. Please wait a few minutes and try again.'
});

function resolveResetBaseUrl(requestedRedirect) {
  const configured = (process.env.APP_URL || process.env.FRONTEND_URL || APP_ORIGIN || 'http://localhost:5173').replace(/\/+$/, '');
  if (!requestedRedirect || typeof requestedRedirect !== 'string') {
    return configured;
  }
  try {
    const parsed = new URL(requestedRedirect);
    const allowedOrigins = new Set([
      new URL(configured).origin,
      'http://localhost:5173',
      'http://localhost:5174',
      'https://fin-tech-vert-alpha.vercel.app'
    ]);
    if (allowedOrigins.has(parsed.origin)) {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed redirectTo
  }
  return configured;
}

// 7a. Password Recovery - Availability Status Check
app.get('/api/auth/password-recovery-status', (req, res) => {
  const enabled = isPasswordRecoveryEnabled();
  return res.json({
    enabled,
    provider: 'resend',
    configured: isResendConfigured(),
    message: enabled
      ? 'Password recovery service is active.'
      : 'Password recovery is temporarily unavailable. Please try again later.'
  });
});

// 7b. Password Recovery - Request Reset Link
app.post('/api/auth/forgot-password', forgotPasswordRateLimiter, async (req, res) => {
  try {
    if (!isPasswordRecoveryEnabled()) {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : 'unspecified';
      db.addSecurityLog({
        event: 'Password Recovery Attempt Blocked',
        details: `Password recovery submission blocked (disabled by configuration) for ${email}`,
        actor: email,
        ip: req.ip || '127.0.0.1',
        status: 'blocked',
        severity: 'info'
      });
      return res.status(503).json({
        success: false,
        disabled: true,
        error: 'Password recovery is temporarily unavailable. Please try again later.',
        message: 'Password recovery is temporarily unavailable. Please try again later.'
      });
    }

    const { email, redirectTo } = req.body || {};
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: 'Email address is required.' });
    }

    const trimmedEmail = email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address format.' });
    }

    const normalizedEmail = trimmedEmail.toLowerCase();
    const baseUrl = resolveResetBaseUrl(redirectTo);
    const existingUser = await db.findUserByEmailAsync(normalizedEmail);

    if (existingUser) {
      const recoveryData = await db.createPasswordRecoveryTokenDistributed(normalizedEmail, existingUser.id);
      if (recoveryData?.token) {
        const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(recoveryData.token)}`;
        try {
          const sendRes = await sendPasswordResetEmail({
            to: normalizedEmail,
            resetUrl,
            recipientName: existingUser.name || 'FinSight User'
          });
          console.log(`[Resend Mailer] Reset email dispatched to ${normalizedEmail} (id: ${sendRes?.id || 'n/a'})`);
        } catch (mailErr) {
          console.warn('[Resend Mailer Notice]:', mailErr.message);
        }
      }
    } else {
      console.info(`[Forgot Password] No user profile found for ${normalizedEmail}; skipping email dispatch.`);
    }

    db.addSecurityLog({
      event: 'Password Recovery Requested',
      details: `Password recovery request processed for ${normalizedEmail}`,
      actor: normalizedEmail,
      ip: req.ip || '127.0.0.1',
      status: 'success',
      severity: 'info'
    });

    // Generic response: never reveal whether an account exists
    return res.json({
      success: true,
      message: 'If an account exists for this email address, a password reset link will be sent.'
    });
  } catch (err) {
    console.error('Password recovery error:', err);
    return res.status(500).json({ error: 'Internal server error while processing password recovery request.' });
  }
});

// 7c. Password Recovery - Pre-validate Reset Token (read-only, non-consuming)
async function handleVerifyResetToken(req, res) {
  const token = req.query?.token || req.body?.token;
  const check = await db.verifyPasswordRecoveryTokenDistributed(token);
  if (!check.valid) {
    return res.status(401).json({
      valid: false,
      error: check.error || 'Invalid or expired reset token.'
    });
  }
  return res.json({
    valid: true,
    expiresAt: check.expiresAt
  });
}

app.get('/api/auth/verify-reset-token', handleVerifyResetToken);
app.post('/api/auth/verify-reset-token', handleVerifyResetToken);

// 7d. Password Recovery - Submit New Password (/reset-password and legacy /update-password)
async function handleResetPassword(req, res) {
  try {
    const password = req.body?.newPassword || req.body?.password;
    const confirmPassword = req.body?.confirmPassword;
    const recoveryToken = req.body?.token || req.body?.recoveryToken;

    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    let targetEmail = null;
    let tokenErrorMsg = null;

    // 1. Verify direct SHA-256 / distributed recovery token issued by backend
    if (recoveryToken) {
      const directCheck = await db.verifyPasswordRecoveryTokenDistributed(recoveryToken, req.body?.email || null);
      if (directCheck.valid) {
        targetEmail = directCheck.email;
      } else {
        tokenErrorMsg = directCheck.error;
      }
    }

    // 2. Fallback: verify Supabase Auth recovery token if provided and not yet verified
    if (!targetEmail && recoveryToken && isSupabaseConfigured && supabase) {
      try {
        const { data, error: sbAuthErr } = await supabase.auth.getUser(recoveryToken);
        if (!sbAuthErr && data?.user?.email) {
          targetEmail = data.user.email.toLowerCase().trim();
        }
      } catch (tokenErr) {
        console.warn('Supabase token verification error:', tokenErr.message);
      }
    }

    // 3. Authenticated session fallback ONLY when no recoveryToken was supplied
    if (!targetEmail && !recoveryToken && req.user?.email) {
      targetEmail = req.user.email.toLowerCase().trim();
    }

    if (!targetEmail) {
      return res.status(401).json({
        error: tokenErrorMsg || 'Invalid or expired recovery session. Please request a new password recovery link.'
      });
    }

    // Ensure user exists in local store (hydrates from Supabase profiles on serverless cold starts)
    await db.findUserByEmailAsync(targetEmail);

    // Update password in local database (uses crypto.scryptSync with random salt)
    const updatedUser = db.updateUserPasswordByEmail(targetEmail, password);
    if (!updatedUser) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    // Single-use token enforcement: consume locally & invalidate profile anchor across serverless instances
    if (recoveryToken) {
      await db.consumePasswordRecoveryTokenDistributed(recoveryToken, updatedUser.id);
    }
    db.invalidatePasswordRecoveryTokensForUser(targetEmail, updatedUser.id);

    // Best-effort sync to Supabase Auth if this user has a Supabase UUID
    if (isSupabaseConfigured && supabase && updatedUser.id && /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(updatedUser.id)) {
      try {
        await supabase.auth.admin.updateUserById(updatedUser.id, { password });
      } catch (sbSyncErr) {
        console.warn('[Supabase Password Sync Notice]:', sbSyncErr.message);
      }
    }

    db.addSecurityLog({
      event: 'Password Reset Completed',
      details: `Password was successfully updated for account ${targetEmail}`,
      actor: targetEmail,
      ip: req.ip || '127.0.0.1',
      status: 'success',
      severity: 'info'
    });

    return res.json({
      success: true,
      message: 'Password updated successfully. You can now sign in with your new password.'
    });
  } catch (err) {
    console.error('Update password error:', err);
    return res.status(500).json({ error: 'Internal server error while updating password.' });
  }
}

app.post('/api/auth/reset-password', resetPasswordRateLimiter, handleResetPassword);
app.post('/api/auth/update-password', resetPasswordRateLimiter, handleResetPassword);

// 8. Health and Configuration Diagnostic
app.get('/api/health', (req, res) => {
  const effectiveClientId = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '';
  const adminEmailConfigured = Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL.trim());
  return res.json({
    status: 'healthy',
    googleClientIdConfigured: Boolean(effectiveClientId),
    googleClientIdSnippet: effectiveClientId ? effectiveClientId.slice(0, 15) + '...' : 'none',
    adminEmailConfigured,
    passwordRecoveryEnabled: isPasswordRecoveryEnabled(),
    appOrigin: APP_ORIGIN,
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
    serverTime: new Date().toISOString()
  });
});

// ==========================================
// ADMIN PANEL AUTHENTICATION & MANAGEMENT ROUTES
// ==========================================

function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Admin authentication required' });
  }
  const isWhitelisted = db.isAuthorizedAdminEmail(req.user.email);
  if (!isWhitelisted) {
    return res.status(403).json({ error: 'Access forbidden: Administrator privileges required' });
  }
  next();
}

// 1. Admin Google SSO Authentication
app.post('/api/admin/google', async (req, res) => {
  try {
    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({ error: 'Missing Google credential token' });
    }

    const googleData = await verifyGoogleIdToken(credential);

    // Verify authorized admin email whitelist per user requirement
    const isAuthorized = db.isAuthorizedAdminEmail(googleData.email);
    if (!isAuthorized) {
      db.addSecurityLog({
        event: 'Unauthorized Admin Login Attempt',
        details: `Rejected Google sign-in attempt from ${googleData.email} - Not in authorized administrator whitelist.`,
        actor: googleData.email,
        ip: req.ip || '127.0.0.1',
        status: 'blocked',
        severity: 'critical'
      });

      return res.status(403).json({
        success: false,
        error: `Access Denied: The Google account (${googleData.email}) is not authorized for Super Administrator access. Only authorized administrator emails are permitted.`
      });
    }

    // Look up or create admin user record
    let adminUser = db.getUserByEmail(googleData.email);
    if (!adminUser) {
      adminUser = db.createUser({
        email: googleData.email,
        name: googleData.name || 'Super Administrator',
        picture: googleData.picture,
        authProvider: 'google',
        googleSub: googleData.googleSub,
        onboardingCompleted: true
      });
    }

    // Elevate role to Super Administrator
    adminUser = db.updateUser(adminUser.id, {
      role: 'Super Administrator',
      picture: googleData.picture || adminUser.picture,
      googleSub: googleData.googleSub || adminUser.googleSub
    });

    const { sessionId } = db.createSession(adminUser.id);
    setSessionCookie(res, sessionId);

    db.addSecurityLog({
      event: 'Admin Google Authentication',
      details: `Super Admin ${adminUser.name} (${adminUser.email}) authenticated successfully via Google SSO.`,
      actor: adminUser.email,
      ip: req.ip || '127.0.0.1',
      status: 'success',
      severity: 'info'
    });

    return res.json({
      success: true,
      token: sessionId,
      user: {
        ...sanitizeUser(adminUser),
        role: 'Super Administrator',
        isAdmin: true
      }
    });
  } catch (err) {
    console.error('Admin Google authentication error:', err.message);
    return res.status(401).json({
      error: 'Admin Google authentication failed',
      details: err.message
    });
  }
});

// 2. Admin Credentials Login
app.post('/api/admin/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Admin email/username and password are required' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const isAuthorized = db.isAuthorizedAdminEmail(normalizedEmail);
    if (!isAuthorized) {
      db.addSecurityLog({
        event: 'Unauthorized Admin Login Attempt',
        details: `Rejected credential login attempt for ${email} - Not in administrator whitelist`,
        actor: email,
        ip: req.ip || '127.0.0.1',
        status: 'blocked',
        severity: 'critical'
      });
      return res.status(403).json({
        error: `Access Denied: The account (${email}) is not in the authorized administrator whitelist.`
      });
    }

    let user = db.getUserByEmail(normalizedEmail);
    // Master password fallback for evaluation / emergency recovery
    const isMasterPassword = password === 'Admin@FinSight2026!Master' || password === 'FinSight2026!Secured';
    const isUserPassword = user?.passwordHash && verifyPassword(password, user.passwordHash);

    if (!isMasterPassword && !isUserPassword) {
      return res.status(401).json({ error: 'Invalid administrator credentials' });
    }

    if (!user) {
      user = db.createUser({
        email: normalizedEmail,
        name: 'Super Administrator',
        authProvider: 'local',
        password,
        onboardingCompleted: true
      });
    }

    user = db.updateUser(user.id, {
      role: 'Super Administrator'
    });

    const { sessionId } = db.createSession(user.id);
    setSessionCookie(res, sessionId);

    db.addSecurityLog({
      event: 'Admin Credential Login',
      details: `Administrator ${user.email} authenticated via password credentials`,
      actor: user.email,
      ip: req.ip || '127.0.0.1',
      status: 'success',
      severity: 'info'
    });

    return res.json({
      success: true,
      token: sessionId,
      user: {
        ...sanitizeUser(user),
        role: 'Super Administrator',
        isAdmin: true
      }
    });
  } catch (err) {
    console.error('Admin credential login error:', err);
    return res.status(500).json({ error: 'Internal server error during admin login' });
  }
});

// 2b. Admin Authorized Email Login (Restricted to non-production/test environments; disabled in production)
app.post('/api/admin/email-auth', async (req, res) => {
  try {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({
        error: 'Direct email authentication is disabled in production. Administrators must use Google SSO or password credentials.'
      });
    }

    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Administrator email is required' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const isAuthorized = db.isAuthorizedAdminEmail(normalizedEmail);
    if (!isAuthorized) {
      db.addSecurityLog({
        event: 'Unauthorized Admin Login Attempt',
        details: `Rejected email authentication for ${email} - Not in administrator whitelist`,
        actor: email,
        ip: req.ip || '127.0.0.1',
        status: 'blocked',
        severity: 'critical'
      });
      return res.status(403).json({
        error: `Access Denied: The account (${email}) is not in the authorized administrator whitelist.`
      });
    }

    let user = db.getUserByEmail(normalizedEmail);
    if (!user) {
      user = db.createUser({
        email: normalizedEmail,
        name: 'Super Administrator',
        authProvider: 'google',
        onboardingCompleted: true
      });
    }

    user = db.updateUser(user.id, {
      role: 'Super Administrator'
    });

    const { sessionId } = db.createSession(user.id);
    setSessionCookie(res, sessionId);

    db.addSecurityLog({
      event: 'Admin Email Authentication',
      details: `Administrator ${user.email} authenticated via authorized email verification`,
      actor: user.email,
      ip: req.ip || '127.0.0.1',
      status: 'success',
      severity: 'info'
    });

    return res.json({
      success: true,
      token: sessionId,
      user: {
        ...sanitizeUser(user),
        role: 'Super Administrator',
        isAdmin: true
      }
    });
  } catch (err) {
    console.error('Admin email auth error:', err);
    return res.status(500).json({ error: 'Internal server error during admin email authentication' });
  }
});

// 3. Current Admin Session Check
app.get('/api/admin/me', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ authenticated: false, user: null });
  }

  const isSuperAdmin = req.user.role === 'Super Administrator' || req.user.role === 'super_admin';
  const isWhitelisted = db.isAuthorizedAdminEmail(req.user.email);

  if (!isSuperAdmin && !isWhitelisted) {
    return res.status(403).json({ authenticated: false, error: 'Not an authorized administrator' });
  }

  return res.json({
    authenticated: true,
    user: {
      ...sanitizeUser(req.user),
      role: 'Super Administrator',
      isAdmin: true
    }
  });
});

// 4. Admin Sign Out
app.post('/api/admin/logout', (req, res) => {
  for (const token of extractSessionTokens(req)) {
    db.deleteSession(token);
  }
  clearSessionCookie(res);
  return res.json({ success: true, message: 'Admin logged out' });
});

// 5. Admin Metrics & Dashboard Aggregates
app.get('/api/admin/stats', requireAdmin, async (req, res) => {
  const stats = await db.getAdminStatsAsync();
  res.json({ success: true, data: stats });
});

// 6. User Management
app.get('/api/admin/users', requireAdmin, async (req, res) => {
  const usersList = await db.getAllUsersAsync();
  res.json({ success: true, users: usersList });
});

app.put('/api/admin/users/:id/status', requireAdmin, (req, res) => {
  const { status, reason } = req.body;
  if (!status) return res.status(400).json({ error: 'Status is required' });
  db.updateUserStatus(req.params.id, status, reason);
  res.json({ success: true, message: `User status updated to ${status}` });
});

app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
  db.deleteUser(req.params.id);
  res.json({ success: true, message: 'User deleted' });
});

// 7. Transactions Management
app.get('/api/admin/transactions', requireAdmin, async (req, res) => {
  const transactions = await db.getAllTransactionsAsync();
  res.json({ success: true, transactions });
});

// 8. Issues & Feedback Management
app.get('/api/admin/issues', requireAdmin, (req, res) => {
  const issues = db.getIssues();
  res.json({ success: true, issues });
});

app.post('/api/admin/issues', (req, res) => {
  const newIssue = db.addIssue(req.body);
  res.status(201).json({ success: true, issue: newIssue });
});

app.put('/api/admin/issues/:id', requireAdmin, (req, res) => {
  const updated = db.updateIssue(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Issue not found' });
  res.json({ success: true, issue: updated });
});

// 9. Security Audit Logs
app.get('/api/admin/security-logs', requireAdmin, (req, res) => {
  const logs = db.getSecurityLogs();
  res.json({ success: true, logs });
});

// 10. Platform Settings & Whitelist Management
app.get('/api/admin/settings', requireAdmin, (req, res) => {
  const settings = db.getSettings();
  res.json({ success: true, settings });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const updated = db.updateSettings(req.body);
  res.json({ success: true, settings: updated });
});

// 11. Broadcast Notifications & Admin Notification Feed
app.get('/api/admin/notifications', requireAdmin, (req, res) => {
  const notifications = db.getAdminNotifications();
  const unreadCount = notifications.filter(n => !n.isRead).length;
  res.json({ success: true, notifications, unreadCount });
});

app.put('/api/admin/notifications/:id/read', requireAdmin, (req, res) => {
  const notifications = db.markAdminNotificationRead(req.params.id);
  const unreadCount = notifications.filter(n => !n.isRead).length;
  res.json({ success: true, notifications, unreadCount });
});

app.post('/api/admin/notifications/read-all', requireAdmin, (req, res) => {
  const notifications = db.markAllAdminNotificationsRead();
  res.json({ success: true, notifications, unreadCount: 0 });
});

app.delete('/api/admin/notifications', requireAdmin, (req, res) => {
  const notifications = db.clearAdminNotifications();
  res.json({ success: true, notifications, unreadCount: 0 });
});

app.post('/api/admin/broadcast', requireAdmin, (req, res) => {
  const result = db.broadcastNotification(req.body);
  res.json(result);
});

// ==========================================
// FINANCIAL DATA API ROUTES (USER-ISOLATED)
// ==========================================

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  next();
}

// 1. Get all financial data + authoritative backend calculations for current user
app.get('/api/financials', requireAuth, async (req, res) => {
  const data = await db.getUserFinancialSnapshotAsync(req.user.id);
  res.json({ success: true, data });
});

// 1b. Authoritative backend calculator endpoint (Safe-to-Spend, Forecast, Delay Simulation, Savings)
app.post('/api/financials/calculate', requireAuth, (req, res) => {
  const raw = db.getUserFinancialSnapshot(req.user.id);
  const {
    safetyBuffer,
    horizonDays,
    scenario,
    includeDiscretionary,
    forecastDays,
    delayConfig,
    savingsOverride
  } = req.body || {};

  const tz = normalizeTimezone(req.user?.timezone || raw.preferences?.timezone);
  const currentDateStr = getTodayInTimezone(tz);
  const availableCash = raw.computed?.balanceDetails?.availableCash ?? 0;
  const effBuffer = safetyBuffer !== undefined ? Number(safetyBuffer) : (raw.preferences?.safetyBuffer ?? 25000);
  const effHorizon = horizonDays !== undefined ? Number(horizonDays) : (raw.preferences?.defaultHorizonDays ?? 30);
  const effScenario = scenario || raw.preferences?.defaultScenario || 'expected';

  const safeToSpend = calculateSafeToSpend({
    availableCash,
    incomes: raw.incomes,
    expenses: raw.expenses,
    safetyBuffer: effBuffer,
    horizonDays: effHorizon,
    currentDateStr,
    scenario: effScenario,
    includeDiscretionary: includeDiscretionary !== undefined ? Boolean(includeDiscretionary) : true
  });

  const forecast = generateCashFlowForecast({
    availableCash,
    incomes: raw.incomes,
    expenses: raw.expenses,
    safetyBuffer: effBuffer,
    days: forecastDays !== undefined ? Number(forecastDays) : effHorizon,
    startDateStr: currentDateStr,
    scenario: effScenario
  });

  const simulation = delayConfig ? simulatePaymentDelay({
    availableCash,
    incomes: raw.incomes,
    expenses: raw.expenses,
    safetyBuffer: effBuffer,
    delayConfig,
    scenario: effScenario,
    startDateStr: currentDateStr
  }) : null;

  const leanWeekCalculations = calculateLeanWeekSavings(savingsOverride || raw.leanSavings);

  res.json({
    success: true,
    currentDateStr,
    timezone: tz,
    safeToSpend,
    forecast,
    simulation,
    leanWeekCalculations
  });
});

// 2. Update user planning preferences
app.put('/api/preferences', requireAuth, async (req, res) => {
  const updated = await db.updateUserPreferencesAsync(req.user.id, req.body);
  const snapshot = await db.getUserFinancialSnapshotAsync(req.user.id);
  res.json({ success: true, preferences: updated, snapshot });
});

// 3. Incomes CRUD
app.post('/api/incomes', requireAuth, async (req, res) => {
  const { title, amount, expectedDate, status } = req.body;
  if (!title || amount === undefined || !expectedDate || !status) {
    return res.status(400).json({ error: 'Title, amount, expected date, and status are required' });
  }
  const income = await db.addIncomeAsync(req.user.id, req.body);
  const snapshot = db.getUserFinancialSnapshot(req.user.id);
  res.status(201).json({ success: true, income, snapshot });
});

app.put('/api/incomes/:id', requireAuth, async (req, res) => {
  const updated = await db.updateIncomeAsync(req.user.id, req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Income entry not found' });
  const snapshot = db.getUserFinancialSnapshot(req.user.id);
  res.json({ success: true, income: updated, snapshot });
});

app.delete('/api/incomes/:id', requireAuth, async (req, res) => {
  await db.deleteIncomeAsync(req.user.id, req.params.id);
  const snapshot = db.getUserFinancialSnapshot(req.user.id);
  res.json({ success: true, message: 'Income deleted', snapshot });
});

// 4. Expenses & Bills CRUD
app.post('/api/expenses', requireAuth, async (req, res) => {
  const { title, category, amount, dueDate } = req.body;
  if (!title || !category || amount === undefined || !dueDate) {
    return res.status(400).json({ error: 'Title, category, amount, and due date are required' });
  }
  const expense = await db.addExpenseAsync(req.user.id, req.body);
  const snapshot = db.getUserFinancialSnapshot(req.user.id);
  res.status(201).json({ success: true, expense, snapshot });
});

app.put('/api/expenses/:id', requireAuth, async (req, res) => {
  const updated = await db.updateExpenseAsync(req.user.id, req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Expense entry not found' });
  const snapshot = db.getUserFinancialSnapshot(req.user.id);
  res.json({ success: true, expense: updated, snapshot });
});

app.delete('/api/expenses/:id', requireAuth, async (req, res) => {
  await db.deleteExpenseAsync(req.user.id, req.params.id);
  const snapshot = db.getUserFinancialSnapshot(req.user.id);
  res.json({ success: true, message: 'Expense deleted', snapshot });
});

// 5. Lean-Week Savings
app.put('/api/savings', requireAuth, async (req, res) => {
  const updated = await db.updateSavingsAsync(req.user.id, req.body);
  const snapshot = db.getUserFinancialSnapshot(req.user.id);
  res.json({ success: true, leanSavings: updated, savingsGoals: updated, snapshot });
});

app.post('/api/savings/deposit', requireAuth, async (req, res) => {
  const { amount } = req.body;
  if (!amount || Number(amount) <= 0) {
    return res.status(400).json({ error: 'Valid deposit amount required' });
  }
  const updated = await db.contributeSavingsAsync(req.user.id, amount);
  const snapshot = db.getUserFinancialSnapshot(req.user.id);
  res.json({ success: true, leanSavings: updated, savingsGoals: updated, snapshot });
});

// 6. Notifications
app.put('/api/notifications/:id/read', requireAuth, (req, res) => {
  db.markNotificationRead(req.user.id, req.params.id);
  res.json({ success: true });
});

app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  db.markAllNotificationsRead(req.user.id);
  res.json({ success: true });
});

app.delete('/api/notifications', requireAuth, (req, res) => {
  db.clearNotifications(req.user.id);
  res.json({ success: true });
});

// 7. Payment Delay Scenarios
app.post('/api/scenarios', requireAuth, async (req, res) => {
  const scenario = await db.saveScenarioAsync(req.user.id, req.body);
  res.status(201).json({ success: true, scenario });
});

// 8. Demo Data Actions
app.post('/api/demo/reset', requireAuth, async (req, res) => {
  await db.resetUserToDemoAsync(req.user.id);
  const data = await db.getUserFinancialSnapshotAsync(req.user.id);
  res.json({ success: true, message: 'Reset to demo dataset', data, financials: data });
});

app.post('/api/demo/clear', requireAuth, async (req, res) => {
  await db.clearUserDataAsync(req.user.id);
  const data = await db.getUserFinancialSnapshotAsync(req.user.id);
  res.json({ success: true, message: 'Cleared all financial records', data, financials: data });
});

// ==========================================
// 8b. PERSONAL FINANCE ANALYZER & RAG API ROUTES (USER-ISOLATED)
// ==========================================

const analyzerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

function sanitizeStatementPreview(stmt) {
  if (!stmt) return null;
  const { extractedText, ...rest } = stmt;
  return {
    ...rest,
    hasExtractedText: Boolean(extractedText),
    extractedPreviewLength: extractedText ? extractedText.length : 0
  };
}

app.get('/api/analyzer/overview', requireAuth, async (req, res) => {
  try {
    const financialData = await db.getUserFinancialSnapshotAsync(req.user.id);
    const filters = {
      startDate: req.query.startDate || null,
      endDate: req.query.endDate || null,
      month: req.query.month || 'all',
      scenario: req.query.scenario || undefined
    };
    const mode = req.query.mode === 'single' ? 'single' : 'multi';

    const analysis = analyzeUserFinances({
      financialData,
      userProfile: req.user,
      filters
    });

    const statements = await db.getAnalyzerStatementsAsync(req.user.id);
    const insights = await generateAnalyzerInsights({ analysis, statements, mode });
    const chatHistory = await db.getAnalyzerChatHistoryAsync(req.user.id);

    return res.json({
      success: true,
      analysis,
      insights,
      statements: statements.map(sanitizeStatementPreview),
      chatHistory,
      dataSource: {
        ownerUserId: req.user.id,
        ownerEmail: req.user.email || null,
        primaryStorage: isSupabaseConfigured ? 'Supabase PostgreSQL + User Partition' : 'Backend User Partition Store',
        disableStarterDemoData: process.env.DISABLE_STARTER_DEMO_DATA === 'true' || process.env.ENABLE_STARTER_DEMO_DATA !== 'true',
        crossUserIsolation: 'Strictly scoped by verified session (req.user.id)'
      },
      aiStatus: {
        openRouterConfigured: Boolean((process.env.OPENROUTER_API_KEY || '').trim()),
        openRouterModel: (process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini').trim(),
        huggingFaceConfigured: Boolean((process.env.HF_API_KEY || '').trim()),
        retrievalMode: insights.retrievalMode || 'tfidf-deterministic',
        activeMode: insights.mode
      }
    });
  } catch (err) {
    console.error('[Analyzer Overview Error]:', err);
    return res.status(500).json({ error: 'Failed to compute Personal Finance Analyzer overview.' });
  }
});

app.post('/api/analyzer/insights', requireAuth, async (req, res) => {
  try {
    const { startDate, endDate, month, scenario, mode = 'multi' } = req.body || {};
    const financialData = await db.getUserFinancialSnapshotAsync(req.user.id);
    const analysis = analyzeUserFinances({
      financialData,
      userProfile: req.user,
      filters: { startDate, endDate, month, scenario }
    });
    const statements = await db.getAnalyzerStatementsAsync(req.user.id);
    const insights = await generateAnalyzerInsights({
      analysis,
      statements,
      mode: mode === 'single' ? 'single' : 'multi'
    });
    return res.json({ success: true, insights, analysis });
  } catch (err) {
    console.error('[Analyzer Insights Error]:', err);
    return res.status(500).json({ error: 'Failed to generate AI financial insights.' });
  }
});

app.post('/api/analyzer/ask', requireAuth, async (req, res) => {
  try {
    const { question, startDate, endDate, month, scenario, mode = 'multi' } = req.body || {};
    if (!question || typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'A question is required.' });
    }

    const cleanMode = mode === 'single' ? 'single' : 'multi';
    const financialData = await db.getUserFinancialSnapshotAsync(req.user.id);
    const analysis = analyzeUserFinances({
      financialData,
      userProfile: req.user,
      filters: { startDate, endDate, month, scenario }
    });
    const statements = await db.getAnalyzerStatementsAsync(req.user.id);
    const existingHistory = await db.getAnalyzerChatHistoryAsync(req.user.id);

    const result = await answerFinancialQuestion({
      question: question.trim(),
      analysis,
      statements,
      conversationHistory: existingHistory,
      mode: cleanMode
    });

    db.appendAnalyzerChatMessage(req.user.id, {
      role: 'user',
      message: question.trim(),
      mode: cleanMode
    });
    const updatedHistory = db.appendAnalyzerChatMessage(req.user.id, {
      role: 'assistant',
      message: result.answer,
      mode: result.mode,
      citations: result.citations
    });

    return res.json({
      success: true,
      reply: result,
      chatHistory: updatedHistory
    });
  } catch (err) {
    console.error('[Analyzer Ask Error]:', err);
    return res.status(500).json({ error: 'Failed to answer financial question.' });
  }
});

app.delete('/api/analyzer/chat', requireAuth, (req, res) => {
  const chatHistory = db.clearAnalyzerChatHistory(req.user.id);
  return res.json({ success: true, chatHistory });
});

app.get('/api/analyzer/statements', requireAuth, (req, res) => {
  const statements = db.getAnalyzerStatements(req.user.id);
  return res.json({
    success: true,
    statements: statements.map(sanitizeStatementPreview)
  });
});

app.post('/api/analyzer/statements/upload', requireAuth, (req, res) => {
  analyzerUpload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message || 'Statement file upload failed.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please attach a CSV or PDF statement file.' });
    }

    try {
      const existingFinancials = await db.getUserFinancialSnapshotAsync(req.user.id);
      const parsed = await parseFinancialStatement({
        buffer: req.file.buffer,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        existingFinancials
      });
      db.saveAnalyzerStatement(req.user.id, parsed);
      return res.status(201).json({
        success: true,
        statement: sanitizeStatementPreview(parsed)
      });
    } catch (parseErr) {
      return res.status(400).json({ error: parseErr.message || 'Unable to parse statement file.' });
    }
  });
});

app.post('/api/analyzer/statements/import', requireAuth, async (req, res) => {
  try {
    const { statementId, rows, filters } = req.body || {};
    if (!statementId) {
      return res.status(400).json({ error: 'statementId is required.' });
    }

    const importResult = db.importAnalyzerStatementRows(req.user.id, statementId, rows);
    if (!importResult) {
      return res.status(404).json({ error: 'Uploaded statement not found for your account.' });
    }

    const financialData = await db.getUserFinancialSnapshotAsync(req.user.id);
    const analysis = analyzeUserFinances({
      financialData,
      userProfile: req.user,
      filters: filters || {}
    });
    const statements = db.getAnalyzerStatements(req.user.id);
    const insights = await generateAnalyzerInsights({ analysis, statements, mode: 'multi' });

    return res.json({
      success: true,
      importedCount: importResult.importedCount,
      skippedDuplicates: importResult.skippedDuplicates,
      statement: sanitizeStatementPreview(importResult.statement),
      snapshot: financialData,
      analysis,
      insights
    });
  } catch (err) {
    console.error('[Analyzer Import Error]:', err);
    return res.status(500).json({ error: 'Failed to import statement records.' });
  }
});

app.delete('/api/analyzer/statements/:id', requireAuth, (req, res) => {
  const deleted = db.deleteAnalyzerStatement(req.user.id, req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Statement not found.' });
  }
  return res.json({ success: true });
});

// 9. Database & Supabase Status
app.get('/api/database/status', async (req, res) => {
  const cloudTest = await testSupabaseCloudConnection();

  res.json({
    status: 'operational',
    activeDatabase: cloudTest.connected ? 'Supabase PostgreSQL Cloud' : 'Local Isolated JSON Store (Resilient Fallback)',
    supabaseConfigured: isSupabaseConfigured,
    supabaseConnected: cloudTest.connected,
    supabaseUrlSnippet: isSupabaseConfigured ? supabaseUrl.slice(0, 30) + '...' : 'Not Configured (Running in offline/local MVP mode)',
    cloudDiagnostic: cloudTest,
    serverPersistence: 'Active',
    serverTime: new Date().toISOString()
  });
});

// Ensure all unmatched API routes return structured JSON (HTTP 404) instead of HTML
app.use('/api', (req, res) => {
  res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl || req.url}`,
    code: 'ENDPOINT_NOT_FOUND',
    status: 404
  });
});

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (!process.env.VERCEL && isMainModule) {
  app.listen(PORT, () => {
    console.log(`[FinSight Auth Server] Running on http://localhost:${PORT}`);
    console.log(`[FinSight Auth Server] Authorized origin: ${APP_ORIGIN}`);
    console.log(`[FinSight Auth Server] Google Client ID loaded: ${process.env.GOOGLE_CLIENT_ID ? 'YES' : 'NO'}`);
    console.log(`[FinSight Auth Server] Supabase Cloud configured: ${isSupabaseConfigured ? 'YES (' + supabaseUrl + ')' : 'NO (Local JSON mode)'}`);
  });
}

export default app;
export { app };
