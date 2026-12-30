import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as XLSX from 'xlsx';
import {
  attachStrictMonitors,
  assertNoErrorBanner,
  assertNoUnexpectedErrors,
  injectAuth,
  loadState,
  waitSettled,
  apiCall,
} from './helpers/strict.js';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

function readRunData() {
  return JSON.parse(fs.readFileSync(path.resolve('e2e/.auth/run-data.json'), 'utf8'));
}

function readServerEnv() {
  const env = {};
  for (const line of fs.readFileSync(path.resolve('server/.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return env;
}

async function expireResetTokenForTestUser(userId, username) {
  if (!username.startsWith('test_')) throw new Error('Refusing to mutate non-TEST user reset tokens');
  const env = readServerEnv();
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const pastIso = new Date(Date.now() - 3600_000).toISOString();
  const r = await fetch(`${base}/rest/v1/password_reset_tokens?user_id=eq.${userId}&used_at=is.null`, {
    method: 'PATCH',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ expires_at: pastIso }),
  });
  if (!r.ok) throw new Error(`Failed to expire TEST reset token: ${r.status}`);
}

// Valid minimal 1x1 PNG buffer (68 bytes)
const DUMMY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const DUMMY_PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

test.describe('Extended E2E — downloads, uploads, approvals, deactivation & password reset', () => {
  test('1. Fee receipt PDF, ID card PDF, Report card PDF, and Excel export contain real TEST data', async ({ page }) => {
    const runData = readRunData();
    const mon = attachStrictMonitors(page);

    // 1a. Fee Receipt PDF (Student > Fees & Receipts)
    await injectAuth(page, 'student');
    await page.goto('/student', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Fees & Receipts', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    const [receiptDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /PDF Receipt/i }).first().click(),
    ]);
    const receiptPath = await receiptDl.path();
    const receiptBuf = fs.readFileSync(receiptPath);
    expect(receiptBuf.length).toBeGreaterThan(500);
    const receiptParsed = await pdfParse(receiptBuf);
    const receiptText = receiptParsed.text;
    expect(receiptText).toContain('TEST E2E Student');
    expect(receiptText).toContain('TEST-E2E-0001');
    expect(receiptText).toContain('45,000');
    expect(receiptText).toContain('15,000');
    expect(receiptText).toContain('30,000');

    // 1b. Report Card PDF (Student > Exams & Report Card)
    await page.getByRole('button', { name: 'Exams & Report Card', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    const [rcDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download Report Card/i }).click(),
    ]);
    const rcPath = await rcDl.path();
    const rcBuf = fs.readFileSync(rcPath);
    expect(rcBuf.length).toBeGreaterThan(500);
    const rcText = (await pdfParse(rcBuf)).text;
    expect(rcText).toContain('TEST E2E Student');
    expect(rcText).toContain('TEST-E2E-0001');
    expect(rcText).toContain(runData.examName);
    expect(rcText).toContain('88');
    expect(rcText).toContain('100');

    // 1c. ID Card PDF (Reception > Students & ID Cards)
    await injectAuth(page, 'reception');
    await page.goto('/receptionist', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Students & ID Cards', exact: true }).click();
    await waitSettled(page, 600);
    await page.getByPlaceholder('Search name, ID, phone...').fill('TEST E2E Student');
    await waitSettled(page, 500);

    const stCard = page.locator('div').filter({ hasText: 'TEST-E2E-0001' }).filter({ has: page.getByRole('button', { name: 'ID Card', exact: true }) }).last();
    const [idDl] = await Promise.all([
      page.waitForEvent('download'),
      stCard.getByRole('button', { name: 'ID Card', exact: true }).click(),
    ]);
    const idPath = await idDl.path();
    const idBuf = fs.readFileSync(idPath);
    expect(idBuf.length).toBeGreaterThan(500);
    const idText = (await pdfParse(idBuf)).text;
    expect(idText).toContain('TEST E2E Student');
    expect(idText).toContain('TEST-E2E-0001');
    expect(idText).toContain('11th');

    // 1d. Excel Export (.xlsx) (Admin > Students)
    await injectAuth(page, 'admin');
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Students', exact: true }).click();
    await waitSettled(page, 600);
    await page.getByPlaceholder(/Search name/i).fill('TEST E2E Student');
    await waitSettled(page, 500);

    const [xlsxDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Excel', exact: true }).click(),
    ]);
    const xlsxPath = await xlsxDl.path();
    const xlsxBuf = fs.readFileSync(xlsxPath);
    expect(xlsxBuf.length).toBeGreaterThan(100);
    const wb = XLSX.read(xlsxBuf, { type: 'buffer' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
    const match = rows.find((r) => r.StudentID === 'TEST-E2E-0001');
    expect(match, 'Excel must contain TEST E2E Student row').toBeTruthy();
    expect(match.Name).toBe('TEST E2E Student');
    expect(match.Class).toBe('11th');
    expect(match.Course).toBe(runData.courseName);
    expect(match.Batch).toBe(runData.batchName);

    assertNoUnexpectedErrors(mon);
  });

  test('2. Photo & PDF upload persist across reload and open; wrong type & oversized files are rejected', async ({ page }) => {
    const { runTag, studentProfile, tokens, apiBase } = loadState();
    const mon = attachStrictMonitors(page);

    await injectAuth(page, 'reception');
    await page.goto('/receptionist', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Students & ID Cards', exact: true }).click();
    await waitSettled(page, 600);
    await page.getByPlaceholder('Search name, ID, phone...').fill('TEST E2E Student');
    await waitSettled(page, 500);

    const openBtn = page.locator('div').filter({ hasText: 'TEST-E2E-0001' }).filter({ has: page.getByRole('button', { name: /Profile \/ Docs/i }) }).last().getByRole('button', { name: /Profile \/ Docs/i });
    await openBtn.click();
    await waitSettled(page, 500);

    // Upload dummy photo (PNG)
    const photoInput = page.locator('input[type="file"][accept="image/*"]');
    await photoInput.setInputFiles({
      name: `test_photo_${runTag}.png`,
      mimeType: 'image/png',
      buffer: DUMMY_PNG,
    });
    await waitSettled(page, 1200);
    await assertNoErrorBanner(page);

    // Upload dummy PDF doc
    const docTitle = `TEST E2E Doc ${runTag}`;
    await page.getByPlaceholder('Document title').fill(docTitle);
    const docInput = page.locator('input[type="file"]:not([accept="image/*"])');
    await docInput.setInputFiles({
      name: `test_doc_${runTag}.pdf`,
      mimeType: 'application/pdf',
      buffer: DUMMY_PDF,
    });
    await waitSettled(page, 1200);
    await assertNoErrorBanner(page);
    await expect(page.getByText(docTitle)).toBeVisible();

    // Reload page, re-open Profile / Docs, verify photo loads AND PDF signed URL returns 200 PDF bytes
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Students & ID Cards', exact: true }).click();
    await waitSettled(page, 600);
    await page.getByPlaceholder('Search name, ID, phone...').fill('TEST E2E Student');
    await waitSettled(page, 500);
    await page.locator('div').filter({ hasText: 'TEST-E2E-0001' }).filter({ has: page.getByRole('button', { name: /Profile \/ Docs/i }) }).last().getByRole('button', { name: /Profile \/ Docs/i }).click();
    await waitSettled(page, 800);

    const img = page.locator('img[alt="TEST E2E Student"]');
    await expect(img).toBeVisible();
    const imgLoaded = await img.evaluate((el) => el.complete && el.naturalWidth > 0);
    expect(imgLoaded, 'Uploaded photo must render with naturalWidth > 0 after reload').toBe(true);

    const docCard = page.locator('div').filter({ hasText: docTitle }).filter({ has: page.locator('a[href]') }).last();
    const docHref = await docCard.locator('a[href]').first().getAttribute('href');
    expect(docHref).toBeTruthy();
    const docRes = await fetch(docHref);
    expect(docRes.status).toBe(200);
    const downloadedPdf = Buffer.from(await docRes.arrayBuffer());
    expect(downloadedPdf.subarray(0, 4).toString()).toBe('%PDF');

    // Clean up our TEST document via UI trash button so repeated runs stay tidy
    await docCard.locator('button').last().click();
    await waitSettled(page, 500);

    // Negative upload checks via real HTTP multipart (wrong file type -> 400; oversized >10MB -> 413)
    const badTypeForm = new FormData();
    badTypeForm.append('title', 'TEST Bad Exe');
    badTypeForm.append('file', new Blob([Buffer.from('MZ-dummy')], { type: 'application/x-msdownload' }), 'malware.exe');
    const badTypeRes = await fetch(`${apiBase}/api/students/${studentProfile.id}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.reception}` },
      body: badTypeForm,
    });
    expect(badTypeRes.status, 'Wrong file type must be rejected with 400').toBe(400);

    const bigBuf = Buffer.alloc(10 * 1024 * 1024 + 1024, 0x25); // 10MB + 1KB
    const bigForm = new FormData();
    bigForm.append('title', 'TEST Oversized PDF');
    bigForm.append('file', new Blob([bigBuf], { type: 'application/pdf' }), 'oversized.pdf');
    const bigRes = await fetch(`${apiBase}/api/students/${studentProfile.id}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.reception}` },
      body: bigForm,
    });
    expect(bigRes.status, 'Oversized (>10MB) file must be rejected with 413').toBe(413);

    assertNoUnexpectedErrors(mon);
  });

  test('3. Cross-role leave approvals (student & teacher) and student message reply', async ({ page }) => {
    const { runTag } = loadState();
    const mon = attachStrictMonitors(page);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];

    // Teacher submits a fresh TEST staff leave in UI
    await injectAuth(page, 'teacher');
    await page.goto('/teacher/physics', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Notices / HR', exact: true }).click();
    await waitSettled(page, 400);
    await page.getByRole('button', { name: 'Leave Requests', exact: true }).click();
    await waitSettled(page, 400);
    const staffLeaveReason = `TEST E2E Teacher Leave ${runTag}`;
    const tlForm = page.locator('form').first();
    await tlForm.locator('input[type="date"]').nth(0).fill(tomorrow);
    await tlForm.locator('input[type="date"]').nth(1).fill(tomorrow);
    await tlForm.locator('textarea').fill(staffLeaveReason);
    await tlForm.locator('button[type="submit"]').click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // Admin approves Teacher's leave with remark
    await injectAuth(page, 'admin');
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Accounts & Logs', exact: true }).click();
    await waitSettled(page, 400);
    await page.getByRole('button', { name: 'Leave Approvals', exact: true }).click();
    await waitSettled(page, 500);
    const tlCard = page.locator('div').filter({ hasText: staffLeaveReason }).filter({ has: page.getByRole('button', { name: 'Approve', exact: true }) }).last();
    await expect(tlCard).toBeVisible();
    await tlCard.getByPlaceholder(/Remark/i).fill(`Approved ${runTag}`);
    await tlCard.getByRole('button', { name: 'Approve', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // Teacher reloads and sees Approved + admin remark!
    await injectAuth(page, 'teacher');
    await page.goto('/teacher/physics', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Notices / HR', exact: true }).click();
    await page.getByRole('button', { name: 'Leave Requests', exact: true }).click();
    await waitSettled(page, 500);
    const tCard = page.locator('div').filter({ hasText: staffLeaveReason }).filter({ hasText: 'Approved' }).last();
    await expect(tCard).toBeVisible();
    await expect(tCard).toContainText(`Approved ${runTag}`);

    // Reception approves Student leave (from spec 06) and replies to Student message (from spec 06)
    const studentLeaveReason = `TEST E2E Leave ${runTag}`;
    const studentMsgSubj = `TEST E2E Msg ${runTag}`;
    const replyText = `TEST E2E Desk Reply ${runTag}`;

    await injectAuth(page, 'reception');
    await page.goto('/receptionist', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Visitors / Complaints', exact: true }).click();
    await waitSettled(page, 500);

    await page.getByRole('button', { name: /^Student Leaves \(/ }).click();
    await waitSettled(page, 400);
    const slCard = page.locator('div').filter({ hasText: studentLeaveReason }).filter({ has: page.getByRole('button', { name: 'Approve', exact: true }) }).last();
    await expect(slCard).toBeVisible();
    await slCard.getByRole('button', { name: 'Approve', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    await page.getByRole('button', { name: /^Student Messages \(/ }).click();
    await waitSettled(page, 400);
    const smCard = page.locator('div').filter({ hasText: studentMsgSubj }).filter({ has: page.getByRole('button', { name: 'Reply', exact: true }) }).last();
    await expect(smCard).toBeVisible();
    await smCard.getByPlaceholder('Type reply...').fill(replyText);
    await smCard.getByRole('button', { name: 'Reply', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // Student reloads and sees BOTH Approved leave AND Desk Reply!
    await injectAuth(page, 'student');
    await page.goto('/student', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Connect & Leave', exact: true }).click();
    await waitSettled(page, 500);
    await page.getByRole('button', { name: 'Leave Requests', exact: true }).click();
    await waitSettled(page, 400);
    await expect(page.locator('div').filter({ hasText: studentLeaveReason }).filter({ hasText: 'Approved' }).first()).toBeVisible();

    await page.getByRole('button', { name: /Contact Teacher/i }).click();
    await waitSettled(page, 400);
    await expect(page.getByText(replyText)).toBeVisible();

    assertNoUnexpectedErrors(mon);
  });

  test('4. Deactivating a TEST account blocks existing session & login; reactivating restores login', async ({ page }) => {
    const { extraAccounts, tokens } = loadState();
    const toggleAcc = extraAccounts.find((a) => a.key === 'toggle');
    const mon = attachStrictMonitors(page, {
      allowHttp: (res) =>
        (res.url().includes('/api/auth/login') && res.status() === 401) ||
        (res.url().includes('/api/auth/me') && res.status() === 403),
      allowConsole: (txt) => /401|403|Unauthorized|Forbidden/i.test(txt),
    });

    // Confirm existing session works while active
    const meActive = await apiCall('GET', '/api/auth/me', 'toggle');
    expect(meActive.status).toBe(200);
    expect(tokens.toggle).toBeTruthy();

    // Admin deactivates TEST E2E Toggle Account via UI
    await injectAuth(page, 'admin');
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Accounts & Logs', exact: true }).click();
    await waitSettled(page, 500);
    // In test #4, wait for search box placeholder updated to "Search teachers & receptionists..."
    await page.getByPlaceholder('Search teachers & receptionists...').fill(toggleAcc.username);
    await waitSettled(page, 400);
    const toggleRow = page.locator('div').filter({ hasText: `@${toggleAcc.username}` }).filter({ has: page.getByRole('button', { name: 'Deactivate', exact: true }) }).last();
    await toggleRow.getByRole('button', { name: 'Deactivate', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // Existing session MUST now be blocked (403 Account is deactivated) AND browser reload must clear session!
    const meBlocked = await apiCall('GET', '/api/auth/me', 'toggle');
    expect(meBlocked.status, 'Deactivated account existing JWT must be rejected with 403').toBe(403);
    expect(meBlocked.json?.message || '').toMatch(/deactivated/i);

    await injectAuth(page, 'toggle');
    await page.goto('/receptionist', { waitUntil: 'domcontentloaded' });
    await page.waitForURL('**/login/reception**', { timeout: 10_000 });
    expect(await page.evaluate(() => localStorage.getItem('srr_token'))).toBeNull();

    // Fresh login in browser MUST be blocked with no token!
    await page.goto('/login/reception', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => localStorage.clear());
    await page.locator('input[type="text"]').fill(toggleAcc.username);
    await page.locator('input[type="password"]').fill(toggleAcc.password);
    await page.locator('button[type="submit"]').click();
    await waitSettled(page, 500);
    expect(await page.evaluate(() => localStorage.getItem('srr_token'))).toBeNull();
    await expect(page.getByText(/Invalid username or password/i)).toBeVisible();

    // Admin reactivates TEST E2E Toggle Account via UI
    await injectAuth(page, 'admin');
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Accounts & Logs', exact: true }).click();
    await waitSettled(page, 500);
    await page.getByPlaceholder('Search teachers & receptionists...').fill(toggleAcc.username);
    await waitSettled(page, 400);
    const reactivateRow = page.locator('div').filter({ hasText: `@${toggleAcc.username}` }).filter({ has: page.getByRole('button', { name: 'Activate', exact: true }) }).last();
    await reactivateRow.getByRole('button', { name: 'Activate', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // Fresh login in browser MUST now succeed!
    await page.goto('/login/reception', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => localStorage.clear());
    await page.locator('input[type="text"]').fill(toggleAcc.username);
    await page.locator('input[type="password"]').fill(toggleAcc.password);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/receptionist**', { timeout: 10_000 });
    expect(await page.evaluate(() => localStorage.getItem('srr_token'))).toBeTruthy();

    assertNoUnexpectedErrors(mon);
  });

  test('5. Forgot/reset password via test-mode capture succeeds once; used & expired tokens fail', async ({ page }) => {
    const { extraAccounts, users, resetNewPassword } = loadState();
    const resetAcc = extraAccounts.find((a) => a.key === 'reset');
    const tokenFile = path.resolve('e2e/.auth/last-reset-token.txt');
    if (fs.existsSync(tokenFile)) fs.unlinkSync(tokenFile);

    const mon = attachStrictMonitors(page, {
      allowHttp: (res) => res.url().includes('/api/auth/reset-password') && res.status() === 400,
      allowConsole: (txt) => /400|Bad Request/i.test(txt),
    });

    // 5a. Request reset via UI -> HTTP response MUST NOT leak token, test-mode file captures it
    await page.goto('/forgot-password', { waitUntil: 'domcontentloaded' });
    const [fpRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/forgot-password') && r.request().method() === 'POST'),
      (async () => {
        await page.getByPlaceholder(/rohan\.joshi/i).fill(resetAcc.username);
        await page.getByRole('button', { name: /Submit Reset Request/i }).click();
      })(),
    ]);
    expect(fpRes.status()).toBe(200);
    const fpBody = await fpRes.text();
    expect(fs.existsSync(tokenFile), 'Test-mode reset token file must be written').toBe(true);
    const captured1 = JSON.parse(fs.readFileSync(tokenFile, 'utf8'));
    expect(captured1.username).toBe(resetAcc.username);
    expect(fpBody, 'API response must NEVER leak reset token').not.toContain(captured1.token);

    // 5b. Redeem valid reset link via UI
    await page.goto(`/forgot-password?token=${captured1.token}`, { waitUntil: 'domcontentloaded' });
    const pwInputs = page.locator('input[type="password"]');
    await pwInputs.nth(0).fill(resetNewPassword);
    await pwInputs.nth(1).fill(resetNewPassword);
    await page.getByRole('button', { name: /Reset Password/i }).click();
    await expect(page.getByText(/Password reset successfully/i)).toBeVisible({ timeout: 10_000 });

    // Confirm login works with new password!
    await page.goto('/login/reception', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => localStorage.clear());
    await page.locator('input[type="text"]').fill(resetAcc.username);
    await page.locator('input[type="password"]').fill(resetNewPassword);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/receptionist**', { timeout: 10_000 });

    // 5c. Used link MUST fail (400)!
    await page.goto(`/forgot-password?token=${captured1.token}`, { waitUntil: 'domcontentloaded' });
    await pwInputs.nth(0).fill(resetNewPassword);
    await pwInputs.nth(1).fill(resetNewPassword);
    await page.getByRole('button', { name: /Reset Password/i }).click();
    await expect(page.getByText(/invalid or has expired/i)).toBeVisible({ timeout: 10_000 });

    // 5d. Expired link MUST fail (400)!
    await page.goto('/forgot-password', { waitUntil: 'domcontentloaded' });
    await page.getByPlaceholder(/rohan\.joshi/i).fill(resetAcc.username);
    await page.getByRole('button', { name: /Submit Reset Request/i }).click();
    await waitSettled(page, 600);
    const captured2 = JSON.parse(fs.readFileSync(tokenFile, 'utf8'));
    expect(captured2.token).not.toBe(captured1.token);

    await expireResetTokenForTestUser(users.reset.id, resetAcc.username);

    await page.goto(`/forgot-password?token=${captured2.token}`, { waitUntil: 'domcontentloaded' });
    await pwInputs.nth(0).fill(resetNewPassword);
    await pwInputs.nth(1).fill(resetNewPassword);
    await page.getByRole('button', { name: /Reset Password/i }).click();
    await expect(page.getByText(/invalid or has expired/i)).toBeVisible({ timeout: 10_000 });

    // Clean up local token file
    if (fs.existsSync(tokenFile)) fs.unlinkSync(tokenFile);

    assertNoUnexpectedErrors(mon);
  });

  test('6. WhatsApp absent-alert queue lists every absent student, adds +91, flags missing/invalid, and opens one chat per click', async ({ page }) => {
    const { runTag, admittedPassword } = loadState();
    const runData = readRunData();
    const mon = attachStrictMonitors(page);

    // Helper to clear parent_mobile_no ONLY on our freshly created TEST student
    async function clearTestStudentParentPhone(studentId, studentName) {
      if (!studentName.startsWith('TEST E2E WA ')) throw new Error('Refusing to mutate non-TEST student');
      const env = readServerEnv();
      const base = env.SUPABASE_URL.replace(/\/$/, '');
      const r = await fetch(`${base}/rest/v1/students?id=eq.${studentId}`, {
        method: 'PATCH',
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ parent_mobile_no: '' }),
      });
      if (!r.ok) throw new Error(`Failed clearing TEST parent phone: ${r.status}`);
    }

    const specs = [
      { key: 'valid1', name: `TEST E2E WA ValidA ${runTag}`, username: `test_wa_v1_${runTag}`, phone: '9876543210' },
      { key: 'valid2', name: `TEST E2E WA ValidB ${runTag}`, username: `test_wa_v2_${runTag}`, phone: '9822012345' },
      { key: 'invalid', name: `TEST E2E WA Invalid ${runTag}`, username: `test_wa_inv_${runTag}`, phone: '1234567890' },
      { key: 'missing', name: `TEST E2E WA Missing ${runTag}`, username: `test_wa_mis_${runTag}`, phone: '9876543219' },
    ];
    const created = {};

    try {
      for (const s of specs) {
        const res = await apiCall('POST', '/api/students/admit', 'admin', {
          name: s.name,
          username: s.username,
          password: admittedPassword,
          mobileNo: '9876500009',
          parentName: `TEST Parent ${s.key}`,
          parentMobNo: s.phone,
          address: 'TEST E2E WA Addr',
          collegeName: 'TEST E2E College',
          classGrade: '11th',
          courseId: runData.courseId,
          batchId: runData.batchId,
        });
        expect([200, 201], `Admit ${s.name}: ${JSON.stringify(res.json)}`).toContain(res.status);
        created[s.key] = { ...s, id: res.json.data.id };
      }

      await clearTestStudentParentPhone(created.missing.id, created.missing.name);

      // Stub window.open so ZERO real WhatsApp tabs open while capturing exact URLs
      await page.addInitScript(() => {
        window.__waOpens = [];
        window.open = (url, target, features) => {
          window.__waOpens.push({ url, target, features });
          return null;
        };
      });

      const testDate = new Date(Date.now() - 86400000).toISOString().split('T')[0];
      await injectAuth(page, 'teacher');
      await page.goto('/teacher/physics', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Attendance', exact: true }).click();
      await waitSettled(page, 600);
      await page.locator('select').first().selectOption(runData.batchId);
      await page.locator('input[type="date"]').first().fill(testDate);
      await waitSettled(page, 700);

      // Mark all 4 TEST E2E WA students Absent (leaves non-TEST students untouched)
      for (const s of Object.values(created)) {
        const row = page.locator('div').filter({ hasText: s.name }).filter({ has: page.getByRole('button', { name: 'Absent', exact: true }) }).last();
        await expect(row).toBeVisible();
        await row.getByRole('button', { name: 'Absent', exact: true }).click();
      }
      await page.getByRole('button', { name: /Save Attendance/i }).click();
      await waitSettled(page, 800);
      await assertNoErrorBanner(page);

      // Queue must auto-open with all 4 absent students
      await expect(page.getByText(`WhatsApp Absent Alert Queue (${testDate})`)).toBeVisible();
      await expect(page.getByText(/cannot confirm message delivery/i)).toBeVisible();
      await expect(page.getByText(/\bDelivered\b/i)).toHaveCount(0);

      // Verify +91 formatting & flagged rows
      const rowV1 = page.getByTestId(`wa-row-${created.valid1.id}`);
      const rowV2 = page.getByTestId(`wa-row-${created.valid2.id}`);
      const rowInv = page.getByTestId(`wa-row-${created.invalid.id}`);
      const rowMis = page.getByTestId(`wa-row-${created.missing.id}`);

      await expect(rowV1).toContainText('+91 9876543210');
      await expect(rowV1).toContainText('Pending');
      await expect(rowV2).toContainText('+91 9822012345');
      await expect(rowV2).toContainText('Pending');
      await expect(rowInv).toContainText('Invalid number');
      await expect(rowInv.getByRole('button', { name: /Send WhatsApp/i })).toBeDisabled();
      await expect(rowMis).toContainText('Missing number');
      await expect(rowMis.getByRole('button', { name: /Send WhatsApp/i })).toBeDisabled();

      // Send next (2 left) -> opens EXACTLY 1 chat per click
      const sendNextBtn = page.getByRole('button', { name: /Send next \(2 left\)/i });
      await expect(sendNextBtn).toBeVisible();
      await sendNextBtn.click();
      let opens = await page.evaluate(() => window.__waOpens);
      expect(opens.length, 'First click must open exactly 1 WhatsApp chat').toBe(1);
      expect(opens[0].url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=|^https:\/\/wa\.me\/919822012345\?text=/);
      const msg1 = decodeURIComponent(opens[0].url.split('?text=')[1]);
      expect(msg1).toContain(testDate);
      expect(msg1).toMatch(/TEST E2E WA Valid[AB]/);
      await expect(page.getByRole('button', { name: /Send next \(1 left\)/i })).toBeVisible();
      await expect(page.getByText(/\bDelivered\b/i)).toHaveCount(0);

      // Second Send next -> opens the 2nd chat only
      await page.getByRole('button', { name: /Send next \(1 left\)/i }).click();
      opens = await page.evaluate(() => window.__waOpens);
      expect(opens.length, 'Second click must open 1 additional chat (2 total)').toBe(2);
      const msg2 = decodeURIComponent(opens[1].url.split('?text=')[1]);
      expect(msg2).toContain(testDate);
      expect(opens[1].url).not.toBe(opens[0].url);
      await expect(page.getByRole('button', { name: /Send next \(0 left\)/i })).toBeDisabled();
      await expect(rowV1).toContainText('Opened');
      await expect(rowV2).toContainText('Opened');
      await expect(page.getByText(/\bDelivered\b/i)).toHaveCount(0);

      assertNoUnexpectedErrors(mon);
    } finally {
      for (const s of Object.values(created)) {
        if (s?.id) await apiCall('DELETE', `/api/students/${s.id}`, 'admin').catch(() => {});
      }
    }
  });

  test('7. Payroll sets salary/allowances/deductions, warns unset, updates Pending without duplicates, locks Credited, scopes staff view & PDF slip', async ({ page }) => {
    const { runTag, extraAccounts, users } = loadState();
    const toggleAcc = extraAccounts.find((a) => a.key === 'toggle');
    const teacherAcc = loadState().accounts.find((a) => a.role === 'teacher');
    const monthYear = `TEST-PAY-${runTag}`;
    const utrRef = `TEST-UTR-${runTag}`;

    const mon = attachStrictMonitors(page, {
      allowHttp: (res) => res.url().includes('/api/staff/payroll') && res.status() === 409,
      allowConsole: (txt) => /409|Conflict/i.test(txt),
    });

    try {
      await injectAuth(page, 'admin');
      await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Accounts & Logs', exact: true }).click();
    await waitSettled(page, 600);

    // 7a. Ensure Accounts & Logs shows ONLY teachers & receptionists (no students/admins in list or role filter)
    const filterOpts = await page.locator('select').first().locator('option').allTextContents();
    // Scope to the role filter dropdown (next to "Search teachers & receptionists...")
    const roleFilterSelect = page.locator('select').filter({ hasText: 'All Staff (Teachers & Receptionists)' });
    await expect(roleFilterSelect).toBeVisible();
    const roleFilterText = await roleFilterSelect.innerText();
    expect(roleFilterText).not.toMatch(/Student/i);
    expect(roleFilterText).not.toMatch(/Admin/i);
    expect(filterOpts.join(' ')).not.toMatch(/Student/i);

    // Backend MUST reject salary updates on student & admin accounts with 400
    const badAdminSalary = await apiCall('PATCH', `/api/users/${users.admin.id}`, 'admin', { monthly_salary: 12345 });
    expect(badAdminSalary.status, 'Admin salary update must be rejected with 400').toBe(400);
    const badStudentSalary = await apiCall('PATCH', `/api/users/${users.student.id}`, 'admin', { monthly_salary: 12345 });
    expect(badStudentSalary.status, 'Student salary update must be rejected with 400').toBe(400);

    // Staff API with role=staff must exclude students & admins
    const staffOnlyRes = await apiCall('GET', '/api/users?role=staff', 'admin');
    expect(staffOnlyRes.status).toBe(200);
    expect(staffOnlyRes.json.data.every((u) => u.role === 'teacher' || u.role === 'reception')).toBe(true);

    // Ensure TEST E2E Toggle (reception) saves Basic Salary/Allowances/Deductions cleanly (was broken by empty subject '')
    await page.getByPlaceholder('Search teachers & receptionists...').fill(toggleAcc.username);
    await waitSettled(page, 400);
    const toggleRow = page.locator('div').filter({ hasText: `@${toggleAcc.username}` }).filter({ has: page.getByRole('button', { name: 'Edit', exact: true }) }).last();
    await toggleRow.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.locator('label').filter({ hasText: 'Basic Salary (₹/mo)' }).locator('input').fill('0');
    await page.locator('label').filter({ hasText: 'Default Allowances (₹/mo)' }).locator('input').fill('0');
    await page.locator('label').filter({ hasText: 'Default Deductions (₹/mo)' }).locator('input').fill('0');
    await page.getByRole('button', { name: 'Update User', exact: true }).click();
    await waitSettled(page, 600);
    await expect(page.locator('div').filter({ hasText: `@${toggleAcc.username}` }).filter({ hasText: 'Salary not set' }).first()).toBeVisible();

    // 7b. Set TEST E2E Teacher: Basic 40000 + Allowances 5000 - Deductions 2000 = 43000
    await page.getByPlaceholder('Search teachers & receptionists...').fill(teacherAcc.username);
    await waitSettled(page, 400);
    const teacherRow = page.locator('div').filter({ hasText: `@${teacherAcc.username}` }).filter({ has: page.getByRole('button', { name: 'Edit', exact: true }) }).last();
    await teacherRow.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.locator('label').filter({ hasText: 'Basic Salary (₹/mo)' }).locator('input').fill('40000');
    await page.locator('label').filter({ hasText: 'Default Allowances (₹/mo)' }).locator('input').fill('5000');
    await page.locator('label').filter({ hasText: 'Default Deductions (₹/mo)' }).locator('input').fill('2000');
    await expect(page.getByText(/Net Monthly:\s*₹43,000/)).toBeVisible();
    await page.getByRole('button', { name: 'Update User', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // Reload page and confirm Teacher's salary values persisted
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Accounts & Logs', exact: true }).click();
    await waitSettled(page, 500);
    await page.getByPlaceholder('Search teachers & receptionists...').fill(teacherAcc.username);
    await waitSettled(page, 400);
    await expect(page.locator('div').filter({ hasText: `@${teacherAcc.username}` }).filter({ hasText: '₹40,000' }).first()).toBeVisible();

    // 7c. Switch to Monthly Payroll -> verify warning banner for unset salary, generate month payroll
    await page.getByRole('button', { name: 'Monthly Payroll', exact: true }).click();
    await waitSettled(page, 500);
    await expect(page.getByText(/Salary not set for:/i)).toBeVisible();
    await page.getByPlaceholder('e.g. December 2026').fill(monthYear);
    await waitSettled(page, 300);
    await page.getByRole('button', { name: /Generate \/ Sync Month Payroll/i }).click();
    await waitSettled(page, 900);
    await assertNoErrorBanner(page);

    const tPayCard = page.locator('div').filter({ hasText: 'TEST E2E Teacher' }).filter({ has: page.getByRole('button', { name: 'Mark Credited', exact: true }) }).last();
    await expect(tPayCard).toBeVisible();
    await expect(tPayCard).toContainText('₹43,000');

    // 7d. Update Teacher allowances to 6000 (net 44000) -> Pending payroll for monthYear auto-updates (no duplicate)!
    await page.getByRole('button', { name: 'Staff & User Accounts', exact: true }).click();
    await page.getByPlaceholder('Search teachers & receptionists...').fill(teacherAcc.username);
    await waitSettled(page, 400);
    await page.locator('div').filter({ hasText: `@${teacherAcc.username}` }).filter({ has: page.getByRole('button', { name: 'Edit', exact: true }) }).last().getByRole('button', { name: 'Edit', exact: true }).click();
    await page.locator('label').filter({ hasText: 'Default Allowances (₹/mo)' }).locator('input').fill('6000');
    await page.getByRole('button', { name: 'Update User', exact: true }).click();
    await waitSettled(page, 700);

    // Check BEFORE clicking regenerate: Pending row must have updated automatically!
    const autoSyncedList = await apiCall('GET', `/api/staff/payroll?month_year=${encodeURIComponent(monthYear)}`, 'admin');
    expect(autoSyncedList.status).toBe(200);
    const autoSyncedRows = autoSyncedList.json.data.filter((r) => r.user_id === users.teacher.id);
    expect(autoSyncedRows.length, 'Auto-sync must NOT create duplicate payroll rows').toBe(1);
    expect(Number(autoSyncedRows[0].net_salary), 'Pending payroll must auto-update on user salary save').toBe(44000);

    await page.getByRole('button', { name: 'Monthly Payroll', exact: true }).click();
    await waitSettled(page, 400);
    await page.getByPlaceholder('e.g. December 2026').fill(monthYear);
    await page.getByRole('button', { name: /Generate \/ Sync Month Payroll/i }).click();
    await waitSettled(page, 900);

    const teacherCardsCount = await page.locator('div').filter({ hasText: 'TEST E2E Teacher' }).filter({ has: page.getByRole('button', { name: 'Mark Credited', exact: true }) }).count();
    // Filter exact outer card rows by checking Edit Amounts count inside payroll list
    const adminPrList = await apiCall('GET', `/api/staff/payroll?month_year=${encodeURIComponent(monthYear)}`, 'admin');
    expect(adminPrList.status).toBe(200);
    const teacherRows = adminPrList.json.data.filter((r) => r.user_id === users.teacher.id);
    expect(teacherRows.length, 'Regenerate must NOT create duplicate payroll rows').toBe(1);
    expect(Number(teacherRows[0].net_salary)).toBe(44000);
    expect(teacherCardsCount).toBeGreaterThan(0);

    // 7e. Mark Credited -> confirm modal mentions external payment -> locks row
    await page.locator('div').filter({ hasText: 'TEST E2E Teacher' }).filter({ has: page.getByRole('button', { name: 'Mark Credited', exact: true }) }).last().getByRole('button', { name: 'Mark Credited', exact: true }).click();
    await expect(page.getByText(/only records a payment made outside the app/i)).toBeVisible();
    const modal = page.locator('form').filter({ hasText: 'Confirm & Mark Credited' });
    await modal.locator('select').selectOption('UPI');
    await modal.getByPlaceholder(/UTR/i).fill(utrRef);
    await modal.getByRole('button', { name: 'Confirm & Mark Credited', exact: true }).click();
    await waitSettled(page, 800);
    await assertNoErrorBanner(page);
    await expect(page.getByText(utrRef).first()).toBeVisible();
    await expect(page.getByText(/Locked/i).first()).toBeVisible();

    // 7f. Change Teacher Basic Salary to 50000 and regenerate -> Credited row MUST remain 44000!
    await page.getByRole('button', { name: 'Staff & User Accounts', exact: true }).click();
    await page.getByPlaceholder('Search teachers & receptionists...').fill(teacherAcc.username);
    await waitSettled(page, 400);
    await page.locator('div').filter({ hasText: `@${teacherAcc.username}` }).filter({ has: page.getByRole('button', { name: 'Edit', exact: true }) }).last().getByRole('button', { name: 'Edit', exact: true }).click();
    await page.locator('label').filter({ hasText: 'Basic Salary (₹/mo)' }).locator('input').fill('50000');
    await page.getByRole('button', { name: 'Update User', exact: true }).click();
    await waitSettled(page, 600);

    await page.getByRole('button', { name: 'Monthly Payroll', exact: true }).click();
    await waitSettled(page, 400);
    await page.getByPlaceholder('e.g. December 2026').fill(monthYear);
    await page.getByRole('button', { name: /Generate \/ Sync Month Payroll/i }).click();
    await waitSettled(page, 800);

    const afterRegen = await apiCall('GET', `/api/staff/payroll?month_year=${encodeURIComponent(monthYear)}`, 'admin');
    const lockedRow = afterRegen.json.data.find((r) => r.user_id === users.teacher.id);
    expect(lockedRow.status).toBe('Credited');
    expect(Number(lockedRow.net_salary)).toBe(44000);
    expect(lockedRow.payment_method).toBe('UPI');
    expect(lockedRow.reference_id).toBe(utrRef);

    // Direct API edit of Credited entry MUST return 409
    const blockedEdit = await apiCall('POST', '/api/staff/payroll', 'admin', {
      user_id: users.teacher.id,
      month_year: monthYear,
      basic_salary: 99999,
      allowances: 0,
      deductions: 0,
      status: 'Pending',
    });
    expect(blockedEdit.status, 'Modifying Credited payroll entry must return 409').toBe(409);

    // 7g. Teacher sees ONLY own payroll history & downloads real PDF slip
    const teacherPr = await apiCall('GET', '/api/staff/payroll', 'teacher');
    expect(teacherPr.status).toBe(200);
    expect(teacherPr.json.data.every((r) => r.user_id === users.teacher.id)).toBe(true);

    await injectAuth(page, 'teacher');
    await page.goto('/teacher/physics', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Notices / HR', exact: true }).click();
    await page.getByRole('button', { name: 'Salary & Slips', exact: true }).click();
    await waitSettled(page, 600);
    const slipRow = page.locator('div').filter({ hasText: monthYear }).filter({ has: page.getByRole('button', { name: /PDF Slip/i }) }).last();
    await expect(slipRow).toContainText('UPI');
    await expect(slipRow).toContainText(utrRef);
    await expect(slipRow).toContainText('44,000');
    const [slipDl] = await Promise.all([
      page.waitForEvent('download'),
      slipRow.getByRole('button', { name: /PDF Slip/i }).click(),
    ]);
    const slipBuf = fs.readFileSync(await slipDl.path());
    expect(slipBuf.length).toBeGreaterThan(500);
    const slipText = (await pdfParse(slipBuf)).text;
    expect(slipText).toContain('TEST E2E Teacher');
    expect(slipText).toContain(utrRef);
    expect(slipText).toContain('UPI');
    expect(slipText).toContain('44,000');
    expect(slipText).toContain('External payment record');

    // 7h. Reception (toggle) sees ONLY own payroll history (never Teacher's)
    const togglePr = await apiCall('GET', '/api/staff/payroll', 'toggle');
    expect(togglePr.status).toBe(200);
    expect(togglePr.json.data.every((r) => r.user_id === users.toggle.id)).toBe(true);
    expect(togglePr.json.data.some((r) => r.month_year === monthYear)).toBe(true);

    await injectAuth(page, 'toggle');
    await page.goto('/receptionist', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Salary & Slips', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);
    await expect(page.getByText(monthYear).first()).toBeVisible();
    await expect(page.getByText('Salary not set').first()).toBeVisible();
    await expect(page.getByText(utrRef)).toHaveCount(0);

      assertNoUnexpectedErrors(mon);
    } finally {
      // Clean up payroll rows created strictly for our synthetic TEST-PAY month
      const env = readServerEnv();
      const base = env.SUPABASE_URL.replace(/\/$/, '');
      await fetch(`${base}/rest/v1/staff_payroll?month_year=eq.${encodeURIComponent(monthYear)}`, {
        method: 'DELETE',
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      }).catch(() => {});
    }
  });
});
