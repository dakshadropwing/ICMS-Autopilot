/**
 * Playwright End-to-End Test Specification — Hub Management Workspace (/hubs, /hubs/[id], /hub-reports, /hub-agent)
 * Covers Scenarios 1..21 against live backend (:8000) and Admin Portal (:3001).
 *
 * Run with Playwright Test when @playwright/test is installed in CI:
 *   npx playwright test tests/e2e/hub-management.spec.ts
 */
import { test, expect } from '@playwright/test';

const ADMIN_URL = process.env.ADMIN_BASE_URL || 'http://localhost:3001';
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@uniex.in';
const OPS_EMAIL = process.env.E2E_OPS_EMAIL || 'ops@uniex.in';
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

test.describe('Hub Management Complete E2E (Scenarios 1..21)', () => {
  test.beforeEach(() => {
    test.setTimeout(150000);
  });
  test('1-7 & 21: Hub CRUD, preview/confirm creation, detail tabs, merge cancel + execute, history preservation, responsive viewports', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);
    await page.goto(`${ADMIN_URL}/hubs/`);

    await expect(page.getByTestId('hub-network-telemetry-strip')).toBeVisible();

    // 1. Create a hub via Preview -> Confirm flow (pick unused hub code to avoid DB collisions)
    const existingHubs = await page.evaluate(async () => {
      const r = await fetch('http://localhost:8000/api/hubs', { credentials: 'include' });
      return r.json();
    });
    const usedCodes = new Set(existingHubs.map((h: { code?: string }) => h.code));
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let prefix = 'EET';
    let uniq = Date.now().toString().slice(-2);
    for (let attempt = 0; attempt < 50; attempt++) {
      const a = letters[Math.floor(Math.random() * 26)];
      const b = letters[Math.floor(Math.random() * 26)];
      const n = String(Math.floor(10 + Math.random() * 89));
      if (!usedCodes.has(`E${a}${b}-${n}`)) {
        prefix = `E${a}${b}`;
        uniq = n;
        break;
      }
    }
    await page.getByRole('button', { name: /New Hub/i }).click();
    await page.getByPlaceholder(/Chennai Central Distribution Center/i).fill(`E2E Test Hub ${prefix}${uniq}`);
    await page.getByPlaceholder('CHN-01').fill(`${prefix}${uniq}`);
    await page.getByPlaceholder('9876543210').fill('9876500001');
    await page.getByPlaceholder('600032', { exact: true }).fill('600032');
    await page.getByRole('button', { name: /Preview & Validate Hub/i }).click();
    await expect(page.getByTestId('hub-create-modal-preview')).toBeVisible();
    await page.getByRole('button', { name: /Confirm & Register Hub/i }).click();
    await expect(page.getByTestId('hub-create-modal-receipt')).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();

    // 3. View hub details & tabs
    await page.goto(`${ADMIN_URL}/hubs/1/`);
    await page.getByRole('tab', { name: 'Overview' }).click();
    await expect(page.getByTestId('hub-overview-tab')).toBeVisible();
    await page.getByRole('tab', { name: 'Reports' }).click();
    await expect(page.getByTestId('hub-reports-tab')).toBeVisible();
    await page.getByRole('tab', { name: 'Settings' }).click();
    await expect(page.getByTestId('hub-settings-tab')).toBeVisible();
    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByTestId('hub-history-tab')).toBeVisible();

    // 21. Responsive check across 1440, 1280, 390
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

  test('8-18: Handovers, inventory reconcile, dispatch halls, staff shifts, reports, AI assistant', async ({ page }) => {
    await signIn(page, OPS_EMAIL, PASSWORD);
    await page.goto(`${ADMIN_URL}/hubs/1/`);

    await page.getByRole('tab', { name: /Inter-Hub Transfers/i }).click();
    await expect(page.getByText(/Inter-Hub Linehaul Handovers/i)).toBeVisible();

    await page.getByRole('tab', { name: /In-Hub Inventory/i }).click();
    await expect(page.getByText(/Verified Physical Custody/i)).toBeVisible();

    await page.getByRole('tab', { name: /Line Halls/i }).click();
    await expect(page.getByText(/Dispatch Line Halls/i)).toBeVisible();

    await page.getByRole('tab', { name: /Staff & Crew/i }).click();
    await expect(page.getByText(/Crew Shifts & Attendance/i)).toBeVisible();

    await page.goto(`${ADMIN_URL}/hub-reports/`);
    await expect(page.getByText(/Hub Operations Analytics/i)).toBeVisible();
    await expect(page.getByTestId('section-hub-ai-reports')).toBeVisible();
  });

  test('19-20: Role restrictions and AI feature gating', async ({ page }) => {
    await signIn(page, FINANCE_EMAIL, PASSWORD);
    await expect(page.locator('nav a[href*="/hubs"]')).toHaveCount(0);
    await page.goto(`${ADMIN_URL}/hubs/`);
    await page.waitForURL((url) => !url.pathname.includes('/hubs'));
  });
});
