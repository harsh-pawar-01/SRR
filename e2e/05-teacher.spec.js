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
function saveRunData(patch) {
  const p = path.resolve('e2e/.auth/run-data.json');
  const cur = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  fs.writeFileSync(p, JSON.stringify({ ...cur, ...patch }, null, 2));
}

test.describe('Teacher dashboard — all 9 tabs, materials, homework, marks, attendance & syllabus', () => {
  test('all 9 Teacher tabs load with zero console/API/schema errors', async ({ page }) => {
    const mon = attachStrictMonitors(page);
    await injectAuth(page, 'teacher');
    await page.goto('/teacher/physics', { waitUntil: 'domcontentloaded' });
    await waitSettled(page, 600);

    const tabs = ['Batches & Students', 'Attendance', 'Study Materials', 'Homework', 'Tests & Marks', 'Timetable', 'Syllabus', 'Notices / HR', 'Profile & Password'];
    for (const tab of tabs) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await waitSettled(page, 500);
      await assertNoErrorBanner(page);
    }

    assertNoUnexpectedErrors(mon);
  });

  test('Teacher posts remark, marks & edits attendance (Present -> Leave), checks syllabus CRUD', async ({ page }) => {
    const { runTag } = loadState();
    const runData = readRunData();
    const mon = attachStrictMonitors(page);

    await injectAuth(page, 'teacher');
    await page.goto('/teacher/physics', { waitUntil: 'domcontentloaded' });
    await waitSettled(page, 600);

    // 1. Verify assigned batch & student visible, publish remark
    await expect(page.getByText(runData.batchName).first()).toBeVisible();
    await expect(page.getByText('TEST E2E Student').first()).toBeVisible();
    const remarkText = `TEST E2E Remark ${runTag}`;
    await page.locator('textarea').first().fill(remarkText);
    await page.getByRole('button', { name: /Publish Remark/i }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);

    // 2. Attendance: mark Present then edit to Leave (logs attendance_history)
    await page.getByRole('button', { name: 'Attendance', exact: true }).click();
    await waitSettled(page, 500);
    await page.locator('select').first().selectOption(runData.batchId).catch(() => {});
    await waitSettled(page, 400);
    await page.getByRole('button', { name: 'Present', exact: true }).first().click();
    await page.getByRole('button', { name: /Save Attendance/i }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    await page.getByRole('button', { name: 'Leave', exact: true }).first().click();
    await page.getByPlaceholder(/Edit reason/i).fill(`TEST E2E edit ${runTag}`);
    await page.getByRole('button', { name: /Save Attendance/i }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // Confirm attendance_history recorded Present -> Leave
    const histRes = await apiCall('GET', '/api/attendance/history', 'admin');
    expect(histRes.status).toBe(200);
    expect(histRes.json.data.some((h) => h.old_status === 'Present' && h.new_status === 'Leave')).toBe(true);

    // 3. Syllabus UI Add -> Reload -> Persist -> Delete
    await page.getByRole('button', { name: 'Syllabus', exact: true }).click();
    await waitSettled(page, 500);
    const chName = `TEST E2E Chapter ${runTag}`;
    await page.getByPlaceholder(/Add completed .* chapter/i).fill(chName);
    await page.getByRole('button', { name: /^Add$/i }).click();
    await waitSettled(page, 600);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Syllabus', exact: true }).click();
    await waitSettled(page, 600);
    await expect(page.getByText(chName)).toBeVisible();

    const chRow = page.locator('div, li, tr').filter({ hasText: chName }).last();
    await chRow.locator('button').last().click();
    await waitSettled(page, 300);
    const confirmBtn = page.getByRole('button', { name: /Confirm|Delete|Remove/i }).last();
    if (await confirmBtn.count()) await confirmBtn.click();
    await waitSettled(page, 500);
    await expect(page.getByText(chName)).toHaveCount(0);

    saveRunData({ remarkText });
    assertNoUnexpectedErrors(mon);
  });

  test('Teacher uploads study material, creates homework, enters exam marks & submits, sends batch notice', async ({ page }) => {
    const { runTag } = loadState();
    const runData = readRunData();
    const mon = attachStrictMonitors(page);

    await injectAuth(page, 'teacher');
    await page.goto('/teacher/physics', { waitUntil: 'domcontentloaded' });

    // 1. Study Material: video link via UI
    await page.getByRole('button', { name: 'Study Materials', exact: true }).click();
    await waitSettled(page, 500);
    const videoTitle = `TEST E2E Video ${runTag}`;
    await page.getByPlaceholder(/Title/i).first().fill(videoTitle);
    await page.locator('form select').first().selectOption('video_link');
    await page.getByPlaceholder(/https:\/\//i).fill('https://example.com/test-e2e-lecture');
    await page.getByRole('button', { name: /Publish Material/i }).click();
    await waitSettled(page, 700);
    await assertNoErrorBanner(page);
    await expect(page.getByText(videoTitle)).toBeVisible();

    // Also upload real tiny PDF file via UI
    const pdfTitle = `TEST E2E Notes PDF ${runTag}`;
    await page.getByPlaceholder(/Title/i).first().fill(pdfTitle);
    await page.locator('form select').first().selectOption('file');
    await page.locator('form input[type="file"]').setInputFiles({
      name: 'test_e2e_notes.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'),
    });
    await page.getByRole('button', { name: /Publish Material/i }).click();
    await waitSettled(page, 900);
    await assertNoErrorBanner(page);
    await expect(page.getByText(pdfTitle)).toBeVisible();

    // 2. Homework: create assigned to TEST E2E Batch
    await page.getByRole('button', { name: 'Homework', exact: true }).click();
    await waitSettled(page, 500);
    const hwTitle = `TEST E2E Homework ${runTag}`;
    const hwForm = page.locator('form').first();
    await hwForm.locator('input[placeholder*="Title" i], input[type="text"]').first().fill(hwTitle);
    const dueIso = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 16);
    await hwForm.locator('input[type="datetime-local"], input[type="date"]').first().fill(dueIso);
    await hwForm.locator('textarea').first().fill('TEST E2E solve problems 1-5');
    await hwForm.locator('button[type="submit"]').click();
    await waitSettled(page, 700);
    await assertNoErrorBanner(page);
    await expect(page.getByText(hwTitle)).toBeVisible();

    // 3. Tests & Marks: enter marks for TEST E2E Exam & submit for Admin approval
    await page.getByRole('button', { name: 'Tests & Marks', exact: true }).click();
    await waitSettled(page, 500);
    const examCard = page.locator('div').filter({ hasText: runData.examName }).filter({ has: page.getByRole('button', { name: /Enter Marks|Marks/i }) }).last();
    await expect(examCard).toBeVisible();
    await examCard.getByRole('button', { name: /Enter Marks & Remarks/i }).first().click();
    await waitSettled(page, 400);
    await page.getByPlaceholder('Score').first().fill('88');
    await page.getByRole('button', { name: /Save Marks/i }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    const submitCard = page.locator('div').filter({ hasText: runData.examName }).filter({ has: page.getByRole('button', { name: /Submit/i }) }).last();
    await submitCard.getByRole('button', { name: /Submit/i }).first().click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // 4. Timetable: verify Admin-scheduled slot visible
    await page.getByRole('button', { name: 'Timetable', exact: true }).click();
    await waitSettled(page, 500);
    await expect(page.getByText(runData.timetableRoom).first()).toBeVisible();

    // 5. Notices / HR: send batch notice + apply staff leave + check payroll
    await page.getByRole('button', { name: 'Notices / HR', exact: true }).click();
    await waitSettled(page, 500);
    const batchNoticeTitle = `TEST E2E Batch Notice ${runTag}`;
    const nForm = page.locator('form').first();
    await nForm.getByPlaceholder('Title *').fill(batchNoticeTitle);
    const batchCheck = nForm.locator('label').filter({ hasText: runData.batchName }).locator('input[type="checkbox"]');
    await batchCheck.check();
    await nForm.locator('textarea').fill('TEST E2E batch notice body');
    await nForm.locator('button[type="submit"]').click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);
    await expect(page.getByText(batchNoticeTitle)).toBeVisible();

    await page.getByRole('button', { name: /Salary & Slips/i }).click();
    await waitSettled(page, 500);
    await expect(page.getByText(runData.payrollMonth)).toBeVisible();

    // 6. Profile: update qualification and verify after reload
    await page.getByRole('button', { name: 'Profile & Password', exact: true }).click();
    await waitSettled(page, 400);
    const qualVal = `M.Sc. TEST ${runTag}`;
    await page.locator('label').filter({ hasText: 'Qualification' }).locator('input').fill(qualVal);
    await page.getByRole('button', { name: /Save Profile/i }).click();
    await waitSettled(page, 600);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Profile & Password', exact: true }).click();
    await waitSettled(page, 400);
    await expect(page.locator('label').filter({ hasText: 'Qualification' }).locator('input')).toHaveValue(qualVal);

    saveRunData({ videoTitle, pdfTitle, hwTitle, batchNoticeTitle });
    assertNoUnexpectedErrors(mon);
  });
});
