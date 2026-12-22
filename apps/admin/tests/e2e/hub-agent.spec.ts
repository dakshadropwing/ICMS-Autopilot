/**
 * Playwright End-to-End Test Specification — Hub Management Agent (/hub-agent)
 * Covers sidebar navigation, live hub telemetry, role/feature-flag gating,
 * natural-language hub query + confirmation card workflow, and responsive viewports.
 *
 * Run with Playwright Test when @playwright/test is installed in CI:
 *   npx playwright test tests/e2e/hub-agent.spec.ts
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

test.describe('Section-Embedded Hub AI Assistants E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });
  test('Unified /hub-agent is removed from sidebar; /hubs, /hubs/[id], and /hub-reports embed section-scoped AI safely', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);
    await expect(page.locator('nav a[href*="/hub-agent"]')).toHaveCount(0);

    await page.goto(`${ADMIN_URL}/hubs/`);
    await expect(page.getByTestId('section-hub-ai-hubs')).toBeVisible();

    await page.goto(`${ADMIN_URL}/hubs/1/`);
    await expect(page.getByTestId('section-hub-ai-handovers')).toBeVisible({ timeout: 15000 });
    await page.getByRole('tab', { name: 'Overview' }).click();
    await expect(page.getByTestId('section-hub-ai-overview')).toBeVisible();
    await page.getByRole('tab', { name: /In-Hub Inventory/i }).click();
    await expect(page.getByTestId('section-hub-ai-inventory')).toBeVisible();
    await page.getByRole('tab', { name: /Inter-Hub Transfers/i }).click();
    await expect(page.getByTestId('section-hub-ai-handovers')).toBeVisible();
    await page.getByRole('tab', { name: /Line Halls/i }).click();
    await expect(page.getByTestId('section-hub-ai-dispatch')).toBeVisible();
    await page.getByRole('tab', { name: /Staff & Crew/i }).click();
    await expect(page.getByTestId('section-hub-ai-staff')).toBeVisible();

    await page.goto(`${ADMIN_URL}/hub-reports/`);
    await expect(page.getByTestId('section-hub-ai-reports')).toBeVisible();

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

  test('Role enforcement hides Hub sections and AI assistant from finance', async ({ page, browser }) => {
    await signIn(page, OPS_EMAIL, PASSWORD);
    await expect(page.locator('nav a[href*="/hubs"]')).toBeVisible();

    const finCtx = await browser.newContext();
    const finPage = await finCtx.newPage();
    try {
      await signIn(finPage, FINANCE_EMAIL, PASSWORD);
      await expect(finPage.locator('nav a[href*="/hubs"]')).toHaveCount(0);
      await finPage.goto(`${ADMIN_URL}/hubs/`);
      await finPage.waitForURL((url) => !url.pathname.includes('/hubs'));
    } finally {
      await finCtx.close();
    }
  });

  test('Disabling AI Agent plugin hides section assistants and blocks API with 403', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);
    await page.goto(`${ADMIN_URL}/plugins/`);

    const aiToggle = page.locator('label:has(input[aria-label*="ICMS AUTOPILOT AI Suite"])');
    await aiToggle.click();

    await page.goto(`${ADMIN_URL}/hubs/`);
    await expect(page.getByTestId('section-hub-ai-hubs')).toHaveCount(0);

    const apiStatus = await page.evaluate(async () => {
      const r = await fetch('http://localhost:8000/api/ai/hub/overview', {
        credentials: 'include',
      });
      return r.status;
    });
    expect(apiStatus).toBe(403);

    await page.goto(`${ADMIN_URL}/plugins/`);
    await page.locator('label:has(input[aria-label*="ICMS AUTOPILOT AI Suite"])').click();
    await page.goto(`${ADMIN_URL}/hubs/`);
    await expect(page.getByTestId('section-hub-ai-hubs')).toBeVisible();
  });
});
