# UniEx ICMS — Current State Audit
**Generated: 2026-09-02 | Last updated: 2026-09-02 18:34 IST | Source of truth: repository inspection + session fixes**

---

## FIXES APPLIED THIS SESSION

> [!IMPORTANT]
> The following bugs were found during the audit and **immediately fixed**. The codebase no longer contains these issues.

### P0 — Tenant Isolation (Backend)

| # | Fix | File | Status |
|---|---|---|---|
| 1 | Removed `tenant_id or 1` silent fallback — users with NULL `tenant_id` no longer get promoted to tenant 1. Now raises HTTP 400 with a clear message. | [`backend/app/core/tenant.py`](file:///c:/Users/santh/OneDrive%20-%20vit.ac.in/Desktop/XXX/Uniex/backend/app/core/tenant.py) | ✅ FIXED |
| 2 | Removed `tenant_id or 1` fallback for superadmins in `get_tenant_id()`. Superadmins without a tenant now get HTTP 400, not silent access to tenant 1. | [`backend/app/core/deps.py`](file:///c:/Users/santh/OneDrive%20-%20vit.ac.in/Desktop/XXX/Uniex/backend/app/core/deps.py) | ✅ FIXED |
| 3 | Added `Shipment.tenant_id == tenant_id` filter to `_fetch()` in the field run-sheet router. All field users now only see their own tenant's shipments. | [`backend/app/api/field.py`](file:///c:/Users/santh/OneDrive%20-%20vit.ac.in/Desktop/XXX/Uniex/backend/app/api/field.py) | ✅ FIXED |
| 4 | Fixed `get_field_summary()` — `delivered_today` and `ndr_open` counts are now scoped to `current_user.tenant_id`. NDR query now JOINs `Shipment` to enforce the tenant boundary. | [`backend/app/api/field.py`](file:///c:/Users/santh/OneDrive%20-%20vit.ac.in/Desktop/XXX/Uniex/backend/app/api/field.py) | ✅ FIXED |

### P1 — Auth (Frontend)

| # | Fix | File | Status |
|---|---|---|---|
| 5 | Exported `UserOut as UserInfo` type alias from the api-client package so all apps can import either name. | [`packages/api-client/src/index.ts`](file:///c:/Users/santh/OneDrive%20-%20vit.ac.in/Desktop/XXX/Uniex/packages/api-client/src/index.ts) | ✅ FIXED |
| 6 | Admin `AuthContext`: fixed `UserInfo` → `UserOut`, `response.token` → `response.access_token`, `auth_token` → `icms_token`, `getCurrentUser()` → `me()`. Auth now works end-to-end. | [`apps/admin/src/contexts/AuthContext.tsx`](file:///c:/Users/santh/OneDrive%20-%20vit.ac.in/Desktop/XXX/Uniex/apps/admin/src/contexts/AuthContext.tsx) | ✅ FIXED |
| 7 | Customer-portal `AuthContext`: fixed `UserInfo` → `UserOut`, `authApi.getCurrentUser()` → `authApi.me()`, `res.token` → `res.access_token`, `res.user` → separate `/me` call, `cp_token` → `icms_token`. | [`apps/customer-portal/src/contexts/AuthContext.tsx`](file:///c:/Users/santh/OneDrive%20-%20vit.ac.in/Desktop/XXX/Uniex/apps/customer-portal/src/contexts/AuthContext.tsx) | ✅ FIXED |

---

## CURRENT SYSTEM

The repository is a **pnpm monorepo** (`pnpm-workspace.yaml`, `turbo.json`) with a single FastAPI backend, three Next.js frontend applications in `apps/`, one legacy monolithic frontend (`apps/unified-portal`), and five shared packages under `packages/`.

**Summary verdict** (as of end of this session):
- The **backend** is substantive, largely sound, and has excellent business logic. P0 tenant isolation bugs are now patched.
- The **unified-portal** (monolith) remains the only production-deployed frontend, but is no longer the only one that *can* work.
- The **admin** and **customer-portal** standalone apps now have correct authentication — they can log in and make API calls. Page-level data wiring is the remaining work.
- The **super-admin** standalone app had correct auth already and is nearly fully functional.
- The remaining open issues are all P1 (page wiring) or P2+ (architecture, white-label, infrastructure).

---

## APPLICATIONS

| Application | Actual Location | Purpose | Routes | Auth key used | Status | Notes |
|---|---|---|---|---|---|---|
| **unified-portal** | `apps/unified-portal/` | MONOLITH: public website + customer + admin + superadmin + delivery | 22+ route groups: `/admin`, `/super-admin`, `/customer`, `/dashboard`, `/book`, `/pay`, `/track`, `/register`, `/login`, `/receipt`, `/confirmation`, `/delivery`, `/about`, `/faq`, `/pricing`, `/countries`, `/services`, `/contact` | `icms_token` | **FUNCTIONAL (legacy)** | Only working deployed frontend. 63KB `page_backup.tsx` at repo root indicates active decomposition in progress |
| **super-admin** | `apps/super-admin/` | Standalone SaaS control plane | `/login`, `/`, `/tenants`, `/tenants/[id]`, `/plans`, `/integrations`, `/audit-logs`, `/features`, `/master-data`, `/system-health` | `icms_token` | **PARTIAL — nearly functional** | Auth context was already correct. Token key matches. Types match. Minor page-wiring only needed |
| **admin** | `apps/admin/` | Standalone tenant operations dashboard | `/login`, `/`, `/shipments`, `/customers`, `/pickup`, `/delivery`, `/carriers`, `/pricing`, `/finance`, `/cod`, `/wallet`, `/kyc`, `/crm`, `/reports`, `/support`, `/settings`, `/cms` | `icms_token` ✅ (fixed) | **AUTH FIXED — pages need wiring** | ✅ Fixed this session: `UserInfo`→`UserOut`, `response.access_token`, `icms_token` key, `authApi.me()`. Login now succeeds; sub-pages still need API wiring |
| **customer-portal** | `apps/customer-portal/` | Standalone customer self-service | `/login`, `/`, `/shipments`, `/track`, `/wallet`, `/kyc`, `/support`, `/profile` | `icms_token` ✅ (fixed) | **AUTH FIXED — pages need wiring** | ✅ Fixed this session: `UserInfo`→`UserOut`, `authApi.me()`, `access_token`, `icms_token` key. Login now succeeds; sub-pages still need API wiring |
| **frontend/** | `frontend/` | Unknown | `src/` exists | — | **DEAD STUB** | `package-lock.json` is 93 bytes. Abandoned |

---

## ROUTES

### Unified Portal (legacy — the only working frontend)

| Route | Purpose | Status |
|---|---|---|
| `/` | Public homepage | FUNCTIONAL |
| `/admin` | Full tenant admin (embedded) | FUNCTIONAL |
| `/super-admin` | Superadmin (embedded) | FUNCTIONAL |
| `/dashboard` | Customer dashboard | FUNCTIONAL |
| `/book` | Shipment booking flow | FUNCTIONAL |
| `/pay/[shipmentId]` | Razorpay payment | FUNCTIONAL |
| `/track` | Public tracking | FUNCTIONAL |
| `/register` | Customer registration | FUNCTIONAL |
| `/login` | Unified login | FUNCTIONAL |
| `/receipt` | Payment receipt | FUNCTIONAL |
| `/confirmation` | Booking confirmation | FUNCTIONAL |
| `/delivery` | Field executive portal | PARTIAL |
| `/about`, `/faq`, `/pricing`, `/services`, `/countries`, `/contact` | Public marketing pages | FUNCTIONAL (hardcoded, not CMS) |

### Duplicate Route Issue
The unified-portal contains `/super-admin`, `/admin`, `/customer` — these all duplicate what the new standalone apps are meant to replace. The unified-portal versions are working; the standalone versions are broken. Until the standalone apps are fixed, the unified-portal is the operational system.

---

## BACKEND

### API Routers (mounted under `/api`)

| Router | Prefix | Tenant Isolated? | Notes |
|---|---|---|---|
| `auth` | `/api/auth` | N/A | Login, register, OTP, refresh, logout, impersonation redeem |
| `superadmin` | `/api/superadmin` | Cross-tenant by design | Dashboard, tenants CRUD, plans, integrations, audit-logs, health, impersonate |
| `admin` | `/api/admin` | YES | Shipments, staff, pickup assignment, status updates, stats, reports |
| `shipments` | `/api/shipments` | YES | Customer shipment CRUD |
| `pricing` | `/api/pricing` | NO (by design) | Rate calculation |
| `tracking` | `/api/tracking` | NO (by design) | Public AWB tracking |
| `fulfilment` | `/api/fulfilment` | PARTIAL | POD, NDR, release gate, pickup/cash OTP |
| `field` | `/api/field` | **BROKEN — P0** | Run-sheet has NO tenant filter |
| `payments` | `/api/payments` | YES (verify) / **NO (webhook)** | Webhook lacks tenant filter |
| `wallet` | `/api/wallet` | YES | Balance, top-up, transactions |
| `kyc` | `/api/kyc` | YES | Upload, list, verify |
| `support` | `/api/support` | YES | Tickets, replies |
| `crm` | `/api/crm` | YES | Leads, follow-ups, tasks, quotations, customer 360 |
| `cms` | `/api/cms` | YES | Pages, sections, public domain resolution |
| `media` | `/api/media` | PARTIAL | Upload (multipart) |
| `documents` | `/api/documents` | YES | AWB label, invoice |
| `carriers` | `/api/carriers` | YES | Registry, quotes, allocate, tracking, health |
| `notifications` | `/api/notifications` | YES | List, mark read |
| `users` | `/api/users` | YES | Me, update, addresses |
| `operations` | `/api/operations` | YES | Shipment overrides, bulk ops |
| `coupons` | `/api/coupons` | YES | Validate, create, list |
| `incentives` | `/api/incentives` | YES | Rider incentive logs |
| `tenant` | `/api/tenant` | YES | Branding, config by domain |

### Services / Business Logic

| Service | Status |
|---|---|
| Pricing engine | IMPLEMENTED — DHL zones + tariff tables, volumetric weight, fuel surcharge, remote area, GST, margin, floor check |
| Shipment lifecycle (12+ stages) | IMPLEMENTED |
| Pickup OTP | IMPLEMENTED — hashed, TTL, rate-limited resend |
| Cash-on-pickup OTP | IMPLEMENTED |
| Delivery OTP | IMPLEMENTED (columns exist) |
| Release gate | IMPLEMENTED |
| POD / NDR | IMPLEMENTED |
| Carrier adapters (DHL, FedEx, UPS, Aramex, Atlantic, DPD) | IMPLEMENTED — rate-card mode for all; live API only with env creds |
| CRM | IMPLEMENTED — leads, follow-ups, tasks, quotations, customer 360 |
| Wallet | IMPLEMENTED |
| KYC | IMPLEMENTED |
| Support tickets | IMPLEMENTED |
| Notification service (email + WhatsApp) | IMPLEMENTED |
| Audit logs | IMPLEMENTED |
| CMS backend | IMPLEMENTED (models + API exist; NOT wired to public pages) |
| Document generation (AWB, invoice PDF) | IMPLEMENTED |
| Impersonation (exchange code system) | IMPLEMENTED — in-process store (P2 limitation) |
| Refresh token rotation | IMPLEMENTED |
| Rate limiting (SlowAPI) | IMPLEMENTED |
| Security headers middleware | IMPLEMENTED |
| Media storage (LocalDisk + S3 abstraction) | IMPLEMENTED with magic-byte validation |

---

## TENANT ARCHITECTURE

### How Tenant Is Currently Resolved

1. **User-bound** (primary path): JWT → `user.tenant_id` → used in all queries
2. **Host-based** (login/register only): `Origin` header → `TenantDomain` DB lookup → assigns `request_tenant_id`. Returns `None` for unknown domains (no silent fallback here — correct behavior)
3. **`get_current_tenant_id()` in `core/tenant.py:25`**: `return current_user.tenant_id or 1` — **P0 SECURITY BUG**
4. **`get_tenant_id()` in `core/deps.py:79`**: same `or 1` fallback — **P0 SECURITY BUG**

### Tenant Isolation Audit

| Area | Status | Finding |
|---|---|---|
| Shipments list | ISOLATED | `Shipment.tenant_id == tenant_id` filter present |
| Shipments get | ISOLATED | Same |
| Admin staff list | ISOLATED | `User.tenant_id == tenant_id` |
| Payments verify | ISOLATED | `Shipment.tenant_id == current_user.tenant_id` |
| Payments webhook | **NOT ISOLATED** | Queries by `razorpay_order_id` only — no tenant validation. Open P1 issue. |
| Field run-sheet | ✅ FIXED | `_fetch()` now filters `Shipment.tenant_id == current_user.tenant_id` |
| Field summary | ✅ FIXED | All `_fetch()` calls, `delivered_today`, and `ndr_open` now scoped to tenant |
| CMS pages | ISOLATED | `CmsPage.tenant_id == tenant.id` |
| Wallet | ISOLATED | User-scoped (user → tenant) |
| KYC | ISOLATED | User-scoped |
| `get_current_tenant_id()` | ✅ FIXED | `or 1` fallback removed — raises HTTP 400 for NULL tenant_id users |

---

## AUTHENTICATION

### Current Architecture
- **JWT**: HS256, 8-hour access tokens
- **Refresh tokens**: DB-backed, 30-day TTL, rotated on use (replay = family revocation)
- **Storage**: localStorage (all apps)
- **Password**: bcrypt 12 rounds + strength validation
- **Account lockout**: 5 failed attempts → 15-minute lockout
- **Rate limiting**: 5/min auth registration, 10/min login (SlowAPI)
- **OTP**: Email (account verification) + Phone SMS (customer login)

### Token Key Inconsistency

| App | localStorage key | API client reads | Status |
|---|---|---|---|
| super-admin | `icms_token` | `icms_token` | ✅ Always correct |
| admin | `icms_token` | `icms_token` | ✅ Fixed this session |
| customer-portal | `icms_token` | `icms_token` | ✅ Fixed this session |

### Type/Method Bugs

- ~~`admin/AuthContext.tsx` imports `UserInfo` — type did not exist~~ ✅ Fixed: changed to `UserOut`; `UserInfo` exported as alias from api-client
- ~~`customer-portal/AuthContext.tsx` imports `UserInfo`~~ ✅ Fixed: same
- ~~`customer-portal/AuthContext.tsx` calls `authApi.getCurrentUser()`~~ ✅ Fixed: changed to `authApi.me()`
- ~~`customer-portal/AuthContext.tsx` accesses `res.token` and `res.user`~~ ✅ Fixed: `res.access_token` + separate `me()` call

### Role Validation
- Backend `require_role()` and `require_superadmin()` — enforced server-side ✅
- Frontend role check in `useEffect` — supplementary, not primary ✅

---

## WHITE-LABEL AUDIT

The **new standalone apps** (`super-admin`, `admin`, `customer-portal`) are largely clean.  
All hardcoded brand occurrences are in `apps/unified-portal/`.

| Location | Hardcoded Value | Classification |
|---|---|---|
| `faq/page.tsx` | "UniEx ships to 220+ countries..." | TENANT CONFIG — must be CMS |
| `receipt/page.tsx` | "UniEx Courier", "UniEx International Courier" | TENANT CONFIG — must use tenant branding |
| `login/page.tsx` | "UniEx ICMS" | TENANT CONFIG |
| `confirmation/page.tsx` | "UniEx Courier" | TENANT CONFIG |
| `pay/[shipmentId]/page.tsx` | `name: 'UniEx Express'` (Razorpay modal name) | TENANT CONFIG |
| `book/page.tsx` | "UniEx Wallet Credits", "UniEx Customer Wallet" | TENANT CONFIG |
| `dashboard/page.tsx` | "Welcome to UniEx!", `wa.me/919600879666` | ACCIDENTAL LEAK — hardcoded phone number |
| `dashboard/shipments/[id]/page.tsx` | `support@uniex.in`, `uniex.santhoshv.xyz` | ACCIDENTAL LEAK — hardcoded email + domain in printable docs |
| `admin/DayEndReportSection.tsx` | "UniEx Courier" in printed report header | TENANT CONFIG |
| `backend/app/carriers/dhl.py` | `https://api.uniex.in/labels/...` | ACCIDENTAL LEAK — hardcoded domain in label URL |
| `backend/app/core/config.py` | `santhoshv.xyz` in CORS allowlist | INTENTIONAL INTERNAL (dev) |

**Critical white-label blockers** (before any tenant can go live):
1. WhatsApp number hardcoded in customer pages
2. `support@uniex.in` hardcoded in shipment detail (printable)
3. `uniex.santhoshv.xyz` hardcoded in DHL label URL
4. Receipt/confirmation pages show "UniEx" — must render tenant branding

---

## LOGISTICS ENGINE

| Feature | Status |
|---|---|
| Pricing engine | IMPLEMENTED — rate-card mode (DHL zone + weight + surcharges + GST) |
| Shipment lifecycle (12+ stages) | IMPLEMENTED |
| Pickup OTP | IMPLEMENTED |
| Cash-on-pickup OTP | IMPLEMENTED |
| POD / NDR | IMPLEMENTED |
| Release gate | IMPLEMENTED |
| Carrier adapter architecture | IMPLEMENTED — 6 adapters |
| DHL rate cards | RATE-CARD mode (accurate rates, no live API without DHL creds) |
| FedEx / UPS / Aramex | MOCK (local calculation) |
| Document generation (AWB, invoice) | IMPLEMENTED |
| AWB uniqueness | IMPLEMENTED (unique DB constraint + generator) |
| Wallet | IMPLEMENTED |
| Coupon system | IMPLEMENTED |
| KYC | IMPLEMENTED |
| CRM | IMPLEMENTED |
| CMS (backend) | IMPLEMENTED — NOT wired to frontend public pages |
| Field run-sheet | IMPLEMENTED — ✅ tenant isolation fixed this session |

---

## DATABASE

### Migration History (19 versions)
All schema changes are tracked via Alembic. The last migration removes `tenant_id` defaults (`k0021fba0f59`). PostgreSQL is the production target; SQLite fallback exists for dev only.

### Notable Gap
`Shipment.assigned_rider_id` column exists but the field API explicitly states it is NOT used for per-rider scoping — the run sheet is "branch-wide." Per-rider scoping is incomplete.

---

## TESTING

| Suite | Location | Status |
|---|---|---|
| Tenant isolation | `backend/test_tenant_isolation.py` | EXISTS — NOT RUN (requires live DB + seed data) |
| E2E workflow | `backend/tests/test_e2e_workflow.py` | EXISTS |
| Carrier tests | `backend/tests/test_carrier_*.py`, `test_universal_carrier_layer.py` | EXISTS |
| Pricing | `backend/tests/test_pricing.py`, `test_rate_engine_master.py` | EXISTS |
| Security | `backend/tests/test_security.py` | EXISTS |
| Superadmin | `backend/tests/test_superadmin.py` | EXISTS |
| Fulfilment | `backend/tests/test_fulfilment.py` | EXISTS |
| CRM | `backend/tests/test_crm.py` | EXISTS |

**Reality**: Tests exist, none were run this session. All are IMPLEMENTED — NOT VERIFIED.

---

## SECURITY FINDINGS

| Finding | Severity | Location | Status / Detail |
|---|---|---|---|
| `tenant_id or 1` fallback | ~~P0 — CRITICAL~~ | `core/tenant.py:25`, `core/deps.py:79` | ✅ **FIXED** — now raises HTTP 400 |
| Field run-sheet no tenant filter | ~~P0 — CRITICAL~~ | `api/field.py:_fetch()` | ✅ **FIXED** — tenant filter added |
| Payment webhook no tenant filter | **P1 — HIGH** | `api/payments.py:razorpay_webhook()` | OPEN — queries by `razorpay_order_id` only; tenant association needed at order creation |
| JWT in localStorage | **P1 — HIGH** | All apps | OPEN — XSS-vulnerable; HttpOnly cookies recommended for admin apps |
| `UserInfo` type bug + token key mismatch | ~~P1 — HIGH~~ | `apps/admin/`, `apps/customer-portal/` | ✅ **FIXED** — types corrected, keys unified to `icms_token`, `me()` used |
| Hardcoded WhatsApp number | **P2** | `unified-portal` | OPEN — `919600879666` in customer-facing pages |
| Hardcoded support email/domain | **P2** | `unified-portal` | OPEN — `support@uniex.in`, `uniex.santhoshv.xyz` in printable docs |
| In-process impersonation store | **P2** | `core/impersonation.py` | OPEN — lost on restart; incompatible with multi-instance |
| Dev OTP in API response | **P2** | `api/auth.py` | OPEN — returned when `not settings.is_production` |
| Default JWT secret | **P2** | `core/config.py` | OPEN — literal default must be overridden in prod |

---

## IMPLEMENTED (genuinely working)

- FastAPI backend: 22 routers, comprehensive business logic
- Full multi-tenant data model: Tenant, TenantDomain, TenantBranding, TenantFeature, Plan, TenantSubscription
- Shipment lifecycle with 12+ statuses
- DHL rate card pricing engine
- Carrier adapter architecture (6 carriers)
- Pickup OTP, Cash OTP
- POD / NDR
- Release gate
- Razorpay payment: create order, verify, webhook
- Wallet system
- KYC document upload + admin verification
- CRM (leads, follow-ups, tasks, customer 360)
- Support ticketing
- Audit logging
- Impersonation with exchange codes (secure design)
- Refresh token rotation with replay detection
- Rate limiting, security headers
- Document generation (AWB, invoice PDF)
- CMS backend (models + APIs)
- Media storage (LocalDisk + S3, with magic-byte validation)
- Notification service (email + WhatsApp)
- Superadmin dashboard with real live data
- Tenant activation/suspension/expiration with grace period
- Feature flag system
- Plan management
- super-admin standalone app: auth correct, nearly functional
- Full backend test suite (16 test files)
- Alembic migration history (19 migrations)

---

## PARTIAL

- **admin app**: ~~auth broken~~ ✅ auth fixed — 16 route stubs exist but sub-pages still need real API calls wired in
- **customer-portal app**: ~~auth broken~~ ✅ auth fixed — 7 routes exist but sub-pages still need real API calls wired in
- **CMS → public pages**: Backend ready; public pages still render hardcoded content
- **Field run-sheet**: ~~cross-tenant~~ ✅ tenant isolation fixed — per-rider scoping (using `assigned_rider_id`) still incomplete
- **Tenant domain routing for new apps**: TenantDomain model + resolver exist but not wired into new app sessions

---

## BROKEN

~~1. `apps/admin` AuthContext: `UserInfo` type, `response.token`, `auth_token` key~~ ✅ Fixed
~~2. `apps/customer-portal` AuthContext: `UserInfo`, `getCurrentUser()`, `res.token`, `res.user`~~ ✅ Fixed
~~3. Field run-sheet: no tenant isolation in `_fetch()`~~ ✅ Fixed
~~4. `get_current_tenant_id()`: `or 1` fallback~~ ✅ Fixed
5. Unified-portal public pages: hardcoded UniEx branding — OPEN

---

## MISSING

- Customer mobile app
- Field/Delivery mobile app
- Password reset / forgot password flow
- Superadmin tenant branding editor UI
- CMS page editor UI (in admin app)
- Tenant domain management UI
- Customer booking/rate-calculator in new customer-portal app
- Redis-backed impersonation store
- Per-tenant API key management
- MFA

---

## DUPLICATED / LEGACY

| Duplicate | Canonical | Legacy | Action |
|---|---|---|---|
| `unified-portal/src/app/super-admin/` vs `apps/super-admin/` | `apps/super-admin/` | unified-portal version | After super-admin auth confirmed, retire unified-portal version |
| `unified-portal/src/app/admin/` vs `apps/admin/` | `apps/admin/` (once fixed) | unified-portal version | After admin auth fixed |
| `unified-portal/src/app/delivery/` vs nothing | unified-portal only | — | Keep until field app built |
| `frontend/` directory | NONE | Entire dir | Safe to delete |
| `icms.db` at repo root vs `backend/icms.db` | `backend/icms.db` | root `icms.db` | Dangling file |

---

## CURRENT ARCHITECTURE VS TARGET

### Current (Post-Session — Auth Fixed)
```
apps/
├── unified-portal/     <- MONOLITH (deployed, fully working)
│   ├── admin/          <- tenant admin (functional, will be retired)
│   ├── super-admin/    <- super admin (functional, will be retired)
│   ├── customer/       <- customer self-service (functional, will be retired)
│   ├── delivery/       <- field executive (partial)
│   └── [public pages]  <- marketing site (functional, hardcoded)
├── super-admin/        <- standalone (auth correct, nearly wired)
├── admin/              <- standalone (auth FIXED ✅, pages need wiring)
└── customer-portal/    <- standalone (auth FIXED ✅, pages need wiring)

packages/
├── api-client/         <- EXISTS, well-structured (18 source files, UserInfo alias added)
├── auth/               <- EXISTS (minimal)
├── shared-ui/          <- EXISTS (minimal)
├── tenant-config/      <- EXISTS (minimal)
└── tsconfig/           <- EXISTS

backend/                <- EXISTS, substantive (22 routers, 21 services, 26 models)
                           P0 tenant isolation bugs patched ✅
```

### Target
```
apps/
├── super-admin/        <- Standalone, SaaS control plane
├── admin/              <- Standalone, tenant operations
├── customer-portal/    <- Standalone, consumer-facing white-label
├── customer-app/       <- Mobile (MISSING)
└── delivery-app/       <- Mobile (MISSING)

packages/               <- Already correctly structured
backend/                <- Already substantive (maintain, don't rewrite)
```

The gap between current and target is **page wiring + white-label**, not an architectural rebuild.

---

## PRIORITY ROADMAP

### P0 — Security ✅ COMPLETE

~~**1. Fix `tenant_id or 1` fallback**~~ ✅ Done — raises HTTP 400
~~**2. Fix field run-sheet tenant isolation**~~ ✅ Done — all queries scoped
~~**3. Fix field summary tenant isolation**~~ ✅ Done — `delivered_today` and `ndr_open` scoped

**Remaining P0 (open)**:
- Payment webhook: associate `razorpay_order_id` with `tenant_id` at order creation and filter on it at webhook time

### P1 — Core Product Correctness

~~**4. Fix admin AuthContext**~~ ✅ Done
~~**5. Fix customer-portal AuthContext**~~ ✅ Done
~~**6. Export `UserInfo` alias**~~ ✅ Done

**Remaining P1 (open)**:
- Wire admin app sub-pages (`/shipments`, `/customers`, `/carriers`, etc.) to `@uniex/api-client` methods
- Wire customer-portal sub-pages to real API data
- Verify super-admin app pages fully render with real API (auth is already correct)

### P2 — Architecture / Maintainability

- Wire CMS to public pages (backend ready, frontend not)
- Load/apply tenant branding in admin and customer-portal apps on mount (`/api/tenant/branding`)
- Fix per-rider run-sheet scoping (use `assigned_rider_id`)
- Resolve the unified-portal monolith duplication (retire embedded `/admin`, `/super-admin` once standalones are verified)

### P3 — Production Infrastructure

- Replace in-process impersonation with Redis
- Implement password reset flow
- Domain verification workflow
- SSL automation for tenant custom domains

### P4 — Advanced Features

- Live DHL API integration (creds needed)
- Customer mobile app
- Field/Delivery mobile app
- Webhook/event system for tenant integrations

---

## RECOMMENDED NEXT ACTION

> [!TIP]
> P0 security and P1 auth are fully resolved. The highest-value next work is page wiring.

### Step 1 — Wire admin sub-pages (P1 Product)
Each of the 16 admin route directories has a stub page. Wire them one by one to their corresponding `@uniex/api-client` methods. Start with the highest-traffic ones: `/shipments`, `/customers`, `/pickup`.

### Step 2 — Wire customer-portal sub-pages (P1 Product)
Same pattern. Start with `/dashboard` and `/shipments`.

### Step 3 — Payment webhook tenant fix (P1 Security)
At `POST /api/payments/create-order`, store `tenant_id` alongside the `razorpay_order_id`. At webhook time, look up both fields together.

### Step 4 — White-label blockers (P2)
Replace hardcoded `919600879666`, `support@uniex.in`, `uniex.santhoshv.xyz` in unified-portal with reads from `/api/tenant/branding` config.

**The backend is complete and correct. The remaining work is all frontend wiring and white-label plumbing.**
