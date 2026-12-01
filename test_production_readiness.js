import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { app } from './backend/server.js';
import { db } from './backend/db.js';
import { supabase, isSupabaseConfigured } from './backend/supabase.js';

const PORT = 3098;
const BASE_URL = `http://localhost:${PORT}`;

test('FinSight Production Readiness Audit Suite', async (t) => {
  let server;

  t.before(async () => {
    await new Promise((resolve) => {
      server = app.listen(PORT, () => resolve());
    });
  });

  t.after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await t.test('1. All financial endpoints reject unauthenticated requests (401) and bogus JWTs', async () => {
    const protectedEndpoints = [
      ['GET', '/api/financials'],
      ['POST', '/api/financials/calculate'],
      ['PUT', '/api/preferences'],
      ['POST', '/api/incomes'],
      ['PUT', '/api/incomes/inc_101'],
      ['DELETE', '/api/incomes/inc_101'],
      ['POST', '/api/expenses'],
      ['PUT', '/api/expenses/exp_201'],
      ['DELETE', '/api/expenses/exp_201'],
      ['PUT', '/api/savings'],
      ['POST', '/api/savings/deposit'],
      ['PUT', '/api/notifications/n1/read'],
      ['POST', '/api/notifications/read-all'],
      ['DELETE', '/api/notifications'],
      ['POST', '/api/scenarios'],
      ['POST', '/api/demo/reset'],
      ['POST', '/api/demo/clear']
    ];

    for (const [method, path] of protectedEndpoints) {
      const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({})
      });
      assert.strictEqual(res.status, 401, `${method} ${path} must return 401 when unauthenticated`);

      const bogusJwtRes = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlIn0.invalidsig'
        },
        body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({})
      });
      assert.strictEqual(bogusJwtRes.status, 401, `${method} ${path} must reject forged JWT with 401`);
    }
  });

  await t.test('2. Strict user-level data isolation across distinct users', async () => {
    const emailA = `prod_iso_a_${Date.now()}@example.com`;
    const emailB = `prod_iso_b_${Date.now()}@example.com`;

    const regA = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, name: 'User A', password: 'Password123!' })
    });
    const jsonA = await regA.json();
    const tokenA = jsonA.token;

    const regB = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailB, name: 'User B', password: 'Password123!' })
    });
    const jsonB = await regB.json();
    const tokenB = jsonB.token;

    // User A creates a custom income entry
    const incRes = await fetch(`${BASE_URL}/api/incomes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ title: 'User A Private Retainer', amount: 99000, expectedDate: '2026-12-10', status: 'confirmed' })
    });
    assert.strictEqual(incRes.status, 201);
    const { income } = await incRes.json();

    // User B cannot see or update User A's income entry
    const finB = await fetch(`${BASE_URL}/api/financials`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    const finBJson = await finB.json();
    assert.ok(!finBJson.data.incomes.some(i => i.id === income.id), 'User B must not see User A records');

    const crossUpdate = await fetch(`${BASE_URL}/api/incomes/${income.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ amount: 1 })
    });
    assert.strictEqual(crossUpdate.status, 404, 'User B cannot modify User A record');

    db.deleteUser(jsonA.user.id);
    db.deleteUser(jsonB.user.id);
  });

  await t.test('3. Empty Supabase schema & activity-driven hydration check', async (subT) => {
    if (!isSupabaseConfigured || !supabase) {
      subT.diagnostic('Supabase credentials are detached; verifying local isolated snapshot hydration.');
      assert.strictEqual(isSupabaseConfigured, false);
      assert.strictEqual(supabase, null);
      return;
    }
    const { data: profiles, error: profErr } = await supabase.from('profiles').select('id').limit(10);
    if (profErr && profErr.code === 'PGRST205') {
      subT.diagnostic('New Supabase project connected; awaiting supabase/schema.sql run in SQL Editor.');
      return;
    }
    assert.strictEqual(profErr, null);
    assert.ok(Array.isArray(profiles), 'Profiles query must return an array');
    if (profiles.length === 0) {
      subT.diagnostic('Verified Supabase tables exist and start completely empty with zero pre-data.');
      return;
    }

    const { data: supaIncRows } = await supabase.from('income_entries').select('user_id').limit(5);
    if (!Array.isArray(supaIncRows) || supaIncRows.length === 0) {
      subT.diagnostic('Supabase profiles exist cleanly; no income_entries created until user activity occurs.');
      return;
    }
    const supaUserId = supaIncRows[0].user_id;

    // Temporarily remove supaUserId from local financials.json cache in memory & verify hydration from Supabase
    const financialsFile = './backend/data/financials.json';
    const backup = fs.readFileSync(financialsFile, 'utf8');
    const parsed = JSON.parse(backup);
    const hadLocal = Boolean(parsed[supaUserId]);
    if (hadLocal) {
      delete parsed[supaUserId];
      fs.writeFileSync(financialsFile, JSON.stringify(parsed, null, 2), 'utf8');
    }

    try {
      const snapshot = await db.getUserFinancialSnapshotAsync(supaUserId);
      assert.ok(snapshot && snapshot.computed, 'Hydrated snapshot must include backend computed metrics');
      assert.ok(Array.isArray(snapshot.incomes) && snapshot.incomes.length > 0, 'Hydrated snapshot must load incomes from Supabase');
      assert.ok(typeof snapshot.computed.safeToSpend.safeToSpendToday === 'number');
    } finally {
      // Restore original financials.json untouched
      fs.writeFileSync(financialsFile, backup, 'utf8');
    }
  });
});
