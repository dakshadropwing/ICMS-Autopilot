# UniEx ICMS — International Courier Management System

> **Enterprise-grade, Multi-Tenant Logistics & International Courier Management Platform**  
> Built for **UniEx International Courier & Freight Services Pvt Ltd, Chennai**.  
> End-to-end automation covering dynamic protected rate quoting, 4-step online booking, multi-channel OTP routing, Razorpay checkout, automated AWB & customs commercial invoice generation, 12-stage carrier pipeline, 6-point compliance release gates, mobile-first field executive run sheets, customer KYC compliance, multi-tenant CRM, and automated P&L margin reconciliation.

---

## 📑 Table of Contents
1. [Architecture & Technology Stack](#️-architecture--technology-stack)
2. [Role-Based Access Control (RBAC) & Portal Architecture](#-role-based-access-control-rbac--portal-architecture)
3. [🛡️ Super Admin Control Tower Deep-Dive](#️-super-admin-control-tower-deep-dive)
4. [🏢 Operations Admin Console Deep-Dive](#-operations-admin-console-deep-dive)
5. [🛵 Delivery & Field Executive Run Sheet Deep-Dive](#-delivery--field-executive-run-sheet-deep-dive)
6. [📦 Customer Self-Service Portal](#-customer-self-service-portal)
7. [The 12-Stage Canonical Operational Lifecycle](#-the-12-stage-canonical-operational-lifecycle)
8. [Quick Start & Local Setup](#-quick-start--local-setup)
9. [Database Synchronization & Seed Data](#-database-synchronization--seed-data)
10. [Comprehensive API Endpoint Reference](#-comprehensive-api-endpoint-reference)
11. [Environment Configuration Reference](#-environment-configuration-reference)
12. [Testing & Quality Assurance](#-testing--quality-assurance)
13. [Production Deployment & Network Architecture](#-production-deployment--network-architecture)
14. [Business Support & Contact](#-business-support--contact)

---

## 🏗️ Architecture & Technology Stack

| Layer | Technology | Port | Description |
|---|---|---|---|
| **Frontend Web** | Next.js 16.3 (App Router Turbopack) · React 19 · TypeScript · Tailwind CSS 4 · Framer Motion · Lucide Icons | `3000` | High-performance responsive web application across all persona portals |
| **Backend API** | FastAPI (Python 3.11+) · Pydantic v2 · SQLAlchemy ORM · Uvicorn | `8000` / `8081` | High-throughput async RESTful API with automated OpenAPI Swagger docs (`/docs`) |
| **Database** | PostgreSQL 16 (Production `db.santhoshv.xyz`) / SQLite 3 (Dev Fallback) | `15432` / `5432` | Relational multi-tenant schema with automatic column & table synchronization |
| **Payments** | Razorpay SDK (`rzp_test_...` / `rzp_live_...`) | Cloud | Online payment gateway supporting UPI, Cards, NetBanking with HMAC-SHA256 signature verification |
| **PDF Engine** | ReportLab 4.x | Native | Dynamic streaming A6 landscape AWB barcode labels and A4 customs commercial invoices |
| **Notifications & OTP** | Twilio (WhatsApp) · 2Factor.in (Primary SMS) · MSG91 (Secondary SMS) · SMTP (Email) | Cloud | Multi-channel real-time OTP routing and milestone status push notifications |
| **Auth & Security** | JWT (`python-jose`) · Cryptographic HMAC-SHA256 · Passlib Bcrypt | — | Multi-tenant RBAC with token blacklisting, idempotency replay caching, and brute-force protection |

---

## 👥 Role-Based Access Control (RBAC) & Portal Architecture

The platform provides dedicated, role-isolated interfaces backed by Next.js domain/subdomain middleware routing and backend RBAC dependencies:

```
                               ┌──────────────────────────────────────────────┐
                               │             UniEx Cloud Gateway              │
                               │        (Domain / Subdomain Middleware)       │
                               └──────────────────────┬───────────────────────┘
                                                      │
         ┌─────────────────────────┬──────────────────┴──────────────┬─────────────────────────┐
         │                         │                                 │                         │
         ▼                         ▼                                 ▼                         ▼
┌──────────────────┐      ┌──────────────────┐              ┌──────────────────┐      ┌──────────────────┐
│   Super Admin    │      │ Operations Admin │              │ Pickup Executive │      │ Customer Portal  │
│     Portal       │      │     Console      │              │  Field Run Sheet │      │     Console      │
│  `/superadmin`   │      │     `/admin`     │              │`/pickup-executive`│     │   `/customer`    │
│ `super-admin/*`  │      │`/admin-pickup-`  │              │  or `/delivery`  │      │      `/book`     │
│                  │      │   `executive`    │              │                  │      │                  │
└──────────────────┘      └──────────────────┘              └──────────────────┘      └──────────────────┘
```

---

## 🛡️ Super Admin Control Tower Deep-Dive

**Primary Routes**: `/superadmin`, `/super-admin`, `/super-admin/tenants`, `/super-admin/plans`, `/super-admin/features`, `/super-admin/integrations`, `/super-admin/master-data`, `/super-admin/audit-logs`, `/super-admin/system-health`  
**Production Domain**: `https://superadmin.santhoshv.xyz`  
**Required Role**: `superadmin`

The Super Admin Control Tower is the multi-tenant SaaS operational backbone of UniEx ICMS. It enables platform administrators to oversee multiple logistics tenants, configure global carrier integrations, manage SaaS subscription plans, inspect system health, and enforce governance.

```mermaid
flowchart TD
    SA["Super Admin Control Tower"] --> TM["1. Tenant Management & Onboarding"]
    SA --> SP["2. SaaS Plans & Subscriptions"]
    SA --> FF["3. Feature Flags & Integrations"]
    SA --> MD["4. Master Data & HS Classifications"]
    SA --> SH["5. Real-Time System Health & Telemetry"]
    SA --> AL["6. Immutable Audit Trail & Impersonation"]
```

### Key Capabilities:
1. **Multi-Tenant Lifecycle Management**:
   - Provision, activate, suspend, or archive logistics tenant organizations (`POST /api/superadmin/tenants`).
   - Enforce tenant database scoping and data isolation across senders, consignees, shipments, and financial ledgers.
   - Subscription lifecycle tracking: automated expiration scans (`POST /api/superadmin/maintenance/check-expirations`), remaining trial day countdowns, and automated AI renewal reminder dispatch via WhatsApp/SMS (`POST /api/superadmin/reminders/send`).
2. **Tenant Impersonation & Debugging**:
   - Secure one-click tenant impersonation (`POST /api/superadmin/impersonate/{tenantId}`) enabling support staff to inspect tenant operations directly with temporary scoped credentials.
3. **SaaS Plan & Tier Configurator**:
   - Create and modify subscription tiers (e.g. Starter, Growth, Enterprise) with granular quotas for monthly shipments, users, and customer accounts (`GET /api/superadmin/plans`, `POST /api/superadmin/plans`).
4. **Global Feature Flags & Integration Hub**:
   - Manage tenant-level feature flags (`batchUpdateFeatures`) for WhatsApp alerts, carrier webhooks, AI rate optimizers, and automated customs filing.
   - Test and configure third-party gateway credentials live (`/api/superadmin/integrations`): Twilio WhatsApp, 2Factor SMS, MSG91, Razorpay, DHL Express, FedEx, UPS, Aramex.
5. **Master Data & Customs Tariff Reference**:
   - Centralized repository of HS codes, restricted item lists, customs classifications, and global country-zone matrices (`/api/superadmin/master-data`).
6. **Platform Telemetry & Audit Logs**:
   - Real-time CPU, memory, database pool metrics, and API latency health checks (`GET /api/superadmin/system-health`).
   - Immutable audit log stream capturing all platform mutations, actor IDs, previous/new JSON diffs, and IP addresses (`GET /api/superadmin/audit-logs`).

---

## 🏢 Operations Admin Console Deep-Dive

**Primary Routes**: `/admin`, `/admin/login`, `/admin-pickup-executive`  
**Production Domain**: `https://admin.santhoshv.xyz`  
**Required Roles**: `superadmin`, `admin`, `operations`, `finance`, `crm`

The Operations Admin Console is the central command center for branch managers, dispatch supervisors, customs documentation specialists, and finance teams.

```mermaid
flowchart TD
    OP["Operations Admin Console"] --> PL["1. 12-Stage Shipment Pipeline"]
    OP --> PA["2. Pickup Partner & Rider Assignment"]
    OP --> RG["3. 6-Point Compliance Release Gate"]
    OP --> RE["4. Authoritative Rate Engine & Margins"]
    OP --> DE["5. Day-End Financial Reconciliation"]
    OP --> CRM["6. CRM 360 & Customer Management"]
```

### Key Capabilities:
1. **12-Stage Lifecycle Pipeline & Exception Management**:
   - Real-time operations board tracking shipments across all canonical states (`booked` $\to$ `delivered`).
   - Single-click status transitions with strict state machine validation and event logging (`PATCH /api/shipments/{id}/status`).
   - Filter by status tags, destination country, linehaul carrier, or date range.
2. **Dynamic Pickup Assignment & Pending Pickups Queue**:
   - Dedicated pending pickups queue (`GET /api/admin/shipments/pending-pickups`) highlighting unassigned bookings.
   - Instant assignment modal allocating internal riders or third-party logistics partners (`GET /api/admin/pickup-partners`, `PATCH /api/shipments/{id}/assign-pickup`).
3. **Six-Point Compliance Release Gate (`GET /api/shipments/{id}/release-gate`)**:
   - Automated gate audit enforcing six mandatory prerequisites before international air freight dispatch:
     1. **Payment Verified**: Online payment confirmed or cash-on-pickup collected.
     2. **Weight Verified**: Central hub re-weigh matches billed chargeable weight.
     3. **Destination Clearance**: Postal code validated against destination customs requirements.
     4. **Carrier Allocated**: AWB number generated and linehaul carrier assigned.
     5. **KYC & Customs**: Exporter KYC documents and ReportLab commercial customs invoice generated.
     6. **No Active Holds**: Zero security, contraband, or operational holds.
4. **Authoritative Rate Engine & Pricing Markup Controls**:
   - Database-backed pricing configuration (`GET /api/pricing/config`, `PATCH /api/pricing/config`):
     - Fuel surcharge percentage (0% for DHL all-in tariffs, dynamic for others).
     - GST mode (18% applied on Subtotal 2).
     - Protected Price margin rules (22% target margin, ₹150/kg floor, ₹1,200 absolute floor).
     - Specific country rate overrides for bespoke corporate contracts.
5. **Day-End Financial Settlement & P&L Reports**:
   - Automated IST calendar-day reconciliation (`GET /api/admin/reports/day-end?date=YYYY-MM-DD`):
     - Gross freight revenue vs net revenue after GST.
     - Cash collected by field executives vs bank reconciliations.
     - Linehaul carrier buy-rate costs vs realized gross profit margins.
     - NDR exception counts, delivery success rates, and active in-transit liability.
6. **CRM 360 & Shipper/Consignee Address Book**:
   - Multi-tenant CRM pipeline (`/api/crm/pipeline`, `/api/crm/leads`, `/api/crm/quotes`).
   - Shipper KYC compliance document review and identity verification (`/api/kyc`).

---

## 🛵 Delivery & Field Executive Run Sheet Deep-Dive

**Primary Routes**: `/pickup-executive`, `/delivery`, `/admin-pickup-executive`  
**Production Domain**: `https://pickup.santhoshv.xyz`  
**Required Roles**: `superadmin`, `admin`, `operations`, `pickup_executive`, `driver`

The Field Executive Portal is a high-performance, mobile-first progressive web interface designed for riders, van drivers, and field pickup agents operating on mobile devices under varying network conditions.

```mermaid
flowchart TD
    Rider["🛵 Mobile Field Executive Portal"] --> RunSheet["1. 3-Bucket Field Run Sheet"]
    Rider --> CashOTP["2. Cash-on-Pickup OTP Verification"]
    Rider --> POD["3. Proof of Delivery (POD) Engine"]
    Rider --> NDR["4. Non-Delivery Report (NDR) Handling"]
    Rider --> Offline["5. Idempotent Offline-Safe Retries"]

    RunSheet --> P1["📥 Pickups Bucket (Pending Doorstep Pickups)"]
    RunSheet --> P2["🔄 Hub Handovers (Transit to Central Hub)"]
    RunSheet --> P3["🚚 Deliveries (Out for Delivery Consignments)"]
```

### Key Capabilities:
1. **Dynamic 3-Bucket Run Sheet (`GET /api/field/run-sheet`)**:
   - **Pickups**: Shows all shipments assigned for doorstep collection (`booked`, `pickup_assigned`). Displays sender name, full address, parcel details, and 1-tap call/WhatsApp/Maps navigation buttons.
   - **Hub Handovers**: Holds parcels physically collected by the rider (`picked_up`) awaiting central hub inward scan (`received_hub`).
   - **Deliveries**: Shows parcels dispatched for last-mile destination delivery (`customs_cleared`, `out_for_delivery`). Displays recipient contact and required collection amount.
2. **Doorstep Cash-on-Pickup OTP Flow (`POST /api/shipments/{id}/verify-cash-otp`)**:
   - Prevents unaccounted cash leakages during physical collection:
     1. System/Admin issues a 4-digit cryptographically hashed OTP to customer's WhatsApp/SMS (`POST /api/shipments/{id}/cash-otp`).
     2. Customer discloses OTP to rider only upon handover.
     3. Rider submits OTP and collected cash amount via mobile app.
     4. Backend verifies hash, logs immutable `CashTransaction`, sets `payment_status = "cash_collected"`, and unblocks the Release Gate.
     5. Brute-force rate limiting locks attempts after 5 invalid tries.
3. **Proof of Delivery (POD) Engine (`POST /api/shipments/{id}/pod`)**:
   - Multi-factor delivery completion sheet capturing:
     - Recipient Full Name & Mobile Number.
     - Relationship to Consignee (Self, Family Member, Colleague, Security, Front Desk).
     - Digital Finger/Stylus Signature on HTML5 canvas.
     - High-precision GPS latitude & longitude coordinates.
     - Optional package photo upload.
   - **Write-Once Immutability**: Enforces strict tamper-proofing — once recorded, duplicate POD submissions are rejected with **HTTP 409 Conflict**.
4. **Non-Delivery Report (NDR) Exception Handling (`POST /api/shipments/{id}/ndr`)**:
   - Standardized exception logging for failed pickup or delivery attempts:
     - **8 Industry Reasons**: `customer_unavailable`, `wrong_address`, `phone_unreachable`, `customer_refused`, `payment_issue`, `customs_issue`, `restricted_item`, `other`.
     - **6 Corrective Actions**: `retry_delivery`, `contact_customer`, `reschedule`, `hold`, `return_to_origin`, `escalate`.
   - Automatically records attempt number, rider remarks, and scheduled reattempt date without advancing shipment into an illegal forward state.
5. **Network Resilience & Idempotency**:
   - Every mutation sends an `Idempotency-Key` header, allowing seamless automatic retries on spotty cellular connectivity without duplicate cash transactions or double status jumps.

---

## 📦 Customer Self-Service Portal

**Primary Routes**: `/customer`, `/book`, `/pricing`, `/pay/[shipmentId]`, `/track`, `/profile`  
**Production Domain**: `https://uniex.santhoshv.xyz`  
**Required Roles**: `customer` (or Public Guest)

### Key Capabilities:
- **4-Step Booking Wizard**: Interactive destination country search (233 countries, 14 global zones), box dimension calculator, item category selection, and saved address book quick-fill.
- **Authoritative Real-Time Quote Comparison**: Side-by-side comparison across DHL Express, FedEx, UPS, Aramex, DPD, and Atlantic.
- **Razorpay Online Checkout**: Instant payment via UPI, Credit/Debit Cards, NetBanking, and Wallets with automatic receipt generation.
- **Privacy-Masked Tracking (`/track`)**: Chronological event milestones with recipient name privacy masking (`J*** P***`).
- **KYC & Document Center**: Upload Aadhaar/Passport/GSTIN identity documents and download generated AWB barcodes and Customs commercial invoices.

---

## 🔄 The 12-Stage Canonical Operational Lifecycle

```mermaid
stateDiagram-v2
    [*] --> booked: Customer / Admin Booking
    booked --> pickup_assigned: Rider / Partner Assigned
    pickup_assigned --> picked_up: Doorstep Pickup (Cash OTP Verified)
    picked_up --> received_hub: Chennai Central Hub Inward Scan
    received_hub --> weight_verified: Scale Re-weigh & Dimension Check
    weight_verified --> awb_generated: Carrier Barcode Label Generated
    awb_generated --> vendor_allocated: Linehaul Vendor Allocated (DHL/FedEx/UPS)
    vendor_allocated --> dispatched: Transferred to Airport Cargo (MAA)
    dispatched --> in_transit: International Air Freight Transit
    in_transit --> customs_cleared: Destination Port Customs Cleared
    customs_cleared --> out_for_delivery: Final Last-Mile Dispatch
    out_for_delivery --> delivered: POD Recorded (Signature + GPS)
    out_for_delivery --> ndr: Delivery Exception Logged
    ndr --> out_for_delivery: Re-attempt Rescheduled
    ndr --> return_to_origin: RTO Initiated
    delivered --> [*]
```

---

## 🚀 Quick Start & Local Setup

### 1. Prerequisites
- **Python**: 3.11+
- **Node.js**: 18.x+ (npm 9+)
- **PostgreSQL**: 16+ (or local SQLite for dev)
- **Git**: Installed

### 2. Backend Setup
```bash
cd backend

# 1. Create and activate Python virtual environment
python -m venv venv
venv\Scripts\activate          # Windows PowerShell / CMD
# source venv/bin/activate     # macOS / Linux

# 2. Install dependencies
pip install -r requirements.txt

# 3. Configure environment file
copy .env.example .env

# 4. Synchronize database schema and seed rate cards
python sync_postgres.py
python import_rate_cards.py

# 5. Start the FastAPI development server
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
- **Backend API**: `http://localhost:8000`
- **Interactive Swagger Docs**: `http://localhost:8000/docs`
- **ReDoc Reference**: `http://localhost:8000/redoc`

### 3. Frontend Setup
```bash
cd frontend

# 1. Install Node.js dependencies
npm install

# 2. Configure environment file
copy .env.example .env.local   # Set NEXT_PUBLIC_API_URL=http://localhost:8000

# 3. Start Next.js Turbopack development server
npm run dev
```
- **Web Application**: `http://localhost:3000`

---

## 🗄️ Database Synchronization & Seed Data

### Pre-Seeded Demo Accounts
Seed all test users, demo shipments, CRM records, and pickup partners:
```bash
cd backend
python seed_demo_data.py
```

| Persona | Demo Email | Password | Primary Portal Route |
|---|---|---|---|
| **Super Admin** | `superadmin@uniex.in` | `admin123456` | `/superadmin` |
| **Operations Admin** | `admin@uniex.in` | `admin123456` | `/admin` or `/admin-pickup-executive` |
| **Pickup Executive** | `pickup1@uniex.in` | `admin123456` | `/pickup-executive` or `/delivery` |
| **Customer** | `jebakumar45@gmail.com` | `admin123456` | `/customer` |

*Unified Login*: Visit `http://localhost:3000/login` to automatically authenticate and route based on the user's role.

---

## 📡 Comprehensive API Endpoint Reference

### 🔐 Authentication & Accounts (`/api/auth`, `/api/users`)
- `POST /api/auth/register` — Register a new customer account.
- `POST /api/auth/login` — Authenticate user and receive JWT access token.
- `POST /api/auth/refresh` — Refresh expired JWT token.
- `GET /api/users/me` — Retrieve current authenticated profile and assigned permissions.

### 💰 Pricing Engine (`/api/pricing`)
- `POST /api/pricing/calculate` — Calculate volumetric weight, chargeable weight, and compare quotes across available carrier linehauls (DHL, FedEx, UPS, Aramex, DPD, Atlantic).
- `GET /api/pricing/config` — Get active pricing configuration (GST %, fuel %, margins).
- `PATCH /api/pricing/config` — Superadmin/Finance update global pricing rules.

### 📦 Shipments & Public Tracking (`/api/shipments`, `/api/tracking`)
- `POST /api/shipments` — Create a new courier booking (authoritative price calculated on server).
- `GET /api/shipments` — List user's shipments (with filtering & pagination).
- `GET /api/shipments/{id}` — Get detailed shipment object with audit timeline.
- `PATCH /api/shipments/{id}/status` — Transition shipment status through the 12-stage pipeline.
- `PATCH /api/shipments/{id}/assign-pickup` — Assign rider or pickup partner.
- `GET /api/tracking/{bookingNumber}` — Public privacy-masked tracking timeline.

### 💳 Payments (`/api/payments`, `/api/cash`)
- `POST /api/payments/create-order` — Create Razorpay order ID for online checkout.
- `POST /api/payments/verify` — Cryptographically verify Razorpay HMAC-SHA256 signature and update payment status.
- `GET /api/cash/my-transactions` — List rider's collected cash transactions.

### 📄 Documents & Customs Compliance (`/api/documents`, `/api/kyc`)
- `GET /api/documents/shipments/{id}/awb` — Stream ReportLab A6 landscape AWB barcode label PDF.
- `GET /api/documents/shipments/{id}/invoice` — Stream ReportLab A4 portrait Commercial Customs Invoice PDF.
- `POST /api/kyc/upload` — Upload customer identity/business KYC documents.
- `GET /api/kyc/documents` — List user's uploaded KYC compliance documents.

### 🚚 Fulfillment, POD & Field Operations (`/api/shipments`, `/api/field`)
- `POST /api/shipments/{id}/cash-otp` — Generate Cash-on-Pickup OTP sent to customer.
- `POST /api/shipments/{id}/verify-cash-otp` — Field rider validates OTP at doorstep to confirm cash collection.
- `POST /api/shipments/{id}/pod` — Record Proof of Delivery with receiver details, digital signature, and GPS coordinates (Write-Once).
- `POST /api/shipments/{id}/ndr` — Log Non-Delivery Report exception (8 standard reasons, 6 actions).
- `GET /api/shipments/{id}/release-gate` — Audit 6-condition release gate status before export dispatch.
- `GET /api/field/run-sheet` — Retrieve branch-wide delivery executive run sheet (Pickups, Hub Handovers, Deliveries).
- `GET /api/field/summary` — Daily field metrics (pending jobs, cash collected, delivered count).

### 🏢 Operations & Admin Management (`/api/admin`)
- `GET /api/admin/shipments` — Paginated list of all tenant shipments with customer email.
- `GET /api/admin/shipments/pending-pickups` — Shipments needing pickup assignment.
- `GET /api/admin/pickup-partners` — List active pickup partners for dynamic assignment dropdown.
- `GET /api/admin/reports/day-end?date=YYYY-MM-DD` — IST calendar-day reconciliation report (revenue, collected cash, NDRs, status transitions).

### 👥 Multi-Tenant CRM (`/api/crm`)
- `GET /api/crm/leads` — List CRM leads.
- `POST /api/crm/leads` — Create a new CRM lead.
- `GET /api/crm/pipeline` — Lead pipeline stage distribution and total values.
- `GET /api/crm/customers/{id}/360` — Comprehensive 360-degree customer overview.

### 🛡️ Super Admin Control Tower (`/api/superadmin`)
- `GET /api/superadmin/dashboard` — Platform-wide metrics, tenant growth, and platform revenue.
- `GET /api/superadmin/tenants` — List all registered platform tenants.
- `POST /api/superadmin/tenants` — Provision new tenant organization.
- `POST /api/superadmin/impersonate/{tenantId}` — Generate impersonation access token for tenant.
- `GET /api/superadmin/tenants/{id}/features` — Fetch tenant integration & feature flags.
- `POST /api/superadmin/tenants/{id}/features/batch` — Batch update tenant feature flags.
- `GET /api/superadmin/plans` — List SaaS subscription plans.
- `GET /api/superadmin/integrations` — Global carrier and gateway integration configurations.
- `POST /api/superadmin/integrations/{providerCode}/test` — Live connectivity and latency test for integration.
- `GET /api/superadmin/system-health` — Real-time database, memory, and API health telemetry.
- `GET /api/superadmin/audit-logs` — Immutable cross-tenant audit log stream.

---

## ⚙️ Environment Configuration Reference

### Backend `.env`
```ini
# Core Application
ENVIRONMENT=production
DEBUG=False
SECRET_KEY=your_super_secret_jwt_hmac_key_min_32_chars
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=1440

# Database Connection (PostgreSQL Production)
DATABASE_URL=postgresql://uniex_user:your_password@db.santhoshv.xyz:15432/uniex_db

# CORS Allowed Origins
CORS_ORIGINS=["http://localhost:3000","https://uniex.santhoshv.xyz","https://admin.santhoshv.xyz","https://superadmin.santhoshv.xyz","https://pickup.santhoshv.xyz"]

# Razorpay Gateway
RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your_razorpay_secret_key

# SMS & WhatsApp Notification Gateways
TWOFACTOR_API_KEY=your_2factor_api_key
TWILIO_ACCOUNT_SID=your_twilio_account_sid
TWILIO_AUTH_TOKEN=your_twilio_auth_token
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886

# Email / SMTP Configuration
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=support@uniex.in
SMTP_PASSWORD=your_app_password
SMTP_FROM_EMAIL=support@uniex.in
```

### Frontend `.env.local`
```ini
# Backend API Base URL
NEXT_PUBLIC_API_URL=http://localhost:8000

# Public Keys
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_your_key_id
```

---

## 🧪 Testing & Quality Assurance

### 1. Automated Test Suite Execution
```bash
cd backend
python -m pytest tests/ -v
```
- **Rate Engine Master Suite**: `test_rate_engine_master.py` (10/10 Passed)
- **Cross-Team Integration Suite**: `test_cross_team_integration.py` (15/15 Passed)
- **End-to-End Workflow Suite**: `test_e2e_workflow.py` (19/19 Passed)
- **Security & Multi-Tenant Suites**: `test_security.py`, `test_superadmin.py`, `test_tenant_isolation.py`, `test_crm.py` (25 Passed)

### 2. Frontend Production Build
```bash
cd frontend
npm run build
```
- Compiles all 39 static and dynamic Next.js routes with zero TypeScript or styling errors.

---

## 🐳 Production Deployment & Network Architecture

### 1. Docker Compose Deployment
```bash
# Start backend and database services
docker compose up -d

# Deploy frontend container
./deploy.sh
```

### 2. Cloudflare Edge & Subdomain Ecosystem
- `uniex.santhoshv.xyz` $\rightarrow$ Customer Web & Booking Portal
- `admin.santhoshv.xyz` $\rightarrow$ Branch Operations & Admin Console
- `superadmin.santhoshv.xyz` $\rightarrow$ Multi-Tenant Control Tower
- `pickup.santhoshv.xyz` $\rightarrow$ Mobile Field Executive Run Sheet
- `api.santhoshv.xyz` $\rightarrow$ FastAPI Backend API Gateway
- `db.santhoshv.xyz:15432` $\rightarrow$ High-Availability PostgreSQL 16 Cluster

---

## 📞 Business Support & Contact

- **Company**: UniEx International Courier & Freight Services Pvt Ltd
- **Headquarters**: Chennai, Tamil Nadu, India
- **Customer Support WhatsApp**: **+91 96008 79666**
- **Support Email**: `support@uniex.in`
- **Operations Email**: `admin@uniex.in`
- **Technical & API Support**: `tech@uniex.in`
