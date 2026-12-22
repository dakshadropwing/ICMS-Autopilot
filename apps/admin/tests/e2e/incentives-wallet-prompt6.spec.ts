/**
 * Playwright End-to-End Spec — Finance & Pricing Prompt 6
 * Verifies `/incentives` (Calculate & Metrics, Policies, Incentives Agent) and
 * `/wallet` (Lookup + Budget Management & Alerts) with preserved 7-page sidebar.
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

test.describe('Finance & Pricing Prompt 6 — Incentives & Wallet/Budget E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test('Verifies /incentives and /wallet workspaces, sub-tabs, live APIs, and zero sidebar bloat', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await expect(page.locator('nav a[href="/incentives/"], nav a[href="/incentives"]').first()).toBeVisible();
    await expect(page.locator('nav a[href="/wallet/"], nav a[href="/wallet"]').first()).toBeVisible();
    await expect(page.locator('nav a[href*="/budgets"], nav a[href*="/incentive-agent"]')).toHaveCount(0);

    // 1. /incentives
    await page.goto(`${ADMIN_URL}/incentives/`);
    await expect(page.getByRole('button', { name: /Calculate & Metrics/i })).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: /Calculate & Metrics/i }).click();
    const calcPromise = page.waitForResponse(
      (res) => res.url().includes('/api/incentives/admin/calculate') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Preview Calculation/i }).click();
    expect((await calcPromise).status()).toBe(200);

    await page.getByRole('button', { name: /Bonus Policies/i }).click();
    await expect(page.getByText(/Configure Bonus Policy Version/i)).toBeVisible();

    await page.getByRole('button', { name: /Incentives Agent/i }).click();
    const agentPromise = page.waitForResponse(
      (res) => res.url().includes('/api/incentives/admin/agent/query') && res.request().method() === 'POST',
    );
    await page.getByText(/Calculate this month's pickup bonuses/i).click();
    expect((await agentPromise).status()).toBe(200);

    // 2. /wallet -> Lookup + Budget Management & Alerts
    await page.goto(`${ADMIN_URL}/wallet/`);
    await expect(page.getByRole('button', { name: /Budget Management & Alerts/i })).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: /Budget Management & Alerts/i }).click();
    await expect(page.getByText(/Operational & Department Budgets/i)).toBeVisible();
    const scanPromise = page.waitForResponse(
      (res) => res.url().includes('/api/wallet/admin/budgets/scan') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Scan Controls/i }).click();
    expect((await scanPromise).status()).toBe(200);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(4);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((c) => !c.includes('favicon'))).toEqual([]);
  });
});
