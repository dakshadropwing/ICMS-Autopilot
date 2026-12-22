/**
 * Playwright End-to-End Spec — Pricing Console Prompt 5
 * Verifies Calculator, Multi-Mode Rate Directory, Rate Sheet Importer & Versioning,
 * and Pricing Automation inside `/pricing` with zero sidebar bloat.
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

test.describe('Finance & Pricing Prompt 5 — Pricing Console E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test('Loads /pricing, calculates interactive rates, lists directory, checks importer & automation alerts', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Confirm no standalone Rate Calculator / Rate Sheets / Carrier Rates top-level links
    await expect(page.locator('nav a[href="/pricing/"], nav a[href="/pricing"]').first()).toBeVisible();
    await expect(page.locator('nav a[href*="/rate-calculator"], nav a[href*="/rate-sheets"], nav a[href*="/carrier-rates"]')).toHaveCount(0);

    await page.goto(`${ADMIN_URL}/pricing/`);
    await expect(page.getByRole('button', { name: /Rate Calculator/i }).first()).toBeVisible({ timeout: 20000 });

    // 1. Open Rate Calculator tab & submit interactive calculation
    await page.getByRole('button', { name: /Rate Calculator/i }).first().click();
    await expect(page.getByText(/Interactive Logistics Rate Calculator/i)).toBeVisible();
    const calcRespPromise = page.waitForResponse(
      (res) => res.url().includes('/api/pricing/console/calculate') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Calculate & Compare Rates/i }).click();
    expect((await calcRespPromise).status()).toBe(200);
    await expect(page.getByText('Actual Weight', { exact: true })).toBeVisible();

    // 2. Open Carrier Rates & Zones tab -> verify Multi-Mode Rate Directory renders
    await page.getByRole('button', { name: /Carrier Rates & Zones/i }).click();
    await expect(page.getByText(/Multi-Mode & Contract Rate Directory/i)).toBeVisible();

    // 3. Open Import & Export tab -> verify Spreadsheet Rate Sheet Importer & Version History
    await page.getByRole('button', { name: /Import & Export/i }).click();
    await expect(page.getByText(/Spreadsheet Rate Sheet Importer & Versioning/i)).toBeVisible();
    await expect(page.getByText(/Rate Sheet Version History/i)).toBeVisible();

    // 4. Open Margins & Surcharges -> Pricing Automation & Alerts chip -> Run Scan
    await page.getByRole('button', { name: /Margins & Surcharges/i }).click();
    await page.getByRole('button', { name: /Pricing Automation & Alerts/i }).click();
    await expect(page.getByText(/Pricing Governance & Approval Thresholds/i)).toBeVisible();
    const scanRespPromise = page.waitForResponse(
      (res) => res.url().includes('/api/pricing/console/automation/scan') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Run Automation Scan/i }).click();
    expect((await scanRespPromise).status()).toBe(200);

    // No horizontal overflow
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(4);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((c) => !c.includes('favicon'))).toEqual([]);
  });
});
