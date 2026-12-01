import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import app from './backend/server.js';
import db from './backend/db.js';
import {
  sendPasswordResetEmail,
  isPasswordRecoveryEnabled,
  setResendClientForTesting
} from './backend/services/emailService.js';

let server;
let baseUrl;
const capturedEmails = [];

before(async () => {
  setResendClientForTesting({
    emails: {
      send: async (payload) => {
        capturedEmails.push(payload);
        return { data: { id: `mock_resend_${Date.now()}` }, error: null };
      }
    }
  });

  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  setResendClientForTesting(null);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('FinSight Resend Password Recovery Flow & Security Suite', () => {
  test('1. GET /api/auth/password-recovery-status confirms Resend service is active', async () => {
    assert.equal(isPasswordRecoveryEnabled(), true);
    const res = await fetch(`${baseUrl}/api/auth/password-recovery-status`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.enabled, true);
    assert.equal(body.provider, 'resend');
  });

  test('2. sendPasswordResetEmail sends branded FinSight HTML & text via Resend SDK', async () => {
    const beforeCount = capturedEmails.length;
    const result = await sendPasswordResetEmail({
      to: 'resend_unit@example.com',
      resetUrl: 'http://localhost:5173/reset-password?token=abc123token',
      recipientName: 'Alex Tester'
    });
    assert.equal(result.success, true);
    assert.equal(result.provider, 'resend');
    assert.ok(result.id);
    assert.equal(capturedEmails.length, beforeCount + 1);
    const mail = capturedEmails[capturedEmails.length - 1];
    assert.deepEqual(mail.to, ['resend_unit@example.com']);
    assert.match(mail.subject, /Reset your FinSight password/i);
    assert.match(mail.html, /http:\/\/localhost:5173\/reset-password\?token=abc123token/);
    assert.match(mail.html, /15 minutes/i);
  });

  test('3. Reset token storage hashes tokens with SHA-256, enforces 15-min expiry, and invalidates prior tokens', () => {
    const testEmail = `hashcheck_${Date.now()}@example.com`;
    const user = db.createUser({ name: 'Hash User', email: testEmail, password: 'InitialPass123!' });

    const beforeTs = Date.now();
    const first = db.createPasswordRecoveryToken(testEmail, user.id);
    assert.ok(first?.token);
    assert.ok(first?.tokenHash);
    assert.notEqual(first.token, first.tokenHash);
    const expectedHash = crypto.createHash('sha256').update(first.token).digest('hex');
    assert.equal(first.tokenHash, expectedHash);

    const ttlMs = first.expiresAt - beforeTs;
    assert.ok(ttlMs > 14 * 60 * 1000 && ttlMs <= 15 * 60 * 1000 + 2000);

    // Ensure raw token is NOT persisted on disk in sessions.json
    const sessionsPath = path.resolve(process.cwd(), 'backend/data/sessions.json');
    const rawJson = fs.readFileSync(sessionsPath, 'utf8');
    assert.equal(rawJson.includes(first.token), false);
    assert.equal(rawJson.includes(expectedHash), true);

    // Generating a second token invalidates the first one immediately
    const second = db.createPasswordRecoveryToken(testEmail, user.id);
    assert.equal(db.verifyPasswordRecoveryToken(first.token).valid, false);
    assert.equal(db.verifyPasswordRecoveryToken(second.token).valid, true);
  });

  test('4. POST /api/auth/forgot-password returns identical 200 response for existing & unknown emails', async () => {
    const testEmail = `forgot_${Date.now()}@example.com`;
    db.createUser({ name: 'Forgot User', email: testEmail, password: 'InitialPass123!' });

    const countBeforeUnknown = capturedEmails.length;
    const unknownRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `nonexistent_${Date.now()}@example.com` })
    });
    const unknownBody = await unknownRes.json();
    assert.equal(unknownRes.status, 200);
    assert.equal(unknownBody.success, true);
    assert.equal(capturedEmails.length, countBeforeUnknown);

    const knownRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail })
    });
    const knownBody = await knownRes.json();
    assert.equal(knownRes.status, 200);
    assert.equal(knownBody.success, true);
    assert.equal(knownBody.message, unknownBody.message);
    assert.equal(capturedEmails.length, countBeforeUnknown + 1);
    assert.match(capturedEmails[capturedEmails.length - 1].html, /\/reset-password\?token=/);
  });

  test('5. GET /api/auth/verify-reset-token validates active tokens and rejects invalid ones', async () => {
    const testEmail = `verify_${Date.now()}@example.com`;
    const user = db.createUser({ name: 'Verify User', email: testEmail, password: 'InitialPass123!' });
    const recovery = db.createPasswordRecoveryToken(testEmail, user.id);

    const validRes = await fetch(`${baseUrl}/api/auth/verify-reset-token?token=${encodeURIComponent(recovery.token)}`);
    const validBody = await validRes.json();
    assert.equal(validRes.status, 200);
    assert.equal(validBody.valid, true);

    const invalidRes = await fetch(`${baseUrl}/api/auth/verify-reset-token?token=forged_invalid_token`);
    const invalidBody = await invalidRes.json();
    assert.equal(invalidRes.status, 401);
    assert.equal(invalidBody.valid, false);
  });

  test('6. POST /api/auth/reset-password validates weak/mismatched passwords and invalid tokens', async () => {
    const weakRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword: 'short', token: 'any' })
    });
    assert.equal(weakRes.status, 400);

    const mismatchRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        newPassword: 'ValidPassword123!',
        confirmPassword: 'DifferentPassword123!',
        token: 'any'
      })
    });
    assert.equal(mismatchRes.status, 400);

    const invalidRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        newPassword: 'BrandNewSecurePassword2026!',
        confirmPassword: 'BrandNewSecurePassword2026!',
        token: 'invalid.or.forged.token'
      })
    });
    assert.equal(invalidRes.status, 401);
  });

  test('7. Full flow: Resend link -> POST /api/auth/reset-password -> token consumed -> login with new password', async () => {
    const testEmail = `e2eflow_${Date.now()}@example.com`;
    const initialPass = 'OriginalPass123!';
    const resetPass = 'SuperResetPass456!';

    db.createUser({ name: 'E2E Recovery User', email: testEmail, password: initialPass });

    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail })
    });
    assert.equal(forgotRes.status, 200);

    const sentMail = capturedEmails[capturedEmails.length - 1];
    const match = sentMail.text.match(/\/reset-password\?token=([a-f0-9]+)/i);
    assert.ok(match && match[1], 'Expected token URL in sent email');
    const rawToken = match[1];

    const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: rawToken,
        newPassword: resetPass,
        confirmPassword: resetPass
      })
    });
    const resetBody = await resetRes.json();
    assert.equal(resetRes.status, 200);
    assert.equal(resetBody.success, true);

    // Token reuse must be blocked
    const reuseRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: rawToken,
        newPassword: 'AnotherPassword789!',
        confirmPassword: 'AnotherPassword789!'
      })
    });
    assert.equal(reuseRes.status, 401);

    // Old password must fail
    const oldLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: initialPass })
    });
    assert.equal(oldLoginRes.status, 401);

    // New password must succeed
    const newLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: resetPass })
    });
    const newLoginBody = await newLoginRes.json();
    assert.equal(newLoginRes.status, 200);
    assert.equal(newLoginBody.success, true);
  });

  test('8. POST /api/auth/forgot-password enforces per-email rate limit with 429', async () => {
    const rateEmail = `ratelimit_${Date.now()}@example.com`;
    let lastStatus = 200;
    for (let i = 0; i < 6; i++) {
      const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: rateEmail })
      });
      lastStatus = res.status;
    }
    assert.equal(lastStatus, 429);
  });
});
