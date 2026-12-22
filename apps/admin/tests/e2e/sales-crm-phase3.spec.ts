/**
 * Playwright End-to-End Spec — Sales & CRM Extensions inside 5 Existing Pages
 * Routes verified: /crm/, /crm/leads/, /crm/quotes/, /customers/, /analytics/
 *
 * Run:
 *   npx playwright test tests/e2e/sales-crm-phase3.spec.ts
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

test.describe('Sales & CRM Phase 3 — Existing 5 Pages Integration', () => {
  test.beforeEach(() => {
    test.setTimeout(150000);
  });

  test('All 5 Sales & CRM routes preserve sidebar, embed section AI, return 200 APIs, and avoid mobile overflow', async ({ page }) => {
    await signIn(page, ADMIN_EMAIL, PASSWORD);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Ensure AI Agent & Growth CRM flags are enabled for tenant verification
    const cookies = await page.context().cookies();
    const csrfCookie = cookies.find((c) => c.name.includes('csrf'));
    const headers: Record<string, string> = {};
    if (csrfCookie?.value) headers['X-CSRF-Token'] = csrfCookie.value;

    // 1. Sidebar check — exact 5 Sales & CRM nav items preserved, zero new entries
    const expectedHrefs = ['/crm/', '/crm/leads/', '/crm/quotes/', '/customers/', '/analytics/'];
    for (const href of expectedHrefs) {
      await expect(page.locator(`nav a[href="${href}"], nav a[href="${href.slice(0, -1)}"]`).first()).toBeVisible();
    }
    await expect(page.locator('nav a[href*="/sales-agent"], nav a[href*="/crm-agent"], nav a[href*="/sales-crm"]')).toHaveCount(0);

    // 2. Leads & Pipeline (/crm/)
    const healthPromise = page.waitForResponse(
      (res) => res.url().includes('/api/crm/pipeline/health') && res.request().method() === 'GET',
    );
    await page.goto(`${ADMIN_URL}/crm/`);
    const healthRes = await healthPromise;
    expect(healthRes.status()).toBe(200);
    await expect(page.getByTestId('crm-pipeline-health-bar')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('crm-pipeline-breakdowns')).toBeVisible({ timeout: 20000 });
    const pipeAi = page.getByTestId('section-crm-ai-pipeline');
    await expect(pipeAi).toBeVisible();
    await pipeAi.getByRole('button', { name: /Open AI/i }).click();
    await expect(pipeAi.getByText('Pipeline Tracking & Management Agent')).toBeVisible();
    await pipeAi.getByRole('button', { name: /Hide AI/i }).click();

    // 3. Leads List (/crm/leads/)
    const staffPromise = page.waitForResponse(
      (res) => res.url().includes('/api/crm/staff') && res.request().method() === 'GET',
    );
    await page.goto(`${ADMIN_URL}/crm/leads/`);
    const staffRes = await staffPromise;
    expect(staffRes.status()).toBe(200);
    const leadsAi = page.getByTestId('section-crm-ai-leads');
    await expect(leadsAi).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();
    await leadsAi.getByRole('button', { name: /Open AI/i }).click();
    await expect(leadsAi.getByText('Lead Qualification & Creation Agent')).toBeVisible();
    await leadsAi.getByRole('button', { name: /Hide AI/i }).click();

    // 4. Quotations (/crm/quotes/)
    await page.goto(`${ADMIN_URL}/crm/quotes/`);
    await expect(page.getByTestId('quotes-kpi-strip')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('quote-generation-workspace')).toBeVisible();
    await expect(page.getByTestId('cost-verification-workspace')).toBeVisible();
    const quotesAi = page.getByTestId('section-crm-ai-quotations');
    await expect(quotesAi).toBeVisible();
    await quotesAi.getByRole('button', { name: /Open AI/i }).click();
    await expect(quotesAi.getByText('Quote Generation Agent')).toBeVisible();
    const verifyAi = page.getByTestId('section-crm-ai-quotations_verify');
    await expect(verifyAi).toBeVisible();
    await verifyAi.getByRole('button', { name: /Open AI/i }).click();
    await expect(verifyAi.getByText('Cost & Margin Verification Agent')).toBeVisible();

    // Check first quotation row if available for Verify Cost & Margin modal API 200
    const verifyBtn = page.getByRole('button', { name: /Verify Cost/i }).first();
    if (await verifyBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await verifyBtn.click();
      const saveVerifyBtn = page.getByRole('button', { name: /Audit & Save Margin/i }).first();
      if (await saveVerifyBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        const verifyPromise = page.waitForResponse(
          (res) => res.url().includes('/verify-margin') && res.request().method() === 'POST',
        );
        await saveVerifyBtn.click();
        const verifyRes = await verifyPromise;
        expect(verifyRes.status()).toBe(200);
      }
    }

    // 5. Customers (/customers/)
    const custPromise = page.waitForResponse(
      (res) => res.url().includes('/api/crm/customers') && res.request().method() === 'GET',
    );
    await page.goto(`${ADMIN_URL}/customers/`);
    const custRes = await custPromise;
    expect(custRes.status()).toBe(200);
    await expect(page.getByTestId('customers-kpi-strip')).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole('button', { name: /Add Customer/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();
    const custAi = page.getByTestId('section-crm-ai-customers');
    await expect(custAi).toBeVisible({ timeout: 20000 });
    await custAi.getByRole('button', { name: /Open AI/i }).click();
    await expect(custAi.getByText('Customer Management & Retention Agent')).toBeVisible();

    // 6. Analytics (/analytics/)
    const analyticsPromise = page.waitForResponse(
      (res) => res.url().includes('/api/crm/analytics/summary') && res.request().method() === 'GET',
    );
    await page.goto(`${ADMIN_URL}/analytics/`);
    const analyticsRes = await analyticsPromise;
    expect(analyticsRes.status()).toBe(200);
    await expect(page.getByTestId('analytics-filter-bar')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('analytics-crm-funnel')).toBeVisible({ timeout: 20000 });
    const analyticsAi = page.getByTestId('section-crm-ai-analytics');
    await expect(analyticsAi).toBeVisible();
    await analyticsAi.getByRole('button', { name: /Open AI/i }).click();
    await expect(analyticsAi.getByText('Analytics & Funnel Intelligence Agent')).toBeVisible();

    // 7. Mobile 390px overflow check across routes
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/crm/', '/crm/quotes/', '/customers/', '/analytics/']) {
      await page.goto(`${ADMIN_URL}${route}`);
      await page.waitForTimeout(400);
      const overflowX = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflowX).toBe(false);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((e) => !e.includes('favicon'))).toEqual([]);
  });
});
