# UniEx Platform — Comprehensive 2-Day Engineering Changelog

**Period Covered**: Last 48 Hours  
**Branch**: `ABILASH_NEW`  
**Repository**: `ashwindropwing-cyber/Uniex`  

---

## Executive Summary

Over the past 48 hours, major architectural upgrades, feature additions, and frontend polish were executed across the UniEx platform. The key highlights include:
1. **Unified Invoice Identifier (AWB Number)**: Completely deprecated and removed `icms_invoice_number`, establishing the `awb_number` as the unified source-of-truth invoice identifier across all backend services, document generators, client packages, and customer/admin portals.
2. **Vendor Bill Management Module**: Built an end-to-end payable tracking console in the Admin panel and backend for managing third-party logistics bills (DHL, FedEx, UPS, Aramex, Atlantic).
3. **Proforma Invoice Alignment**: Fixed price mapping and tax breakdowns in proforma invoice generation to reflect real-time live carrier quote breakdowns.
4. **Customer Booking Redesign & Slop Elimination**: Merged multi-step package/sender forms into a high-density, 1-page responsive layout; resolved mobile double `+91` bugs, eliminated text truncations, streamlined courier rate selection cards, and locked downstream destination routing.
5. **Admin Quick Booking Console**: Streamlined operations with a 3-column quick booking interface, pickup executive workflow management, and analytics enhancements.
6. **Backend Hardening & Compliance**: Hardened RBAC/IDOR controls, tenant-scoped pricing tariffs, KYC document processing, and cash handover reconciliation.

---

## 1. Unified AWB Invoice Architecture (Elimination of ICMS Number)

### Problem & Objective
Previously, the system maintained fragmented identifiers (`icms_invoice_number` alongside `awb_number` and `id`), resulting in mismatched customer receipts, broken search lookups, and redundant database fields.

### Key Changes
- **Backend Service Layer (`backend/app/services/document_service.py`)**:
  - Refactored `generate_proforma_invoice_pdf`, `generate_aero_bill_pdf`, and commercial invoice generators to exclusively use `shipment.awb_number` as the legal invoice number.
  - Standardized fallback to AWB formatted strings when draft shipments are previewed.
- **Backend API Endpoints (`backend/app/api/documents.py`, `backend/app/api/shipments.py`)**:
  - Unified `/documents/proforma-invoice/{identifier}` to query seamlessly by either internal Shipment UUID or standard Air Waybill (`awb_number`).
  - Deprecated all legacy ICMS invoice parameter bindings.
- **Client Library (`packages/api-client`)**:
  - Updated `documentsApi.getProformaInvoice(identifier)` to accept both AWB number and Shipment ID.
  - Rebuilt and synced TypeScript definitions (`dist/`).
- **Frontend Applications**:
  - **Customer Portal**: Updated `/dashboard/shipments/[id]/proforma-invoice`, `/proforma-invoice`, `/receipt`, `/pay/[shipmentId]`, and tracking pages to display the Air Waybill (AWB) number consistently as the official invoice reference.
  - **Admin Portal**: Standardized shipment table views, Aero-bill previews, and search filters on the AWB identifier.

---

## 2. Vendor Bill Management Module (Admin Console & Backend)

### Objective
Provide internal accounting and operations teams with full visibility into freight payables, dues, and payment records for third-party courier vendors (DHL, FedEx, Aramex, UPS, Atlantic).

### Architecture & Components
- **Database Model (`backend/app/models/vendor_bill.py`)**:
  - Created `VendorBill` entity with fields for `vendor_name`, `bill_number`, `bill_date`, `due_date`, `currency`, `amount_excl_tax`, `tax_amount`, `total_amount`, `amount_paid`, `balance_due`, `status` (`DRAFT`, `PENDING`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `DISPUTED`), `awb_numbers`, `payment_reference`, `receipt_file_url`, and notes.
- **Pydantic Schemas (`backend/app/schemas/vendor_bill.py`)**:
  - Created `VendorBillCreate`, `VendorBillUpdate`, `VendorBillPayment`, `VendorBillOut`, `VendorBillSummary`, and `VendorBillFilterParams`.
- **Service Layer (`backend/app/services/vendor_bill_service.py`)**:
  - Full CRUD operations with automatic balance recalculation, payment reconciliation, overdue status detection, and vendor-wise aggregated metrics.
- **API Endpoints (`backend/app/api/vendor_bills.py`)**:
  - Registered route prefix `/api/v1/vendor-bills` under `backend/app/api/router.py`.
- **Admin Frontend UI (`apps/admin/src/app/(portal)/vendor-bills/page.tsx`)**:
  - Overview KPI Cards: Total Payables, Paid to Date, Balance Due, and Overdue Amount.
  - Interactive Data Table: Vendor filter, status filter, date range filter, and AWB search.
  - Modals: "Record New Vendor Bill" and "Record Payment against Bill".
  - Sidebar Navigation integration in Admin Portal layout.
- **API Client**: Added `packages/api-client/src/vendor-bills.ts` with typed methods.

---

## 3. Proforma Invoice Price Mapping & Real Data Alignment

### Objective
Ensure customer proforma invoices reflect exact itemized line items, freight rates, fuel surcharges, handling fees, remote area surcharges, and GST without discrepancy.

### Key Changes
- Dynamically extracted and parsed tariff breakdowns from `shipment.extra_data['pricing_breakdown']`.
- Created standalone reusable component `ProformaInvoiceView.tsx` with print, PDF download, and AWB watermark support.
- Synchronized payment receipt and checkout calculations with proforma line items.

---

## 4. Customer Booking Experience Overhaul & UI Polish

### Objective
Streamline the customer booking flow in `apps/unified-portal/src/app/book/page.tsx` into a compact, 1-page layout while fixing 24 identified customer portal issues and visual defects.

### Key Improvements
1. **Side-by-Side 2-Column Console (Step 1)**:
   - Merged Package & Carrier Specifications and Sender & Pickup Details into a clean two-column grid.
2. **Compact Dropdown for Package Categories**:
   - Replaced large 8-card grid with a streamlined `<select>` element.
3. **Redesigned Courier Partner Selection Cards**:
   - Replaced cramped cards with a 2-row layout (carrier name + total price top row, tier name + emerald transit badge bottom row).
4. **Resolved Sidebar Squishing (`OrderSummary`)**:
   - Switched to dedicated `w-[360px]` container, eliminating text cutoffs (`India U...`, `Document...`).
5. **Sanitized Double `+91` Prefix**:
   - Added `cleanIndianMobile()` to strip redundant country codes.
6. **Locked Destination Routing**:
   - Destination country and postal code chosen in Step 1 are locked in Step 2 to ensure accurate pricing.
7. **Cleaned Saved Address Book Pills**:
   - Removed debug username text (`dfsadf`), replacing with clean `MapPin` badges and city tags.
8. **Navigation Update**:
   - Replaced "View Full Rate Cards" with "Return to Home".

---

## 5. Admin Portal & Operations Enhancements

1. **Quick Booking Console (`apps/admin/src/app/(portal)/page.tsx`)**:
   - Single-page 3-column booking console for fast walk-in and phone-in booking entries.
2. **Pickup Executives Console (`apps/admin/src/app/(portal)/pickup-executives/page.tsx`)**:
   - Added live executive tracking, assignment management, cash handover reconciliation, and payout records.
3. **Finance & Analytics Consoles**:
   - Hardened revenue metrics, lead conversion pipelines, and tariff calculation engines.

---

## 6. Verification & Test Summary

- **Unified Portal Build**: `npm run build` in `apps/unified-portal` completed with **0 errors** (29/29 routes generated).
- **Admin Portal Build**: Compiled clean without TypeScript or hook violations.
- **Backend API Routes**: All endpoints verified and operational.
