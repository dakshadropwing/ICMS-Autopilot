# UniEx ICMS — Comprehensive System Inventory & Architecture Map

## 1. Executive Summary & Inventory Scope

This document provides the canonical code-derived inventory for the **UniEx Multi-Tenant International Courier Management System (ICMS)** monorepo. It correlates every frontend route in the Customer Portal (`apps/unified-portal`) and Admin/Operations Portal (`apps/admin`) with its underlying React/Next.js components, FastAPI backend endpoints (`backend/app/api`), database models (`backend/app/models`), RBAC policies, and integrated third-party services.

---

## 2. Third-Party Services & External Integrations

| Integration / Service | Code Location | Environment Variables / Config | Operational Purpose | Fallback / Mock Behavior |
|---|---|---|---|---|
| **Geocoding & Address Validation** | `backend/app/services/address_validation_service.py`<br>`backend/app/services/postal_verification_service.py` | `MAPS_SERVICE_URL`<br>`GOOGLE_MAPS_API_KEY`<br>`NOMINATIM_URL` | Validates postal codes, sender & receiver coordinates, computes Haversine distance to origin hub. | Local regex + offline Postal code heuristics + docker geocoder (`http://maps:8080`). |
| **Payment Gateway (Razorpay)** | `backend/app/services/payment_service.py`<br>`backend/app/api/payments.py` | `RAZORPAY_KEY_ID`<br>`RAZORPAY_KEY_SECRET`<br>`RAZORPAY_WEBHOOK_SECRET` | Generates Razorpay Orders, verifies HMAC SHA256 signatures, processes online checkouts and wallet top-ups. | Test mode / Razorpay sandbox keys; direct cash / Pay on Pickup / internal wallet bypass. |
| **SMS / OTP Delivery** | `backend/app/services/otp_service.py`<br>`backend/app/services/pickup_otp_service.py` | `SMS_GATEWAY`<br>`TWOFACTOR_API_KEY`<br>`MSG91_AUTH_KEY`<br>`TWILIO_ACCOUNT_SID` | Sends authentication OTPs, driver cash collection OTPs, and pickup verification codes. | `OTP_DEBUG_LOG=True` simulator logs OTPs directly in server stdout and response payloads in development mode. |
| **Email Service (SMTP / SES / SendGrid)** | `backend/app/services/email_service.py` | `SMTP_HOST`<br>`SMTP_PORT`<br>`SMTP_USER`<br>`SMTP_PASSWORD`<br>`SENDGRID_API_KEY` | Sends booking confirmations, commercial invoices, shipping labels, password resets, and dispatch alerts. | Console logger when SMTP credentials are null or test flags are active. |
| **Carrier Handover Adapters** | `backend/app/services/carrier_sync_service.py`<br>`backend/app/services/carrier_tracking_worker.py`<br>`backend/app/core/carrier_data.py` | `CARRIER_API_KEYS`<br>`DHL_API_KEY`<br>`FEDEX_KEY`<br>`ARAMEX_KEY` | Allocates carrier manifests, fetches carrier tracking events, and pulls real-time milestone webhooks. | Mock polling engine simulating checkpoint progression (customs, transit, delivery). |
| **Document Generation (PDF & Thermal)** | `backend/app/services/document_service.py`<br>`backend/app/api/documents.py` | ReportLab / Chromium / Canvas API | Renders Master AWB (100x150mm barcode thermal label), Proforma Invoice, and Delivery Run Sheets. | Direct vector PDF streaming. |

---

## 3. Customer Portal Route & Component Map (`apps/unified-portal` — Port 3000)

| Route (URL) | Component File Path | Backend API Endpoint(s) Called | DB Tables Touched | Primary Purpose |
|---|---|---|---|---|
| `/` | `src/app/page.tsx`<br>`src/components/home/...` | `GET /api/tenant/info`<br>`GET /api/cms/banners` | `tenants`, `cms_contents` | Customer landing page, rate check widget, and promotional banners. |
| `/login` | `src/app/login/page.tsx` | `POST /api/auth/token`<br>`POST /api/auth/request-otp`<br>`POST /api/auth/verify-otp` | `users`, `email_otps`, `audit_logs` | Customer authentication via email/password or mobile OTP. |
| `/register` | `src/app/register/page.tsx` | `POST /api/auth/register`<br>`POST /api/auth/request-otp` | `users`, `tenants`, `wallets` | Customer account creation and automatic wallet initialization. |
| `/book` | `src/app/book/page.tsx` | `GET /api/pricing/calculate`<br>`POST /api/address-validation/validate`<br>`POST /api/coupons/validate`<br>`POST /api/shipments` | `shipments`, `boxes`, `addresses`, `coupons`, `hubs`, `users` | 5-step end-to-end booking wizard (Addresses, Boxes, Documents, Rates, Payment selection). |
| `/dashboard` | `src/app/dashboard/page.tsx` | `GET /api/shipments`<br>`GET /api/wallet/balance`<br>`GET /api/users/me/addresses`<br>`GET /api/kyc/status` | `shipments`, `wallets`, `wallet_transactions`, `addresses`, `kyc_records` | Unified customer hub: shipment history, address book, wallet, and KYC portal. |
| `/pay/[shipmentId]` | `src/app/pay/page.tsx` | `GET /api/shipments/{id}`<br>`POST /api/payments/create-order`<br>`POST /api/payments/verify`<br>`POST /api/wallet/pay` | `shipments`, `payments`, `wallets`, `wallet_transactions` | Dedicated payment portal for Pay on Pickup balance settlement or online Razorpay checkout. |
| `/track` | `src/app/track/page.tsx` | `GET /api/tracking/{awb_or_id}` | `shipments`, `tracking_events` | Public / customer tracking milestone feed with privacy masking. |
| `/proforma-invoice` | `src/app/proforma-invoice/page.tsx` | `GET /api/shipments/{id}`<br>`GET /api/documents/invoice/{id}` | `shipments`, `boxes` | Commercial export declaration viewer and PDF exporter. |
| `/pricing` | `src/app/pricing/page.tsx` | `POST /api/pricing/calculate`<br>`GET /api/pricing/public-lanes` | `lane_rates`, `pricing_rules` | Public international freight cost estimation calculator. |
| `/customer/profile` | `src/app/profile/page.tsx` | `GET /api/users/me`<br>`PATCH /api/users/me` | `users`, `kyc_records` | Profile details, phone number update, and KYC document uploads. |

---

## 4. Admin & Operations Portal Route Map (`apps/admin` — Port 3001)

| Route (URL) | Component File Path | Backend API Endpoint(s) Called | DB Tables Touched | Primary Purpose |
|---|---|---|---|---|
| `/` | `src/app/(portal)/page.tsx`<br>`src/components/DashboardSection.tsx` | `GET /api/admin/metrics`<br>`GET /api/admin/shipments`<br>`GET /api/admin/pipeline` | `shipments`, `users`, `payments`, `hubs` | Operations Command Dashboard, 12-stage visual pipeline board, and live metrics. |
| `/shipments` | `src/app/(portal)/shipments/page.tsx` | `GET /api/admin/shipments`<br>`PATCH /api/admin/shipments/{id}/status`<br>`POST /api/admin/shipments/{id}/assign-pickup` | `shipments`, `boxes`, `users`, `audit_logs` | Comprehensive shipment master table, filtering, status overrides, and document generation. |
| `/pickup-ops` | `src/app/(portal)/pickup-ops/page.tsx` | `GET /api/admin/pickups/pending`<br>`POST /api/admin/pickups/auto-assign`<br>`POST /api/admin/pickups/{id}/assign` | `shipments`, `users`, `hubs`, `audit_logs` | Pickup dispatch console, rider workload optimizer, and manual assignment override. |
| `/pickup-executives` | `src/app/(portal)/pickup-executives/page.tsx` | `GET /api/admin/pickup-partners`<br>`POST /api/admin/pickup-partners`<br>`PATCH /api/admin/pickup-partners/{id}` | `users`, `hubs`, `audit_logs` | Field rider roster management, hub affiliations, and duty status controls. |
| `/hubs` | `src/app/(portal)/hubs/page.tsx`<br>`src/components/hub/HubWorkspace.tsx` | `GET /api/hubs`<br>`POST /api/hubs`<br>`POST /api/admin/shipments/inward-scan` | `hubs`, `shipments`, `users`, `audit_logs` | Regional hub station workspace, inward package scanning, re-weighing, and staging. |
| `/manifest` | `src/app/(portal)/manifest/page.tsx` | `GET /api/admin/manifests`<br>`POST /api/admin/manifests/generate` | `shipments`, `boxes`, `carriers` | Export flight manifest builder, bag consolidation, and customs handover sheets. |
| `/delivery-partners` | `src/app/(portal)/delivery-partners/page.tsx` | `GET /api/delivery-partners`<br>`POST /api/delivery-partners`<br>`PATCH /api/delivery-partners/{id}` | `delivery_partners`, `carrier_credentials` | Carrier registry (DHL, FedEx, UPS, Aramex), API credentials, and active routes. |
| `/invoices` | `src/app/(portal)/invoices/page.tsx` | `GET /api/admin/invoices`<br>`POST /api/admin/invoices/generate`<br>`PATCH /api/admin/invoices/{id}/pay` | `invoices`, `shipments`, `payments` | Customer tax invoice generator (GST 18%), payment reconciliation, and ledger logging. |
| `/finance` | `src/app/(portal)/finance/page.tsx` | `GET /api/finance/overview`<br>`GET /api/finance/ledgers`<br>`GET /api/finance/aging` | `invoices`, `payments`, `wallets`, `vendor_bills` | Financial controller dashboard, receivables aging, and cash reconciliation. |
| `/reports/day-end` | `src/app/(portal)/reports/day-end/page.tsx` | `GET /api/admin/reports/day-end` | `shipments`, `invoices`, `payments`, `incentives` | Daily P&L report, revenue vs linehaul cost, GST breakdown, and rider incentive accruals. |
| `/staff` | `src/app/(portal)/staff/page.tsx` | `GET /api/admin/users`<br>`POST /api/admin/users`<br>`PATCH /api/admin/users/{id}` | `users`, `hubs`, `audit_logs` | Internal employee account provisioning, RBAC role assignment, and access control. |
| `/pricing` | `src/app/(portal)/pricing/page.tsx` | `GET /api/pricing/lanes`<br>`POST /api/pricing/lanes`<br>`GET /api/pricing/rules` | `lane_rates`, `pricing_rules` | Multi-tier rate card manager (Base rate, fuel surcharge, weight slab breaks, remote area fees). |
| `/crm` | `src/app/(portal)/crm/page.tsx` | `GET /api/crm/leads`<br>`POST /api/crm/leads`<br>`GET /api/crm/pipeline` | `crm_leads`, `crm_quotes`, `crm_tasks` | Sales lead pipeline, quotation generation, and follow-up task tracking. |
| `/kyc` | `src/app/(portal)/kyc/page.tsx` | `GET /api/kyc/pending`<br>`POST /api/kyc/{id}/approve`<br>`POST /api/kyc/{id}/reject` | `kyc_records`, `users`, `audit_logs` | Indian customs KYC compliance verification console (Passport, Aadhaar, GSTIN, IEC). |
| `/cash-handover` | `src/app/(portal)/cash-handover/page.tsx` | `GET /api/cash/handover/pending`<br>`POST /api/cash/handover/verify` | `cash_handovers`, `shipments`, `audit_logs` | Hub cashier desk cash collection reconciliation from field pickup riders. |

---

## 5. Backend FastAPI Router Map (`backend/app/api`)

| Router File | Prefix | Tags | Core Capabilities |
|---|---|---|---|
| `auth.py` | `/api/auth` | `Auth` | Password & OTP login, token refresh, MFA verification, customer registration. |
| `shipments.py` | `/api/shipments` | `Shipments` | Booking creation, rate estimation, customer tracking, proforma invoice retrieval. |
| `admin.py` | `/api/admin` | `Admin Operations` | Operations pipeline, status updates, partner assignment, user management, metrics. |
| `admin_invoices.py`| `/api/admin/invoices` | `Invoices` | Tax invoice generation, payment allocation, aging reports, PDF generation. |
| `fulfilment.py` | `/api/fulfilment` | `Fulfilment` | Six-point release gate check, carrier allocation, barcode generation. |
| `field.py` | `/api/field` | `Field Ops` | Pickup executive & driver run sheets, OTP verification, POD capture, NDR logging. |
| `hubs.py` | `/api/hubs` | `Hubs` | Hub station management, package inwarding, container bag sealing. |
| `pricing.py` | `/api/pricing` | `Pricing Engine`| Dynamic dimensional rate calculation, fuel surcharges, lane rules. |
| `payments.py` | `/api/payments` | `Payments` | Razorpay webhook handlers, order creation, signature verification. |
| `wallet.py` | `/api/wallet` | `Wallet` | Customer & staff wallet balance, top-up orders, transaction ledgers. |
| `kyc.py` | `/api/kyc` | `KYC` | Identity document upload, OCR data extraction, compliance approvals. |
| `crm.py` | `/api/crm` | `CRM` | Sales leads, corporate client quotes, pipeline stage tracking. |
| `support.py` | `/api/support` | `Support` | Customer issue ticket submission, status updates, comment threads. |
| `live_support.py` | `/api/live-support` | `Live Chat` | WebSocket and REST live chat sessions between customer and support agents. |
| `manifest.py` | `/api/manifest` | `Manifest` | Airline/customs manifest generation, baggage tag printing. |
| `coupons.py` | `/api/coupons` | `Coupons` | Promotional discount code validation, redemption tracking. |
| `rbac.py` | `/api/rbac` | `RBAC` | Organization permissions matrix, role capability audit. |
| `address_validation.py` | `/api/address-validation` | `Address` | Postal code lookup, city/state verification, distance calculation. |

---

## 6. Database Entity-Relationship Model Summary (`backend/app/models`)

```mermaid
erDiagram
    TENANTS ||--o{ USERS : "belongs to"
    TENANTS ||--o{ HUBS : "operates"
    TENANTS ||--o{ SHIPMENTS : "manages"
    TENANTS ||--o{ INVOICES : "issues"
    
    USERS ||--o{ SHIPMENTS : "books / handles"
    USERS ||--o{ WALLETS : "owns"
    USERS ||--o{ KYC_RECORDS : "submits"
    USERS ||--o{ AUDIT_LOGS : "triggers"
    
    HUBS ||--o{ USERS : "employs (hub staff/riders)"
    HUBS ||--o{ SHIPMENTS : "inwards / stages"
    
    SHIPMENTS ||--|{ BOXES : "contains"
    SHIPMENTS ||--o{ PAYMENTS : "billed under"
    SHIPMENTS ||--o{ TRACKING_EVENTS : "progresses through"
    SHIPMENTS ||--o{ SHIPMENT_DOCUMENTS : "requires"
    SHIPMENTS ||--o| RELEASE_GATES : "cleared by"
    
    WALLETS ||--o{ WALLET_TRANSACTIONS : "logs"
    INVOICES ||--o{ PAYMENTS : "reconciles"
```
