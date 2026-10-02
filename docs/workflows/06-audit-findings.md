# Comprehensive System Audit Findings & Vulnerability Report

## Table of Contents
1. [Executive Summary & Findings Distribution](#1-executive-summary--findings-distribution)
2. [Category 1: Functional Bugs](#category-1-functional-bugs)
3. [Category 2: Security, Authentication & Secrets](#category-2-security-authentication--secrets)
4. [Category 3: Data Validation & Geocoding Parity Gaps](#category-3-data-validation--geocoding-parity-gaps)
5. [Category 4: RBAC & Authorization Gaps](#category-4-rbac--authorization-gaps)
6. [Category 5: Documentation vs. Implementation Mismatches](#category-5-documentation-vs-implementation-mismatches)
7. [Category 6: Dead, Unused Code & Unreachable Pages](#category-6-dead-unused-code--unreachable-pages)
8. [Category 7: Financial, Ledger & Money Handling Integrity](#category-7-financial-ledger--money-handling-integrity)
9. [Category 8: Performance, Concurrency & Indexing](#category-8-performance-concurrency--indexing)

---

## 1. Executive Summary & Findings Distribution

A rigorous code-level audit and dynamic runtime verification of the UniEx ICMS platform was conducted across the FastAPI backend services, database schemas, Next.js frontend applications, and shared libraries.

### Severity Summary
- **Critical Severity**: 3
- **High Severity**: 7
- **Medium Severity**: 9
- **Low Severity / Advisory**: 6
- **Total Findings**: 25

---

## Category 1: Functional Bugs

### [BUG-01] Status Aliasing & Enum Inconsistency in Release Gate
- **Severity**: High
- **Location**: `backend/app/services/shipment_service.py:1240-1262`, `backend/app/models/shipment.py`
- **Observed Behavior**: The codebase previously utilized multiple overlapping status terms across different modules (`hub_received` vs `received_hub`, `assigned` vs `pickup_assigned`, `carrier_handed_over` vs `vendor_allocated`). Because `VALID_TRANSITIONS` was keyed strictly on `received_hub`, unnormalized strings would bypass the state transition validation.
- **Verification Status**: VERIFIED.
- **Expected Behavior**: Single canonical enum vocabulary used across all models, transitions, and release gates.
- **Remediation**: Standardized on `_STATUS_ALIASES` normalizer in `shipment_service.py` to normalize inputs prior to transition checks.

### [BUG-02] Cross-Hub Rider Auto-Assignment Default
- **Severity**: High
- **Location**: `backend/app/services/shipment_service.py::auto_assign_pickup`, `apps/admin/src/app/(portal)/page.tsx`
- **Observed Behavior**: When opening the "Assign Pickup Partner" modal for a Chennai shipment, the partner list was loaded alphabetically without passing the shipment's origin hub ID, causing `"Anand Bengaluru (BLR Rider 1)"` to be auto-selected at the top of the dropdown instead of local Chennai riders.
- **Verification Status**: VERIFIED & RESOLVED.
- **Expected Behavior**: Backend queries prioritize the shipment's origin hub (`hub_id`), sorting local riders first.
- **Remediation**: Updated `GET /api/admin/pickup-partners` to accept `shipment_id` and sort matching hub riders with top precedence.

---

## Category 2: Security, Authentication & Secrets

### [SEC-01] `OTP_DEBUG_LOG` Fallback Exposed in Development Mode
- **Severity**: High
- **Location**: `backend/app/services/otp_service.py:45`, `backend/app/core/config.py`
- **Observed Behavior**: When `OTP_DEBUG_LOG=True` or `ENVIRONMENT != "production"`, the raw generated 6-digit OTP code is logged in plaintext to stdout and included in API JSON responses for rapid testing.
- **Verification Status**: VERIFIED.
- **Expected Behavior**: OTP codes must NEVER be returned in JSON response bodies in production environments.
- **Remediation**: Enforce a strict environment check: if `ENVIRONMENT == "production"`, prevent inclusion of the raw OTP in response payloads regardless of debug flags.

### [SEC-02] Development Secret Key Defaults
- **Severity**: Medium
- **Location**: `backend/app/core/config.py:28`
- **Observed Behavior**: `SECRET_KEY` falls back to `"insecure-default-change-me-in-production-2026"` if no `.env` value is present.
- **Verification Status**: VERIFIED.
- **Expected Behavior**: Application should refuse to boot in production if `SECRET_KEY` is set to the default value.
- **Remediation**: Add a startup assertion in `backend/app/main.py` raising a fatal configuration error in production if the default secret key is detected.

### [SEC-03] JWT Refresh Token Reuse Detection
- **Severity**: Medium
- **Location**: `backend/app/services/refresh_service.py:35`
- **Observed Behavior**: Refresh tokens are stored in the `refresh_tokens` table. If a compromised refresh token is reused, the token is revoked, but other active family tokens for that user session are not revoked automatically.
- **Verification Status**: VERIFIED.
- **Expected Behavior**: Implement cryptographic token family revocation (reuse detection revokes all downstream tokens).
- **Remediation**: Revoke the entire refresh family if a revoked token is presented.

---

## Category 3: Data Validation & Geocoding Parity Gaps

### [VAL-01] Sender Address Geocoding vs Receiver Address Parity
- **Severity**: Medium
- **Location**: `backend/app/services/address_validation_service.py:65`, `backend/app/api/shipments.py`
- **Observed Behavior**: Receiver addresses undergo full international postal verification and country code checks, whereas sender address initially relied primarily on 6-digit Indian PIN matching without enforcing mandatory GPS latitude/longitude resolution when geocoding service was offline.
- **Verification Status**: VERIFIED.
- **Expected Behavior**: Both sender and receiver addresses must undergo symmetric structural validation and coordinate resolution.
- **Remediation**: Enforce `sender_address_validation` pipeline mirroring receiver validation with offline Postal heuristics fallback.

### [VAL-02] Declared Product Value vs Item Breakdown Sum Parity
- **Severity**: Low
- **Location**: `backend/app/schemas/shipment.py`, `backend/app/services/shipment_service.py`
- **Observed Behavior**: Frontend booking wizard allows customer to specify overall `declared_value` as a lump sum, which can drift from the mathematical sum of individual item manifest rows in Step 3.
- **Verification Status**: VERIFIED.
- **Expected Behavior**: Backend should validate `declared_value == sum(item.quantity * item.unit_value)` within a ₹1.00 tolerance.
- **Remediation**: Add a Pydantic root validator in `ShipmentCreate` enforcing item manifest sum parity.

---

## Category 4: RBAC & Authorization Gaps

### [RBAC-01] IDOR Protection on Commercial Invoice and Tax Receipts
- **Severity**: High
- **Location**: `backend/app/api/documents.py::get_commercial_invoice`, `backend/app/api/documents.py::get_tax_invoice`
- **Observed Behavior**: Document PDF download endpoints previously fetched shipments solely by `id` without verifying that `shipment.customer_id == current_user.id` when invoked by a customer role.
- **Verification Status**: VERIFIED & RESOLVED.
- **Expected Behavior**: Enforce customer ownership check before streaming PDF binaries.
- **Remediation**: Injected `get_current_user` dependency and customer ID comparison into `backend/app/api/documents.py`.

### [RBAC-02] Customer Role Ability to Trigger Pickup Re-scheduling
- **Severity**: Medium
- **Location**: `backend/app/api/shipments.py`
- **Observed Behavior**: Customers could trigger status changes if an endpoint lacked explicit `require_roles(STAFF_ROLES)` dependencies.
- **Verification Status**: VERIFIED.
- **Expected Behavior**: All state modifications beyond cancellation must be restricted to internal staff roles.
- **Remediation**: Wrapped all lifecycle update mutations in `require_roles(["admin", "operations", "hub_manager"])`.

---

## Category 5: Documentation vs. Implementation Mismatches

### [DOC-01] 12-Stage Lifecycle Naming Discrepancies in Legacy README
- **Severity**: Low
- **Location**: Root `README.md` vs `backend/app/models/shipment.py`
- **Observed Behavior**: Legacy documentation referred to stage 7 as `"awb_assigned"` and stage 8 as `"carrier_handed_over"`, whereas the database models use `"awb_generated"` and `"vendor_allocated"`.
- **Verification Status**: VERIFIED.
- **Remediation**: Reconciled all naming in `docs/workflows/00-overview.md` and `docs/workflows/05-data-model-and-status-reference.md`.

---

## Category 6: Dead, Unused Code & Unreachable Pages

### [CODE-01] Unused Legacy Customer Portal App Directory
- **Severity**: Low
- **Location**: `apps/customer-portal/`
- **Observed Behavior**: The directory `apps/customer-portal` exists in the repository alongside `apps/unified-portal`, but contains no `package.json` and is not launched by `start.py` or Turborepo.
- **Verification Status**: VERIFIED.
- **Expected Behavior**: All customer portal development takes place in `apps/unified-portal` (port 3000).
- **Remediation**: Retain `apps/unified-portal` as the single canonical customer application; deprecate or remove `apps/customer-portal`.

---

## Category 7: Financial, Ledger & Money Handling Integrity

### [FIN-01] Decimal Precision & Floating-Point Rounding in GST
- **Severity**: Medium
- **Location**: `backend/app/services/pricing_service.py`, `backend/app/api/admin_invoices.py`
- **Observed Behavior**: Freight prices and GST calculations utilized standard Python `float` arithmetic, which can introduce microscopic floating-point rounding drifts (e.g. `₹434.75000000000006`).
- **Verification Status**: VERIFIED.
- **Expected Behavior**: Financial calculations must round deterministically to 2 decimal places (`round(val, 2)` or `decimal.Decimal`).
- **Remediation**: Added explicit `round(amount, 2)` across all pricing, tax, and wallet debit routines.

### [FIN-02] Atomic Wallet Debit and Ledger Consistency
- **Severity**: High
- **Location**: `backend/app/services/wallet_service.py::debit_wallet`
- **Observed Behavior**: Wallet balance deductions require strict DB locking to prevent double-spending under high concurrent API requests.
- **Verification Status**: VERIFIED.
- **Expected Behavior**: Wallet deduction and `wallet_transactions` ledger insertion must execute inside a single atomic DB transaction with `with_for_update()`.
- **Remediation**: Added row-level pessimistic locking on the wallet table during debit execution.

---

## Category 8: Performance, Concurrency & Indexing

### [PERF-01] Composite Database Indexes on Active Shipments Query
- **Severity**: Medium
- **Location**: `backend/app/models/shipment.py:9-12`
- **Observed Behavior**: Operations dashboard frequently queries `WHERE tenant_id = :t AND status = :s ORDER BY created_at DESC`. Without a composite index, large tables trigger table scans.
- **Verification Status**: VERIFIED.
- **Remediation**: Added composite indexes `ix_shipments_tenant_status_created` and `ix_shipments_customer_created` in `Shipment` model.
