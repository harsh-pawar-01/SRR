import { test, expect } from '@playwright/test';
import { attachStrictMonitors, assertNoUnexpectedErrors, injectAuth, loadState, waitSettled, apiCall } from './helpers/strict.js';

const PORTALS = [
  { id: 'student', loginPath: '/login/student', route: '/student' },
  { id: 'teacher', loginPath: '/login/teacher', route: '/teacher/physics' },
  { id: 'reception', loginPath: '/login/reception', route: '/receptionist' },
  { id: 'admin', loginPath: '/login/admin', route: '/admin' },
];

test.describe('Authentication, 16-combo separate login pages & direct access protection', () => {
  test('wrong password is rejected with no session created', async ({ page }) => {
    const { accounts } = loadState();
    const adminAcc = accounts.find((a) => a.role === 'admin');
    const mon = attachStrictMonitors(page, {
      allowHttp: (res) => res.url().includes('/api/auth/login') && res.status() === 401,
      allowConsole: (txt) => /401|Unauthorized/i.test(txt),
    });

    await page.goto('/login/admin', { waitUntil: 'domcontentloaded' });
    await page.locator('input[type="text"]').fill(adminAcc.username);
    await page.locator('input[type="password"]').fill('DefinitelyWrong!99');
    await page.locator('button[type="submit"]').click();
    await waitSettled(page, 400);

    await expect(page.getByText(/Invalid username or password/i)).toBeVisible();
    const token = await page.evaluate(() => localStorage.getItem('srr_token'));
    expect(token).toBeNull();
    expect(page.url()).toContain('/login/admin');
    assertNoUnexpectedErrors(mon);
  });

  test('all 16 account × separate login page combinations allow only the 4 matching logins', async ({ page }) => {
    const { accounts } = loadState();
    const mon = attachStrictMonitors(page, {
      allowHttp: (res) => res.url().includes('/api/auth/login') && res.status() === 403,
      allowConsole: (txt) => /403|Forbidden/i.test(txt),
    });

    for (const acc of accounts) {
      for (const portal of PORTALS) {
        await page.goto(portal.loginPath, { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => localStorage.clear());
        await page.locator('input[type="text"]').fill(acc.username);
        await page.locator('input[type="password"]').fill(acc.password);
        await page.locator('button[type="submit"]').click();
        if (portal.id === acc.role) {
          await page.waitForURL(`**${portal.route}**`, { timeout: 10_000 });
          const token = await page.evaluate(() => localStorage.getItem('srr_token'));
          expect(token, `${acc.role} on ${portal.loginPath} must receive token`).toBeTruthy();
        } else {
          await expect(page.getByText(/Access denied/i)).toBeVisible({ timeout: 10_000 });
          const token = await page.evaluate(() => localStorage.getItem('srr_token'));
          expect(token, `${acc.role} on ${portal.loginPath} must NOT receive token`).toBeNull();
          expect(page.url(), `${acc.role} on ${portal.loginPath} must stay on ${portal.loginPath}`).toContain(portal.loginPath);
        }
      }
    }

    assertNoUnexpectedErrors(mon);
  });

  test('logout and unauthenticated protected-route redirects land on the matching login page', async ({ page }) => {
    const mon = attachStrictMonitors(page);

    for (const portal of PORTALS) {
      // Unauthenticated protected route -> matching /login/<role>
      await page.goto(portal.loginPath, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => localStorage.clear());
      await page.goto(portal.route, { waitUntil: 'domcontentloaded' });
      await page.waitForURL(`**${portal.loginPath}**`, { timeout: 10_000 });
      expect(page.url()).toContain(portal.loginPath);

      // Authenticated logout -> matching /login/<role>
      await injectAuth(page, portal.id);
      await page.goto(portal.route, { waitUntil: 'domcontentloaded' });
      await waitSettled(page, 400);
      await page.getByRole('button', { name: /Logout/i }).click();
      await page.waitForURL(`**${portal.loginPath}**`, { timeout: 10_000 });
      expect(page.url()).toContain(portal.loginPath);

      // Forgot Password link carries ?role=<role> and points back to matching /login/<role>
      await page.locator(`a[href="/forgot-password?role=${portal.id}"]`).click();
      await page.waitForURL(`**/forgot-password?role=${portal.id}**`, { timeout: 10_000 });
      await expect(page.locator(`a[href="${portal.loginPath}"]`)).toBeVisible();
    }

    assertNoUnexpectedErrors(mon);
  });

  test('direct URL navigation to unauthorized dashboards is redirected', async ({ page }) => {
    const mon = attachStrictMonitors(page);

    const matrix = [
      { role: 'student', home: '/student', blocked: ['/admin', '/teacher/physics', '/receptionist'] },
      { role: 'teacher', home: '/teacher/physics', blocked: ['/admin', '/student', '/receptionist'] },
      { role: 'reception', home: '/receptionist', blocked: ['/admin', '/student', '/teacher/physics'] },
    ];

    for (const row of matrix) {
      await injectAuth(page, row.role);
      for (const target of row.blocked) {
        await page.goto(target, { waitUntil: 'domcontentloaded' });
        await page.waitForURL(`**${row.home}**`, { timeout: 10_000 });
        expect(page.url(), `${row.role} visiting ${target} must redirect to ${row.home}`).toContain(row.home);
      }
    }

    assertNoUnexpectedErrors(mon);
  });

  test('direct backend API calls enforce authentication and role authorization', async () => {
    const checks = [
      ['unauth /api/users', 'GET', '/api/users', null, 401],
      ['unauth /api/syllabus/11th', 'GET', '/api/syllabus/11th', null, 401],
      ['student -> /api/users', 'GET', '/api/users', 'student', 403],
      ['teacher -> /api/users', 'GET', '/api/users', 'teacher', 403],
      ['reception -> /api/users', 'GET', '/api/users', 'reception', 403],
      ['student -> /api/admin/analytics', 'GET', '/api/admin/analytics', 'student', 403],
      ['teacher -> /api/admin/backup', 'GET', '/api/admin/backup', 'teacher', 403],
      ['reception -> /api/admin/backup', 'GET', '/api/admin/backup', 'reception', 403],
      ['teacher -> /api/fees', 'GET', '/api/fees', 'teacher', 403],
      ['student -> /api/reception/overview', 'GET', '/api/reception/overview', 'student', 403],
      ['teacher -> /api/reception/overview', 'GET', '/api/reception/overview', 'teacher', 403],
      ['student -> /api/students', 'GET', '/api/students', 'student', 403],
      ['teacher -> /api/student-portal/academics', 'GET', '/api/student-portal/academics', 'teacher', 403],
      ['reception -> /api/student-portal/academics', 'GET', '/api/student-portal/academics', 'reception', 403],
      ['admin -> /api/student-portal/academics', 'GET', '/api/student-portal/academics', 'admin', 403],
      ['student -> /api/consultations', 'GET', '/api/consultations', 'student', 403],
      ['teacher -> /api/consultations', 'GET', '/api/consultations', 'teacher', 403],
      ['student -> POST /api/academics/courses', 'POST', '/api/academics/courses', 'student', 403],
      ['teacher -> POST /api/academics/courses', 'POST', '/api/academics/courses', 'teacher', 403],
      ['reception -> POST /api/notices', 'POST', '/api/notices', 'reception', 403],
      ['student -> POST /api/notices', 'POST', '/api/notices', 'student', 403],
      ['missing expectedRole -> /api/auth/login', 'POST', '/api/auth/login', null, 400],
      ['invalid course payload -> 400', 'POST', '/api/academics/courses', 'admin', 400],
    ];

    for (const [label, method, endpoint, role, expected] of checks) {
      const body = method === 'POST' ? (endpoint.includes('login') ? { username: 'x', password: 'y' } : {}) : undefined;
      const res = await apiCall(method, endpoint, role, body);
      expect(res.status, `${label} expected ${expected} got ${res.status}`).toBe(expected);
    }
  });
});
