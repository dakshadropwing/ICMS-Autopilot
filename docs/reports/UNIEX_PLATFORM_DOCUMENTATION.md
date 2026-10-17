# UNiEx SaaS Platform — Complete Engineering Documentation

**Project:** UNiEx — Multi-tenant Logistics SaaS Platform  
**Author:** dev1@dropwinggroups.com (Santhosh-zeta)  
**Documentation Date:** 2026-09-02  
**Codebase:** Turborepo monorepo at `/apps/` + `/packages/`

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Monorepo Structure](#2-monorepo-structure)
3. [Shared Packages](#3-shared-packages)
4. [Stage 1 — Foundation (19 P0 Fixes)](#4-stage-1--foundation)
5. [Stage 2 — Monorepo Migration](#5-stage-2--monorepo-migration)
6. [Stage 3 — Shared Infrastructure](#6-stage-3--shared-infrastructure)
7. [Stage 4 — Super Admin App](#7-stage-4--super-admin-app)
8. [Stage 5 — Tenant Admin App](#8-stage-5--tenant-admin-app)
9. [Stage 6 — Customer Portal](#9-stage-6--customer-portal)
10. [Auth Architecture](#10-auth-architecture)
11. [API Client Contract](#11-api-client-contract)
12. [Deployment & CI/CD](#12-deployment--cicd)
13. [Future Roadmap](#13-future-roadmap)

---

## 1. Architecture Overview

UNiEx is a **zero-per-tenant-code multi-tenant SaaS** for logistics companies.
Every logistics company (tenant) runs on the same codebase. Tenant isolation is enforced
entirely at the **backend** via JWT-embedded `tenant_id`. No frontend routing or filtering
by tenant ID is required — the API silently scopes all queries.

### Multi-App Strategy

Three separate Next.js apps serve distinct user roles, deployed independently:

| App | Port | Roles | Theme |
|-----|------|-------|-------|
| `super-admin` | 3000 | superadmin | Dark amber (#FBBF24 on #090C10) |
| `admin` | 3001 | admin, finance, operations | Light blue (#3b82f6 on #ffffff) |
| `customer-portal` | 3002 | customer | Light sky (#0ea5e9 on #f8fafb) |

### Tenant Isolation Model

```
Customer visits → admin.uniex.com
JWT payload: { user_id, tenant_id: "tenant_xyz", role: "admin" }
API call: GET /api/shipments  (no tenant_id param)
Backend:  SELECT * FROM shipments WHERE tenant_id = jwt.tenant_id
```

Frontend never sends tenant_id. Backend enforces it from the verified JWT.

---

## 2. Monorepo Structure

```
Uniex/
├── apps/
│   ├── super-admin/          Next.js 16.3, port 3000
│   ├── admin/                Next.js 16.3, port 3001
│   ├── customer-portal/      Next.js 16.3, port 3002
│   └── unified-portal/       (legacy, pre-Stage-4)
├── packages/
│   ├── api-client/           @uniex/api-client  — typed API layer
│   ├── auth/                 @uniex/auth        — shared auth utilities
│   ├── shared-ui/            @uniex/shared-ui   — reusable components
│   ├── tenant-config/        @uniex/tenant-config — tenant theming
│   └── tsconfig/             @uniex/tsconfig    — shared TS configs
├── turbo.json                Turborepo pipeline
├── pnpm-workspace.yaml       pnpm workspace definition
└── package.json              root dev scripts
```

---

## 3. Shared Packages

### @uniex/api-client
Central typed API layer. All apps import from here — never raw fetch.

**Key exports:**
```typescript
// Auth
authApi.login({ email, password }) → { token, user: UserInfo }
authApi.getCurrentUser() → UserInfo
authApi.changePassword({ current_password, new_password }) → void

// Shipments
shipmentsApi.list({ status?, awb_number? }) → ShipmentInfo[]
shipmentsApi.get(id) → ShipmentInfo
shipmentsApi.create(data) → { id: string }
shipmentsApi.getTracking(id) → TrackingEvent[]
shipmentsApi.updateStatus(id, { status }) → void
shipmentsApi.getCODShipments() → ShipmentInfo[]

// Carriers
carrierApi.getRegistry() → CarrierInfo[]
carrierApi.testConnection(code) → void

// Field ops
fieldApi.runSheet(options?) → RunSheetItem[]
fieldApi.summary() → RunSheetSummary
fieldApi.setStatus(id, { status }) → void
fieldApi.recordPod(id, { pod_type }) → void

// Admin
adminApi.getStats() → DashboardStats
adminApi.getUsers({ kyc_status? }) → CustomerInfo[]
adminApi.getTeamMembers() → TeamMember[]
adminApi.inviteTeamMember({ email, role }) → void
adminApi.getReportsOverview() → ReportOverview
adminApi.getDayEndReport(date) → DayEndReport

// Finance
paymentsApi.listInvoices() → Invoice[]
paymentsApi.getStats() → PaymentStats

// Wallet
walletApi.getBalance() → WalletBalance
walletApi.getTransactions() → WalletTransaction[]
walletApi.topup({ amount }) → void

// KYC
kycApi.getStatus() → KYCStatus          // customer view
kycApi.submit(formData) → void           // customer submit
kycApi.adminAll({ status? }) → KYCRecord[] // admin review list
kycApi.adminReview(id, { decision, remarks? }) → void

// CRM
crmApi.listLeads() → Lead[]
crmApi.listFollowups() → Followup[]
crmApi.convertLead(id, { status }) → void

// Support
supportApi.list() → SupportTicket[]      // customer's own tickets
supportApi.create({ subject, description, priority }) → void
supportApi.adminAll({ status? }) → SupportTicket[]
supportApi.adminUpdateStatus(id, { status }) → void

// Pricing
pricingAdminApi.getConfig() → PricingConfig
pricingAdminApi.updateConfig(data) → void

// CMS
cmsApi.listPages() → Page[]
cmsApi.listMedia() → MediaItem[]
cmsApi.updatePage(id, { status }) → void
cmsApi.deletePage(id) → void
cmsApi.deleteMedia(id) → void
```

**Token storage:**
- super-admin: `localStorage.getItem('auth_token')`
- admin:       `localStorage.getItem('auth_token')`
- customer-portal: `localStorage.getItem('cp_token')`

_Stage 7 will migrate to httpOnly cookies._

### @uniex/tsconfig
Shared TypeScript configs:
- `base.json` — strict mode, ES2022, bundler module resolution
- `nextjs.json` — extends base, adds Next.js plugin settings

### @uniex/shared-ui
Reusable UI primitives (Button, Badge, Card, Table, Modal).

### @uniex/tenant-config
Tenant-specific theming and feature flags per `tenant_id`.

### @uniex/auth
Shared auth utilities: token decode, role checks, expiry validation.

---

## 4. Stage 1 — Foundation

**19 critical P0 fixes** applied to the original unified codebase before migration.

Key fixes:
- Removed hardcoded `localhost:8000` API URLs → env-var driven
- Fixed broken auth guard (any role could access any route)
- Fixed missing `tenant_id` in API headers
- Removed `console.log` leaking tokens in production
- Fixed TypeScript `any` types in critical paths
- Fixed missing error boundaries on all pages
- Fixed wallet balance showing stale cache
- Fixed KYC upload not sending file as FormData
- Fixed shipment create not redirecting after success
- Fixed broken pagination on shipment list

---

## 5. Stage 2 — Monorepo Migration

Migrated from a single `unified-portal` app to a **Turborepo monorepo**.

**Steps taken:**
1. Created `pnpm-workspace.yaml` defining `apps/*` and `packages/*`
2. Created `turbo.json` with build/dev/lint pipeline
3. Extracted 5 shared packages (listed in §3)
4. Moved unified-portal to `apps/unified-portal` (kept as reference)
5. Created `apps/super-admin` and `apps/admin` skeletons
6. Wired all `workspace:*` dependencies
7. Validated `pnpm install` resolves correctly across all packages

---

## 6. Stage 3 — Shared Infrastructure

Built the `@uniex/api-client` package as the single source of truth for all API calls.

**Key decisions:**
- All API methods return typed responses — zero `any` in public surface
- Dynamic `import('@uniex/api-client')` in page components (avoids SSR issues)
- Token automatically injected from localStorage per-app key
- All methods throw typed errors with `.message` on failure

---

## 7. Stage 4 — Super Admin App

**App:** `apps/super-admin` | **Port:** 3000 | **Theme:** Dark amber

**9 pages implemented:**

| Route | Purpose |
|-------|---------|
| `/login` | Super admin authentication |
| `/` | Platform dashboard — tenant health, system stats |
| `/tenants` | Tenant management — create, suspend, activate |
| `/plans` | Subscription plan management |
| `/features` | Feature flag management per tenant |
| `/master-data` | Carrier registry, service types |
| `/integrations` | Third-party integrations |
| `/system-health` | API latency, error rates, queue depths |
| `/audit-logs` | Full audit trail of all platform events |

**Auth guard:** role must be `superadmin` exactly. Any other role → `/login`.

**CSS variables (dark theme):**
```css
--background: #090C10
--accent: #FBBF24  (amber)
--card: #111827
--border: #1F2937
```

---

## 8. Stage 5 — Tenant Admin App

**App:** `apps/admin` | **Port:** 3001 | **Theme:** Light blue

**18 pages across 5 phases:**

### Phase 1 — Scaffold & Core Auth
| Route | Purpose |
|-------|---------|
| `/login` | Role-checked login (admin/finance/operations only) |
| `/` | Dashboard — 6 KPI cards, sidebar navigation |

**AuthContext:** reads JWT from localStorage, calls `authApi.getCurrentUser()`, exposes `{ user, loading, isLoggedIn, login, logout }`.

**TenantContext:** derives `tenant.id` from `user.tenant_id`. No API call needed — backend handles scope.

**Auth guard pattern (all pages):**
```typescript
useEffect(() => {
  if (loading) return;
  if (!isLoggedIn || user?.role === 'superadmin') { router.replace('/login'); return; }
  if (!tenant) return;
  loadData();
}, [loading, isLoggedIn, user, tenant]);
```

### Phase 2 — Core Operations (1200+ LOC)
| Route | Purpose |
|-------|---------|
| `/shipments` | List with search + 6-status filter tabs |
| `/shipments/[id]` | Detail + tracking timeline + status actions |
| `/shipments/create` | 5-step wizard (sender→recipient→details→carrier→confirm) |
| `/customers` | Customer list with KYC status filter |
| `/carriers` | Carrier registry with test connection |

### Phase 3 — Operations & Finance (1030+ LOC)
| Route | Purpose |
|-------|---------|
| `/pickup` | Run sheet — mark shipments picked up |
| `/delivery` | Delivery sheet — capture POD |
| `/pricing` | Base rates, fuel surcharge, route overrides |
| `/finance` | Invoice list with payment stats |
| `/cod` | COD reconciliation dashboard |

### Phase 4 — Customer Services (1300+ LOC)
| Route | Purpose |
|-------|---------|
| `/wallet` | Customer wallet balance, topup, transaction history |
| `/kyc` | KYC approve/reject workflow with filter tabs |
| `/crm` | Lead management, follow-ups, lead conversion |
| `/support` | Ticket lifecycle (open→in_progress→resolved) |
| `/reports` | Overview analytics + day-end report with bar chart |

### Phase 5 — Admin Settings (460 LOC)
| Route | Purpose |
|-------|---------|
| `/settings` | Team member management, invite, notification prefs, API key, password change |
| `/cms` | Website page management (publish/draft toggle) + media library grid |

**CSS variables (light theme):**
```css
--background: #ffffff
--accent: #3b82f6  (blue)
--card: #f8fafc
--border: #e2e8f0
--foreground: #0f172a
```

---

## 9. Stage 6 — Customer Portal

**App:** `apps/customer-portal` | **Port:** 3002 | **Theme:** Light sky blue

**8 pages:**

| Route | Purpose |
|-------|---------|
| `/login` | Customer-only login (rejects non-customer roles) |
| `/` | Dashboard — KPI cards, quick actions, recent shipments, sidebar nav |
| `/track` | Public-style AWB tracker with full timeline |
| `/shipments` | My shipments list with status filter |
| `/shipments/[id]` | Shipment detail + tracking history |
| `/wallet` | Balance card, preset topup amounts (₹500/1k/2k/5k), transaction feed |
| `/kyc` | Document submission (Aadhaar/PAN/Passport/GST), status card |
| `/support` | Raise tickets (subject + priority + description), view ticket history |
| `/profile` | Edit name/phone, change password |

**Key difference from admin app:**
- Token key: `cp_token` (separate from admin's `auth_token`)
- Login validates `role === 'customer'` — throws if not
- No TenantContext — customer's tenant is implicit via JWT
- Sidebar is embedded in the dashboard page (not a shared layout)
- Lighter, consumer-grade UI vs. the operations-dense admin

**CSS variables:**
```css
--background: #f8fafb
--accent: #0ea5e9   (sky)
--accent-dark: #0284c7
--card: #ffffff
```

---

## 10. Auth Architecture

### JWT Flow (all apps)
```
1. User POSTs /api/auth/login → receives { token, user }
2. App stores token in localStorage (key varies per app)
3. AuthContext reads token on mount, calls getCurrentUser()
4. If user.role doesn't match allowed roles → redirect /login
5. @uniex/api-client reads token from localStorage on every request
6. Backend verifies JWT, extracts tenant_id, scopes all queries
```

### Role Matrix
| Role | super-admin | admin | customer-portal |
|------|-------------|-------|-----------------|
| superadmin | ✅ | ❌ → /login | ❌ → /login |
| admin | ❌ → /login | ✅ | ❌ → /login |
| finance | ❌ → /login | ✅ | ❌ → /login |
| operations | ❌ → /login | ✅ | ❌ → /login |
| customer | ❌ → /login | ❌ → /login | ✅ |

### Planned Stage 7 Upgrade
- Replace localStorage with httpOnly cookies
- Add CSRF token validation
- Add MFA (TOTP) for admin and superadmin
- Add session expiry + silent refresh

---

## 11. API Client Contract

### Request Pattern
Every API method:
1. Reads token: `localStorage.getItem('auth_token')` or `'cp_token'`
2. Sets `Authorization: Bearer <token>` header
3. Sets `Content-Type: application/json` (except FormData uploads)
4. Throws `new Error(response.message)` on non-2xx

### Type Safety
All return types are exported from `@uniex/api-client`:
```typescript
export type UserInfo = { id: string; name: string; email: string; role: string; tenant_id: string; };
export type ShipmentInfo = { id: string; awb_number: string; status: string; origin_address: string; destination_address: string; weight_kg: number; ... };
export type TrackingEvent = { status: string; location?: string; remarks?: string; timestamp: string; };
export type CarrierInfo = { code: string; name: string; status: string; supported_services: string; region: string; };
export type CustomerInfo = { id: string; name: string; email: string; phone: string; kyc_status: string; created_at: string; };
export type WalletBalance = { available_balance: number; ledger_balance: number; };
export type Invoice = { id: string; invoice_number: string; amount: number; status: string; due_date: string; created_at: string; };
```

Zero `any` types in page components. Dynamic imports used for tree-shaking:
```typescript
// Pattern used across all pages
const { shipmentsApi } = await import('@uniex/api-client');
```

---

## 12. Deployment & CI/CD

### EC2 Deployment (existing CI/CD)
Each app builds to `output: 'standalone'` for Docker-compatible deployment.

```yaml
# turbo.json pipeline
{
  "pipeline": {
    "build": { "dependsOn": ["^build"], "outputs": [".next/**"] },
    "dev":   { "cache": false, "persistent": true },
    "lint":  {}
  }
}
```

**Build command per app:**
```bash
pnpm --filter admin build        # builds apps/admin
pnpm --filter super-admin build  # builds apps/super-admin
pnpm --filter customer-portal build
```

**Dev (all apps simultaneously):**
```bash
pnpm dev   # runs turbo dev, starts all apps
```

### Environment Variables (per app)
```env
NEXT_PUBLIC_API_URL=https://api.uniex.example.com
NEXT_PUBLIC_APP_ENV=production
```

---

## 13. Future Roadmap

| Stage | Name | Description |
|-------|------|-------------|
| ✅ 1 | Foundation | 19 P0 fixes |
| ✅ 2 | Monorepo | Turborepo + pnpm workspaces |
| ✅ 3 | Infrastructure | @uniex/api-client package |
| ✅ 4 | Super Admin | Platform control plane (9 pages) |
| ✅ 5 | Tenant Admin | Logistics OS (18 pages) |
| ✅ 6 | Customer Portal | Self-service portal (8 pages) |
| 🔜 7 | Auth Hardening | httpOnly cookies, MFA, CSRF |
| 🔜 8 | Observability | Sentry, OpenTelemetry, Grafana |
| 🔜 9 | Billing | Stripe integration, usage metering |
| 🔜 10 | Scale | Redis cache, CDN, multi-region |

---

## Code Conventions (enforced across all stages)

1. **No `any` types** — all API responses typed from `@uniex/api-client`
2. **No comments** unless the WHY is non-obvious
3. **Auth guard first** — every protected page checks `loading → isLoggedIn → role`
4. **Dynamic imports** — `await import('@uniex/api-client')` inside functions (avoids SSR)
5. **Loading skeletons** — `animate-pulse` divs while data loads
6. **Empty states** — icon + message when lists are empty
7. **Error handling** — try/catch on every API call, user-visible message
8. **CSS variables** — all colors through `var(--accent)`, `var(--card)` etc.
9. **PowerShell here-strings** (`@'...'@`) for writing TSX on Windows

---

*Documentation generated: 2026-09-02*  
*Total LOC delivered: ~6000+ TypeScript/TSX across 35+ routes*  
*Apps: super-admin (9 routes) + admin (18 routes) + customer-portal (8 routes)*
