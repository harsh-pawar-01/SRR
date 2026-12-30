import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { attachStrictMonitors, assertNoErrorBanner, assertNoUnexpectedErrors, loadState, waitSettled } from './helpers/strict.js';

function saveRunData(patch) {
  const p = path.resolve('e2e/.auth/run-data.json');
  const cur = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  fs.writeFileSync(p, JSON.stringify({ ...cur, ...patch }, null, 2));
}

test.describe('Public pages & form validation', () => {
  test('all public routes render cleanly on desktop and mobile with 0 errors', async ({ page }) => {
    const mon = attachStrictMonitors(page);
    const routes = ['/', '/about', '/courses', '/faculty', '/gallery', '/testimonials', '/contact', '/admissions', '/halloffame', '/forgot-password', '/login/student', '/login/teacher', '/login/reception', '/login/admin'];

    for (const r of routes) {
      await page.goto(r, { waitUntil: 'domcontentloaded' });
      await waitSettled(page, 300);
      await assertNoErrorBanner(page);
      const info = await page.evaluate(() => ({
        textLen: document.body.innerText.trim().length,
        brokenImgs: [...document.querySelectorAll('img')].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src || i.alt),
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      }));
      expect(info.textLen, `Route ${r} should render content`).toBeGreaterThan(50);
      expect(info.brokenImgs, `Broken images on ${r}`).toEqual([]);
      expect(info.overflow, `Horizontal overflow on desktop ${r}`).toBe(false);
    }

    // Check 404 route renders NotFound page (not blank)
    await page.goto('/does-not-exist-e2e', { waitUntil: 'domcontentloaded' });
    await waitSettled(page, 200);
    await expect(page.getByText(/404|not found/i).first()).toBeVisible();

    // Mobile viewport check
    await page.setViewportSize({ width: 375, height: 812 });
    for (const r of ['/', '/courses', '/admissions', '/contact', '/login/student', '/login/teacher', '/login/reception', '/login/admin']) {
      await page.goto(r, { waitUntil: 'domcontentloaded' });
      await waitSettled(page, 250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      expect(overflow, `Horizontal overflow on mobile ${r}`).toBe(false);
    }

    assertNoUnexpectedErrors(mon);
  });

  test('admissions form rejects invalid phone and saves valid TEST enquiry', async ({ page }) => {
    const { runTag } = loadState();
    const mon = attachStrictMonitors(page);
    await page.goto('/admissions', { waitUntil: 'domcontentloaded' });
    await waitSettled(page, 300);

    // Invalid phone number blocked client-side (no API request)
    const phoneInput = page.getByPlaceholder('e.g. 9822012345');
    await phoneInput.fill('12345');
    await expect(page.getByText(/Mobile number must be exactly 10 digits/i)).toBeVisible();

    const leadName = `TEST E2E Lead ${runTag}`;
    await page.getByPlaceholder('e.g. Atharva Patil').fill(leadName);
    await page.getByPlaceholder('e.g. Ravindra Patil').fill('TEST E2E Parent');
    await phoneInput.fill('9876543210');
    await page.getByPlaceholder('e.g. student@gmail.com').fill(`test_e2e_lead_${runTag}@srr-qa.local`);
    await page.getByPlaceholder('e.g. Shivaji Road, Vita, Sangli').fill('TEST E2E Address, Vita');
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText(/Congratulations/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(leadName)).toBeVisible();

    saveRunData({ leadName });
    assertNoUnexpectedErrors(mon);
  });

  test('contact form validates and submits TEST message to DB', async ({ page }) => {
    const { runTag } = loadState();
    const mon = attachStrictMonitors(page, {
      allowHttp: (res) => res.url().includes('/api/admin/public/contact') && res.status() === 400,
      allowConsole: (txt) => /400|Bad Request/i.test(txt),
    });

    await page.goto('/contact', { waitUntil: 'domcontentloaded' });
    await waitSettled(page, 300);

    // Invalid email/short message should be blocked by browser/backend
    await page.getByPlaceholder('Your Full Name *').fill('TEST E2E Contact');
    await page.getByPlaceholder('Email Address *').fill('bad-email');
    await page.getByPlaceholder('Subject *').fill('TEST E2E');
    await page.getByPlaceholder('Write your message *').fill('TEST E2E inquiry message');
    await page.getByRole('button', { name: /Send Message/i }).click();
    // Should still be on form with no success banner
    await expect(page.getByText(/thank you|received|sent/i)).toHaveCount(0);

    // Valid submission
    await page.getByPlaceholder('Email Address *').fill(`test_e2e_contact_${runTag}@srr-qa.local`);
    await page.getByPlaceholder('Phone (optional)').fill('9876500001');
    await page.getByPlaceholder('Subject *').fill(`TEST E2E Contact ${runTag}`);
    await page.getByRole('button', { name: /Send Message/i }).click();
    await expect(page.locator('.bg-emerald-50')).toBeVisible({ timeout: 10_000 });

    assertNoUnexpectedErrors(mon);
  });

  test('public site links student/teacher/reception/admin login and login pages have no role tabs', async ({ page }) => {
    const mon = attachStrictMonitors(page);

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await waitSettled(page, 250);
    await expect(page.locator('a[href="/login/student"]').first()).toBeVisible();
    await expect(page.locator('footer a[href="/login/teacher"]')).toBeVisible();
    await expect(page.locator('footer a[href="/login/reception"]')).toBeVisible();

    // Verify staff logo dropdown offers Teacher, Reception, and Admin Login (with subtitle) in order
    await page.locator('nav button[title*="Staff Portals" i]').click();
    await waitSettled(page, 200);
    const staffButtons = page.locator('nav').getByRole('button').filter({ hasText: /(Teacher|Reception|Admin) Login/i });
    await expect(staffButtons).toHaveCount(3);
    await expect(staffButtons.nth(0)).toContainText('Teacher Login');
    await expect(staffButtons.nth(1)).toContainText('Reception Login');
    await expect(staffButtons.nth(2)).toContainText('Admin Login');
    await expect(staffButtons.nth(2)).toContainText('Director & Management');

    // Clicking Admin Login navigates to /login/admin
    await staffButtons.nth(2).click();
    await page.waitForURL('**/login/admin', { timeout: 5_000 });
    await expect(page.getByRole('heading', { name: /Admin Sign In/i })).toBeVisible();

    // Mobile menu also includes Admin Login linking to /login/admin
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await waitSettled(page, 250);
    await page.locator('nav button.xl\\:hidden').click();
    await waitSettled(page, 200);
    await expect(page.locator('a[href="/login/admin"]', { hasText: 'Admin Login' })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });

    // Verify each separate login page has NO role tabs
    for (const lp of [
      { url: '/login/student', heading: /Student Sign In/i },
      { url: '/login/teacher', heading: /Teacher Sign In/i },
      { url: '/login/reception', heading: /Receptionist Sign In/i },
      { url: '/login/admin', heading: /Admin Sign In/i },
    ]) {
      await page.goto(lp.url, { waitUntil: 'domcontentloaded' });
      await waitSettled(page, 200);
      await expect(page.getByRole('heading', { name: lp.heading })).toBeVisible();
      // Confirm no role switcher buttons/tabs exist inside main card
      const roleSwitchButtons = page.locator('main button').filter({ hasText: /^(Student|Teacher|Receptionist|Reception|Admin)$/i });
      await expect(roleSwitchButtons, `${lp.url} must have NO role tabs`).toHaveCount(0);
    }

    // Legacy /login?role=... redirects to dedicated page
    await page.goto('/login?role=teacher&expired=1', { waitUntil: 'domcontentloaded' });
    await page.waitForURL('**/login/teacher?expired=1', { timeout: 5_000 });
    await expect(page.getByText(/session has expired/i)).toBeVisible();

    assertNoUnexpectedErrors(mon);
  });

  test('forgot password tab validates mismatch and login expired banner works', async ({ page }) => {
    const mon = attachStrictMonitors(page);
    await page.goto('/forgot-password?role=teacher', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('a[href="/login/teacher"]')).toBeVisible();
    await page.getByRole('button', { name: 'Have a Token' }).click();
    await page.getByPlaceholder('Paste reset token').fill('a'.repeat(24));
    const pwInputs = page.locator('input[type="password"]');
    await pwInputs.nth(0).fill('NewPass1!');
    await pwInputs.nth(1).fill('DifferentPass2!');
    await page.getByRole('button', { name: /Reset Password/i }).click();
    await expect(page.getByText(/Passwords do not match/i)).toBeVisible();

    await page.goto('/login/student?expired=1', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/session has expired/i)).toBeVisible();
    assertNoUnexpectedErrors(mon);
  });
});
