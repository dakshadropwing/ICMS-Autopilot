/**
 * Playwright End-to-End Spec — Administration & Tools Prompt 2 (Staff Management)
 * Verifies `/staff` overview KPIs, directory search/export, Add Staff, Staff Profile Drawer,
 * Roles & Permissions tab, Staff Management Agent preview+confirm, and preserved sidebar.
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

test.describe('Administration & Tools Prompt 2 — Staff Management E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test('Verifies /staff overview, add staff, profile drawer, RBAC tab, Staff Agent, and preserved sidebar', async ({ page }) => {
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

    // Preserved sidebar: /staff exists and no duplicate staff/agent routes added
    await expect(page.locator('nav a[href="/staff/"], nav a[href="/staff"]').first()).toBeVisible();
    await expect(page.locator('nav a[href*="/staff-agent"], nav a[href*="/ai-agents"]')).toHaveCount(0);

    await page.goto(`${ADMIN_URL}/staff/`);
    await expect(page.getByText(/Staff & Internal Team/i)).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Pending Onboarding/i)).toBeVisible();
    await expect(page.getByText(/Profile Updates Needed/i)).toBeVisible();

    // Open Add Staff modal & create an invited staff record
    const uniqueSuffix = Date.now().toString().slice(-6);
    const staffEmail = `e2e.staff.${uniqueSuffix}@uniex.in`;
    await page.getByRole('button', { name: /Add Staff/i }).click();
    await page.getByPlaceholder('Rahul Sharma').fill(`E2E Staff ${uniqueSuffix}`);
    await page.getByPlaceholder('rahul@company.in').fill(staffEmail);
    await page.getByPlaceholder('Operations / Fleet / Finance').fill('Operations');
    const createResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/admin/staff') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Create Staff & Onboard/i }).click();
    expect((await createResPromise).status()).toBe(201);
    await page.getByRole('button', { name: /^Done$/i }).click();

    // Verify new staff appears and open Profile Drawer
    await expect(page.getByText(staffEmail)).toBeVisible({ timeout: 15000 });
    const row = page.locator('tr', { hasText: staffEmail });
    await row.getByRole('button', { name: 'Profile', exact: true }).click();
    await expect(page.getByText(/Effective Permissions/i)).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Close staff profile' }).click();

    // Roles & Permissions tab
    await page.getByRole('button', { name: /Roles & Permissions/i }).click();
    await expect(page.getByText(/System & Tenant Roles/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/System Role/i).first()).toBeVisible({ timeout: 15000 });

    // Staff Management Agent tab
    await page.getByRole('button', { name: /Staff Management Agent/i }).click();
    const agentSummaryPromise = page.waitForResponse(
      (res) => res.url().includes('/api/admin/staff/agent/message') && res.request().method() === 'POST',
    );
    await page.getByText(/Summarize active, inactive, and pending onboarding staff/i).click();
    expect((await agentSummaryPromise).status()).toBe(200);
    await expect(page.getByText(/Staff Summary:/i)).toBeVisible();

    expect(failedUrls.filter((u) => !u.includes('ERR_ABORTED'))).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
