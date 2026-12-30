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

function saveRunData(patch) {
  const p = path.resolve('e2e/.auth/run-data.json');
  const cur = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  fs.writeFileSync(p, JSON.stringify({ ...cur, ...patch }, null, 2));
}

const today = new Date().toISOString().split('T')[0];
const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];

test.describe('Admin dashboard — every tab, CRUD, clash blocking & persistence', () => {
  test('all 10 Admin tabs load with zero console/API/schema errors', async ({ page }) => {
    const mon = attachStrictMonitors(page);
    await injectAuth(page, 'admin');
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await waitSettled(page, 600);

    const tabs = [
      'Overview & Reports',
      'Students',
      'Courses & Batches',
      'Attendance',
      'Exams & Grades',
      'Timetable',
      'Notices',
      'Fees & Finance',
      'Accounts & Logs',
      'Settings & CMS',
    ];

    for (const tab of tabs) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await waitSettled(page, 500);
      await assertNoErrorBanner(page);
    }

    assertNoUnexpectedErrors(mon);
  });

  test('Admin creates TEST course, subject, batch, assigns teacher & student, verifies reload', async ({ page }) => {
    const { runTag, users, studentProfile } = loadState();
    const mon = attachStrictMonitors(page);
    await injectAuth(page, 'admin');
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Courses & Batches', exact: true }).click();
    await waitSettled(page, 500);

    const courseCode = `TEST-C-${runTag}`;
    const courseName = `TEST E2E Course ${runTag}`;
    await page.locator('form input').nth(0).fill(courseCode);
    await page.locator('form input').nth(1).fill(courseName);
    await page.locator('form button[type="submit"]').click();
    await waitSettled(page, 600);
    await expect(page.getByText(courseName)).toBeVisible();

    // Reload to confirm DB persistence
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Courses & Batches', exact: true }).click();
    await waitSettled(page, 500);
    await expect(page.getByText(courseName)).toBeVisible();

    // Create TEST subject & batch via UI sub-tabs (exact prefixes avoid matching main nav tab 'Courses & Batches')
    await page.getByRole('button', { name: /^Subjects \(/ }).click();
    await waitSettled(page, 300);
    const subjectName = `TEST Physics ${runTag}`;
    await page.getByPlaceholder('Code (e.g. PHY)').fill(`TEST-S-${runTag}`);
    await page.getByPlaceholder('Subject Name *').fill(subjectName);
    await page.getByRole('button', { name: 'Add Subject' }).click();
    await waitSettled(page, 500);
    await expect(page.getByText(subjectName)).toBeVisible();

    await page.getByRole('button', { name: /^Batches & Assignments \(/ }).click();
    await waitSettled(page, 400);
    const batchName = `TEST E2E Batch ${runTag}`;
    await page.getByPlaceholder('Batch Code (e.g. JEE11-M)').fill(`TEST-B-${runTag}`);
    await page.getByPlaceholder('Batch Name *').fill(batchName);
    await page.locator('form select').first().selectOption({ label: courseName }).catch(async () => {
      const cRes = await apiCall('GET', '/api/academics/courses', 'admin');
      const found = (cRes.json.data || []).find((c) => c.code === courseCode);
      await page.locator('form select').first().selectOption(found.id);
    });
    await page.getByPlaceholder('Classroom (e.g. Hall A)').fill(`TEST-R-${runTag}`);
    await page.getByRole('button', { name: 'Create Batch' }).click();
    await waitSettled(page, 600);
    await expect(page.getByText(batchName)).toBeVisible();

    // Fetch created IDs and link TEST teacher & TEST student
    const cRes = await apiCall('GET', '/api/academics/courses', 'admin');
    const bRes = await apiCall('GET', '/api/academics/batches', 'admin');
    const course = cRes.json.data.find((c) => c.code === courseCode);
    const batch = bRes.json.data.find((b) => b.name === batchName);
    expect(course?.id).toBeTruthy();
    expect(batch?.id).toBeTruthy();

    await apiCall('POST', `/api/academics/batches/${batch.id}/teachers`, 'admin', {
      teacherId: users.teacher.id,
      subjectName: 'Physics',
    });
    await apiCall('POST', `/api/academics/batches/${batch.id}/students`, 'admin', {
      studentIds: [studentProfile.id],
    });
    await apiCall('PATCH', `/api/students/${studentProfile.id}`, 'admin', {
      courseId: course.id,
      batchId: batch.id,
    });

    // Verify Admin -> Students shows students -> courses & batch cleanly with 0 errors
    await page.getByRole('button', { name: 'Students', exact: true }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);
    await page.getByPlaceholder(/Search name/i).fill('TEST E2E Student');
    await waitSettled(page, 500);
    await expect(page.locator('table').getByText(courseCode).first()).toBeVisible();

    saveRunData({ courseId: course.id, courseCode, courseName, batchId: batch.id, batchName });
    assertNoUnexpectedErrors(mon);
  });

  test('Admin schedules TEST timetable slot, blocks clash (409), creates & deletes holiday', async ({ page }) => {
    const runData = JSON.parse(fs.readFileSync(path.resolve('e2e/.auth/run-data.json'), 'utf8'));
    const { runTag, users } = loadState();
    const mon = attachStrictMonitors(page, {
      allowHttp: (res) => res.url().includes('/api/timetable') && res.status() === 409,
      allowConsole: (txt) => /409|Conflict/i.test(txt),
    });

    await injectAuth(page, 'admin');
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Timetable', exact: true }).click();
    await waitSettled(page, 500);

    const slotForm = page.locator('form').first();
    const room = `TEST-Room-${runTag}`;
    await slotForm.locator('select').nth(0).selectOption(runData.batchId);
    await slotForm.locator('select').nth(1).selectOption(users.teacher.id);
    await slotForm.locator('input[list="tt-subjects"]').fill('Physics');
    await slotForm.locator('select').nth(2).selectOption('Tuesday');
    await slotForm.locator('input[type="time"]').nth(0).fill('14:00');
    await slotForm.locator('input[type="time"]').nth(1).fill('15:00');
    await slotForm.getByPlaceholder('Classroom *').fill(room);
    await slotForm.getByRole('button', { name: /Add Slot/i }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);
    await expect(page.getByText(room).first()).toBeVisible();

    // Overlapping clash attempt -> must show clash error banner and be blocked by 409
    await slotForm.locator('input[type="time"]').nth(0).fill('14:30');
    await slotForm.locator('input[type="time"]').nth(1).fill('15:30');
    await slotForm.getByRole('button', { name: /Add Slot/i }).click();
    await waitSettled(page, 500);
    await expect(page.getByText(/clash/i).first()).toBeVisible();

    // Holiday create & delete
    const holidayTitle = `TEST E2E Holiday ${runTag}`;
    const hForm = page.locator('form').nth(1);
    await hForm.locator('input[type="text"], input:not([type])').first().fill(holidayTitle);
    await hForm.locator('input[type="date"]').first().fill(nextWeek);
    await hForm.locator('button[type="submit"]').click();
    await waitSettled(page, 500);
    await expect(page.getByText(holidayTitle)).toBeVisible();

    const hRow = page
      .locator('div, li, tr')
      .filter({ hasText: holidayTitle })
      .filter({ has: page.locator('button') })
      .last();
    await hRow.locator('button').last().click();
    await waitSettled(page, 400);
    await expect(page.getByText(holidayTitle)).toHaveCount(0);

    saveRunData({ timetableRoom: room });
    assertNoUnexpectedErrors(mon);
  });

  test('Admin creates TEST exam, notice, fee ledger + installment, CMS item, and verifies backup/logs', async ({ page }) => {
    const runData = JSON.parse(fs.readFileSync(path.resolve('e2e/.auth/run-data.json'), 'utf8'));
    const { runTag, studentProfile, users } = loadState();
    const mon = attachStrictMonitors(page);
    await injectAuth(page, 'admin');
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });

    // 1. Create TEST Exam
    const examName = `TEST E2E Exam ${runTag}`;
    const exRes = await apiCall('POST', '/api/exams', 'admin', {
      name: examName,
      term: 'Term 1',
      course_id: runData.courseId,
      batch_id: runData.batchId,
      subject_name: 'Physics',
      exam_date: today,
      max_marks: 100,
      passing_marks: 35,
      classroom: runData.timetableRoom,
    });
    expect(exRes.status).toBe(201);
    await page.getByRole('button', { name: 'Exams & Grades', exact: true }).click();
    await waitSettled(page, 500);
    await expect(page.getByText(examName)).toBeVisible();

    // 2. Publish TEST Admin Notice via UI
    await page.getByRole('button', { name: 'Notices', exact: true }).click();
    await waitSettled(page, 400);
    const noticeTitle = `TEST E2E Admin Notice ${runTag}`;
    await page.getByPlaceholder('Notice Title *').fill(noticeTitle);
    await page.getByPlaceholder('Notice message body *').fill('TEST E2E notice body for all users');
    await page.locator('input[type="date"]').fill(nextWeek);
    await page.getByRole('button', { name: /Publish Notice/i }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);
    await expect(page.getByText(noticeTitle)).toBeVisible();

    // 3. Create TEST Fee Ledger (₹50,000 - ₹5,000 scholarship = ₹45,000 net) + installment
    const feeRes = await apiCall('POST', '/api/fees', 'admin', {
      studentId: studentProfile.id,
      totalAmount: 50000,
      scholarshipAmount: 5000,
      scholarshipReason: 'TEST E2E Merit',
      lateFeeAmount: 0,
      dueDate: nextWeek,
      courseId: runData.courseId,
      batchId: runData.batchId,
      notes: `TEST E2E Fee ${runTag}`,
      installments: [{ title: `TEST E2E Inst 1 ${runTag}`, amount: 20000, dueDate: nextWeek }],
    });
    expect(feeRes.status).toBe(201);
    await page.getByRole('button', { name: 'Fees & Finance', exact: true }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);
    await expect(page.getByText('TEST E2E Student').first()).toBeVisible();

    // 4. Create TEST Payroll for TEST E2E Teacher & check Accounts/Logs tabs
    const prRes = await apiCall('POST', '/api/staff/payroll', 'admin', {
      user_id: users.teacher.id,
      month_year: `TEST-${runTag}`,
      basic_salary: 35000,
      allowances: 2500,
      deductions: 500,
      status: 'Pending',
    });
    expect([200, 201]).toContain(prRes.status);
    await page.getByRole('button', { name: 'Accounts & Logs', exact: true }).click();
    await waitSettled(page, 400);
    await page.getByRole('button', { name: /Activity Logs/i }).click();
    await waitSettled(page, 500);
    await assertNoErrorBanner(page);

    // 5. Settings & CMS: create & delete TEST content item via UI
    await page.getByRole('button', { name: 'Settings & CMS', exact: true }).click();
    await waitSettled(page, 400);
    await page.getByRole('button', { name: /Website Content CMS/i }).click();
    await waitSettled(page, 400);
    const cmsTitle = `TEST E2E CMS ${runTag}`;
    await page.locator('form input[placeholder*="Title" i], form input').first().fill(cmsTitle);
    await page.locator('form button[type="submit"]').click();
    await waitSettled(page, 500);
    await expect(page.getByText(cmsTitle)).toBeVisible();
    // Delete it immediately (match outer card div containing the Published/Draft & trash buttons)
    const cRow = page
      .locator('div')
      .filter({ hasText: cmsTitle })
      .filter({ has: page.getByRole('button', { name: /^(Published|Draft)$/i }) })
      .last();
    await cRow.locator('button').last().click();
    await waitSettled(page, 400);
    await assertNoErrorBanner(page);

    // Backup tab renders cleanly
    await page.getByRole('button', { name: /Database Backup/i }).click();
    await waitSettled(page, 300);
    await assertNoErrorBanner(page);

    saveRunData({ examId: exRes.json.data.id, examName, adminNoticeTitle: noticeTitle, feeId: feeRes.json.data.id, payrollMonth: `TEST-${runTag}` });
    assertNoUnexpectedErrors(mon);
  });
});
