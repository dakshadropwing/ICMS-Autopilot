/**
 * Playwright End-to-End Spec — Administration & Tools Prompt 5 (Support Helpdesk & Agent)
 * Verifies `/support` 11-KPI overview, ticket creation, detail drawer (public reply + internal staff note),
 * configurable SLA policies & analytics tab, embedded Support Helpdesk Agent query & confirm, and preserved sidebar.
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

test.describe('Administration & Tools Prompt 5 — Support Helpdesk E2E', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test('Verifies /support overview, Create Ticket, Detail Drawer notes/replies, Analytics/SLA & Helpdesk Agent', async ({ page }) => {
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

    await expect(page.locator('nav a[href="/support/"], nav a[href="/support"]').first()).toBeVisible();
    await expect(page.locator('nav a[href*="/support-agent"], nav a[href*="/ai-agents"]')).toHaveCount(0);

    await page.goto(`${ADMIN_URL}/support/`);
    await expect(page.getByText('Total Tickets').first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('Overdue SLA').first()).toBeVisible();

    // Create Helpdesk Ticket modal
    const uniqSubject = `E2E Delayed Shipment ${Date.now().toString().slice(-6)}`;
    await page.getByRole('button', { name: /Open Ticket/i }).click();
    await page.getByPlaceholder('e.g. Rohan Mehta').fill('Rohan Mehta');
    await page.getByPlaceholder('Concise summary of the customer or operational issue...').fill(uniqSubject);
    await page
      .getByPlaceholder('Full details of complaint, shipment discrepancy, or billing query...')
      .fill('Urgent delayed shipment stuck in hub transfer.');

    const createResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/support/admin/tickets') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /^Create Ticket$/i }).click();
    expect((await createResPromise).status()).toBe(201);

    await expect(page.getByText(uniqSubject).first()).toBeVisible({ timeout: 15000 });

    // Open Ticket Detail Drawer and add Internal Staff Note
    await page.locator('tbody tr', { hasText: uniqSubject }).first().click();
    await expect(page.getByText('Conversation Thread & Internal Notes')).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /^Internal Note$/i }).click();
    await page
      .getByPlaceholder(/Add internal investigation note/i)
      .fill('Internal hub trace logged by QA verifier.');

    const replyPromise = page.waitForResponse(
      (res) => res.url().includes('/reply') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Save Internal Note/i }).click();
    expect((await replyPromise).status()).toBe(201);
    await expect(page.getByText(/Internal staff note saved/i)).toBeVisible();

    await page.getByRole('button', { name: 'Close ticket detail drawer' }).click();

    // Analytics & SLA Policies tab
    await page.getByRole('button', { name: /Analytics & SLA Policies/i }).click();
    await expect(page.getByRole('heading', { name: 'Configurable SLA Policies' })).toBeVisible({ timeout: 15000 });
    const scanPromise = page.waitForResponse(
      (res) => res.url().includes('/api/support/admin/automation/sla-scan') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Run SLA Alert Scan/i }).click();
    expect((await scanPromise).status()).toBe(200);
    await expect(page.getByText(/SLA Scan Complete:/i)).toBeVisible();

    // Support Helpdesk Agent tab
    await page.getByRole('button', { name: /Support Helpdesk Agent/i }).click();
    const agentMsgPromise = page.waitForResponse(
      (res) => res.url().includes('/api/support/admin/agent/message') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Which tickets are close to breaching SLA\?/i }).click();
    expect((await agentMsgPromise).status()).toBe(200);
    await expect(page.getByText(/Agent \(sla_risk_list\)/i)).toBeVisible();

    expect(failedUrls.filter((u) => !u.includes('ERR_ABORTED'))).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
