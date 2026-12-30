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
  apiCall,
} from './helpers/strict.js';

function readRunData() {
  return JSON.parse(fs.readFileSync(path.resolve('e2e/.auth/run-data.json'), 'utf8'));
}

const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];

test.describe('Cross-role propagation & Student dashboard — all 9 tabs', () => {
  test('Admin approves & publishes TEST exam submitted by Teacher', async ({ page }) => {
    const runData = readRunData();
    const mon = attachStrictMonitors(page);

    await injectAuth(page, 'admin');
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Exams & Grades', exact: true }).click();
    await waitSettled(page, 500);

    const card = page.locator('div').filter({ hasText: runData.examName }).filter({ has: page.getByRole('button', { name: /Approve/i }) }).last();
    if (await card.count()) {
      await card.getByRole('button', { name: /Approve/i }).first().click();
      await waitSettled(page, 500);
    }
    const pubCard = page.locator('div').filter({ hasText: runData.examName }).filter({ has: page.getByRole('button', { name: /Publish/i }) }).last();
    await pubCard.getByRole('button', { name: /Publish/i }).first().click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);

    // Reload and confirm Published status persisted
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Exams & Grades', exact: true }).click();
    await waitSettled(page, 500);
    await expect(page.getByText(runData.examName)).toBeVisible();
    await expect(page.locator('div').filter({ hasText: runData.examName }).getByText('Published').first()).toBeVisible();

    assertNoUnexpectedErrors(mon);
  });

  test('Student verifies all 9 tabs and cross-role data (attendance, timetable, materials, exam, fees, notices)', async ({ page }) => {
    const runData = readRunData();
    const mon = attachStrictMonitors(page);

    await injectAuth(page, 'student');
    await page.goto('/student', { waitUntil: 'domcontentloaded' });
    await waitSettled(page, 700);
    await assertNoErrorBanner(page);

    // Overview cross-role checks
    await expect(page.getByText(runData.batchName).first()).toBeVisible();
    await expect(page.getByText('88%').first()).toBeVisible();
    await expect(page.getByText(/₹30,000/).first()).toBeVisible();
    await expect(page.getByText(runData.remarkText).first()).toBeVisible();
    await expect(page.getByText('Leave').first()).toBeVisible();

    // Courses & Teachers
    await page.getByRole('button', { name: 'Courses & Teachers', exact: true }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);
    await expect(page.getByText(runData.courseName).first()).toBeVisible();
    await expect(page.getByText('TEST E2E Teacher').first()).toBeVisible();

    // Timetable
    await page.getByRole('button', { name: 'Timetable', exact: true }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);
    await expect(page.getByText(runData.timetableRoom).first()).toBeVisible();

    // Study Materials
    await page.getByRole('button', { name: 'Study Materials', exact: true }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);
    await expect(page.getByText(runData.videoTitle).first()).toBeVisible();
    await expect(page.getByText(runData.pdfTitle).first()).toBeVisible();

    // Homework submit -> Teacher grades -> Student verifies after reload!
    await page.getByRole('button', { name: 'Homework', exact: true }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);
    const hwCard = page.locator('div').filter({ hasText: runData.hwTitle }).filter({ has: page.getByRole('button', { name: /Submit Work|Resubmit/i }) }).last();
    await hwCard.getByRole('button', { name: /Submit Work|Resubmit/i }).click();
    await waitSettled(page, 300);
    await page.locator('form textarea').last().fill('TEST E2E homework solution');
    await page.locator('form button[type="submit"]').last().click();
    await waitSettled(page, 700);
    await assertNoErrorBanner(page);

    // Teacher grades submission via API so we verify round-trip cross-role immediately on UI reload
    const hwList = await apiCall('GET', '/api/assignments', 'teacher');
    const hw = hwList.json.data.find((a) => a.title === runData.hwTitle);
    const subs = await apiCall('GET', `/api/assignments/${hw.id}/submissions`, 'teacher');
    const gradeRes = await apiCall('PATCH', `/api/assignments/submissions/${subs.json.data[0].id}`, 'teacher', {
      marksObtained: 18,
      feedback: 'TEST E2E great work',
      status: 'Graded',
    });
    expect(gradeRes.status).toBe(200);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Homework', exact: true }).click();
    await waitSettled(page, 600);
    await expect(page.getByText(/18\s*\/\s*20/).first()).toBeVisible();
    await expect(page.getByText('TEST E2E great work').first()).toBeVisible();

    // Exams & Report Card
    await page.getByRole('button', { name: 'Exams & Report Card', exact: true }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);
    await expect(page.getByText(runData.examName).first()).toBeVisible();

    // Fees & Receipts
    await page.getByRole('button', { name: 'Fees & Receipts', exact: true }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);
    await expect(page.getByText(/₹45,000/).first()).toBeVisible();
    await expect(page.getByText(/₹15,000/).first()).toBeVisible();
    await expect(page.getByText(/₹30,000/).first()).toBeVisible();

    assertNoUnexpectedErrors(mon);
  });

  test('Student Connect (notices, leave, message, feedback) & Profile persist after reload', async ({ page }) => {
    const { runTag } = loadState();
    const runData = readRunData();
    const mon = attachStrictMonitors(page);

    await injectAuth(page, 'student');
    await page.goto('/student', { waitUntil: 'domcontentloaded' });
    const connectTab = page.getByRole('button', { name: 'Connect & Leave', exact: true });
    await expect(connectTab).toBeVisible({ timeout: 25_000 });
    await connectTab.click();
    await waitSettled(page, 500);

    // Notices from BOTH Admin and Teacher visible
    await expect(page.getByText(runData.adminNoticeTitle).first()).toBeVisible();
    await expect(page.getByText(runData.batchNoticeTitle).first()).toBeVisible();

    // Leave Request
    await page.getByRole('button', { name: 'Leave Requests', exact: true }).click();
    await waitSettled(page, 300);
    const lForm = page.locator('form').first();
    await lForm.locator('input[type="date"]').nth(0).fill(tomorrow);
    await lForm.locator('input[type="date"]').nth(1).fill(tomorrow);
    await lForm.locator('textarea').fill(`TEST E2E Leave ${runTag}`);
    await lForm.locator('button[type="submit"]').click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);
    await expect(page.getByText(`TEST E2E Leave ${runTag}`)).toBeVisible();

    // Message to Reception
    await page.getByRole('button', { name: /Contact Teacher/i }).click();
    await waitSettled(page, 300);
    const mForm = page.locator('form').first();
    await mForm.locator('input[type="text"], input:not([type])').first().fill(`TEST E2E Msg ${runTag}`);
    await mForm.locator('textarea').fill('TEST E2E message body');
    await mForm.locator('button[type="submit"]').click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);
    await expect(page.getByText(`TEST E2E Msg ${runTag}`)).toBeVisible();

    // Feedback
    await page.getByRole('button', { name: 'Feedback', exact: true }).click();
    await waitSettled(page, 300);
    const fForm = page.locator('form').first();
    await fForm.locator('textarea').fill(`TEST E2E Feedback ${runTag}`);
    await fForm.locator('button[type="submit"]').click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // Profile update persists across reload
    await page.getByRole('button', { name: 'Profile & Password', exact: true }).click();
    await waitSettled(page, 400);
    const newAddr = `TEST E2E Updated Addr ${runTag}`;
    const addrInput = page.locator('label').filter({ hasText: /^Address$/ }).locator('input');
    await addrInput.fill(newAddr);
    await page.getByRole('button', { name: /Update Contact Info/i }).click();
    await waitSettled(page, 600);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Profile & Password', exact: true }).click();
    await waitSettled(page, 400);
    await expect(page.locator('label').filter({ hasText: /^Address$/ }).locator('input')).toHaveValue(newAddr);

    // Verify password mismatch validation client-side (no hardcoded real password needed)
    const { accounts } = loadState();
    const stuPw = accounts.find((a) => a.role === 'student').password;
    const pwInputs = page.locator('input[type="password"]');
    await pwInputs.nth(0).fill(stuPw);
    await pwInputs.nth(1).fill('NewPass123!');
    await pwInputs.nth(2).fill('Mismatch456!');
    await page.getByRole('button', { name: /Update Password|Change Password/i }).click();
    await waitSettled(page, 300);
    await expect(page.getByText(/do not match/i)).toBeVisible();

    assertNoUnexpectedErrors(mon);
  });
});
