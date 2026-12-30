import fs from 'node:fs';
import path from 'node:path';
import { expect } from '@playwright/test';

export function loadState() {
  return JSON.parse(fs.readFileSync(path.resolve('e2e/.auth/state.json'), 'utf8'));
}

export function attachStrictMonitors(page, opts = {}) {
  const state = {
    consoleErrors: [],
    pageErrors: [],
    badResponses: [],
    allowConsole: opts.allowConsole || null,
    allowHttp: opts.allowHttp || null,
  };

  // Block external real messaging/payment domains without intercepting every local Vite module/HMR request
  page.route(/wa\.me|api\.whatsapp\.com|checkout\.razorpay\.com|api\.razorpay\.com/i, (route) =>
    route.abort('blockedbyclient')
  );

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (state.allowConsole && state.allowConsole(txt)) return;
      state.consoleErrors.push(txt);
    }
  });

  page.on('pageerror', (err) => {
    state.pageErrors.push(String(err.message || err));
  });

  page.on('response', (res) => {
    if (res.status() >= 400) {
      if (state.allowHttp && state.allowHttp(res)) return;
      state.badResponses.push(`${res.status()} ${res.request().method()} ${res.url()}`);
    }
  });

  return state;
}

export async function assertNoErrorBanner(page, allowPattern = null) {
  const bodyText = await page.evaluate(() => document.body.innerText || '');
  const fatalSchemaMatch = bodyText.match(/Could not find a relationship|schema cache|PGRST\d+|Internal Server Error/i);
  if (fatalSchemaMatch) {
    throw new Error(`Fatal error text visible on page: "${fatalSchemaMatch[0]}"`);
  }

  const roseBanners = await page.evaluate(() => {
    const els = [...document.querySelectorAll('div')];
    return els
      .filter((el) => {
        const cls = typeof el.className === 'string' ? el.className : '';
        if (!cls.includes('bg-rose-50') && !cls.includes('bg-rose-950')) return false;
        // Match real error alerts/toasts (border-rose-200/800/900 or alert icon), not decorative KPI stat cards like "LATE FEE +₹0"
        const isAlertBox =
          cls.includes('border-rose-') ||
          Boolean(el.querySelector('svg.lucide-alert-circle, svg.lucide-circle-alert'));
        if (!isAlertBox) return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && el.innerText.trim().length > 0;
      })
      .map((el) => el.innerText.trim());
  });

  const unexpected = roseBanners.filter((t) => !(allowPattern && allowPattern.test(t)));
  if (unexpected.length > 0) {
    throw new Error(`Unexpected error banner(s) visible: ${unexpected.join(' | ')}`);
  }
}

export function assertNoUnexpectedErrors(state) {
  const parts = [];
  if (state.pageErrors.length) parts.push(`Page errors:\n  ${state.pageErrors.join('\n  ')}`);
  if (state.consoleErrors.length) parts.push(`Console errors:\n  ${state.consoleErrors.join('\n  ')}`);
  if (state.badResponses.length) parts.push(`Failed HTTP responses:\n  ${state.badResponses.join('\n  ')}`);
  if (parts.length) {
    throw new Error(parts.join('\n'));
  }
}

export async function waitSettled(page, ms = 400) {
  await page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => {});
  if (ms > 0) await page.waitForTimeout(ms);
}

export async function injectAuth(page, role) {
  const { tokens, users } = loadState();
  const token = tokens[role];
  const user = users[role];
  if (!token || !user) throw new Error(`Missing test auth for role: ${role}`);
  const loginPath =
    role === 'admin' ? '/login/admin' :
    role === 'teacher' ? '/login/teacher' :
    (role === 'reception' || role === 'receptionist') ? '/login/reception' :
    '/login/student';
  await page.goto(loginPath, { waitUntil: 'domcontentloaded' });
  await page.evaluate(
    ([t, u]) => {
      localStorage.setItem('srr_token', t);
      localStorage.setItem('srr_user', JSON.stringify(u));
    },
    [token, user]
  );
}

export async function expectToast(page, pattern) {
  await expect(page.getByText(pattern).first()).toBeVisible({ timeout: 10_000 });
}

export async function apiCall(method, endpoint, role, body) {
  const { tokens, apiBase } = loadState();
  const headers = { 'Content-Type': 'application/json' };
  if (role && tokens[role]) headers.Authorization = `Bearer ${tokens[role]}`;
  const res = await fetch(`${apiBase}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, json };
}
