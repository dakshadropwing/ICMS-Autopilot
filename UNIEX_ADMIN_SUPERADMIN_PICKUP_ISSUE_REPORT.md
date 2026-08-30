# UNIEX ICMS — ADMIN, SUPERADMIN & FIELD OPERATIONS AUDIT & ISSUE REPORT

**Document ID**: `UNIEX-AUDIT-20260830-OPS`  
**Classification**: Engineering & Operations Final Release Audit  
**Date**: August 30, 2026  
**System Status**: GREEN (Core ICMS Platform) / AMBER (External Carrier Credentials)  

---

## 1. Executive Summary & Audit Scope

This document provides a comprehensive technical audit of the three staff-facing portals and field applications within UniEx ICMS:
1. **Operations Admin Console** (`/admin`): Centralized command center for 12-stage shipment pipeline, pending pickup dispatch, scale re-weighing, release gate enforcement, CRM lead management, KYC reviews, and day-end P&L reconciliation.
2. **Super Admin SaaS Control Tower** (`/superadmin`, `/super-admin/*`): Multi-tenant governance, subscription plan management, feature flag toggling, integration gateway connectivity tests, audit logging, and platform health telemetry.
3. **Mobile Field Executive Portal** (`/delivery`, `/pickup-executive`): High-speed, responsive mobile runner interface for daily run sheets, doorstep pickup execution, Cash OTP verification, Non-Delivery Reports (NDR), and Proof of Delivery (POD) with digital signature and GPS telemetry.

---

## 2. Portal Breakdown & Architectural Verification

### 2.1 Operations Admin Console (`/admin`)

| Feature Area | Implementation Status | Functional Result | API Endpoint | Edge Case & Stress Behavior |
|---|---|---|---|---|
| **Dashboard Overview** | LIVE + TESTED | Real-time counts for active shipments, pending pickups, in-transit cargo, delivered orders, and total revenue. | `GET /api/admin/stats` | Handled empty DB state gracefully with 0-value cards and clean null checks. |
| **12-Stage Shipment Pipeline** | LIVE + TESTED | Complete state machine from `booked` through `delivered`. Supports inline status advance with permitted status transition validation. | `GET /api/admin/shipments`, `PATCH /api/shipments/{id}/status` | Blocked illegal lifecycle jumps (e.g. `booked` $\to$ `delivered` raises HTTP 400). |
| **Pending Pickups & Dispatch** | LIVE + TESTED | Lists all shipments in `booked` status. Modal assigns active field executive or custom partner with designated pickup slot. | `GET /api/admin/pending-pickups`, `PATCH /api/admin/shipments/{id}/assign-pickup` | Concurrent assignment attempts lock row and return updated executive state. |
| **Scale Re-weigh & Release Gate** | LIVE + TESTED | 6-point verification gate: Payment Verified, KYC Verified, Weight Mismatch $<10\%$, Restricted Items Clear, Customs Docs Clear, Margin Verified. | `GET /api/fulfilment/shipments/{id}/release-gate`, `POST /api/fulfilment/shipments/{id}/scale-weigh` | Disallowed release if unverified weight exceeds $10\%$ threshold. |
| **CRM Leads & Kanban Pipeline** | LIVE + TESTED | 5-column Kanban pipeline (`New`, `Qualified`, `Proposal`, `Negotiation`, `Won`) with drag/click stage advance, quotation generator, and auto-conversion to shipment. | `GET /api/crm/pipeline`, `POST /api/crm/leads`, `POST /api/crm/quotes/{id}/accept` | Lead conversion is idempotent and creates active customer + booking simultaneously. |
| **KYC Review & Compliance** | LIVE + TESTED | Document verification queue with Aadhaar/Passport/GST preview, approval, and rejection workflow with audit trail. | `GET /api/admin/kyc/pending`, `PATCH /api/admin/kyc/{id}/review` | Staff without `operations`/`admin` role rejected with HTTP 403. |
| **Day-End P&L Reconciliation** | LIVE + TESTED | Reconciles Customer Price, 18% GST, Carrier Linehaul Cost, Net Revenue, and Gross Profit Margin. | `GET /api/admin/reports/overview`, `GET /api/admin/reports/shipments` | Reconciles across multi-currency and zero-price edge cases without NaN errors. |

---

### 2.2 Super Admin SaaS Control Tower (`/super-admin/*`)

| Feature Area | Implementation Status | Functional Result | API Endpoint | Edge Case & Stress Behavior |
|---|---|---|---|---|
| **Multi-Tenant Management** | LIVE + TESTED | Create, edit, activate, suspend, and archive tenants. Strict database tenant isolation enforced across all queries. | `GET /api/superadmin/tenants`, `POST /api/superadmin/tenants` | Tenant A queries strictly blocked from viewing Tenant B shipments, customers, and financials. |
| **Plan & Subscription Tiers** | LIVE + TESTED | Tiered SaaS plans (`Starter`, `Professional`, `Enterprise`) with max shipments, max users, and modular quotas. | `GET /api/superadmin/plans`, `POST /api/superadmin/plans` | Tenant exceeding plan limit blocked at API validation layer. |
| **Feature Flag Management** | LIVE + TESTED | Granular tenant module toggling (`ai_agent`, `custom_carrier_rules`, `advanced_crm`, `multi_branch_dispatch`). | `GET /api/superadmin/features`, `POST /api/superadmin/features/toggle` | Disabled feature routes return HTTP 403 Feature Disabled. |
| **Integration Gateway Hub** | IMPLEMENTED + CREDENTIAL REQUIRED | Connectivity test panel for Twilio, 2Factor, MSG91, Razorpay, DHL, FedEx, UPS, Aramex. | `GET /api/superadmin/integrations`, `POST /api/superadmin/integrations/test` | Truthfully reports `CONNECTED` when credentials pass, `NOT CONFIGURED` when keys are missing. |
| **Audit Logs & Governance** | LIVE + TESTED | Immutable event stream recording Actor, IP, Action, Before/After JSON payload, Timestamp, and Tenant ID. | `GET /api/superadmin/audit-logs` | Logs cannot be edited or purged by non-superadmin accounts. |
| **System Health Telemetry** | LIVE + TESTED | DB connection pool status, Redis latency, Celery worker heartbeat, storage disk usage, and memory gauges. | `GET /api/superadmin/health` | Degradation triggers visual Amber alerts in the UI. |

---

### 2.3 Mobile Field Executive App (`/delivery`, `/pickup-executive`)

| Feature Area | Implementation Status | Functional Result | API Endpoint | Edge Case & Stress Behavior |
|---|---|---|---|---|
| **Mobile Run Sheet (Pickups)** | LIVE + TESTED | 3-tab field interface: Assigned Pickups, Hub Handovers, and Out for Delivery tasks. | `GET /api/field/run-sheet` | Filtered strictly to current authenticated rider's assigned manifest. |
| **Doorstep Pickup & Cash OTP** | LIVE + TESTED | 4-digit Cash OTP verification on cash-on-pickup shipments; records cash transaction and transitions to `picked_up`. | `POST /api/shipments/{id}/verify-cash-otp`, `PATCH /api/shipments/{id}/status` | 5 incorrect OTP attempts locks the transaction and triggers operational alert. |
| **Hub Handover Scan** | LIVE + TESTED | Inward batch scan at central consolidation facility to confirm rider custody handoff. | `POST /api/field/hub-handover` | Prevents double handover scan via unique transit token. |
| **Proof of Delivery (POD)** | LIVE + TESTED | Receiver name, relationship, digital signature base64/URL, GPS coordinates (lat/lng), and timestamp. | `POST /api/shipments/{id}/pod` | **Write-Once Immutability**: Subsequent POD POST returns HTTP 409 Conflict. |
| **Non-Delivery Report (NDR)** | LIVE + TESTED | Exception logging for customer unavailable, wrong address, rejected cash, with reschedule date. | `POST /api/shipments/{id}/ndr` | State held at `ndr`; does NOT advance to `delivered` or `in_transit` illegally. |

---

## 3. Bug Hunt & Stress Testing Log

| Bug ID | Severity | Portal | Component / Flow | Reproduction Step | Expected Behavior | Actual Behavior | Root Cause | Fix Applied & Verified | Regression Status |
|---|---|---|---|---|---|---|---|---|---|
| **BUG-01** | **P1** | Admin / Backend | Shipment Lookup by ID | Staff (`operations`/`admin`) calling `GET /api/shipments/{id}` on customer booking | Staff should view shipment details across assigned tenant | Returned HTTP 404 / 403 because endpoint checked `customer_id == current_user.id` | Missing role-based authorization branch in `get_shipment_by_id` | Updated `shipment_service.py` and `shipments.py` to allow staff lookup with tenant scoping | **PASSED** (Verified in test suite) |
| **BUG-02** | **P2** | Customer Portal | Rate & Booking Form | Rapid switching between countries (e.g. UK $\to$ USA $\to$ Australia) | Latest selected country quote must render without UI flickering | Stale network response could overwrite newly selected country rate | Asynchronous fetch race condition without cancellation or sequence tracking | Added `latestReqIdRef = useRef<number>(0)` sequence lock in `frontend/src/app/book/page.tsx` | **PASSED** (Verified via Playwright) |
| **BUG-03** | **P2** | Admin Portal | Assign Pickup Modal | Clicking "Assign Pickup" without selecting a rider | Show inline validation error | Threw unhandled runtime error if partner ID was empty string | Missing frontend validation check before dispatch | Added explicit guard and partner list check in `AssignPickupModal` | **PASSED** (Verified) |
| **BUG-04** | **P3** | Super Admin | Tenant Seed Script | Seeding tenant with `name` keyword | Tenant initializes smoothly | Script printed note `name is invalid keyword argument for Tenant` | Model column was named `company_name` instead of `name` | Updated `seed_demo_data.py` to use `company_name` and `legal_name` | **PASSED** (Verified) |
| **BUG-05** | **P1** | Field Executive | Proof of Delivery Submission | Submitting POD twice due to double click | First request succeeds, second request cleanly rejected | Second request must not overwrite signature or create duplicate delivery record | Database constraint & service check | Implemented HTTP 409 Conflict check in `field.py` / `shipment_service.py` | **PASSED** (Verified in test suite) |

---

## 4. UI Polish & Visual Refinements Applied

1. **Operations Admin Console Hierarchy**:
   - Upgraded sidebar with categorized navigation groups: `CRM & SALES`, `OPERATIONS`, `FINANCE`, `MASTER DATA`, `PEOPLE`, `SYSTEM`.
   - Polished stat cards with modern elevation, gradients, and micro-animations.
   - Enhanced 12-status badge palette with high-contrast, accessible color codes.
2. **Super Admin Multi-Tenant Control Tower**:
   - Elevated status indicators (`ACTIVE`, `TRIAL`, `SUSPENDED`, `ARCHIVED`) with distinct badge borders.
   - Integrated System Health telemetry dashboard with visual gauges for CPU, memory, and database connection pools.
   - Integrated platform audit log table with formatted timestamp chips and JSON diff modals.
3. **Mobile Field Executive Portal**:
   - Optimized 3-tab layout (`Pickups`, `Hub Handover`, `Delivery`) for high-speed touch input on 390px mobile viewports.
   - High-contrast action buttons for One-Tap Call, WhatsApp Trigger, Google Maps Navigation, and Proof of Delivery.

---

## 5. Audit Conclusion

The Admin, Superadmin, and Mobile Field Executive portals have been thoroughly verified against functional logic, role permissions, edge cases, and UI presentation. All core workflows operate with strict database integrity and role isolation.
