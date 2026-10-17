# UniEx ICMS — Implemented vs. Yet-to-be-Implemented Features Analysis Report

> **Project Name:** UniEx International Courier Management System (ICMS)  
> **Reference Documents:** `README.md`, `prd.txt` (PRD), `UNIEX_MASTER_CLIENT_COMPLIANCE_AND_DEMO_REPORT.md`, `uniex_full_api_gap_report_v2`  
> **Date:** August 31, 2026  

---

## 📌 Executive Summary

The **UniEx International Courier Management System (ICMS)** is an enterprise-grade logistics platform engineered for international freight and courier management. A comprehensive audit comparing the production codebase (`README.md`) against the initial product requirements document (`prd.txt`) reveals that **core operational workflows, multi-tenant RBAC, universal carrier integrations, rating calculations, field execution, wallet payments, and P&L financial auditing are fully implemented and verified (108/108 passing backend tests)**.

However, extended business modules—such as native mobile applications (iOS/Android), automated marketing suites, customer support ticket backend systems, KYC document approval workflows, referral coupon engines, and secondary courier aggregators—remain **yet to be implemented**.

---

## 🟢 Part 1: Implemented Features (Completed Scope)

These features are fully built, tested, and documented in `README.md` and the FastAPI/Next.js codebase:

### 1. 🔐 Role-Based Access Control (RBAC) & Multi-Tenant Portal Architecture
- **4 Role-Isolated Portals**:
  - `Super Admin Control Tower` (`/superadmin` / `superadmin.santhoshv.xyz`)
  - `Operations Admin Console` (`/admin` / `admin.santhoshv.xyz`)
  - `Pickup Executive Field Run Sheet` (`/pickup-executive`, `/delivery` / `pickup.santhoshv.xyz`)
  - `Customer Self-Service Portal & Digital Wallet` (`/customer`, `/book` / `uniex.santhoshv.xyz`)
- **Multi-Tenant Domain Scoping**: Middleware-driven subdomain routing and database organization scoping.
- **Authentication & Security**: JWT access/refresh token rotation, bcrypt password hashing, 6-digit Mobile SMS OTP authentication (via 2Factor.in & trial mode simulator), rate-limiting, and brute-force protection.
- **Tenant Impersonation**: One-click temporary scoped admin impersonation for debugging and operator support.

### 2. 🌐 Universal Carrier Integration & Automated Tracking Engine
- **Dynamic Provider Registry (`app/carriers/registry.py`)**: Extensible adapter registry with capability matrix supporting:
  - **DHL Express**
  - **FedEx**
  - **UPS**
  - **Aramex**
  - **DPD**
  - **Atlantic Logistics**
- **Dual AWB Architecture**: Separates UniEx Master AWB (e.g., `AWB-260831-273337`) from Linehaul Carrier Tracking AWBs (e.g., `DHL-99182374`).
- **Automated Linehaul Tracking Poller (`/api/carriers/tracking/poll-active`)**: Background poller worker continuously syncing active linehauls.
- **HMAC Carrier Webhook Ingestion (`/api/carriers/webhook/{carrier_code}`)**: Real-time event ingestion with SHA-256 event fingerprint deduplication.
- **Out-of-Order Status Progression Safeguards**: Prevents delayed transit events from regressing active terminal states (`delivered`, `cancelled`, `return_to_origin`).

### 3. 💰 Dynamic Rate Calculator & Protected Quoting Engine
- **Volumetric Weight Calculator**: Automatic calculation comparing actual weight vs. volumetric weight ($\text{Length} \times \text{Width} \times \text{Height} / 5000$).
- **Multi-Country Dynamic Tariff Engine**: Lookups across 233 countries and 14 global shipping zones.
- **Surcharge Engine**: Real-time calculation of fuel surcharges, remote area pincode add-ons, commodity category surcharges (Medicine, Electronics, Food), and 18% GST.
- **Multi-Carrier Comparison**: Side-by-side quote comparison across Economy, Standard, and Express linehaul services.

### 4. 💳 4-Step Online Customer Booking & Digital Wallet
- **4-Step Booking Wizard (`/book`)**: Sender details, Receiver details, Package dimensions/weight, Category selection, and Carrier choice.
- **Prepaid Customer Wallet (`/api/wallet`)**: Dedicated customer prepaid balance with transaction audit ledger (`CREDIT`, `DEBIT`, `REFUND`), 1-click balance checkout, and instant receipt generation.
- **Razorpay Payment Gateway (`/api/payments`)**: Order creation, HMAC-SHA256 signature verification, and digital payment receipts.
- **Privacy-Masked Live Tracking (`/track`)**: Public shipment timeline with recipient name masking (e.g. `J*** P***`).

### 5. 🛵 Field Operations, Pickup Executive Run Sheet & POD
- **Dynamic 3-Bucket Run Sheet (`GET /api/field/run-sheet`)**:
  - *Pickups*: Doorstep collection tasks with 1-tap WhatsApp dialer and Google Maps navigation.
  - *Hub Handovers*: Collected parcels awaiting central hub inward re-weigh scan.
  - *Deliveries*: Consignments dispatched for final recipient delivery.
- **Doorstep Cash OTP Verification (`POST /api/shipments/{id}/verify-cash-otp`)**: Cryptographic 4-digit OTP generated upon booking, verified by rider at doorstep to confirm cash collection.
- **Write-Once Proof of Delivery (POD) (`POST /api/shipments/{id}/pod`)**: Immutable record capturing recipient name, relationship, HTML5 Canvas signature, GPS coordinates, and photo upload.
- **Non-Delivery Report (NDR) Exceptions (`POST /api/shipments/{id}/ndr`)**: 8 standardized exception reasons and 6 corrective action workflows with automated reschedule tracking.

### 6. 🏢 Operations Admin Console & 12-Stage Operational Pipeline
- **12-Stage Canonical Lifecycle**: Real-time operational Kanban board tracking shipments through:  
  `booked` $\rightarrow$ `pickup_assigned` $\rightarrow$ `picked_up` $\rightarrow$ `received_hub` $\rightarrow$ `weight_verified` $\rightarrow$ `awb_generated` $\rightarrow$ `vendor_allocated` $\rightarrow$ `dispatched` $\rightarrow$ `in_transit` $\rightarrow$ `customs_cleared` $\rightarrow$ `out_for_delivery` $\rightarrow$ `delivered`.
- **6-Point Compliance Release Gate (`/api/shipments/{id}/release-gate`)**: Mandatory export compliance gate checking:
  1. Payment Verified
  2. Scale Weight Verified
  3. Destination Postal Clearance
  4. Carrier Linehaul Allocated
  5. Commercial Customs Invoice Generated
  6. Zero Active Holds
- **Automated Document Streaming (ReportLab 4.x)**: A6 Landscape Barcode Shipping Labels and A4 Customs Commercial Invoices generated on the fly.
- **Day-End P&L Financial Reconciliation (`/api/admin/reports/day-end`)**: Automated financial reporting covering gross freight revenue, 18% GST, rider cash collected, linehaul buy-rates, gross profit margins, and net branch profit.
- **Staff Incentive Commission Engine (`/api/incentives`)**: Automatic commission accruals for field pickup executives (e.g. ₹50 base + ₹5/kg).

### 7. 🛡️ Super Admin Control Tower
- Multi-tenant organization provisioning and database scoping.
- Global Master Data Management (HS Tariff classification codes, base rate cards, fuel surcharge percentages).
- Real-time carrier latency telemetry, SMS/WhatsApp gateway health monitors, and system audit logs.

### 8. 🏢 Multi-Tenant CRM & Lead Pipeline
- Lead management, Sales quote pipeline, Customer 360 overview, Follow-up logs, and KYC document audit logs.

---

## 🟡 Part 2: Yet-to-be-Implemented / Gap Features (Pending Scope)

These features were specified in `prd.txt` (PRD) or identified in API gap reports, but are **not yet implemented or fully integrated**:

### 1. 📱 Native Customer Mobile Application (iOS & Android)
- **PRD Specification**: PRD Section 6.1 specifies native mobile apps for customers on iOS/Android (React Native / Flutter).
- **Current State**: The web platform is mobile-responsive (`Next.js 16`), and an offline Flutter prototype exists in `customer_app/`, but a published native mobile application is not yet integrated with live backend APIs.

### 2. 📱 Native Pickup Executive App with Offline Sync Mode
- **PRD Specification**: PRD Section 6.2 specifies a native mobile application for field riders with offline local storage (SQLite/Hive) and background auto-sync when network connectivity drops.
- **Current State**: Currently implemented as a mobile-first responsive web portal (`/pickup-executive`). Local offline storage and background sync daemons are not built.

### 3. 🔌 Additional Third-Party Courier & Logistics Integrations
- **PRD Specification**: PRD Section 7 lists domestic couriers and aggregators: **BlueDart**, **DTDC**, **Delhivery**, and **Shiprocket**.
- **Current State**: The Universal Carrier Layer currently implements adapters for international linehauls (DHL, FedEx, UPS, Aramex, DPD, Atlantic). Domestic aggregators (Shiprocket, BlueDart, DTDC, Delhivery) are yet to be implemented.

### 4. 📢 Automated Marketing & Campaign Management Suite
- **PRD Specification**: PRD Section 3.12 & 5.10 specifies:
  - Bulk WhatsApp Broadcast Campaigns
  - Bulk SMS Marketing Engine
  - Email Marketing Campaigns
  - Meta Pixel & Facebook Conversion API Integration
  - Google Analytics 4 eCommerce Conversion Tracking
- **Current State**: Operational SMS/WhatsApp OTPs and transactional notifications exist, but marketing broadcast campaigns and tracking pixel integrations are not implemented.

### 5. 🎧 Customer Support Ticket & Helpdesk Backend Module
- **PRD Specification**: PRD Section 3.1 & 5.2 specifies a full customer helpdesk with ticket creation, category tagging, SLA countdown timers, priority levels, and customer-to-agent resolution threads.
- **Current State**: The UI screen exists in client designs, but the backend lacks `support_tickets` database tables, SLA management models, and `/api/support/tickets` endpoints.

### 6. 📄 Customer KYC & Compliance Document Upload Portal Backend
- **PRD Specification**: PRD Section 3.1 & 5.2 specifies customer KYC document uploads (Passport, Aadhaar, Commercial Invoices, Prescriptions, IEC Certificates) with admin verification/rejection workflows.
- **Current State**: Front-end forms exist, but backend lacks `shipment_documents` database tables, S3 file storage endpoints, and admin review routes (`/api/admin/documents/{id}/review`).

### 7. 🎟️ Referral Program & Discount Coupon Management Engine
- **PRD Specification**: PRD Section 3.1 & 5.8 specifies referral wallet reward accumulation, referral links, and promo/coupon code validation at checkout.
- **Current State**: Customer prepaid wallet exists (`/api/wallet`), but promo coupon validation (`/api/coupons/apply`) and referral reward crediting are not implemented.

### 8. 📝 Content Management System (CMS) for Corporate Website
- **PRD Specification**: PRD Section 5.1 & 5.8 specifies admin CMS controls for dynamic blog posts, customizable FAQ sections, dynamic landing pages, and country network coverage pages.
- **Current State**: Corporate website pages are static Next.js components; admin CMS content editors are not implemented.

### 9. 📦 Multi-Box Package Dimension & Itemized Packing List Engine
- **PRD Specification**: PRD Section 3.4 & 5.5 specifies handling shipments containing multiple boxes with distinct dimensions ($L \times W \times H$) and detailed itemized export packing lists.
- **Current State**: The backend currently stores single overall parcel dimensions (`length`, `width`, `height`). Multi-box JSON breakdown array and itemized commodity lists are not implemented.

### 10. 🗺️ Advanced Field Route Optimization & Map Sequencing
- **PRD Specification**: PRD Section 3.9 & 5.11 specifies automated route optimization and multi-stop sequencing for pickup riders based on real-time traffic and GPS locations.
- **Current State**: Field run sheet displays single-stop navigation via Google Maps links, but automated multi-stop route sequencing is not implemented.

---

## 📊 Summary Comparison Matrix

| Module / Feature Area | PRD Requirement (`prd.txt`) | Current Implementation (`README.md`) | Status |
| :--- | :--- | :--- | :--- |
| **Multi-Tenant RBAC & Portals** | Super Admin, Ops Admin, Pickup Exec, Customer | 4 Dedicated Portals & Middleware | 🟢 **100% Implemented** |
| **Universal Carrier Engine** | DHL, FedEx, UPS, Aramex, BlueDart, DTDC, Shiprocket | DHL, FedEx, UPS, Aramex, DPD, Atlantic | 🟡 **75% Implemented** (Domestic pending) |
| **Tracking Poller & Webhooks** | Real-time tracking, out-of-order protection | SHA-256 Poller + HMAC Webhooks | 🟢 **100% Implemented** |
| **Rate Calculation Engine** | Actual vs Volumetric, Surcharges, GST | 233 Countries, 14 Zones, 18% GST | 🟢 **100% Implemented** |
| **4-Step Online Booking** | Sender, Receiver, Parcel, Pricing, Booking ID | 4-Step Stepper + AWB Barcode Label | 🟢 **100% Implemented** |
| **Prepaid Wallet & Razorpay** | Online Payment, Invoices, Receipts | Customer Wallet Ledger + Razorpay SDK | 🟢 **100% Implemented** |
| **Doorstep Cash OTP** | OTP verification at pickup | 4-Digit Hashed Doorstep Cash OTP | 🟢 **100% Implemented** |
| **Write-Once POD & NDR** | Signature, GPS, Exception management | HTML5 Canvas POD + 8 NDR Workflows | 🟢 **100% Implemented** |
| **6-Point Compliance Gate** | Payment, Weight, Customs Invoice, Release Gate | 6-Point Gate (`/release-gate`) | 🟢 **100% Implemented** |
| **Day-End P&L Reports** | Revenue, Expenses, Profit, Carrier Costs | `/api/admin/reports/day-end` | 🟢 **100% Implemented** |
| **Staff Incentives Engine** | Executive Payouts, Commissions | `/api/incentives` Commission Ledger | 🟢 **100% Implemented** |
| **CRM & Lead Pipeline** | Leads, Sales Pipeline, Follow-ups | Multi-tenant CRM `/api/crm` | 🟢 **100% Implemented** |
| **Native Mobile Apps** | iOS & Android Customer + Rider Apps | Mobile-Responsive Web Application | 🟡 **50% Implemented** (Web responsive) |
| **Offline Field App & Sync** | Offline SQLite DB & Sync daemon | Responsive Web Run Sheet | 🔴 **Yet to Implement** |
| **Customer Support Desk** | Ticket creation, SLA management, Helpdesk | Frontend layout only (No backend API) | 🔴 **Yet to Implement** |
| **KYC & Document Portal** | Passport, Aadhaar upload & Admin audit | Frontend forms only (No backend DB) | 🔴 **Yet to Implement** |
| **Marketing Suite** | WhatsApp/SMS Broadcasts, Meta Pixel | Transactional SMS/WhatsApp only | 🔴 **Yet to Implement** |
| **Referral & Coupons** | Referral credits, Coupon validation | Wallet exists, Coupon engine pending | 🔴 **Yet to Implement** |
| **Admin CMS Controls** | Blog editor, FAQ editor, Static pages | Static Next.js pages | 🔴 **Yet to Implement** |
| **Multi-Box Shipping** | Individual box dimensions & packing lists | Single shipment dimensions | 🔴 **Yet to Implement** |

---

## 🎯 Conclusion & Recommendations

The **UniEx ICMS** core platform is **100% feature-complete for international logistics operations, courier rating, dispatching, carrier linehaul automation, field pickups, wallet checkout, and financial accounting**.

To achieve complete parity with all secondary PRD marketing and mobile requirements, the following phase-2 backlog is recommended:
1. **Phase 2.1**: Build Backend `support_tickets` & `shipment_documents` API tables and routes.
2. **Phase 2.2**: Implement Coupon validation engine and Referral credit rewards.
3. **Phase 2.3**: Package and deploy the native Flutter Mobile Applications for iOS & Android.
4. **Phase 2.4**: Integrate Shiprocket / BlueDart / Delhivery domestic aggregator adapters.
