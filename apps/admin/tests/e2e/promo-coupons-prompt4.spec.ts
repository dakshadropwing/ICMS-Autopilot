/**
 * Playwright End-to-End Spec — Administration & Tools Prompt 4 (Promo Coupons)
 * Verifies `/coupons` 9-KPI overview, Create Promo Code campaign flow, Detail/Lifecycle Drawer,
 * Analytics & Redemption Simulator tab, Promo Code Generation Agent preview/confirm, and preserved sidebar.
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

test.describe('Administration & Tools Prompt 4 — Promo Coupons E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test('Verifies /coupons dashboard, Create Campaign, Lifecycle Drawer, Analytics & Simulator, and Promo Agent', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedUrls: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('requestfailed', (req) => {
      failedUrls.push(`${req.url()} :: ${req.failure()?.errorText}`);
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await expect(page.locator('nav a[href="/coupons/"], nav a[href="/coupons"]').first()).toBeVisible();
    await expect(page.locator('nav a[href*="/promo-agent"], nav a[href*="/ai-agents"]')).toHaveCount(0);

    await page.goto(`${ADMIN_URL}/coupons/`);
    await expect(page.getByText(/Total Promo Codes/i)).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Discount Redeemed/i)).toBeVisible();

    // Create Promo Code modal
    const code = `E2E${Date.now().toString().slice(-6)}`;
    await page.getByRole('button', { name: /Create Promo Code/i }).click();
    await page.getByPlaceholder('WELCOME10').fill(code);
    await page.getByPlaceholder('Domestic Launch Campaign').fill(`Launch ${code}`);
    const createResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/coupons/admin/campaigns') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Save Campaign/i }).click();
    expect((await createResPromise).status()).toBe(201);

    await expect(page.getByRole('cell', { name: code, exact: true })).toBeVisible({ timeout: 15000 });
    await page.locator('tr', { hasText: code }).getByRole('button', { name: 'Manage' }).click();
    await expect(page.getByText(/Campaign Lifecycle & Governance/i)).toBeVisible();
    await page.getByRole('button', { name: 'Close campaign drawer' }).click();

    // Analytics & Validator tab
    await page.getByRole('button', { name: /Analytics & Validator/i }).click();
    await expect(page.getByText(/Server-Side Redemption Simulator/i)).toBeVisible();

    // Promo Code Generation Agent tab
    await page.getByRole('button', { name: /Promo Code Generation Agent/i }).click();
    const agentMsgPromise = page.waitForResponse(
      (res) => res.url().includes('/api/coupons/admin/agent/message') && res.request().method() === 'POST',
    );
    await page.getByText(/Create a 10% discount promo code for new customers/i).click();
    expect((await agentMsgPromise).status()).toBe(200);
    await expect(page.getByText(/Confirm Promo Code Campaign Creation/i)).toBeVisible();

    const confirmPromise = page.waitForResponse(
      (res) => res.url().includes('/api/coupons/admin/agent/confirm') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Confirm & Save/i }).click();
    expect((await confirmPromise).status()).toBe(200);

    expect(failedUrls.filter((u) => !u.includes('ERR_ABORTED'))).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
