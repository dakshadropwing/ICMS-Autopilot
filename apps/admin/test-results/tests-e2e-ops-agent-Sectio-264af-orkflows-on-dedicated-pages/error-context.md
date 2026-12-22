# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/e2e/ops-agent.spec.ts >> Section-Embedded Operations & Logistics AI E2E >> E2E 3..7: Booking, executive management, and IST day-end report workflows on dedicated pages
- Location: tests/e2e/ops-agent.spec.ts:73:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByTestId('day-end-report-card')
Expected: visible
Timeout: 45000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByTestId('day-end-report-card') with timeout 45000ms
  - waiting for getByTestId('day-end-report-card')

```

```yaml
- alert
- complementary:
  - button "Collapse sidebar"
  - link "ICMS-AUTOPILOT Operations Staff":
    - /url: /
    - img
    - text: ICMS-AUTOPILOT Operations Staff
  - button "Switch to dark mode"
  - navigation:
    - button "Operations & Logistics" [expanded]
    - link "Overview":
      - /url: /
    - link "Shipments":
      - /url: /shipments/
    - link "New Booking":
      - /url: /booking/
    - link "Manifest & Bags":
      - /url: /manifest/
    - link "Fleet & Executives":
      - /url: /pickup-executives/
    - link "Field Operations":
      - /url: /delivery/
    - link "Day-End Report":
      - /url: /reports/day-end/
    - link "Claims & Disputes":
      - /url: /claims/
    - button "Hub Operations" [expanded]
    - link "Hub Management":
      - /url: /hubs/
    - link "Hub Reports":
      - /url: /hub-reports/
    - button "Sales & CRM" [expanded]
    - link "Customers":
      - /url: /customers/
    - button "Finance & Pricing" [expanded]
    - link "Proforma Invoices":
      - /url: /invoices/
    - link "Vendor Bills":
      - /url: /vendor-bills/
    - link "Pricing Console":
      - /url: /pricing/
    - link "Wallet Lookup":
      - /url: /wallet/
    - button "AI & Automation" [expanded]
    - link "AI Command Center":
      - /url: /ai-assistant/
    - link "AI Conversation Queue":
      - /url: /ai-assistant-console/
    - button "Administration & Tools" [expanded]
    - link "KYC Verification":
      - /url: /kyc/
    - link "Support Helpdesk":
      - /url: /support/
  - text: D Divya Raghavan ops@uniex.in
  - button "Sign out"
- banner:
  - text: ICMS-AUTOPILOT T-1
  - textbox "Search..."
  - button "⌘K"
  - link "Open ICMS-AUTOPILOT Command Center":
    - /url: /ai-assistant/
    - text: AI Copilot
  - button "Notifications": "6"
  - button "User profile menu": D Divya Raghavan Operations Staff
- text: Peak Season International Linehaul Cutoffs MAA, BOM, and DEL Gateway manifests dispatch at 20:30 IST daily through December.
- link "Open Manifests":
  - /url: /manifest/
- button "Dismiss notification"
- main:
  - heading "Daily Operations & Print Report" [level=1]
  - paragraph: View and print the official UNIEX courier daily ledger sheet (Pickup, Expenses & Daily Summary).
  - textbox: 2026-12-22
  - button "Refresh"
  - button "Edit Expenses (10)"
  - button "Show Financial P&L"
  - button "Automate EOD Closure"
  - button "EOD History"
  - button "Print Report"
  - region "Day-End AI Copilot":
    - heading "Day-End AI Copilot" [level=2]
    - text: AI Copilot IST 2026-12-22 · Open · Health 100%
    - paragraph: Authoritative IST KPIs, unreconciled cash & NDR anomalies, health score & confirmed closure
    - button "Today's IST Summary"
    - button "Close Day-End Snapshot"
    - button "Hide"
    - paragraph: Show today's IST day-end report with historical closures.
    - paragraph: Operations & Logistics AI is temporarily unavailable — please retry shortly or perform the task directly in Shipments, Fleet & Executives, or Day-End Report.
    - textbox "e.g. Show today's IST day-end report, explain unreconciled cash, or close day-end"
    - button "Send to section AI" [disabled]
  - text: "Print Header Settings: Staff Name:"
  - textbox "e.g. John Doe / Admin"
  - text: "Area / Branch:"
  - textbox "e.g. Chennai Central / Airport": Chennai Central
  - text: "* These entries will be printed in the top right box of the Daily Report. UNI EX"
  - img
  - text: COURIER Fast • Safe • Worldwide
  - heading "DAILY REPORT" [level=1]
  - text: "PICKUP | EXPENSES | SUMMARY Date : 22/12/2026 Staff Name : Area : Chennai Central 1. PICKUP / INCOMING (UP TO 15)"
  - table:
    - rowgroup:
      - row "S.No AWB Customer Name Phone Number Pickup Area Pickup Time (M / A / E) Staff Name Staff Area Payment Total Cash Total Bank Pending":
        - columnheader "S.No"
        - columnheader "AWB"
        - columnheader "Customer Name"
        - columnheader "Phone Number"
        - columnheader "Pickup Area"
        - columnheader "Pickup Time (M / A / E)"
        - columnheader "Staff Name"
        - columnheader "Staff Area"
        - columnheader "Payment"
        - columnheader "Total Cash"
        - columnheader "Total Bank"
        - columnheader "Pending"
      - row "Cash Bank":
        - columnheader "Cash"
        - columnheader "Bank"
    - rowgroup:
      - row "1":
        - cell "1"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "2":
        - cell "2"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "3":
        - cell "3"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "4":
        - cell "4"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "5":
        - cell "5"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "6":
        - cell "6"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "7":
        - cell "7"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "8":
        - cell "8"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "9":
        - cell "9"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "10":
        - cell "10"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "11":
        - cell "11"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "12":
        - cell "12"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "13":
        - cell "13"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "14":
        - cell "14"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "15":
        - cell "15"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "TOTAL":
        - cell "TOTAL"
        - cell
        - cell
        - cell
        - cell
        - cell
  - text: 2. EXPENSES (10)
  - table:
    - rowgroup:
      - row "S.No Date Expense Category Vendor / Payee Description Amount Paid By Remarks":
        - columnheader "S.No"
        - columnheader "Date"
        - columnheader "Expense Category"
        - columnheader "Vendor / Payee"
        - columnheader "Description"
        - columnheader "Amount"
        - columnheader "Paid By"
        - columnheader "Remarks"
    - rowgroup:
      - row "1":
        - cell "1"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "2":
        - cell "2"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "3":
        - cell "3"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "4":
        - cell "4"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "5":
        - cell "5"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "6":
        - cell "6"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "7":
        - cell "7"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "8":
        - cell "8"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "9":
        - cell "9"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "10":
        - cell "10"
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
        - cell
      - row "TOTAL":
        - cell "TOTAL"
        - cell
        - cell
        - cell
  - text: 3. DAILY SUMMARY
  - table:
    - rowgroup:
      - row "S.No Date Cash Bank Pending Total Collected (Cash + Bank) Total Business Amount":
        - columnheader "S.No"
        - columnheader "Date"
        - columnheader "Cash"
        - columnheader "Bank"
        - columnheader "Pending"
        - columnheader "Total Collected (Cash + Bank)"
        - columnheader "Total Business Amount"
    - rowgroup:
      - row "1 22/12/2026 0 0 0 0 0":
        - cell "1"
        - cell "22/12/2026"
        - cell "0"
        - cell "0"
        - cell "0"
        - cell "0"
        - cell "0"
```

# Test source

```ts
  1   | /**
  2   |  * Playwright End-to-End Test Specification — Operations & Logistics Agent (/ops-agent)
  3   |  * Covers E2E 1..E2E 9 against live backend (:8000) and Admin Portal (:3001).
  4   |  *
  5   |  * Run with Playwright Test when @playwright/test is installed in CI:
  6   |  *   npx playwright test tests/e2e/ops-agent.spec.ts
  7   |  */
  8   | import { test, expect } from '@playwright/test';
  9   | 
  10  | const ADMIN_URL = process.env.ADMIN_BASE_URL || 'http://localhost:3001';
  11  | const OPS_EMAIL = process.env.E2E_OPS_EMAIL || 'ops@uniex.in';
  12  | const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@uniex.in';
  13  | const FINANCE_EMAIL = process.env.E2E_FINANCE_EMAIL || 'finance@uniex.in';
  14  | const PASSWORD = process.env.E2E_STAFF_PASSWORD || 'Admin@1234';
  15  | 
  16  | async function signIn(page: import('@playwright/test').Page, email: string, password: string) {
  17  |   await page.context().clearCookies();
  18  |   await page.goto(`${ADMIN_URL}/login/`);
  19  |   await page.getByPlaceholder('admin@company.com').fill(email);
  20  |   await page.getByPlaceholder('Enter password').fill(password);
  21  |   for (let attempt = 0; attempt < 2; attempt++) {
  22  |     await page.getByRole('button', { name: /sign in/i }).click();
  23  |     const rateLimited = await page
  24  |       .getByText(/Too many requests/i)
  25  |       .isVisible({ timeout: 1500 })
  26  |       .catch(() => false);
  27  |     if (!rateLimited) break;
  28  |     await page.waitForTimeout(62000);
  29  |   }
  30  |   await page.waitForURL((url) => !url.pathname.includes('/login'));
  31  | }
  32  | 
  33  | test.describe('Section-Embedded Operations & Logistics AI E2E', () => {
  34  |   test.beforeEach(() => {
  35  |     test.setTimeout(150000);
  36  |   });
  37  |   test('E2E 1 & 9: Unified /ops-agent removed from sidebar; section assistants render cleanly (1440, 1280, 390)', async ({ page }) => {
  38  |     await signIn(page, ADMIN_EMAIL, PASSWORD);
  39  |     await expect(page.locator('nav a[href*="/ops-agent"]')).toHaveCount(0);
  40  | 
  41  |     await page.goto(`${ADMIN_URL}/booking/`);
  42  |     await expect(page.getByTestId('section-ops-ai-booking')).toBeVisible();
  43  | 
  44  |     await page.goto(`${ADMIN_URL}/pickup-executives/`);
  45  |     await expect(page.getByTestId('section-ops-ai-fleet')).toBeVisible();
  46  | 
  47  |     await page.goto(`${ADMIN_URL}/reports/day-end/`);
  48  |     await expect(page.getByTestId('section-ops-ai-day_end')).toBeVisible();
  49  | 
  50  |     for (const vp of [
  51  |       { width: 1440, height: 900 },
  52  |       { width: 1280, height: 800 },
  53  |       { width: 390, height: 844 },
  54  |     ]) {
  55  |       await page.setViewportSize(vp);
  56  |       const overflowX = await page.evaluate(
  57  |         () => document.documentElement.scrollWidth > window.innerWidth,
  58  |       );
  59  |       expect(overflowX).toBe(false);
  60  |     }
  61  |   });
  62  | 
  63  |   test('E2E 2: Role enforcement hides Fleet & Day-End AI from finance', async ({ page }) => {
  64  |     await signIn(page, OPS_EMAIL, PASSWORD);
  65  |     await expect(page.locator('nav a[href*="/pickup-executives"]')).toBeVisible();
  66  | 
  67  |     await signIn(page, FINANCE_EMAIL, PASSWORD);
  68  |     await expect(page.locator('nav a[href*="/pickup-executives"]')).toHaveCount(0);
  69  |     await page.goto(`${ADMIN_URL}/pickup-executives/`);
  70  |     await page.waitForURL((url) => !url.pathname.includes('/pickup-executives'));
  71  |   });
  72  | 
  73  |   test('E2E 3..7: Booking, executive management, and IST day-end report workflows on dedicated pages', async ({ page }) => {
  74  |     await signIn(page, OPS_EMAIL, PASSWORD);
  75  |     await page.goto(`${ADMIN_URL}/reports/day-end/`);
  76  | 
  77  |     await page.getByTestId('section-ops-ai-toggle').click();
  78  |     await page.getByRole('button', { name: "Today's IST Summary" }).click();
> 79  |     await expect(page.getByTestId('day-end-report-card')).toBeVisible({ timeout: 45000 });
      |                                                           ^ Error: expect(locator).toBeVisible() failed
  80  | 
  81  |     await page.goto(`${ADMIN_URL}/pickup-executives/`);
  82  |     await page.getByTestId('section-ops-ai-toggle').click();
  83  |     await page.getByRole('button', { name: 'List Active Executives' }).click();
  84  |     await expect(page.getByText(/pickup_executive|executive/i).first()).toBeVisible({ timeout: 45000 });
  85  |   });
  86  | 
  87  |   test('E2E 8: Disabling AI Agent plugin hides section assistants and returns 403 on API', async ({ page }) => {
  88  |     await signIn(page, ADMIN_EMAIL, PASSWORD);
  89  |     await page.goto(`${ADMIN_URL}/plugins/`);
  90  | 
  91  |     const aiToggle = page.locator('label:has(input[aria-label*="ICMS AUTOPILOT AI Suite"])');
  92  |     await Promise.all([
  93  |       page.waitForResponse((r) => r.url().includes('/plugins') && r.request().method() !== 'GET'),
  94  |       aiToggle.click(),
  95  |     ]);
  96  | 
  97  |     await page.goto(`${ADMIN_URL}/booking/`);
  98  |     await expect(page.getByTestId('section-ops-ai-booking')).toHaveCount(0);
  99  | 
  100 |     const apiStatus = await page.evaluate(async () => {
  101 |       const r = await fetch('http://localhost:8000/api/ai/ops-logistics/overview', {
  102 |         credentials: 'include',
  103 |       });
  104 |       return r.status;
  105 |     });
  106 |     expect(apiStatus).toBe(403);
  107 | 
  108 |     // Restore toggle ON
  109 |     await page.goto(`${ADMIN_URL}/plugins/`);
  110 |     await Promise.all([
  111 |       page.waitForResponse((r) => r.url().includes('/plugins') && r.request().method() !== 'GET'),
  112 |       page.locator('label:has(input[aria-label*="ICMS AUTOPILOT AI Suite"])').click(),
  113 |     ]);
  114 |     await page.goto(`${ADMIN_URL}/booking/`);
  115 |     await expect(page.getByTestId('section-ops-ai-booking')).toBeVisible();
  116 |   });
  117 | });
  118 | 
```