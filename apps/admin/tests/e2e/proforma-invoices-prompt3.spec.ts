/**
 * Playwright End-to-End Spec — Proforma Invoices Prompt 3
 * Route verified: /invoices/
 */
import { test, expect, type Page } from '@playwright/test';

const ADMIN_URL = process.env.ADMIN_BASE_URL || 'http://localhost:3001';
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@uniex.in';
const PASSWORD = process.env.E2E_STAFF_PASSWORD || 'Admin@1234';

async function signIn(page: Page, email: string, password: string) {
  await page.context().clearCookies();
  await page.goto(`${ADMIN_URL}/login/`);
  await page.getByPlaceholder('admin@company.com').fill(email);
  await page.getByPlaceholder('Enter password').fill(password);
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.getByRole('button', { name: /sign in/i }).click();
    const rateLimited = await page
      .getByText(/Too many requests/i)
      .isVisible({ timeout: 1500 })
      .catch(() => false);
    if (!rateLimited) break;
    await page.waitForTimeout(62000);
  }
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 30000 });
}

test.describe('Finance & Pricing Prompt 3 — Proforma Invoices E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test('Preserves sidebar /invoices, loads management APIs, opens create modal with Pricing Console, and avoids overflow', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await expect(page.locator('nav a[href="/invoices/"], nav a[href="/invoices"]').first()).toBeVisible();

    const mgmtPromise = page.waitForResponse(
      (res) => res.url().includes('/api/admin/invoices/management') && res.request().method() === 'GET',
    );
    await page.goto(`${ADMIN_URL}/invoices/`);
    expect((await mgmtPromise).status()).toBe(200);

    await expect(page.getByText('Total Invoices')).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole('button', { name: /Create Proforma Invoice/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();

    await page.getByRole('button', { name: /Create Proforma Invoice/i }).click();
    await expect(page.getByText('Pricing Console Authoritative Tariff Lookup')).toBeVisible();

    const lookupPromise = page.waitForResponse(
      (res) => res.url().includes('/api/admin/invoices/pricing-lookup') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Fetch Pricing Console Rates/i }).click();
    expect((await lookupPromise).status()).toBe(200);

    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBeFalsy();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((e) => !e.includes('favicon'))).toEqual([]);
  });
});
