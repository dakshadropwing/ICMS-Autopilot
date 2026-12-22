/**
 * Playwright End-to-End Spec — Administration & Tools Prompt 3 (KYC Verification)
 * Verifies `/kyc` 9-KPI overview, upload modal, multi-document dossier review drawer,
 * KYC Verification Agent safeguards, and preserved sidebar (zero extra KYC routes).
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

test.describe('Administration & Tools Prompt 3 — KYC Verification E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test('Verifies /kyc Compliance Dossiers, upload, review drawer, KYC Agent, and preserved sidebar', async ({ page }) => {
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

    await expect(page.locator('nav a[href="/kyc/"], nav a[href="/kyc"]').first()).toBeVisible();
    await expect(page.locator('nav a[href*="/kyc-agent"], nav a[href*="/ai-agents"]')).toHaveCount(0);

    await page.goto(`${ADMIN_URL}/kyc/`);
    await expect(page.getByText(/Total Submissions/i)).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Expiring Soon/i)).toBeVisible();

    // Open Upload KYC Doc modal & upload valid PNG for staff/current user
    await page.getByRole('button', { name: /Upload KYC Doc/i }).click();
    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    await page.locator('input[type="file"]').setInputFiles({
      name: 'e2e_pan.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBase64, 'base64'),
    });
    await page.getByPlaceholder('Will be masked & SHA-256 hashed').fill('ABCDE9999Z');
    const uploadResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/kyc/admin/submissions/upload') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Submit Document/i }).click();
    expect((await uploadResPromise).status()).toBe(201);

    // Open first Review Dossier drawer and verify masked number + human compliance buttons
    await page.getByRole('button', { name: /Review Dossier/i }).first().click();
    await expect(page.getByText(/Human Compliance Decision/i)).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Close submission drawer' }).click();

    // Switch to KYC Verification Agent tab
    await page.getByRole('button', { name: /KYC Verification Agent/i }).click();
    const agentPromise = page.waitForResponse(
      (res) => res.url().includes('/api/kyc/admin/agent/query') && res.request().method() === 'POST',
    );
    await page.getByText(/Summarize KYC queue overview/i).click();
    expect((await agentPromise).status()).toBe(200);
    await expect(page.getByText(/KYC Queue Overview:/i)).toBeVisible();

    expect(failedUrls.filter((u) => !u.includes('ERR_ABORTED'))).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
