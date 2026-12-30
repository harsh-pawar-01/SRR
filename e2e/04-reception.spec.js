import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {
  attachStrictMonitors,
  assertNoErrorBanner,
  assertNoUnexpectedErrors,
  injectAuth,
  loadState,
  waitSettled,
} from './helpers/strict.js';

function readRunData() {
  return JSON.parse(fs.readFileSync(path.resolve('e2e/.auth/run-data.json'), 'utf8'));
}
function saveRunData(patch) {
  const p = path.resolve('e2e/.auth/run-data.json');
  const cur = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  fs.writeFileSync(p, JSON.stringify({ ...cur, ...patch }, null, 2));
}

test.describe('Reception dashboard — all 8 tabs, conversion, fees, visitors & complaints', () => {
  test('all 8 Reception tabs load with zero console/API/schema errors', async ({ page }) => {
    const mon = attachStrictMonitors(page);
    await injectAuth(page, 'reception');
    await page.goto('/receptionist', { waitUntil: 'domcontentloaded' });
    await waitSettled(page, 600);

    const tabs = ['Dashboard', 'New Admission', 'Enquiries', 'Fee Desk', 'Students & ID Cards', 'Attendance', 'Visitors / Complaints', 'Salary & Slips'];
    for (const tab of tabs) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await waitSettled(page, 500);
      await assertNoErrorBanner(page);
    }

    assertNoUnexpectedErrors(mon);
  });

  test('Reception logs follow-up on TEST enquiry, converts to TEST admission, verifies persistence', async ({ page }) => {
    const { runTag, admittedPassword } = loadState();
    const runData = readRunData();
    const mon = attachStrictMonitors(page);

    await injectAuth(page, 'reception');
    await page.goto('/receptionist', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Enquiries', exact: true }).click();
    await waitSettled(page, 600);

    const leadCard = page.locator('div').filter({ hasText: runData.leadName }).filter({ has: page.getByRole('button', { name: 'Log Follow-Up' }) }).last();
    await expect(leadCard).toBeVisible();
    await leadCard.getByRole('button', { name: 'Log Follow-Up' }).click();
    await waitSettled(page, 300);

    const modalForm = page.locator('form').last();
    await modalForm.locator('select').selectOption('Followed Up');
    await modalForm.getByPlaceholder(/Call summary/i).fill('TEST E2E followed up via Playwright');
    await modalForm.locator('button[type="submit"]').click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);
    await expect(page.getByText('TEST E2E followed up via Playwright').first()).toBeVisible();

    // Convert to admission
    await leadCard.getByRole('button', { name: 'Convert to Admission' }).click();
    await waitSettled(page, 400);

    const admittedUsername = `test_e2e_adm_${runTag}`;
    const admittedName = `TEST E2E Admitted ${runTag}`;
    const form = page.locator('form').first();
    // Fill required fields cleanly using placeholders/inputs
    await form.locator('input').first().fill(admittedName);
    const reqs = form.locator('input[required]');
    const cnt = await reqs.count();
    for (let i = 0; i < cnt; i++) {
      const inp = reqs.nth(i);
      const val = await inp.inputValue();
      if (!val) {
        const type = (await inp.getAttribute('type')) || '';
        const ph = (await inp.getAttribute('placeholder')) || '';
        if (type === 'password') await inp.fill(admittedPassword);
        else if (/username/i.test(ph)) await inp.fill(admittedUsername);
        else if (/college|school/i.test(ph)) await inp.fill('TEST E2E College');
        else if (/phone|mobile/i.test(ph)) await inp.fill('9876543211');
        else if (/address/i.test(ph)) await inp.fill('TEST E2E Addr');
        else await inp.fill(admittedUsername);
      }
    }
    await form.locator('button[type="submit"]').click();
    await waitSettled(page, 900);
    await assertNoErrorBanner(page);

    // Reload and confirm admitted student appears in Students & ID Cards
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Students & ID Cards', exact: true }).click();
    await waitSettled(page, 600);
    await expect(page.getByText(admittedName).first()).toBeVisible();

    saveRunData({ admittedName, admittedUsername });
    assertNoUnexpectedErrors(mon);
  });

  test('Reception collects CASH + UPI fee payments, sends in-app reminder, verifies persistence', async ({ page }) => {
    const mon = attachStrictMonitors(page);
    await injectAuth(page, 'reception');
    await page.goto('/receptionist', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Fee Desk', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // Scope specifically to the freshly created Pending ₹45,000 ledger card for TEST E2E Student
    await page.getByPlaceholder('Search student or ID...').fill('TEST E2E Student');
    await waitSettled(page, 400);
    const pendingCard = page.locator('div.space-y-3').filter({ hasText: 'Net: ₹45,000' }).filter({ hasText: 'Pending' }).first();
    await expect(pendingCard).toBeVisible();

    // Collect ₹10,000 CASH
    await pendingCard.getByRole('button', { name: 'Collect Fee' }).click();
    await waitSettled(page, 250);
    let payForm = page.locator('form').last();
    await payForm.locator('input[type="number"]').fill('10000');
    await payForm.locator('select').selectOption('CASH');
    await payForm.locator('button[type="submit"]').click();
    await waitSettled(page, 800);
    await assertNoErrorBanner(page);

    // Collect ₹5,000 UPI (card is now Partial with Due: ₹35,000)
    const partialCard = page.locator('div.space-y-3').filter({ hasText: 'Net: ₹45,000' }).filter({ hasText: 'Due: ₹35,000' }).first();
    await expect(partialCard).toBeVisible();
    await partialCard.getByRole('button', { name: 'Collect Fee' }).click();
    await waitSettled(page, 250);
    payForm = page.locator('form').last();
    await payForm.locator('input[type="number"]').fill('5000');
    await payForm.locator('select').selectOption('UPI');
    await payForm.locator('button[type="submit"]').click();
    await waitSettled(page, 800);
    await assertNoErrorBanner(page);

    // Reload and verify Paid: ₹15,000 • Due: ₹30,000 persisted in DB!
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Fee Desk', exact: true }).click();
    await page.getByPlaceholder('Search student or ID...').fill('TEST E2E Student');
    await waitSettled(page, 500);
    await expect(page.getByText(/Paid:\s*₹15,000/).first()).toBeVisible();
    await expect(page.getByText(/Due:\s*₹30,000/).first()).toBeVisible();

    // In-app reminder (does NOT send WhatsApp/SMS/email)
    const updatedCard = page.locator('div.space-y-3').filter({ hasText: 'Net: ₹45,000' }).filter({ hasText: 'Due: ₹30,000' }).first();
    await updatedCard.getByRole('button', { name: 'Remind' }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);

    assertNoUnexpectedErrors(mon);
  });

  test('Reception checks in/out TEST visitor and creates/resolves TEST complaint', async ({ page }) => {
    const { runTag } = loadState();
    const mon = attachStrictMonitors(page);
    await injectAuth(page, 'reception');
    await page.goto('/receptionist', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Visitors / Complaints', exact: true }).click();
    await waitSettled(page, 500);

    // Visitor check-in -> check-out
    const visitorName = `TEST E2E Visitor ${runTag}`;
    const vForm = page.locator('form').first();
    await vForm.getByPlaceholder('Visitor Name *').fill(visitorName);
    await vForm.locator('input[placeholder*="Purpose" i]').fill('TEST E2E campus visit');
    await vForm.locator('button[type="submit"]').click();
    await waitSettled(page, 600);
    await expect(page.getByText(visitorName)).toBeVisible();
    const vRow = page.locator('div').filter({ hasText: visitorName }).filter({ has: page.getByRole('button', { name: /Check Out/i }) }).last();
    await vRow.getByRole('button', { name: /Check Out/i }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);

    // Complaint create -> resolve
    await page.getByRole('button', { name: /^Complaints \(/ }).click();
    await waitSettled(page, 400);
    const subj = `TEST E2E Complaint ${runTag}`;
    const cForm = page.locator('form').first();
    await cForm.locator('input[placeholder*="Name" i]').first().fill(`TEST E2E Parent ${runTag}`);
    await cForm.locator('input[placeholder*="Subject" i]').fill(subj);
    await cForm.locator('textarea').fill('TEST E2E complaint details');
    await cForm.locator('button[type="submit"]').click();
    await waitSettled(page, 600);
    await expect(page.getByText(subj)).toBeVisible();
    const cRow = page.locator('div').filter({ hasText: subj }).filter({ has: page.getByRole('button', { name: /Resolve/i }) }).last();
    await cRow.getByRole('button', { name: /Resolve/i }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);

    assertNoUnexpectedErrors(mon);
  });
});
