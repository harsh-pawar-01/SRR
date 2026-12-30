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
    await page.getByPlaceholder('Search users...').fill(toggleAcc.username);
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
    await page.waitForURL('**/login**', { timeout: 10_000 });
    expect(await page.evaluate(() => localStorage.getItem('srr_token'))).toBeNull();

    // Fresh login in browser MUST be blocked with no token!
    await page.goto('/login?role=receptionist', { waitUntil: 'domcontentloaded' });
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
    await page.getByPlaceholder('Search users...').fill(toggleAcc.username);
    await waitSettled(page, 400);
    const reactivateRow = page.locator('div').filter({ hasText: `@${toggleAcc.username}` }).filter({ has: page.getByRole('button', { name: 'Activate', exact: true }) }).last();
    await reactivateRow.getByRole('button', { name: 'Activate', exact: true }).click();
    await waitSettled(page, 600);
    await assertNoErrorBanner(page);

    // Fresh login in browser MUST now succeed!
    await page.goto('/login?role=receptionist', { waitUntil: 'domcontentloaded' });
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
    await page.goto('/login?role=receptionist', { waitUntil: 'domcontentloaded' });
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
});
