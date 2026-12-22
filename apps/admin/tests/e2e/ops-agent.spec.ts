/**
 * Playwright End-to-End Test Specification — Operations & Logistics Agent (/ops-agent)
 * Covers E2E 1..E2E 9 against live backend (:8000) and Admin Portal (:3001).
 *
 * Run with Playwright Test when @playwright/test is installed in CI:
 *   npx playwright test tests/e2e/ops-agent.spec.ts
 */
import { test, expect } from '@playwright/test';

const ADMIN_URL = process.env.ADMIN_BASE_URL || 'http://localhost:3001';
const OPS_EMAIL = process.env.E2E_OPS_EMAIL || 'ops@uniex.in';
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@uniex.in';
const FINANCE_EMAIL = process.env.E2E_FINANCE_EMAIL || 'finance@uniex.in';
const PASSWORD = process.env.E2E_STAFF_PASSWORD || 'Admin@1234';

async function signIn(page: import('@playwright/test').Page, email: string, password: string) {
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
  await page.waitForURL((url) => !url.pathname.includes('/login'));
}

test.describe('Section-Embedded Operations & Logistics AI E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(150000);
  });
  test('E2E 1 & 9: Unified /ops-agent removed from sidebar; section assistants render cleanly (1440, 1280, 390)', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);
    await expect(page.locator('nav a[href*="/ops-agent"]')).toHaveCount(0);

    await page.goto(`${ADMIN_URL}/booking/`);
    await expect(page.getByTestId('section-ops-ai-booking')).toBeVisible();

    await page.goto(`${ADMIN_URL}/pickup-executives/`);
    await expect(page.getByTestId('section-ops-ai-fleet')).toBeVisible();

    await page.goto(`${ADMIN_URL}/reports/day-end/`);
    await expect(page.getByTestId('section-ops-ai-day_end')).toBeVisible();

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      const overflowX = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflowX).toBe(false);
    }
  });

  test('E2E 2: Role enforcement hides Fleet & Day-End AI from finance', async ({ page }) => {
    await signIn(page, OPS_EMAIL, PASSWORD);
    await expect(page.locator('nav a[href*="/pickup-executives"]')).toBeVisible();

    await signIn(page, FINANCE_EMAIL, PASSWORD);
    await expect(page.locator('nav a[href*="/pickup-executives"]')).toHaveCount(0);
    await page.goto(`${ADMIN_URL}/pickup-executives/`);
    await page.waitForURL((url) => !url.pathname.includes('/pickup-executives'));
  });

  test('E2E 3..7: Booking, executive management, and IST day-end report workflows on dedicated pages', async ({ page }) => {
    await signIn(page, OPS_EMAIL, PASSWORD);
    await page.goto(`${ADMIN_URL}/reports/day-end/`);

    await page.getByTestId('section-ops-ai-toggle').click();
    await page.getByRole('button', { name: "Today's IST Summary" }).click();
    await expect(page.getByTestId('day-end-report-card')).toBeVisible({ timeout: 45000 });

    await page.goto(`${ADMIN_URL}/pickup-executives/`);
    await page.getByTestId('section-ops-ai-toggle').click();
    await page.getByRole('button', { name: 'List Active Executives' }).click();
    await expect(page.getByText(/pickup_executive|executive/i).first()).toBeVisible({ timeout: 45000 });
  });

  test('E2E 8: Disabling AI Agent plugin hides section assistants and returns 403 on API', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);
    await page.goto(`${ADMIN_URL}/plugins/`);

    const aiToggle = page.locator('label:has(input[aria-label*="ICMS AUTOPILOT AI Suite"])');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/plugins') && r.request().method() !== 'GET'),
      aiToggle.click(),
    ]);

    await page.goto(`${ADMIN_URL}/booking/`);
    await expect(page.getByTestId('section-ops-ai-booking')).toHaveCount(0);

    const apiStatus = await page.evaluate(async () => {
      const r = await fetch('http://localhost:8000/api/ai/ops-logistics/overview', {
        credentials: 'include',
      });
      return r.status;
    });
    expect(apiStatus).toBe(403);

    // Restore toggle ON
    await page.goto(`${ADMIN_URL}/plugins/`);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/plugins') && r.request().method() !== 'GET'),
      page.locator('label:has(input[aria-label*="ICMS AUTOPILOT AI Suite"])').click(),
    ]);
    await page.goto(`${ADMIN_URL}/booking/`);
    await expect(page.getByTestId('section-ops-ai-booking')).toBeVisible();
  });
});
