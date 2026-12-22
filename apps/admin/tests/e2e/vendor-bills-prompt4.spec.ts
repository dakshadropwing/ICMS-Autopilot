/**
 * Playwright End-to-End Spec — Vendor Bills & Carrier Onboarding Automation (Prompt 4)
 * Route verified: /vendor-bills/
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

test.describe('Finance & Pricing Prompt 4 — Vendor Bills & Carriers E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test('Preserves sidebar, loads /vendor-bills, Carrier Onboarding tab, Automation Scan, and avoids overflow', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await expect(page.locator('nav a[href="/vendor-bills/"], nav a[href="/vendor-bills"]').first()).toBeVisible();
    await expect(page.locator('nav a[href*="/carriers"], nav a[href*="/vendors"]')).toHaveCount(0);

    const listPromise = page.waitForResponse(
      (res) => res.url().includes('/api/vendor-bills') && res.request().method() === 'GET',
    );
    await page.goto(`${ADMIN_URL}/vendor-bills/`);
    expect((await listPromise).status()).toBe(200);

    await expect(page.getByText('Draft Bills')).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole('button', { name: /Carriers & Onboarding/i })).toBeVisible();

    const carriersPromise = page.waitForResponse(
      (res) => res.url().includes('/api/vendor-bills/carriers') && res.request().method() === 'GET',
    );
    await page.getByRole('button', { name: /Carriers & Onboarding/i }).click();
    expect((await carriersPromise).status()).toBe(200);

    await page.getByRole('button', { name: /Add Carrier/i }).click();
    await expect(page.getByText('Confidential Bank Details (Finance / Admin Only)')).toBeVisible();
    await page.getByRole('button', { name: /^Cancel$/i }).click();

    await page.getByRole('button', { name: /Automation & Reminders/i }).click();
    const scanPromise = page.waitForResponse(
      (res) => res.url().includes('/api/vendor-bills/automation/run') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Run Automation Scan/i }).click();
    expect((await scanPromise).status()).toBe(200);

    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBeFalsy();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((e) => !e.includes('favicon'))).toEqual([]);
  });
});
