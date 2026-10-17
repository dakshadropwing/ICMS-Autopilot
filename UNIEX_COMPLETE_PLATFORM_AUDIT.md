# UniEx Platform — Complete Technical Audit Report

**Date:** 2026-10-10  
**Auditor:** Claude Sonnet 4.6 (automated code audit)  
**Scope:** Full repository — all backends, all frontends, infrastructure, pricing, multi-tenancy  
**Branch:** main (commit 898255e8)

---

## Table of Contents

1. [Repository & Architecture Overview](#1-repository--architecture-overview)
2. [Backend Audit — Main FastAPI Service](#2-backend-audit--main-fastapi-service)
3. [Backend Audit — Superadmin Service](#3-backend-audit--superadmin-fastapi-service)
4. [Super Admin Frontend Audit](#4-super-admin-frontend-audit)
5. [Admin Panel Audit](#5-admin-panel-audit)
6. [Customer Portal Audit](#6-customer-portal-audit)
7. [Pricing Architecture Audit](#7-pricing-architecture-audit)
8. [Multi-tenant Isolation Check](#8-multi-tenant-isolation-check)
9. [Authentication & Security Audit](#9-authentication--security-audit)
10. [Findings Register](#10-findings-register)
11. [Mobile App Assessment](#11-mobile-app-assessment)
12. [Remediation Priority Matrix](#12-remediation-priority-matrix)

---

## 1. Repository & Architecture Overview

### 1.1 Repository Structure

```
Uniex/
├── apps/
│   ├── admin/           # Tenant admin panel (Next.js, port 3001)
│   ├── super-admin/     # Platform console (Next.js, port 3002)
│   └── unified-portal/  # Customer portal (Next.js, port 3000)
├── backend/             # Main FastAPI service (port 8000)
├── superadmin-backend/  # Superadmin FastAPI service (port 8100)
├── packages/
│   ├── api-client/      # Shared TypeScript API client (monorepo package)
│   ├── auth/            # Shared auth utilities
│   ├── shared-ui/       # Shared React components
│   └── tenant-config/   # Tenant configuration helpers
├── docker-compose.yml
├── docker-compose-celery.yml
├── docker-compose.pi.yml
└── pnpm-workspace.yaml  # Turborepo monorepo
```

### 1.2 Service Architecture

The platform runs as a **6-service Docker Compose stack**:

| Service | Port | Technology | Database |
|---------|------|-----------|----------|
| `backend` | 8000 | FastAPI 1.1.0 | PostgreSQL 16 (`uniex` db) |
| `superadmin-backend` | 8100 | FastAPI | PostgreSQL 16 (`uniex_superadmin` db) |
| `portal` (unified-portal) | 3000 | Next.js | — (API consumer) |
| `admin` | 3001 | Next.js | — (API consumer) |
| `super-admin` | 3002 | Next.js | — (API consumer) |
| `docker-log-proxy` | internal | tecnativa/docker-socket-proxy | — |

**Key architectural decisions observed:**
- Two separate FastAPI backends with separate databases for tenant isolation at the service level
- Superadmin backend verifies JWTs by signature only — no User table, no DB query per request
- Internal service-to-service communication via shared secret (`X-Internal-Secret` header)
- Redis used as optional read-cache; application degrades gracefully without it

### 1.3 No Mobile App Found

No Flutter, React Native, Expo, or native iOS/Android codebase was found in the repository. The system prompt mentions a "Flutter customer app" in comments within the backend code, but no Flutter source directory exists. The mobile app is an external client, not part of this repository.

---

## 2. Backend Audit — Main FastAPI Service

**Entry point:** `backend/app/main.py`  
**Router:** `backend/app/api/router.py`

### 2.1 API Routes Inventory

The main backend exposes 30+ routers registered under `/api`:

| Router | Prefix | Key Endpoints |
|--------|--------|---------------|
| auth | /auth | register, login, OTP, refresh, MFA, forgot-password |
| auth_google | /auth/google | Google OAuth2 callback |
| shipments | /shipments | book, list, track, status-update, cancel |
| tracking | /tracking | public track by booking/AWB |
| admin | /admin | dashboard, user management, shipment operations, reports |
| pricing | /pricing | calculate, config, country-overrides |
| payments | /payments | create-order, verify, webhook |
| wallet | /wallet | balance, top-up, pay |
| kyc | /kyc | upload, status, admin review |
| coupons | /coupons | validate, admin CRUD |
| users | /users | profile, saved addresses |
| support | /support | tickets |
| live_support | /live-support | real-time chat (WebSocket) |
| crm | /crm | leads, follow-ups, tasks, quotations |
| hubs | /hubs | hub CRUD, capacity |
| delivery_partners | /delivery-partners | partner rate cards |
| vendor_bills | /vendor-bills | third-party billing |
| manifest | /manifest | dispatch manifests |
| finance | /finance | revenue dashboard |
| carriers | /carriers | carrier layer |
| incentives | /incentives | staff incentives |
| rbac | /rbac | roles and permissions |
| notifications | /notifications | push/SMS |
| operations | /operations | operational endpoints |
| fulfilment | /fulfilment, /cash | POD, NDR, cash-on-pickup |
| field | /field | delivery executive portal |
| riders | /riders | rider management |
| devices | /devices | device registration |
| admin_invoices | /admin/invoices | invoice management |
| internal | /internal | service-to-service (secret-gated) |

### 2.2 Database Models and Tenant Coverage

**Models WITH `tenant_id`:**
- `Shipment` — `tenant_id FK → tenants.id`, NOT NULL
- `User` — `tenant_id FK → tenants.id`, nullable (superadmin has null)
- `Coupon` — `tenant_id FK → tenants.id`, nullable (legacy rows)
- `CouponRedemption` — `tenant_id FK → tenants.id`, nullable
- `AuditLog` — `tenant_id`, nullable
- `Blog` — `tenant_id`
- `CMS` — `tenant_id`
- `CRMEntity` — `tenant_id`
- `Hub` — `tenant_id`
- `Invoice` — `tenant_id`
- `LiveSupport` — `tenant_id`
- `Manifest` — `tenant_id`
- `Media` — `tenant_id`
- `PackageCategory` — `tenant_id`
- `RBAC` — `tenant_id`
- `Support` — `tenant_id`
- `VendorBill` — `tenant_id`

**Models WITHOUT `tenant_id` (GLOBAL, shared across all tenants):**
- `PricingConfig` — single global row, no tenant column
- `CountryRateOverride` — no tenant column
- `CustomerPricingRule` — linked to `customer_id` only, no tenant column
- `DeliveryPartner` — global carrier catalog
- `PartnerZone` — global zone mappings
- `PartnerRateSlab` — global rate slabs
- `DestinationLane` — global
- `LaneCountry` — global
- `LaneRate` — global
- `WalletAccount` — keyed to `user_id` (user is tenant-scoped, so indirect)
- `WalletTransaction` — same
- `TenantDomain`, `Plan`, `TenantSubscription` — live in superadmin DB

### 2.3 Middleware Stack

Applied bottom-to-top:
1. `MaintenanceMiddleware` — 503 during scheduled maintenance
2. `AuditLogMiddleware` — structured JSON request logging, adds `X-Request-ID`
3. `SecurityHeadersMiddleware` — OWASP security headers
4. `CORSMiddleware` — explicit allowlist, no wildcard

**Security headers applied:** `X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security` (1 year), `X-XSS-Protection`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` on API responses, `Cross-Origin-Opener-Policy`.

### 2.4 Authentication Mechanism

- JWT (HS256), signed with `JWT_SECRET`
- Claims: `{ sub: user_id, role, email, tenant_id, exp, iat, jti }`
- Access token TTL: 8 hours (`JWT_EXPIRE_MINUTES: 480`)
- Refresh token TTL: 30 days
- MFA (TOTP) supported; partial token issued during MFA flow (`mfa_pending: true` claim)
- Account lockout: per-IP+email AND account-wide counters (Redis if available, in-memory fallback)
- Production startup guard: refuses insecure defaults for JWT_SECRET, PAYMENT_MOCK_MODE, SQLite fallback

### 2.5 Tenant Resolution

`app/core/deps.py:resolve_tenant_from_request()` resolves tenant from:
1. `X-Tenant-Slug` header (DB-validated)
2. `Origin` header domain lookup against `tenant_domains` table
3. `Host` header domain lookup
4. Returns `None` for unmapped domains — does NOT default to tenant 1 for safety

`app/core/deps.py:get_tenant_id()` resolves tenant for authenticated requests:
- Non-superadmin: strictly uses `current_user.tenant_id`
- Superadmin: can override with `X-Tenant-ID` header
- Staff without tenant: raises 400 (not allowed)

---

## 3. Backend Audit — Superadmin FastAPI Service

**Entry point:** `superadmin-backend/app/main.py`  
**Router:** `superadmin-backend/app/api/router.py`

### 3.1 Service Design

The superadmin service is a **completely separate FastAPI application** with its own database. It:
- Has NO User table — identity comes from JWT claims only
- Verifies JWTs by signature using the shared `JWT_SECRET`
- Requires `role == "superadmin"` for most routes via `get_current_superadmin_claims`
- Calls back to `backend` via `/internal/*` for User/KYC data using `INTERNAL_SERVICE_SECRET`

### 3.2 Routes

Exposed routes at `superadmin-backend/app/api/`:
- `superadmin.py` — tenant CRUD, plan management, feature flags, global integrations, impersonation, KYC review, audit logs
- `tenant.py` — tenant-specific operations
- `rbac.py` — platform RBAC
- `usage.py` — tenant usage metrics
- `live_support.py` — platform-level live support
- `logs.py` — container log streaming via docker-log-proxy
- `public.py` — public branding API (unauthenticated)

### 3.3 Key Security Properties

- Internal routes use `hmac.compare_digest()` for constant-time secret comparison (correct)
- `/internal/*` routes return 404 (not 403) on bad secrets, avoiding path enumeration
- Docker socket access is read-only, mediated through `tecnativa/docker-socket-proxy`

---

## 4. Super Admin Frontend Audit

**App:** `apps/super-admin/`  
**API Target:** `NEXT_PUBLIC_SUPERADMIN_API_URL` → superadmin-backend:8100

### 4.1 Pages/Routes

| Route | Purpose |
|-------|---------|
| `/` | Dashboard |
| `/tenants` | Tenant management (list, create, delete) |
| `/tenants/[id]` | Tenant detail |
| `/plans` | SaaS plan management |
| `/subscriptions` | Subscription management |
| `/billing` | Platform billing |
| `/features` | Feature flag management |
| `/integrations` | Global integration settings |
| `/kyc` | KYC review queue |
| `/impersonation` | Tenant impersonation |
| `/audit-logs` | Audit log viewer |
| `/rbac` | Role/permission management |
| `/access-control` | Access control |
| `/sessions` | Active superadmin sessions |
| `/system-health` | System health monitoring |
| `/logs` | Container log streaming |
| `/live-support` | Platform live support |
| `/usage` | Tenant usage metrics |
| `/master-data` | Global master data |
| `/domains` | Domain management |
| `/maintenance` | Maintenance mode toggle |
| `/alerts` | Alerts |
| `/login` | Login (uses backend auth, not superadmin-backend) |
| `/signup` | Superadmin signup |
| `/auth/sso-callback` | Google SSO |

### 4.2 API Client Architecture

The super-admin frontend uses the shared `@uniex/api-client` package:
- `packages/api-client/src/superadmin.ts` → targets `NEXT_PUBLIC_SUPERADMIN_API_URL`
- Auth calls (`authApi.login()`) → targets `NEXT_PUBLIC_API_URL` (main backend at 8000)
- Both services share the same JWT_SECRET, so a token issued by the monolith is accepted by superadmin-backend

**Note from docker-compose.yml:** The comment at lines 207-218 explains this design explicitly: login lives on the monolith, data on superadmin-backend.

### 4.3 Authentication Flow

1. Login POST to `backend:8000/api/auth/login`
2. JWT stored in `localStorage` as `icms_token`
3. All superadmin data calls go to `superadmin-backend:8100` with the same Bearer token
4. Token is verified by signature on superadmin-backend (no DB query)

**Risk:** JWT stored in `localStorage` (not `httpOnly` cookie) — susceptible to XSS theft. The backend sets appropriate CSP headers, but frontend XSS remains a risk surface.

---

## 5. Admin Panel Audit

**App:** `apps/admin/`  
**API Target:** `NEXT_PUBLIC_API_URL` → backend:8000

### 5.1 Pages/Routes

| Route | Purpose |
|-------|---------|
| `/` | Admin dashboard |
| `/shipments` | Shipment management |
| `/shipments/[id]/aero-bill` | AWB document |
| `/customers` | Customer management |
| `/staff` | Staff management |
| `/pickup-executives` | Pickup staff |
| `/pricing` | Pricing overview |
| `/pricing/global-config` | Global pricing config (GST, margins, fuel) |
| `/pricing/country-overrides` | Per-country rate overrides |
| `/pricing/lane-rates` | Lane rate cards |
| `/pricing/customer-rules` | Customer-specific pricing rules |
| `/payments` | Payment management |
| `/kyc` | KYC review |
| `/wallet` | Wallet management |
| `/coupons` | Coupon management |
| `/finance` | Finance dashboard |
| `/analytics` | Analytics |
| `/reports` | Reports |
| `/reports/day-end` | Day-end report |
| `/invoices` | Invoice management |
| `/hubs` | Hub management |
| `/delivery-partners` | Carrier/partner management |
| `/vendor-bills` | Vendor bill management |
| `/manifest` | Dispatch manifest |
| `/crm` | CRM (leads, pipeline, quotes, tasks) |
| `/support` | Support tickets |
| `/live-support` | Live chat |
| `/cod` | Cash-on-delivery |
| `/cash-handover` | Cash handover |
| `/cash-reconciliation` | Cash reconciliation |
| `/incentives` | Staff incentives |
| `/blog` | Blog management |
| `/cms` | Content management |
| `/media` | Media library |
| `/settings` | Tenant settings |
| `/package-categories` | Package categories |
| `/riders` | Rider management |
| `/booking` | Manual booking |
| `/delivery` | Delivery management |

### 5.2 Pricing Console

The admin panel's `/pricing/global-config` page calls `PATCH /api/pricing/config`. This endpoint:
- Requires any staff role: `superadmin`, `admin`, `finance`, `operations`, `staff`
- Modifies the **global** `PricingConfig` row (no tenant scoping)
- This means ANY admin user on ANY tenant can modify the platform-wide GST %, fuel surcharge %, and margin settings

See Finding AUDIT-001 for details.

### 5.3 Tenant Isolation in Admin API Calls

Most admin endpoints correctly use `get_tenant_id` dependency which returns `current_user.tenant_id` for non-superadmins:

- `GET /admin/shipments` → `filter(Shipment.tenant_id == tenant_id)` ✅
- `GET /admin/users` → `filter(User.tenant_id == tenant_id)` ✅
- `GET /admin/reports/overview` → `filter(Shipment.tenant_id == tenant_id)` ✅
- KYC admin: joins through User to filter by `User.tenant_id == tenant_id` ✅
- `PATCH /api/pricing/config` → no tenant filter ❌ (AUDIT-001)
- `GET /api/delivery-partners` → no tenant filter ❌ (AUDIT-005)

---

## 6. Customer Portal Audit

**App:** `apps/unified-portal/`  
**API Target:** `NEXT_PUBLIC_API_URL` → backend:8000

### 6.1 Pages/Routes

| Route | Purpose |
|-------|---------|
| `/` | Landing page |
| `/book` | Shipment booking wizard |
| `/confirmation` | Booking confirmation |
| `/track` | Public tracking |
| `/dashboard` | Customer dashboard |
| `/dashboard/shipments/[id]` | Shipment detail |
| `/dashboard/shipments/[id]/aero-bill` | AWB |
| `/dashboard/shipments/[id]/proforma-invoice` | Proforma invoice |
| `/dashboard/support` | Support tickets |
| `/profile` | Customer profile |
| `/pay/[shipmentId]` | Payment flow |
| `/receipt` | Payment receipt |
| `/login` | Login/register |
| `/register` | Registration |
| `/about`, `/contact`, `/faq`, `/services` | Public info pages |
| `/blog` | Blog |
| `/privacy`, `/terms` | Legal pages |
| `/auth/sso-callback` | Google SSO |

### 6.2 Tenant Context

The portal sends `X-Tenant-Slug` header (resolved from the domain at build time or set via environment). Registration assigns users to the resolved tenant. Public tracking is tenant-scoped via the `resolve_tenant_from_request()` function.

---

## 7. Pricing Architecture Audit

### 7.1 Pricing Models

**`PricingConfig`** (`backend/app/models/pricing_rule.py`)
- Single-row global table (no `tenant_id`)
- Stores: GST %, fuel surcharge %, volumetric divisor, margin settings, surcharge values
- Protected by `require_role(*_STAFF_ROLES)` but **not scoped to any tenant**

**`CountryRateOverride`** (`backend/app/models/pricing_rule.py`)
- Global per-country per-kg rates (no `tenant_id`)
- Any admin can modify these for all tenants simultaneously

**`CustomerPricingRule`** (`backend/app/models/pricing_rule.py`)
- Customer-specific discount/margin overrides
- Has `customer_id` (FK to users) but NO `tenant_id`
- Guarded indirectly: the admin API verifies `User.tenant_id == tenant_id` before creating rules, but the rule itself carries no tenant marker — a future query by rule_id alone would not know which tenant owns it

**`DeliveryPartner` / `PartnerZone` / `PartnerRateSlab`** (`backend/app/models/delivery_partner.py`)
- Global carrier rate card tables (no `tenant_id`)
- Shared across all tenants on the platform

**`DestinationLane` / `LaneCountry` / `LaneRate`** (`backend/app/models/lane_rate.py`)
- Global lane rate tables (no `tenant_id`)
- Shared across all tenants

### 7.2 Pricing Calculation Flow

1. Customer calls `POST /api/pricing/calculate` (unauthenticated or customer auth)
2. Service calls `get_pricing_config(db)` — fetches the **single global** `PricingConfig` row
3. Service fetches carrier zone via DHL zone database or `DestinationLane` → `LaneRate`
4. Applies Protected Price formula: `max(Base + 22%, Base + 1200, Base + 150*kg)`
5. If customer has a `CustomerPricingRule`, applies their discount/margin override

**Verdict:** Pricing is NOT tenant-isolated. All tenants share the same pricing configuration. An admin in Tenant A who modifies `PricingConfig` (fuel surcharge, GST, margin) immediately changes prices for all customers across all tenants.

### 7.3 Pricing API Endpoint Security

```
POST   /api/pricing/calculate          — Public (returns sanitized prices) or staff (full breakdown)
POST   /api/pricing/calculate/breakdown — Staff-only full breakdown
GET    /api/pricing/countries           — Public (country list)
GET    /api/pricing/config             — Staff (any tenant admin can read global config)
PATCH  /api/pricing/config             — Staff (any tenant admin can MODIFY global config)  ← CRITICAL
GET    /api/pricing/country-overrides  — Staff (reads global overrides)
POST   /api/pricing/country-overrides  — Staff (creates global overrides)
PATCH  /api/pricing/country-overrides/{id} — Staff (modifies global overrides)
DELETE /api/pricing/country-overrides/{id} — Staff (deletes global overrides)
```

---

## 8. Multi-tenant Isolation Check

### 8.1 Isolation Assessment Table

| Resource | Model has tenant_id | API filters by tenant | Risk Level |
|----------|--------------------|-----------------------|------------|
| Shipments | ✅ Yes | ✅ Yes | Isolated |
| Users | ✅ Yes (nullable) | ✅ Yes | Isolated |
| Coupons | ✅ Yes (nullable) | ✅ Yes | Isolated |
| KYC Documents | (via User join) | ✅ Yes (via User.tenant_id) | Isolated |
| Support Tickets | ✅ Yes | ✅ Yes | Isolated |
| CRM Entities | ✅ Yes | ✅ Yes | Isolated |
| Hubs | ✅ Yes | ✅ Yes | Isolated |
| Invoices | ✅ Yes | ✅ Yes | Isolated |
| CMS/Blog | ✅ Yes | ✅ Yes | Isolated |
| Pricing Config | ❌ No | ❌ No | **NOT ISOLATED** |
| Country Rate Overrides | ❌ No | ❌ No | **NOT ISOLATED** |
| Delivery Partners | ❌ No | ❌ No | **NOT ISOLATED** |
| Lane Rates | ❌ No | ❌ No | **NOT ISOLATED** |
| Rider roster | ✅ User.tenant_id | Partial (allows NULL tenant users) | Low risk |
| Wallet accounts | No (user-keyed) | Enforced via user ownership | Isolated* |
| Reports | (via Shipment) | ✅ Yes (via Shipment.tenant_id) | Isolated |
| Finance dashboard | (via Shipment) | ✅ Yes | Isolated |

*Wallet is keyed to user_id; staff lookup filters by User.tenant_id for non-superadmin. Effectively isolated.

### 8.2 JWT Claims Isolation

JWT payload: `{ sub: user_id, role, email, tenant_id, exp, iat, jti }`

The `tenant_id` claim in the JWT is set at login from `user.tenant_id`. The `get_tenant_id()` dependency reads `current_user.tenant_id` from the database (fetched by `user_id` from the token's `sub` claim), not from the JWT claim directly. This means even if a client forged a `tenant_id` claim in the JWT, it would be ignored — the actual user's DB row determines tenant membership.

**Important exception:** Superadmin users can override the tenant by sending `X-Tenant-ID: N` header. This is intentional for cross-tenant operations but must be protected (it is: only role `superadmin` can exercise this override in `get_tenant_id()`).

### 8.3 Cross-tenant Data Access Scenarios

**Scenario A: Can Tenant A's admin see Tenant B's shipments?**  
No. `/api/admin/shipments` filters by `Shipment.tenant_id == tenant_id` where `tenant_id` comes from the auth user's row.

**Scenario B: Can Tenant A's admin modify Tenant B's pricing?**  
Yes — partially. Pricing Config and Country Rate Overrides are global. Any admin modifying them affects all tenants. See AUDIT-001.

**Scenario C: Can Tenant A's customer use Tenant B's coupon code?**  
No. Coupon validation filters by `(Coupon.tenant_id == tenant_id) | (Coupon.tenant_id == None)`.

**Scenario D: Can Tenant A's admin see Tenant B's users?**  
No. `GET /api/admin/users` filters by `User.tenant_id == tenant_id`.

---

## 9. Authentication & Security Audit

### 9.1 Password Security

- Bcrypt with 12 rounds (correct, bcrypt native — not passlib)
- Minimum 8 characters, uppercase required, digit required (configurable)
- No backdoor passwords (a previous version had dev backdoors — these are explicitly removed per code comment)
- Email normalized to lowercase on registration

### 9.2 Rate Limiting

SlowAPI is used for rate limiting:
- Auth endpoints: `10/minute` per IP
- Strict auth (register, OTP): `5/minute`
- Tracking: `20/minute`
- General API: `120/minute`
- Pricing: `30/minute`

**Rate limiting key function:** SlowAPI uses `get_remote_address()` which returns `request.client.host` — the raw TCP connection IP. In a Docker + reverse-proxy setup (nginx upstream of FastAPI), all requests will appear to come from the nginx container IP. This makes **rate limiting by IP ineffective in production**.

**Login lockout:** Uses a separate per-(ip, email) + per-account counter. However, the IP for lockout purposes is extracted from `X-Forwarded-For` using the **last** element (`split(",")[-1]`), which is typically the most recent proxy — not the original client. The convention for `X-Forwarded-For` is `client, proxy1, proxy2`, so the original client IP is index `[0]`.

### 9.3 Payment Security

- Razorpay HMAC-SHA256 signature verification on webhook and payment verify endpoints
- `PAYMENT_MOCK_MODE: bool = False` — must be opt-in
- Production startup guard refuses to start without Razorpay keys or with MOCK_MODE enabled
- Idempotency keys supported on verify endpoint

### 9.4 Credential Management

**Hardcoded credentials in source code:**

In `backend/app/core/config.py` (committed):
```python
ATLANTIC_USERNAME: str = "pan050"
ATLANTIC_PASSWORD: str = "TallGate19"
```
These are Atlantic Courier API credentials set as Python defaults — not in an environment variable file.

**Hardcoded secrets in docker-compose.yml** (committed):
```yaml
JWT_SECRET: b95b2f3d914767bc70c7a1290f994d3815ceba293bec754c7b5c6abcfa9d0c04d37a72e5878831ca8b87a29ceface69e
INTERNAL_SERVICE_SECRET: bdf29596348bd95466c0944d79f0fd650f861a40690e12363db207b40c82d3eb
```
These secrets are in `docker-compose.yml` and are therefore **committed to the repository and tracked in git history**.

**.env files:** Both `backend/.env` and `superadmin-backend/.env` exist on disk with real credentials (Twilio, Razorpay test keys, email credentials, FedEx/Skynet API keys, Shiprocket password). These files are listed in `.gitignore` and are NOT currently tracked in git (confirmed: `git ls-files backend/.env` returns empty).

### 9.5 Security Headers

Applied correctly in `SecurityHeadersMiddleware`:
- `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload` ✅
- `X-Frame-Options: DENY` (on non-preview routes) ✅
- `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (API routes) ✅
- `X-Content-Type-Options: nosniff` ✅
- `Cache-Control: no-store` on API responses ✅
- `Referrer-Policy: strict-origin-when-cross-origin` ✅

**Gap:** Preview routes (`/uploads/`, `/api/uploads/`, `/api/kyc/`) set `Access-Control-Allow-Origin: *` and remove `X-Frame-Options`. This is intentional but means KYC documents are accessible from any origin when the URL is known.

### 9.6 CORS

Explicit allowlist — no wildcard `*`. Includes localhost dev origins, production domains, and a regex for `*.santhoshv.xyz`. The `allow_origin_regex` also allows `http://` variants which should be `https://` only in production.

### 9.7 Booking OTP

```python
REQUIRE_BOOKING_OTP: bool = False
```
Booking OTP verification is disabled by default because the Flutter app does not send OTP codes. An authenticated customer with a valid JWT and phone number on file can book shipments without any additional OTP step.

---

## 10. Findings Register

---

### AUDIT-001
- **Severity:** Critical
- **Application:** Backend + Admin Frontend
- **Title:** Global Pricing Configuration Not Tenant-Isolated
- **Files:**
  - `backend/app/models/pricing_rule.py` — `PricingConfig`, `CountryRateOverride` (no `tenant_id`)
  - `backend/app/api/pricing.py:152` — `PATCH /api/pricing/config`
  - `backend/app/api/pricing.py:184` — `GET /api/pricing/country-overrides` etc.
  - `apps/admin/src/app/(portal)/pricing/global-config/page.tsx`
- **Evidence:**
  - `PricingConfig.__tablename__ = "pricing_configs"` — no `tenant_id` column
  - `PATCH /api/pricing/config` requires any staff role but does `db.query(PricingConfig).first()` with no tenant filter
  - `CountryRateOverride` table: no `tenant_id` column
- **Business Impact:** An admin of any tenant can modify GST percentage, fuel surcharge, margin settings, and country rate overrides. These changes immediately affect pricing calculations for ALL customers across ALL tenants. A rogue or compromised tenant admin could set margins to 0%, raising or lowering prices platform-wide.
- **Fix:**
  1. Add `tenant_id` column to `PricingConfig` and `CountryRateOverride`
  2. Update `PATCH /api/pricing/config` to create/update the row for `tenant_id = current_tenant`
  3. Update `get_pricing_config()` to accept a `tenant_id` parameter and fetch the tenant-specific config, falling back to tenant 1 (platform default) if none exists
  4. Update all pricing calculations to pass the shipment's `tenant_id`
  5. Provide a platform-level default config that tenant-specific configs can override

---

### AUDIT-002
- **Severity:** High
- **Application:** Backend
- **Title:** Carrier Credentials Hardcoded in Source Code
- **Files:** `backend/app/core/config.py:255-256`
- **Evidence:**
  ```python
  ATLANTIC_USERNAME: str = "pan050"
  ATLANTIC_PASSWORD: str = "TallGate19"
  ```
  These are Python class attribute defaults — not read from an environment file. They are committed to the git repository and visible to anyone who clones the repo.
- **Business Impact:** Atlantic Courier API credentials are exposed in version control. Any person with repository access can access the Atlantic Courier API as this account.
- **Fix:**
  1. Remove the hardcoded defaults from `config.py` — use empty strings: `ATLANTIC_USERNAME: str = ""`
  2. Add `ATLANTIC_USERNAME` and `ATLANTIC_PASSWORD` to `backend/.env.example` with placeholder values
  3. Rotate the Atlantic Courier API credentials immediately
  4. Audit git history to ensure these values are expunged (use `git filter-repo` or BFG Repo Cleaner if the repo was ever public)

---

### AUDIT-003
- **Severity:** High
- **Application:** Infrastructure
- **Title:** JWT Secret and Internal Service Secret Committed to docker-compose.yml
- **Files:** `docker-compose.yml:141-142`
- **Evidence:**
  ```yaml
  JWT_SECRET: b95b2f3d914767bc70c7a1290f994d3815ceba293bec754c7b5c6abcfa9d0c04d37a72e5878831ca8b87a29ceface69e
  INTERNAL_SERVICE_SECRET: bdf29596348bd95466c0944d79f0fd650f861a40690e12363db207b40c82d3eb
  ```
  `docker-compose.yml` is tracked by git (not in `.gitignore`). The same values appear in `backend/.env` and `superadmin-backend/.env` (gitignored but present on disk).
- **Business Impact:** The JWT signing secret is in git history. Anyone who can read the repository can forge JWTs for any user including superadmins. The internal service secret allows calling internal service-to-service endpoints.
- **Fix:**
  1. Remove hardcoded secret values from `docker-compose.yml` — use env var references: `JWT_SECRET: ${JWT_SECRET}`
  2. Add a `.env` file at the repo root (gitignored) for docker-compose secret injection
  3. Rotate both `JWT_SECRET` and `INTERNAL_SERVICE_SECRET` immediately
  4. Invalidate all existing user sessions (they were signed with the compromised secret)
  5. Audit git history for all past secret values

---

### AUDIT-004
- **Severity:** High
- **Application:** Backend
- **Title:** Rate Limiting Ineffective Behind Reverse Proxy
- **Files:**
  - `backend/app/middleware/rate_limiter.py:25`
  - SlowAPI's `get_remote_address` uses `request.client.host`
- **Evidence:**
  SlowAPI's `get_remote_address` (confirmed from source inspection):
  ```python
  def get_remote_address(request: Request) -> str:
      if not request.client or not request.client.host:
          return "127.0.0.1"
      return request.client.host
  ```
  In production Docker Compose, FastAPI sits behind nginx. `request.client.host` will be the nginx container IP for all requests, making every request appear to come from the same address. Rate limits are effectively shared across ALL clients.
- **Business Impact:** Brute-force attacks, DDoS, and credential stuffing bypass the IP-based rate limits in production since all traffic appears to originate from the same nginx IP.
- **Fix:**
  1. Configure SlowAPI to use `X-Forwarded-For` header:
     ```python
     from slowapi.util import get_remote_address
     def get_real_ip(request: Request) -> str:
         forwarded_for = request.headers.get("X-Forwarded-For")
         if forwarded_for:
             return forwarded_for.split(",")[0].strip()
         return request.client.host if request.client else "127.0.0.1"
     limiter = Limiter(key_func=get_real_ip, ...)
     ```
  2. Configure nginx to set `X-Forwarded-For` header and add `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` to nginx config
  3. Restrict trust to known proxy IPs to prevent IP spoofing via forged headers

---

### AUDIT-005
- **Severity:** Medium
- **Application:** Backend + Admin Frontend
- **Title:** Delivery Partner Rate Cards Not Tenant-Isolated
- **Files:**
  - `backend/app/models/delivery_partner.py` — `DeliveryPartner`, `PartnerZone`, `PartnerRateSlab` (no `tenant_id`)
  - `backend/app/api/delivery_partners.py` — all endpoints use `require_role` but no tenant filter
  - `apps/admin/src/app/(portal)/delivery-partners/page.tsx`
- **Evidence:** `DeliveryPartner.__tablename__ = "delivery_partners"` has no `tenant_id`. The API lists and modifies partner rate cards without tenant scope.
- **Business Impact:** Any tenant admin can view, create, or modify carrier rate slabs and zone mappings that affect pricing calculations for all tenants. A tenant could modify DHL zone assignments to route traffic through lower-cost zones fraudulently.
- **Fix:**
  1. Add `tenant_id` to `DeliveryPartner` (or maintain as platform-level defaults with per-tenant overrides)
  2. Filter delivery partner queries by `tenant_id` in all admin API endpoints
  3. Consider a two-tier model: platform defaults (superadmin only) + tenant overrides

---

### AUDIT-006
- **Severity:** Medium
- **Application:** Backend
- **Title:** X-Forwarded-For Parsing Uses Wrong IP Position for Login Lockout
- **Files:** `backend/app/api/auth.py:82-84`
- **Evidence:**
  ```python
  _forwarded = request.headers.get("x-forwarded-for", "")
  if _forwarded:
      client_ip = _forwarded.split(",")[-1].strip()  # ← WRONG: uses last IP
  ```
  Convention: `X-Forwarded-For: <client>, <proxy1>, <proxy2>` — the original client is at index `[0]`, not `[-1]`. Using `[-1]` gives the most recent proxy IP (typically an internal nginx or load balancer), making the per-IP lockout keyed on the proxy.
- **Business Impact:** The per-IP login lockout is effectively keyed on the reverse proxy's IP rather than the actual client IP. An attacker can continue credential stuffing beyond the lockout threshold because each attempt appears to come from a different "client" (it doesn't — it just uses a different forged header value). The per-account lockout still protects individual accounts.
- **Fix:**
  ```python
  client_ip = _forwarded.split(",")[0].strip()  # use first IP (original client)
  ```

---

### AUDIT-007
- **Severity:** Medium
- **Application:** Backend
- **Title:** Pickup Partner List Includes Users With NULL tenant_id
- **Files:** `backend/app/api/admin.py:205-208`
- **Evidence:**
  ```python
  if getattr(current_user, "tenant_id", None) is not None:
      q = q.filter(
          (User.tenant_id == current_user.tenant_id) | (User.tenant_id.is_(None))
      )
  ```
  This logic deliberately includes users with `tenant_id IS NULL` in every tenant's rider roster. Any pickup executive or driver whose account was created without a tenant assignment would appear in all tenants' rider lists.
- **Business Impact:** Low (only affects the pickup partner assignment dropdown). A user with no tenant set could be assigned to shipments across any tenant, creating operational confusion and potentially exposing PII (addresses, shipment details) to cross-tenant staff.
- **Fix:**
  1. Ensure all staff accounts are created with an explicit `tenant_id`
  2. Query: remove the `| (User.tenant_id.is_(None))` clause and require all riders to have a tenant
  3. Or: document clearly that `NULL tenant_id` means "platform-global" (shared staff), and audit all NULL-tenant users for legitimacy

---

### AUDIT-008
- **Severity:** Medium
- **Application:** Backend
- **Title:** JWT Stored in localStorage (XSS Theft Risk)
- **Files:**
  - `packages/api-client/src/superadmin.ts:13` — `localStorage.getItem('icms_token')`
  - `packages/api-client/src/core.ts` — same pattern
- **Evidence:** All three frontends store the JWT in `localStorage`. Any XSS in any frontend page allows an attacker to steal the token and impersonate the user.
- **Business Impact:** If any page in the admin or super-admin app has an XSS vulnerability, attackers can steal admin or superadmin JWTs. Backend CSP headers mitigate this risk for API responses but frontend CSP is not audited here.
- **Fix:**
  1. Move JWT storage to `httpOnly`, `Secure`, `SameSite=Strict` cookies
  2. Add CSRF protection for state-changing requests (since cookies are auto-sent)
  3. At minimum, ensure the frontend apps set strict `Content-Security-Policy` headers

---

### AUDIT-009
- **Severity:** Medium
- **Application:** Backend
- **Title:** `CustomerPricingRule` Has No `tenant_id`
- **Files:** `backend/app/models/pricing_rule.py:95-112`
- **Evidence:**
  ```python
  class CustomerPricingRule(Base):
      __tablename__ = "customer_pricing_rules"
      id = Column(Integer, ...)
      customer_id = Column(Integer, index=True, nullable=False)
      # no tenant_id column
  ```
  Rules are created with tenant verification (`User.tenant_id == tenant_id` check before creation), but the rule itself carries no tenant marker.
- **Business Impact:** A rule created for customer ID 42 cannot be distinguished by tenant. If customer IDs are shared across tenants (they are — the `users` table is global with a `tenant_id` discriminator), a future query against `CustomerPricingRule` that doesn't join through `User` could return cross-tenant results. Low risk today with current query patterns; architectural debt.
- **Fix:** Add `tenant_id` column to `CustomerPricingRule` and set it at rule creation.

---

### AUDIT-010
- **Severity:** Medium
- **Application:** Backend
- **Title:** Booking OTP Verification Disabled by Default
- **Files:** `backend/app/core/config.py:295`
- **Evidence:**
  ```python
  REQUIRE_BOOKING_OTP: bool = False
  ```
  Comment: "TEMPORARY COMPATIBILITY DEFAULT: this is False because the Flutter customer app does not yet send `otp_code`"
- **Business Impact:** An authenticated customer session can create shipments without any additional step verification. This is a documented temporary state, but creates a window where a stolen session token allows unlimited bookings to any destination.
- **Fix:**
  1. Implement OTP flow in the Flutter app
  2. Enable `REQUIRE_BOOKING_OTP=true` in production `.env`
  3. Remove the "TEMPORARY COMPATIBILITY" comment and treat this as a required feature

---

### AUDIT-011
- **Severity:** Low
- **Application:** Backend
- **Title:** `allow_origin_regex` Includes HTTP (Non-HTTPS) Production Origins
- **Files:** `backend/app/main.py:193`
- **Evidence:**
  ```python
  allow_origin_regex=r"https?://(localhost|127\.0\.0\.1|.*\.santhoshv\.xyz)(:\d+)?"
  ```
  The `https?://` allows both HTTP and HTTPS for `*.santhoshv.xyz`, which are the production domains.
- **Business Impact:** Production API accepts CORS requests from `http://admin.santhoshv.xyz` (non-TLS). If a MITM intercepts traffic to this origin, the browser will not block the resulting credentialed cross-origin request.
- **Fix:**
  ```python
  allow_origin_regex=r"https://(.*\.santhoshv\.xyz)(:\d+)?|http://(localhost|127\.0\.0\.1)(:\d+)?"
  ```

---

### AUDIT-012
- **Severity:** Low
- **Application:** Backend
- **Title:** ENABLE_DOCS Flag Left On in superadmin-backend Dev
- **Files:** `superadmin-backend/.env:38`
- **Evidence:**
  ```
  ENABLE_DOCS=true
  ```
  The development `.env` has API docs enabled. While this file is gitignored and only applies to development, the superadmin-backend exposes its full Swagger UI in dev mode.
- **Business Impact:** In a misconfigured staging or production environment where the dev `.env` is used, `/docs` and `/openapi.json` would expose all internal API routes of the superadmin service.
- **Fix:** Ensure `ENABLE_DOCS=false` is the explicit default in `.env.example` and the production deploy process sets it to false.

---

### AUDIT-013
- **Severity:** Low
- **Application:** Backend
- **Title:** Account-Wide Login Lockout Multiplier Is Process-Local (No Redis)
- **Files:** `backend/app/services/auth_service.py:51-54`
- **Evidence:**
  ```python
  _lock = threading.Lock()
  _attempts: Dict[str, Tuple[int, float]] = {}  # in-process fallback
  ```
  Without Redis, lockout state is in a Python `dict` per process. In multi-worker deployments (e.g., `uvicorn --workers 4`), each worker has an independent counter. An attacker can rotate across workers and exceed the per-process limit before triggering lockout.
- **Business Impact:** Distributed brute-force across worker processes could attempt `(threshold × worker_count)` passwords before triggering lockout. Redis is optional, so this is the default behavior without Redis.
- **Fix:**
  1. Make Redis a required dependency in production (not optional)
  2. Or use a database-backed counter as fallback instead of in-memory

---

## 11. Mobile App Assessment

No Flutter, React Native, Expo, or native mobile application source code was found in this repository. The codebase references a "Flutter customer app" in `backend/app/core/config.py` comments:

```
TEMPORARY COMPATIBILITY DEFAULT: this is False because the Flutter customer app does not yet send `otp_code`
```

The Flutter app is presumably a separate repository. From the backend's behavior, the mobile app:
- Uses `POST /api/auth/login` for authentication
- Sends `X-Tenant-Slug` header to identify the tenant
- Does not currently send `otp_code` during booking (REQUIRE_BOOKING_OTP=False accommodates this)
- Uses Bearer token auth for all API calls

No mobile-specific audit could be performed — recommend a separate audit of the Flutter app repository.

---

## 12. Remediation Priority Matrix

| Priority | Finding | Estimated Effort | Impact if Not Fixed |
|----------|---------|-----------------|---------------------|
| P0 — Immediate | AUDIT-003: Rotate compromised JWT & service secrets | 2 hours | Forged superadmin tokens possible |
| P0 — Immediate | AUDIT-002: Remove/rotate Atlantic credentials | 2 hours | Carrier API abuse |
| P1 — This Sprint | AUDIT-001: Tenant-isolate PricingConfig | 3-5 days | Cross-tenant pricing sabotage |
| P1 — This Sprint | AUDIT-004: Fix rate limiting behind proxy | 1 day | Brute force bypass in production |
| P1 — This Sprint | AUDIT-006: Fix X-Forwarded-For direction | 1 hour | Per-IP lockout keyed on wrong IP |
| P2 — Next Sprint | AUDIT-005: Tenant-isolate delivery partner rate cards | 3-5 days | Cross-tenant rate card manipulation |
| P2 — Next Sprint | AUDIT-008: Move JWT to httpOnly cookie | 2-3 days | XSS token theft risk |
| P2 — Next Sprint | AUDIT-009: Add tenant_id to CustomerPricingRule | 1 day | Architectural debt |
| P3 — Backlog | AUDIT-007: Remove NULL-tenant user inclusion | 2 hours | Operational cross-tenant confusion |
| P3 — Backlog | AUDIT-010: Enable booking OTP | Depends on Flutter app | Stolen session → unlimited bookings |
| P4 — Low | AUDIT-011: CORS HTTP vs HTTPS regex | 30 min | MITM risk for non-TLS production origins |
| P4 — Low | AUDIT-012: Default ENABLE_DOCS | 30 min | API disclosure on misconfigured staging |
| P4 — Low | AUDIT-013: Redis lockout across workers | 2 hours | Partial brute force bypass |

---

## Appendix: Models Without tenant_id Summary

The following models are **global** (shared across all tenants). This is intentional for some (platform-level carriers, lanes) and unintentional/risky for others (pricing config):

| Model | Table | Intentional? | Risk |
|-------|-------|-------------|------|
| `PricingConfig` | `pricing_configs` | No | Critical — any admin modifies for all tenants |
| `CountryRateOverride` | `country_rate_overrides` | No | High — affects all tenant prices |
| `CustomerPricingRule` | `customer_pricing_rules` | Partial | Medium — guarded indirectly |
| `DeliveryPartner` | `delivery_partners` | Debatable | Medium — shared carrier catalog |
| `PartnerZone` | `partner_zones` | Debatable | Medium |
| `PartnerRateSlab` | `partner_rate_slabs` | Debatable | Medium |
| `DestinationLane` | `destination_lanes` | Debatable | Medium |
| `LaneCountry` | `lane_countries` | Debatable | Medium |
| `LaneRate` | `lane_rates` | Debatable | Medium |
| `WalletAccount` | `wallet_accounts` | Yes (user-scoped) | Low |
| `WalletTransaction` | `wallet_transactions` | Yes (user-scoped) | Low |
| `GlobalIntegration` | `global_integrations` | Yes (platform) | Low |
| `GlobalMasterData` | `global_master_data` | Yes (platform) | Low |

---

*End of Audit Report*  
*Generated by Claude Code (claude-sonnet-4-6) on 2026-10-10*
