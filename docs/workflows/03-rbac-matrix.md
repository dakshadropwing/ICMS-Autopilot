# Role-Based Access Control (RBAC) Matrix & Security Audit

## Table of Contents
1. [Overview & Implementation Mechanism](#1-overview--implementation-mechanism)
2. [Master RBAC Matrix (Roles × Portals × Endpoints)](#2-master-rbac-matrix-roles--portals--endpoints)
3. [Tenant Isolation & Data Scoping Rules](#3-tenant-isolation--data-scoping-rules)
4. [Security Audit & Mismatch Findings](#4-security-audit--mismatch-findings)

---

## 1. Overview & Implementation Mechanism

UniEx implements a defense-in-depth authorization model combining frontend route guarding and backend dependency injection:

1. **Frontend Route Guards (`packages/auth/src/permissions.ts`)**: Next.js middleware and React navigation components evaluate `user.role` from the JWT claims before rendering navigation menus or allowing route transitions.
2. **Backend Dependency Guards (`backend/app/core/deps.py` & `backend/app/core/rbac.py`)**:
   - `get_current_user`: Decodes JWT, validates signature, verifies token blacklist/expiry, and retrieves the active user record.
   - `require_roles(["admin", "operations"])`: FastAPI route dependency that enforces role membership, raising `HTTP 403 Forbidden` if unauthorized.
   - `require_tenant_access`: Enforces multi-tenant data boundaries, ensuring users can only read/write resources where `tenant_id == current_user.tenant_id`.

---

## 2. Master RBAC Matrix (Roles × Portals × Endpoints)

| Module / Page Area | API Route / Endpoint | `superadmin` | `admin` | `operations` | `finance` | `hub_mgr` | `pickup_exec` | `driver` | `crm` | `support` | `customer` | `guest` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Public Tracking** | `GET /api/tracking/{awb}` |  |  |  |  |  |  |  |  |  |  |  |
| **Public Rate Calc** | `POST /api/pricing/calculate` |  |  |  |  |  |  |  |  |  |  |  |
| **Customer Booking** | `POST /api/shipments` |  |  |  |  |  |  |  |  |  |  |  |
| **Customer Shipments**| `GET /api/shipments` (own) |  |  |  |  |  |  |  |  |  |  |  |
| **Customer Wallet** | `GET /api/wallet/balance` |  |  |  |  |  |  |  |  |  |  |  |
| **Customer KYC Upload**| `POST /api/kyc/upload` |  |  |  |  |  |  |  |  |  |  |  |
| **Ops Dashboard** | `GET /api/admin/metrics` |  |  |  |  |  |  |  |  |  |  |  |
| **Shipment Master List**| `GET /api/admin/shipments` |  |  |  |  |  |  |  |  |  |  |  |
| **Shipment Status Override**| `PATCH /api/admin/shipments/{id}/status` |  |  |  |  |  |  |  |  |  |  |  |
| **Pickup Dispatch** | `POST /api/admin/pickups/auto-assign` |  |  |  |  |  |  |  |  |  |  |  |
| **Hub Inward Scan** | `POST /api/admin/shipments/inward-scan` |  |  |  |  |  |  |  |  |  |  |  |
| **Release Gate Bypass** | `POST /api/fulfilment/release-gate/override` |  |  |  |  |  |  |  |  |  |  |  |
| **Airline Manifests** | `POST /api/admin/manifests/generate` |  |  |  |  |  |  |  |  |  |  |  |
| **Carrier Allocation**| `POST /api/carriers/allocate` |  |  |  |  |  |  |  |  |  |  |  |
| **Tax Invoicing** | `POST /api/admin/invoices/generate` |  |  |  |  |  |  |  |  |  |  |  |
| **Day-End P&L Report** | `GET /api/admin/reports/day-end` |  |  |  |  |  |  |  |  |  |  |  |
| **Cash Reconciliation**| `POST /api/cash/handover/verify` |  |  |  |  |  |  |  |  |  |  |  |
| **Pricing Rules** | `POST /api/pricing/lanes` |  |  |  |  |  |  |  |  |  |  |  |
| **Staff Management** | `POST /api/admin/users` |  |  |  |  |  |  |  |  |  |  |  |
| **CRM Leads & Quotes**| `GET /api/crm/leads` |  |  |  |  |  |  |  |  |  |  |  |
| **KYC Approval** | `POST /api/kyc/{id}/approve` |  |  |  |  |  |  |  |  |  |  |  |
| **Rider Run Sheet** | `GET /api/field/run-sheet` |  |  |  |  |  |  |  |  |  |  |  |
| **Doorstep Cash OTP** | `POST /api/field/verify-pickup-otp` |  |  |  |  |  |  |  |  |  |  |  |
| **Delivery POD Capture**| `POST /api/field/pod` |  |  |  |  |  |  |  |  |  |  |  |
| **Tenant Provisioning**| `POST /api/superadmin/tenants` |  |  |  |  |  |  |  |  |  |  |  |

---

## 3. Tenant Isolation & Data Scoping Rules

1. **Row-Level Tenant Isolation**: All core queries automatically append `WHERE tenant_id = :current_tenant_id` via SQLAlchemy query interceptors and service layer scopes (`backend/app/core/tenant.py`).
2. **Customer Data Scoping**: When `current_user.role == "customer"`, endpoints querying shipments, invoices, addresses, and wallets strictly restrict the SQL filter to `WHERE customer_id = :user_id`. An attempt by a customer to fetch another customer's ID returns `404 Not Found` or `403 Forbidden`.
3. **Hub Staff Scoping**: Users with role `hub_manager` or `pickup_executive` attached to a specific `hub_id` are scoped to shipments originating from or assigned to their specific station.

---

## 4. Security Audit & Mismatch Findings

| Security Vector | Implementation Finding | Risk Level | Code Verification / Recommendation |
|---|---|---|---|
| **IDOR Protection** | `GET /api/shipments/{id}` explicitly validates `if shipment.customer_id != user.id and user.role not in STAFF_ROLES: raise HTTPException(403)`. | Low (Secure) | `backend/app/api/shipments.py::get_shipment` |
| **Release Gate Guard** | Release gate evaluation cannot be bypassed via client-side parameters. It runs server-side before state changes to `vendor_allocated` or `dispatched`. | Low (Secure) | `backend/app/services/release_service.py` |
| **MFA & Session Expiry** | JWT access tokens expire after 60 minutes; refresh tokens use cryptographic rotation in `backend/app/services/refresh_service.py`. | Low (Secure) | `backend/app/core/config.py` |
| **Sensitive Log Redaction**| Passwords and OTP verification codes are excluded from server request audit logs. | Low (Secure) | `backend/app/core/rbac.py` |
