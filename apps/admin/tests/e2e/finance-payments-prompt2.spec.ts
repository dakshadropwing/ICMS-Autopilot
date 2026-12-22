/**
 * Playwright End-to-End Spec — Finance & Pricing Prompt 2 (Overview + Payments)
 * Routes verified: /finance/, /payments/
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

test.describe('Finance & Pricing Prompt 2 — Overview & Payments E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test('Preserves 7 Finance sidebar links, loads /finance & /payments with 200 APIs, filters, and avoids overflow', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Sidebar verification: exact 7 Finance links preserved
    const expectedHrefs = ['/finance/', '/invoices/', '/payments/', '/vendor-bills/', '/pricing/', '/incentives/', '/wallet/'];
    for (const href of expectedHrefs) {
      await expect(page.locator(`nav a[href="${href}"], nav a[href="${href.slice(0, -1)}"]`).first()).toBeVisible();
    }

    // 1. Overview (/finance/)
    const dashResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/finance/dashboard') && res.request().method() === 'GET',
    );
    await page.goto(`${ADMIN_URL}/finance/`);
    const dashRes = await dashResPromise;
    expect(dashRes.status()).toBe(200);

    await expect(page.getByText('Payments Received')).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('Collection Trend')).toBeVisible();
    await expect(page.getByText('Receivables Ageing')).toBeVisible();
    await expect(page.getByText('Budget Utilisation')).toBeVisible();

    // Filter interaction triggers new GET /api/finance/dashboard
    const filteredDashPromise = page.waitForResponse(
      (res) => res.url().includes('/api/finance/dashboard') && res.url().includes('payment_status=paid'),
    );
    await page.getByLabel('Payment Status').selectOption('paid');
    expect((await filteredDashPromise).status()).toBe(200);

    // 2. Payments (/payments/)
    const ledgerResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/payments/ledger') && res.request().method() === 'GET',
    );
    await page.goto(`${ADMIN_URL}/payments/`);
    const ledgerRes = await ledgerResPromise;
    expect(ledgerRes.status()).toBe(200);

    await expect(page.getByText('Total Collected')).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole('button', { name: /Record Payment/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();

    // Open Record Payment modal & test evidence guard
    await page.getByRole('button', { name: /Record Payment/i }).click();
    await expect(page.getByText('Transaction Reference / UTR (Required when marking Paid)')).toBeVisible();

    // Check mobile viewport overflow on /payments
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBeFalsy();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((e) => !e.includes('favicon'))).toEqual([]);
  });
});
