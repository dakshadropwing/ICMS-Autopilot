# UniEx Engineering Daily Progress Report

**Date:** Saturday, October 17, 2026  
**Engineer:** Jaswant  
**Branches Synchronized:** `jaswant` ↔ `main` (Commit: `1b78bd4c`)  
**Repository:** `ashwindropwing-cyber/Uniex`

---

## Executive Summary

Today's engineering sprint delivered critical bug fixes, multi-carrier pricing engine enhancements, end-to-end customer booking audits, and full repository branch synchronization. We verified the complete **Admin Pricing Architecture** and the **Customer Booking Flow** across backend engines, administration panels, and public customer portals. All automated pricing suites pass with a **100% success rate (21/21 tests passed)**.

---

## Part 1: Comprehensive Admin Pricing Feature Report

### 1. Architecture & Component Hierarchy
The Admin Pricing system is centralized in [`VendorPricingMasterSection.tsx`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/components/VendorPricingMasterSection.tsx) and exposed through dedicated sub-routes for direct navigation:
* [`/pricing`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/pricing/page.tsx): Main tariff overview, carrier portfolio health, and live sandbox.
* [`/pricing/country-overrides`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/pricing/country-overrides/page.tsx): Specific country and lane-level overrides.
* [`/pricing/customer-rules`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/pricing/customer-rules/page.tsx): B2B negotiated discounts and custom client markups.
* [`/pricing/global-config`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/pricing/global-config/page.tsx): Global knobs (GST 18%, Default Margin 22%, Volumetric Divisor 5000, 3% Margin Floor).
* [`/pricing/lane-rates`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/pricing/lane-rates/page.tsx): Direct lane tariff tables and zone matrices.

### 2. Multi-Carrier Rate Card Database
The pricing engine operates on a hybrid model supporting direct rate-card ingestion, PDF tariff extraction, and derived parent-carrier formulas:
* **DHL Express:** 628 zone mappings, 770 active weight slabs (Document & Non-Document tariffs).
* **Atlantic Courier:** 15 zone mappings, 89 active weight slabs.
* **FedEx Priority:** 212 zone mappings, 686 active weight slabs (ingested via PDF tariff parsing using `pdfplumber`).
* **UPS & Aramex:** Seeded in `DERIVED` mode off DHL baseline with partner-specific multiplier rules.

### 3. Rate Slab Formulas Supported
The backend rate calculator ([`backend/app/services/partner_rate_service.py`](file:///d:/dropwing/uniex/Uniex/backend/app/services/partner_rate_service.py)) supports three price calculation methods:
1. **FLAT Rate Basis:** Fixed price tiers covering up to ceiling weights with minimum charge floors.
2. **PER_KG Bracket Basis:** Per-kilogram pricing within defined bracket boundaries `[from_weight, upto_weight]`.
3. **INCREMENTAL_PER_KG Basis:** Base price for threshold weight plus step increments:
   $$\text{Cost} = \text{Base Rate} + \left\lceil \frac{\text{Chargeable} - \text{Base Weight}}{\text{Step}} \right\rceil \times \text{Step} \times \text{Rate}$$

### 4. Authoritative Billing Formula (5-Step Calculation)
Implemented in [`backend/app/services/pricing_service.py`](file:///d:/dropwing/uniex/Uniex/backend/app/services/pricing_service.py):
* **Step 1: Volumetric & Chargeable Weight:**
  $$\text{Volumetric Weight} = \frac{\text{Length} \times \text{Width} \times \text{Height} \text{ (cm)}}{5000}$$
  $$\text{Chargeable Weight} = \max(\text{Actual Weight}, \text{Volumetric Weight}, \text{Min Chargeable Weight})$$
* **Step 2: Base Cost & Fuel Surcharge:**
  $$\text{Effective Base} = \max(\text{Slab Cost}, \text{Min Cost Floor})$$
  $$\text{Fuel Surcharge} = \frac{\text{Effective Base} \times \text{Fuel } \%}{100}$$
* **Step 3: Add-on & Criteria Surcharges:**
  * Commercial sample fee: ₹25/kg (capped at ₹1,500)
  * Homemade food / herbal items: ₹450 flat fee
  * Prescription medicines: ₹450 flat fee
  * Electronics / batteries: ₹350 flat fee
  * Remote area surcharge: dynamic carrier fee (₹300+)
  * Insurance: 1.5% of declared parcel value
  $$\text{Taxable Subtotal (Subtotal 2)} = \text{Effective Base} + \text{Fuel} + \text{COVID} + \text{AWB} + \sum \text{Surcharges}$$
* **Step 4: GST & Protected Gross Price:**
  $$\text{GST Amount} = \text{Subtotal 2} \times 18\%$$
  $$\text{Subtotal 3} = \text{Subtotal 2} + \text{GST Amount}$$
  $$\text{Gross Protected Price} = \frac{\text{Subtotal 3}}{1 - (\text{Margin } \% / 100)}$$
* **Step 5: Customer Rate & 3% Floor Protection:**
  $$\text{Customer Final Rate} = \text{Gross Protected Price} \times (1 - \text{Discount } \% / 100)$$
  $$\text{Pre-GST Customer Price} = \frac{\text{Customer Final Rate}}{1 + 18\%}$$
  $$\text{Gross Margin } \% = \frac{\text{Pre-GST Price} - \text{Subtotal 2}}{\text{Pre-GST Price}} \times 100$$
  * *Safety Guard:* If $\text{Gross Margin } \% < 3.0\%$, the booking automatically flags `requires_ceo_approval = True` and tags `margin_health_badge = "RED_ALERT"`.

### 5. Multi-Currency FX Conversions
Prices are automatically calculated in INR and converted into real-time FX currency approximations for international exporters:
* **USD ($):** rate 0.012
* **EUR (€):** rate 0.011
* **GBP (£):** rate 0.0095
* **AED:** rate 0.044
* **SGD (S$):** rate 0.016
* **CAD (CA$):** rate 0.016
* **AUD (A$):** rate 0.018

### 6. Automated Testing Verification
* Ran `python -m pytest tests/test_pricing.py tests/test_vendor_slabs_and_formulas.py -v`.
* **Result:** **21 passed in 11.52s (100% pass rate)**.
* Coverage includes flat slabs, per-kg brackets, incremental steps, volumetric divisor, criteria surcharges, true margin floors, and 3-tier service routing (EXPRESS, STANDARD, ECONOMY).

---

## Part 2: Comprehensive Customer Booking Feature Report

### 1. Booking Architecture & Portals
UniEx provides two complementary booking portals built on the same core rate engine:
1. **Public Customer Portal ([`apps/unified-portal/src/app/book/page.tsx`](file:///d:/dropwing/uniex/Uniex/apps/unified-portal/src/app/book/page.tsx)):**
   * 3,697 lines of rich client-side workflow for direct shippers, students, and retail customers.
2. **Admin-Assisted Booking Section ([`apps/admin/src/app/(portal)/components/CreateBookingSection.tsx`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/components/CreateBookingSection.tsx)):**
   * 2,984 lines supporting staff counter booking, credit line accounts, B2B consignments, and walk-in shippers.

### 2. End-to-End Customer Booking Capabilities
* **Intelligent Address Validation:**
  * Auto-lookup for Indian PIN codes: resolves city and state automatically with input masking and anti-typo validation.
  * Global postal verification via Zippopotam API for 40+ international countries.
  * Modal for saved user pickup and delivery addresses.
* **Multi-Piece Box Itemization:**
  * Dynamic itemization of multiple packages per booking.
  * Real-time calculation of volumetric weight vs actual weight per box.
  * Aggregated chargeable weight computation.
* **Category Selection & Regulatory Surcharges:**
  * 8 distinct categories: Apparel, Commercial Samples, Documents, Dry Foodstuffs/Spices, Electronics (+₹350), Handicrafts, Pharmaceuticals/Medicines (+₹450), and Personal Effects.
* **Instant Multi-Carrier Comparison:**
  * Queries `POST /api/pricing/calculate` in real time as the customer types weight or box dimensions.
  * Renders comparative quote cards across carriers (DHL Express, FedEx Priority, Aramex, UPS) with estimated transit days.
* **Flexible Address Completion ("Address Pending" Workflow):**
  * Allows urgent consignments to be booked even if the sender or receiver hasn't finalized the exact street address.
  * Backend prevents rider assignment until the complete street address is recorded, safeguarding operations.
* **KYC Document Compliance:**
  * Mandatory KYC upload check for international customs (Aadhaar Card, Passport, PAN Card, Driving License, Voter ID, GST Certificate for corporate exporters).
* **Promotions & Student Discount Engine:**
  * Coupon validation engine with special student `.edu` verification and OTP flow.
* **Payment Gateways & Split Settlement:**
  * Razorpay payment gateway integration.
  * Internal wallet balance deduction (pay fully with wallet or split wallet + gateway).
  * Cash on Pickup with secure OTP verification.

---

## Part 3: Engineering Fixes & Bug Resolutions Completed Today

### 1. UI Contrast Fix: "Enter confirmation code" Visibility
* **Problem:** In the OTP verification dialog/modal, the title *"Enter confirmation code"* and description text had low contrast (`text-white/60` against bright background highlights), making it virtually invisible.
* **Resolution:** Updated typography in [`apps/unified-portal/src/app/register/page.tsx`](file:///d:/dropwing/uniex/Uniex/apps/unified-portal/src/app/register/page.tsx) and [`apps/unified-portal/src/app/login/page.tsx`](file:///d:/dropwing/uniex/Uniex/apps/unified-portal/src/app/login/page.tsx) with bold slate titles (`text-slate-900 dark:text-white font-extrabold`) and dark muted subtitles (`text-slate-600 dark:text-slate-300`).

### 2. Local Dev Authentication & Dev OTP Bypass
* **Problem:** Developers and testers were frequently blocked when testing signup/login flows locally because SMTP/email gateway credentials were not configured in development.
* **Resolution:**
  * **Backend:** Updated [`backend/app/services/auth_service.py`](file:///d:/dropwing/uniex/Uniex/backend/app/services/auth_service.py) and [`backend/app/api/auth.py`](file:///d:/dropwing/uniex/Uniex/backend/app/api/auth.py) so that development environments return `dev_otp` in the API response.
  * **Frontend:** Built a dedicated, interactive **Dev OTP Autofill Banner** in [`apps/unified-portal/src/app/register/page.tsx`](file:///d:/dropwing/uniex/Uniex/apps/unified-portal/src/app/register/page.tsx) and [`apps/unified-portal/src/app/login/page.tsx`](file:///d:/dropwing/uniex/Uniex/apps/unified-portal/src/app/login/page.tsx).

### 3. Turbopack Build Fix: Missing `qrcode` Dependency
* **Problem:** Next.js 16 (Turbopack) threw a fatal build error: `Module not found: Can't resolve 'qrcode'` on [`apps/unified-portal/src/app/receipt/page.tsx`](file:///d:/dropwing/uniex/Uniex/apps/unified-portal/src/app/receipt/page.tsx).
* **Resolution:** Installed `qrcode` and its TypeScript definitions `@types/qrcode` in `apps/unified-portal`.

### 4. Proforma Invoice Dimensions Discrepancy Fix
* **Problem:** The booking tax receipt correctly showed actual package dimensions of `20*20*20 CM` (Volume: 8,000 cm³), but the Proforma Invoice and Proforma Invoice HTML view displayed hardcoded placeholder values `10*10*10 CM`.
* **Resolution:** Updated [`backend/app/services/document_service.py`](file:///d:/dropwing/uniex/Uniex/backend/app/services/document_service.py), [`apps/unified-portal/src/components/ProformaInvoiceView.tsx`](file:///d:/dropwing/uniex/Uniex/apps/unified-portal/src/components/ProformaInvoiceView.tsx), and [`apps/unified-portal/src/app/shipments/[id]/proforma-invoice/page.tsx`](file:///d:/dropwing/uniex/Uniex/apps/unified-portal/src/app/shipments/[id]/proforma-invoice/page.tsx) to read dynamic package dimensions from shipment packages.

### 5. Tracking Checkpoint 400 Bad Request Fix
* **Problem:** When an admin added a tracking event checkpoint, the backend returned: `POST /api/shipments/73/tracking -> HTTP 400 Bad Request ("Invalid status transition: picked_up -> in_transit")`.
* **Resolution:** Decoupled tracking milestone logging from strict shipment state machine transitions in [`backend/app/api/shipments.py`](file:///d:/dropwing/uniex/Uniex/backend/app/api/shipments.py) and dynamically filtered dropdown options in [`ShipmentDetailModal.tsx`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx).

### 6. Delivery Partner PATCH 403 Forbidden Fix
* **Problem:** Admin users attempting to configure Aramex / DHL / FedEx / Delhivery partner integrations received: `PATCH /api/partners/ARAMEX -> HTTP 403 Forbidden`.
* **Resolution:** Expanded write permissions in [`backend/app/api/delivery_partners.py`](file:///d:/dropwing/uniex/Uniex/backend/app/api/delivery_partners.py#L34) to `_WRITE = ("super_admin", "admin")`.

### 7. Upstream Merge, Conflict Resolution & Branch Synchronization
* Pulled and merged 211 upstream commits from `origin/main` into `jaswant`.
* Resolved merge conflicts in `apps/admin/src/app/(portal)/page.tsx`, `apps/admin/src/app/(portal)/pickup-executives/page.tsx`, `apps/unified-portal/src/app/login/page.tsx`, and `apps/unified-portal/src/contexts/AuthContext.tsx`.
* Rebuilt `@uniex/api-client` (`tsc`).
* Synchronized and pushed both `origin/jaswant` and `origin/main`.

---

## Git Synchronization Summary

| Target | Local Status | Remote Status | Head Commit | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **`jaswant`** | Clean, Up-to-date | `origin/jaswant` (Synced) | `1b78bd4c` | Working feature branch |
| **`main`** | Clean, Up-to-date | `origin/main` (Synced) | `1b78bd4c` | Production / upstream branch |

---

## Verified File Matrix

* [`apps/admin/src/app/(portal)/components/VendorPricingMasterSection.tsx`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/components/VendorPricingMasterSection.tsx)
* [`apps/admin/src/app/(portal)/components/CreateBookingSection.tsx`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/components/CreateBookingSection.tsx)
* [`apps/admin/src/app/(portal)/pricing/page.tsx`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/(portal)/pricing/page.tsx)
* [`apps/unified-portal/src/app/book/page.tsx`](file:///d:/dropwing/uniex/Uniex/apps/unified-portal/src/app/book/page.tsx)
* [`backend/app/services/pricing_service.py`](file:///d:/dropwing/uniex/Uniex/backend/app/services/pricing_service.py)
* [`backend/app/services/partner_rate_service.py`](file:///d:/dropwing/uniex/Uniex/backend/app/services/partner_rate_service.py)
* [`backend/app/api/pricing.py`](file:///d:/dropwing/uniex/Uniex/backend/app/api/pricing.py)
* [`backend/tests/test_pricing.py`](file:///d:/dropwing/uniex/Uniex/backend/tests/test_pricing.py)
* [`backend/tests/test_vendor_slabs_and_formulas.py`](file:///d:/dropwing/uniex/Uniex/backend/tests/test_vendor_slabs_and_formulas.py)
* [`report.md`](file:///d:/dropwing/uniex/Uniex/report.md)
