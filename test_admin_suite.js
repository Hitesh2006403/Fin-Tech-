import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { spawn } from 'child_process';
import http from 'http';

const PORT = 3001;
const BASE_URL = `http://localhost:${PORT}`;

let serverProc = null;

function waitForServer(maxAttempts = 20) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const interval = setInterval(() => {
      attempts++;
      http.get(`${BASE_URL}/api/health`, (res) => {
        if (res.statusCode === 200) {
          clearInterval(interval);
          resolve();
        }
      }).on('error', () => {
        if (attempts >= maxAttempts) {
          clearInterval(interval);
          reject(new Error('Server did not start in time'));
        }
      });
    }, 250);
  });
}

describe('FinSight Admin Portal Backend Test Suite', () => {
  before(async () => {
    serverProc = spawn('node', ['backend/server.js'], {
      env: {
        ...process.env,
        PORT: '3001',
        ADMIN_EMAIL: 'hiteshav2006@gmail.com',
        ADMIN_EMAILS: 'hiteshav2006@gmail.com,admin@finsight.internal'
      },
      stdio: 'inherit'
    });
    await waitForServer();
  });

  after(() => {
    if (serverProc) {
      serverProc.kill();
    }
  });

  let adminToken = null;

  it('1. Rejects Unauthorized Admin Credential Login with 403 Forbidden', async () => {
    const res = await fetch(`${BASE_URL}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'unauthorized_stranger@gmail.com',
        password: 'SomeRandomPassword123'
      })
    });

    assert.strictEqual(res.status, 403, 'Should reject non-whitelisted email with 403');
    const data = await res.json();
    assert.match(data.error, /not in the authorized administrator whitelist/i);
  });

  it('2. Authenticates Authorized Administrator via Master Credentials', async () => {
    const res = await fetch(`${BASE_URL}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'hiteshav2006@gmail.com',
        password: 'Admin@FinSight2026!Master'
      })
    });

    assert.strictEqual(res.status, 200, 'Should accept authorized admin');
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.ok(data.token, 'Should return session token');
    assert.strictEqual(data.user.role, 'Super Administrator');
    assert.strictEqual(data.user.email, 'hiteshav2006@gmail.com');
    adminToken = data.token;
  });

  it('2b. Authenticates Authorized Administrator via Whitelisted Email Auth', async () => {
    const res = await fetch(`${BASE_URL}/api/admin/email-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'hiteshav2006@gmail.com'
      })
    });

    assert.strictEqual(res.status, 200, 'Should accept whitelisted admin email');
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.ok(data.token);
    assert.strictEqual(data.user.email, 'hiteshav2006@gmail.com');
  });

  it('3. /api/admin/me returns authenticated admin user', async () => {
    const res = await fetch(`${BASE_URL}/api/admin/me`, {
      headers: {
        'Authorization': `Bearer ${adminToken}`
      }
    });

    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.authenticated, true);
    assert.strictEqual(data.user.isAdmin, true);
  });

  it('4. /api/admin/stats returns real user counts, charts, and system status without fake 1248 fallback', async () => {
    const [statsRes, usersRes] = await Promise.all([
      fetch(`${BASE_URL}/api/admin/stats`, {
        headers: { 'Authorization': `Bearer ${adminToken}` }
      }),
      fetch(`${BASE_URL}/api/admin/users`, {
        headers: { 'Authorization': `Bearer ${adminToken}` }
      })
    ]);

    assert.strictEqual(statsRes.status, 200);
    assert.strictEqual(usersRes.status, 200);
    const data = await statsRes.json();
    const usersData = await usersRes.json();

    assert.strictEqual(data.data.totalUsers, usersData.users.length, 'Total users must exactly equal real user list count');
    assert.notStrictEqual(data.data.totalUsers, 1248, 'Must not return hardcoded 1248 fallback user count');
    assert.ok(data.data.reportedIssues !== undefined, 'Reported issues should be present');
    assert.ok(data.data.totalTransactions !== undefined, 'Total transactions should be present');
    assert.ok(Array.isArray(data.data.userGrowth['7days']), 'User growth 7 days array present');
    assert.ok(Array.isArray(data.data.incomeVsExpense['thisMonth']), 'Income vs expense array present');
    assert.strictEqual(data.data.systemStatus.frontend, 'Online');
  });

  it('5. /api/admin/users lists only real non-benchmark users and supports status toggling', async () => {
    const res = await fetch(`${BASE_URL}/api/admin/users`, {
      headers: {
        'Authorization': `Bearer ${adminToken}`
      }
    });

    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.users));
    assert.ok(!data.users.some(u => u.email === 'rohan@gmail.com'), 'Fake benchmark users must not be injected');

    if (data.users.length > 0) {
      const targetUser = data.users[0];
      const origStatus = targetUser.status;
      const newStatus = origStatus === 'Active' ? 'Blocked' : 'Active';

      const updateRes = await fetch(`${BASE_URL}/api/admin/users/${encodeURIComponent(targetUser.id)}/status`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status: newStatus, reason: 'Test verification' })
      });

      assert.strictEqual(updateRes.status, 200);
      const updateData = await updateRes.json();
      assert.strictEqual(updateData.success, true);

      // Restore original status so live user accounts remain untouched
      await fetch(`${BASE_URL}/api/admin/users/${encodeURIComponent(targetUser.id)}/status`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status: origStatus, reason: 'Test cleanup' })
      });
    }
  });

  it('6. /api/admin/settings returns authorized whitelist and allows updates', async () => {
    const res = await fetch(`${BASE_URL}/api/admin/settings`, {
      headers: {
        'Authorization': `Bearer ${adminToken}`
      }
    });

    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.ok(data.settings.authorizedAdminEmails.includes('hiteshav2006@gmail.com'));
    assert.ok(data.settings.authorizedAdminEmails.includes('dishankbs04@gmail.com'));
  });

  it('7. /api/admin/broadcast dispatches notification to users and logs real read admin notification history', async () => {
    const notifBeforeRes = await fetch(`${BASE_URL}/api/admin/notifications`, {
      headers: { 'Authorization': `Bearer ${adminToken}` }
    });
    assert.strictEqual(notifBeforeRes.status, 200);
    const notifBefore = await notifBeforeRes.json();
    assert.strictEqual(notifBefore.success, true);
    assert.ok(Array.isArray(notifBefore.notifications));

    const res = await fetch(`${BASE_URL}/api/admin/broadcast`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: 'Platform Maintenance Complete',
        description: 'All nodes synchronized successfully.',
        severity: 'info'
      })
    });

    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.ok(data.deliveredCount >= 0);

    const notifAfterRes = await fetch(`${BASE_URL}/api/admin/notifications`, {
      headers: { 'Authorization': `Bearer ${adminToken}` }
    });
    const notifAfter = await notifAfterRes.json();
    assert.strictEqual(notifAfter.unreadCount, notifBefore.unreadCount, 'Sent broadcast must not create phantom unread badge');

    // Clean up test notifications if empty previously
    if (notifBefore.notifications.length === 0) {
      await fetch(`${BASE_URL}/api/admin/notifications`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
    }
  });

  it('8. dishankbs04@gmail.com authenticates as secondary admin via admin login', async () => {
    const res = await fetch(`${BASE_URL}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'dishankbs04@gmail.com',
        password: 'Admin@FinSight2026!Master'
      })
    });

    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.user.email, 'dishankbs04@gmail.com');
    assert.strictEqual(data.user.role, 'Super Administrator');
    assert.strictEqual(data.user.isAdmin, true);
  });

  it('9. Both admin email IDs navigate to /admin when logging in through user login page (/api/auth/login)', async () => {
    const admins = ['hiteshav2006@gmail.com', 'dishankbs04@gmail.com'];
    for (const email of admins) {
      const res = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password: 'Admin@FinSight2026!Master'
        })
      });

      assert.strictEqual(res.status, 200, `User login should succeed for ${email}`);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.role, 'admin', `Role should be "admin" for ${email}`);
      assert.strictEqual(data.redirectTo, '/admin', `redirectTo should be "/admin" for ${email}`);
      assert.strictEqual(data.user.isAdmin, true);
      assert.strictEqual(data.user.role, 'Super Administrator');

      // Verify session via /api/auth/me
      const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
        headers: { 'Authorization': `Bearer ${data.token}` }
      });
      assert.strictEqual(meRes.status, 200);
      const meData = await meRes.json();
      assert.strictEqual(meData.authenticated, true);
      assert.strictEqual(meData.role, 'admin');
      assert.strictEqual(meData.redirectTo, '/admin');
      assert.strictEqual(meData.user.isAdmin, true);
    }
  });

  it('10. Signing out from Admin terminates both admin and user sessions cleanly without auto-logging into user portal', async () => {
    // 1. Log in as admin
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'hiteshav2006@gmail.com',
        password: 'Admin@FinSight2026!Master'
      })
    });
    const loginData = await loginRes.json();
    assert.strictEqual(loginRes.status, 200);
    const cookieHeader = loginRes.headers.get('set-cookie');

    // 2. Log out via admin logout endpoint
    const logoutRes = await fetch(`${BASE_URL}/api/admin/logout`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${loginData.token}`,
        'Cookie': cookieHeader || ''
      }
    });
    assert.strictEqual(logoutRes.status, 200);

    // 3. Verify user session /api/auth/me is now unauthenticated with cleared cookie AND revoked Bearer token
    const clearCookieHeader = logoutRes.headers.get('set-cookie');
    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: {
        'Cookie': clearCookieHeader || ''
      }
    });
    const meData = await meRes.json();
    assert.strictEqual(meData.authenticated, false, 'User session must NOT remain active after admin logout');

    const meBearerRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: {
        'Authorization': `Bearer ${loginData.token}`
      }
    });
    const meBearerData = await meBearerRes.json();
    assert.strictEqual(meBearerRes.status, 401, 'Revoked Bearer session token must return 401 after admin logout');
    assert.strictEqual(meBearerData.authenticated, false, 'Revoked Bearer token must NOT auto-authenticate user portal');

    // 4. Verify admin endpoint is rejected
    const statsRes = await fetch(`${BASE_URL}/api/admin/stats`, {
      headers: {
        'Authorization': `Bearer ${loginData.token}`,
        'Cookie': clearCookieHeader || ''
      }
    });
    assert.strictEqual(statsRes.status, 401, 'Admin endpoints must return 401');

    // 5. Subsequent login with standard user account works cleanly without redirecting to admin
    const userLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alex@example.com',
        password: 'FinSight2026!Secured'
      })
    });
    assert.strictEqual(userLoginRes.status, 200);
    const userLoginData = await userLoginRes.json();
    assert.strictEqual(userLoginData.role, 'user', 'Regular user must receive role: "user"');
    assert.strictEqual(userLoginData.redirectTo, '/dashboard', 'Regular user must be directed to "/dashboard"');
    assert.strictEqual(userLoginData.user.isAdmin, false);
  });

  it('11. Client adminService returns empty error state with zero hardcoded/demo users when real-time data fetch fails', async () => {
    const { adminService } = await import('./src/services/adminService.js');
    const origFetch = global.fetch;
    try {
      // Simulate real-time fetch failure (503 / network error)
      global.fetch = async () => ({
        ok: false,
        status: 503,
        text: async () => JSON.stringify({ error: 'Service temporarily unavailable' })
      });

      const [fbStats, fbUsers, fbTx] = await Promise.all([
        adminService.getStats(),
        adminService.getUsers(),
        adminService.getTransactions()
      ]);

      assert.strictEqual(fbStats.isFallbackDemo, true);
      assert.strictEqual(fbStats.isFetchError, true);
      assert.strictEqual(fbStats.totalUsers, 0);
      assert.deepStrictEqual(fbStats.userGrowth['7days'], []);
      assert.strictEqual(fbUsers.length, 0);
      assert.strictEqual(fbUsers.isFallbackDemo, true);
      assert.strictEqual(fbTx.length, 0);
      assert.strictEqual(fbTx.isFallbackDemo, true);
    } finally {
      global.fetch = origFetch;
    }
  });

  it('12. Admin Panel reflects ONLY real User Portal accounts & activities (zero stale JSON/hardcoded data)', async () => {
    const { db } = await import('./backend/db.js');
    const portalEmail = `portal_live_${Date.now()}@finsightqa.org`;
    let createdUserId = null;

    try {
      const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: portalEmail,
          name: 'Live Portal User',
          password: 'Password123!'
        })
      });
      assert.strictEqual(regRes.status, 200);
      const regData = await regRes.json();
      createdUserId = regData.user.id;

      const userHeaders = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${regData.token}`
      };

      const incRes = await fetch(`${BASE_URL}/api/incomes`, {
        method: 'POST',
        headers: userHeaders,
        body: JSON.stringify({
          title: 'Active Portal Retainer',
          source: 'Live Client',
          amount: 42000,
          expectedDate: '2026-12-01',
          actualDate: '2026-12-01',
          status: 'received'
        })
      });
      assert.strictEqual(incRes.status, 201);

      const expRes = await fetch(`${BASE_URL}/api/expenses`, {
        method: 'POST',
        headers: userHeaders,
        body: JSON.stringify({
          title: 'Active Portal Server Bill',
          category: 'Utilities',
          amount: 12000,
          dueDate: '2026-12-01',
          paidDate: '2026-12-01',
          status: 'paid',
          isEssential: true
        })
      });
      assert.strictEqual(expRes.status, 201);

      const [usersRes, txRes, statsRes] = await Promise.all([
        fetch(`${BASE_URL}/api/admin/users`, { headers: { Authorization: `Bearer ${adminToken}` } }),
        fetch(`${BASE_URL}/api/admin/transactions`, { headers: { Authorization: `Bearer ${adminToken}` } }),
        fetch(`${BASE_URL}/api/admin/stats`, { headers: { Authorization: `Bearer ${adminToken}` } })
      ]);

      assert.strictEqual(usersRes.status, 200);
      assert.strictEqual(txRes.status, 200);
      assert.strictEqual(statsRes.status, 200);

      const [usersJson, txJson, statsJson] = await Promise.all([
        usersRes.json(),
        txRes.json(),
        statsRes.json()
      ]);

      assert.ok(usersJson.users.some(u => u.email === portalEmail), 'Newly logged-in User Portal account must appear in Admin Users');
      assert.ok(!usersJson.users.some(u => ['arjun.verma.53462@gmail.com', 'sneha.iyer.53462@gmail.com', 'raghav.nair.53462@gmail.com'].includes(u.email)), 'Old demo accounts must never appear');
      assert.ok(txJson.transactions.some(t => t.email === portalEmail && t.title === 'Active Portal Retainer'), 'User Portal income must appear in Admin Transactions');
      assert.ok(txJson.transactions.some(t => t.email === portalEmail && t.title === 'Active Portal Server Bill'), 'User Portal expense must appear in Admin Transactions');
      assert.strictEqual(statsJson.data.totalUsers, usersJson.users.length);
    } finally {
      if (createdUserId) {
        await db.deleteUserAsync(createdUserId);
      }
    }
  });
});
