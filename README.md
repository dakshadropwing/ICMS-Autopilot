# UniEx ICMS — International Courier Management System

> **Enterprise-grade, White-Label SaaS Logistics Platform**  
> Built for **UniEx International Courier & Freight Services Pvt Ltd, Chennai**.  
> End-to-end automation covering dynamic protected rate quoting, 4-step online booking, customer digital wallet checkout, mobile SMS OTP authentication, Razorpay gateway, automated AWB & customs commercial invoice generation, 12-stage carrier pipeline, 6-point compliance release gates, mobile-first field executive run sheets, Universal Carrier linehaul integration (DHL, FedEx, UPS, Aramex, DPD, Atlantic), automated background tracking poller, staff incentive commissions, customer KYC compliance, multi-tenant CRM, and automated Day-End P&L margin reconciliation.
>
> Now a **full white-label SaaS product**: resellers can onboard independently, apply their own branding (logo, colours, portal name, custom domain), and receive signed lifecycle webhooks — all managed from the Super Admin Control Tower.

---

## 📑 Table of Contents
1. [Architecture & Technology Stack](#️-architecture--technology-stack)
2. [Role-Based Access Control (RBAC) & Portal Architecture](#-role-based-access-control-rbac--portal-architecture)
3. [Universal Carrier Integration & Automated Tracking Engine](#-universal-carrier-integration--automated-tracking-engine)
4. [🛡️ Super Admin Control Tower Deep-Dive](#️-super-admin-control-tower-deep-dive)
5. [🏢 Operations Admin Console Deep-Dive](#-operations-admin-console-deep-dive)
6. [🛵 Delivery & Field Executive Run Sheet Deep-Dive](#-delivery--field-executive-run-sheet-deep-dive)
7. [📦 Customer Self-Service Portal & Digital Wallet](#-customer-self-service-portal--digital-wallet)
8. [The 12-Stage Canonical Operational Lifecycle](#-the-12-stage-canonical-operational-lifecycle)
9. [Quick Start & Local Setup](#-quick-start--local-setup)
10. [Database Synchronization & Seed Data](#-database-synchronization--seed-data)
11. [Comprehensive API Endpoint Reference](#-comprehensive-api-endpoint-reference)
12. [Environment Configuration Reference](#-environment-configuration-reference)
13. [Testing, Quality Assurance & Evidence Matrix](#-testing-quality-assurance--evidence-matrix)
14. [Production Deployment & Network Architecture](#-production-deployment--network-architecture)
15. [Business Support & Contact](#-business-support--contact)

---

## 🏗️ Architecture & Technology Stack

| Layer | Technology | Port | Description |
|---|---|---|---|
| **Frontend Web** | Next.js 16.3 (App Router Turbopack) · React 19 · TypeScript · Tailwind CSS 4 · Framer Motion · Lucide Icons | `3000` | High-performance responsive web application across all persona portals |
| **Backend API** | FastAPI (Python 3.11+) · Pydantic v2 · SQLAlchemy ORM · Uvicorn | `8000` | High-throughput async RESTful API with automated OpenAPI Swagger docs (`/docs`) |
| **Database** | PostgreSQL 16 (Production `db.santhoshv.xyz`) / SQLite 3 (Dev Fallback) | `15432` / `5432` | Relational multi-tenant schema with Alembic migrations (`j0020fba0f58`) |
| **Universal Carrier Engine** | Dynamic Carrier Adapters (DHL, FedEx, UPS, Aramex, DPD, Atlantic) | Internal | Extensible provider registry with capability matrix, label streaming, and polling daemon |
| **Payments & Wallet** | Razorpay SDK (`rzp_test_...`) + Customer Prepaid Wallet | Cloud | Online payment gateway + internal ledger wallet with instant balance deduction |
| **PDF Engine** | ReportLab 4.x | Native | Dynamic streaming A6 landscape AWB barcode labels and A4 customs commercial invoices |
| **Notifications & OTP** | Twilio (WhatsApp) · 2Factor.in (Primary SMS) · MSG91 (Secondary SMS) · SMTP (Email) | Cloud | Multi-channel real-time OTP routing, trial mode simulator, and milestone status push |
| **Auth & Security** | JWT (`python-jose`) · Cryptographic HMAC-SHA256 · Passlib Bcrypt | — | Multi-tenant RBAC with token blacklisting, refresh rotation, rate limiting, and brute-force protection |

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
│     Portal       │      │     Console      │              │  Field Run Sheet │      │  & Digital Wallet│
│  `/superadmin`   │      │     `/admin`     │              │`/pickup-executive`│     │   `/customer`    │
│ `super-admin/*`  │      │`/admin-pickup-`  │              │  or `/delivery`  │      │  `/book`, `/pay` │
│                  │      │   `executive`    │              │                  │      │ `/pricing`       │
└──────────────────┘      └──────────────────┘              └──────────────────┘      └──────────────────┘
```

---

## 🌐 Universal Carrier Integration & Automated Tracking Engine

The Universal Carrier Layer provides an extensible, capability-driven integration framework connecting UniEx to international logistics linehauls:

```mermaid
flowchart TD
    Hub["Chennai Central Hub (Inward Scan & Weight Verified)"] --> RG["Release Gate & Compliance Audit"]
    RG --> Reg["Dynamic Carrier Registry (/api/carriers/registry)"]
    Reg --> Alloc["Carrier Allocation (/api/carriers/shipments/{id}/allocate)"]
    Alloc --> CS["Carrier Consignment Creation & AWB Demarcation"]
    
    CS --> Linehaul["International Linehaul Transit"]
    Linehaul --> Poller["Background Tracking Poller (/api/carriers/tracking/poll-active)"]
    Linehaul --> Webhook["HMAC Carrier Webhook Ingestion (/api/carriers/webhook/{code})"]
    
    Poller --> Dedup["Deterministic Event Deduplication (SHA-256 Hash)"]
    Webhook --> Dedup
    Dedup --> Norm["Canonical Status Normalization & Stage Hierarchy"]
    Norm --> Hist["Timeline Audit & Customer Notification Push"]
```

### Key Carrier Features:
1. **Dynamic Provider Registry (`app/carriers/registry.py`)**:
   - Zero hardcoding — dynamically discovers adapters for **DHL Express**, **FedEx**, **UPS**, **Aramex**, **DPD**, **Atlantic**, and custom dynamic adapters.
   - Action buttons render strictly by capability (`quote`, `create_shipment`, `generate_label`, `tracking`, `webhook`).
2. **Master UniEx AWB vs Carrier Linehaul AWB**:
   - **UniEx Master AWB** (e.g. `AWB-260831-273337`): Primary customer-facing internal identifier.
   - **Carrier Tracking AWB** (e.g. `DHL-99182374`): Linehaul provider consignment tracking code.
3. **Automated Tracking Pipeline & Out-of-Order Protection**:
   - Automated ingestion worker maps provider event codes (`PU`, `AF`, `TR`, `CC`, `OD`, `OK`) into canonical UniEx stages.
   - **Stage Hierarchy**: Prevents delayed out-of-order events from regressing active delivery status (e.g., delivered shipments cannot be overwritten by delayed transit events).
   - **Deduplication**: SHA-256 event fingerprinting drops duplicate webhook or poller notifications.
   - **Terminal State Management**: Once marked `delivered`, `cancelled`, or `return_to_origin`, polling automatically halts.

---

## 🛡️ Super Admin Control Tower Deep-Dive

**Primary Routes**: `/superadmin`, `/super-admin`, `/super-admin/tenants`, `/super-admin/plans`, `/super-admin/features`, `/super-admin/integrations`, `/super-admin/master-data`, `/super-admin/audit-logs`, `/super-admin/system-health`  
**Production Domain**: `https://superadmin.santhoshv.xyz`  
**Required Role**: `superadmin`

```mermaid
flowchart TD
    SA["Super Admin Control Tower"] --> TM["1. Tenant Management & Scoping"]
    SA --> SP["2. SaaS Plans & Quotas"]
    SA --> FF["3. Feature Flags & Integrations Hub"]
    SA --> MD["4. Master Data & HS Tariff Classifications"]
    SA --> SH["5. Real-Time Telemetry & Carrier Health"]
    SA --> AL["6. Immutable Audit Trail & Impersonation"]
```

### Key Capabilities:
- **Multi-Tenant Lifecycle**: Provision, suspend, and configure organizations with dedicated database scoping.
- **Tenant Impersonation**: One-click temporary scoped authentication for debugging and operator support.
- **Carrier Health Telemetry**: Live ping and latency monitors for all carrier endpoints and SMS/WhatsApp gateways.
- **Global Surcharge Matrix**: Configure base rate cards, fuel surcharges, remote area pincode rules, and medicine/electronics tariffs.
- **White-Label Branding**: Per-tenant logo, portal name, primary/secondary colours, and favicon. Public CSS-vars endpoint (`/api/public/branding/{slug}/css`) for link-based theme injection. Verified custom domains served via `/api/public/tenant-by-domain`.
- **DNS Domain Verification**: HMAC-SHA256 TXT challenge issued, verified by live `dnspython` lookup, persisted on `TenantDomain.verified_at`.
- **Self-Service Trial Signup**: Public unauthenticated `POST /api/public/signup/trial` creates a tenant in `trial` status on the starter plan. Controlled via `PUBLIC_SIGNUP_ENABLED` env flag.
- **Razorpay Payment Webhooks**: HMAC-verified `POST /api/public/webhooks/razorpay`; extends subscription on `payment.captured`, suspends on `payment.failed`. Reads `notes.tenant_id`, `notes.plan_code`, `notes.duration_months`.
- **Usage Metering & Quota Enforcement**: Monthly counters (shipments, customers, users) per tenant via `TenantUsage` model. Monolith calls `POST /internal/usage/increment` / `GET /internal/usage/check` over shared secret. Superadmin Usage dashboard at `/usage`.
- **Credential Encryption at Rest**: All `credentials_json` columns (global integrations + tenant overrides) are Fernet-encrypted (AES-128-CBC) via `ENCRYPTION_KEY` env var. Secrets masked in all API responses.
- **RBAC Enforcement**: Every one of the 55 superadmin routes uses `require_permission("<code>")` — no route is accessible with just a valid JWT unless the operator's role carries the corresponding permission code.
- **Transactional Email**: MSG91 primary (welcome, renewal reminder, KYC status, suspension) with SMTP fallback.
- **Outbound Lifecycle Webhooks**: HMAC-signed `POST` to `Tenant.webhook_url` on 11 event types (`tenant.created`, `tenant.activated`, `subscription.extended`, `domain.verified`, etc.) with 3-retry delivery.

---

## 🏢 Operations Admin Console Deep-Dive

**Primary Routes**: `/admin`, `/admin/login`, `/admin-pickup-executive`  
**Production Domain**: `https://admin.santhoshv.xyz`  
**Required Roles**: `superadmin`, `admin`, `operations`, `finance`, `crm`

### Key Capabilities:
1. **12-Stage Lifecycle Pipeline**: Real-time operations board tracking shipments from `booked` $\to$ `delivered`.
2. **Dynamic Pickup Assignment**: Pending pickups queue with 1-click allocation to internal riders or 3PL partners.
3. **Six-Point Compliance Release Gate (`/api/shipments/{id}/release-gate`)**:
   - Mandatory check before international export: (1) Payment Verified, (2) Scale Weight Verified, (3) Destination Postal Clearance, (4) Carrier Linehaul Allocated, (5) KYC & Customs Commercial Invoice Generated, (6) Zero Active Holds.
4. **Day-End Financial Reconciliation & P&L Reports (`/api/admin/reports/day-end`)**:
   - Gross freight revenue vs net revenue after 18% GST.
   - Cash collected by riders vs digital payments.
   - Linehaul carrier buy-rate costs vs realized gross profit margins.
   - Staff incentive commission deductions and net branch profit.
5. **Multi-Tenant CRM & Lead Pipeline (`/api/crm`)**: Full 360-degree customer overview, quote pipeline, and KYC document audit.

---

## 🛵 Delivery & Field Executive Run Sheet Deep-Dive

**Primary Routes**: `/pickup-executive`, `/delivery`, `/admin-pickup-executive`  
**Production Domain**: `https://pickup.santhoshv.xyz`  
**Required Roles**: `superadmin`, `admin`, `operations`, `pickup_executive`, `driver`

### Key Capabilities:
1. **Dynamic 3-Bucket Run Sheet (`GET /api/field/run-sheet`)**:
   - **Pickups**: Assigned doorstep collections with 1-tap WhatsApp, phone dialer, and Google Maps navigation.
   - **Hub Handovers**: Collected parcels awaiting central hub inward re-weigh scan.
   - **Deliveries**: Consignments dispatched for final recipient handover.
2. **Doorstep Cash OTP Verification (`POST /api/shipments/{id}/verify-cash-otp`)**:
   - Customer receives a 4-digit cryptographically hashed OTP. Rider verifies OTP on physical handover to confirm cash collection without leakages.
3. **Write-Once Proof of Delivery (POD) (`POST /api/shipments/{id}/pod`)**:
   - Captures recipient name, relationship, HTML5 canvas signature, GPS coordinates, and package photos. Immutable (HTTP 409 on duplicate attempts).
4. **Non-Delivery Report (NDR) Handling (`POST /api/shipments/{id}/ndr`)**:
   - 8 standardized exception reasons and 6 corrective actions with automatic reschedule tracking.

---

## 📦 Customer Self-Service Portal & Digital Wallet

**Primary Routes**: `/customer`, `/book`, `/pricing`, `/pay/[shipmentId]`, `/track`, `/profile`  
**Production Domain**: `https://uniex.santhoshv.xyz`  
**Required Roles**: `customer` (or Public Guest)

### Key Capabilities:
- **Instant Mobile SMS OTP Login**: 6-digit phone number authentication with account auto-provisioning and trial mode simulator.
- **4-Step Booking Wizard**: Dynamic country tariff lookups (233 countries, 14 global zones), box dimension calculator, category selection, and clean form inputs.
- **Customer Prepaid Wallet (`/api/wallet`)**:
   - Dedicated customer prepaid balance with transaction ledger (`CREDIT`, `DEBIT`, `REFUND`).
   - 1-click balance checkout during booking with instant receipt generation.
- **Staff Incentive Tracking (`/api/incentives`)**:
   - Automatic commission accruals for field pickup executives (e.g. ₹50 base + ₹5/kg).
- **Privacy-Masked Tracking (`/track`)**: Chronological event milestones with recipient name privacy masking (`J*** P***`).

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
- **PostgreSQL**: 16+ (or local SQLite fallback)
- **Git**: Installed

### 2. Backend Setup
```bash
cd backend

# 1. Create and activate virtual environment
python -m venv venv
venv\Scripts\activate          # Windows
# source venv/bin/activate     # macOS / Linux

# 2. Install dependencies
pip install -r requirements.txt

# 3. Configure environment
copy .env.example .env

# 4. Run Alembic migrations and seed rate cards
python -m alembic upgrade head
python import_rate_cards.py

# 5. Start the FastAPI development server with hot-reload
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
- **Backend API**: `http://localhost:8000`
- **Swagger Documentation**: `http://localhost:8000/docs`

### 3. Frontend Setup
```bash
cd frontend

# 1. Install dependencies
npm install

# 2. Configure environment
copy .env.example .env.local   # Set NEXT_PUBLIC_API_URL=http://localhost:8000

# 3. Start Next.js development server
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

| Persona | Demo Email / Phone | Password | Primary Portal Route |
|---|---|---|---|
| **Super Admin** | `superadmin@uniex.in` | `admin123456` | `/superadmin` |
| **Operations Admin** | `admin@uniex.in` | `admin123456` | `/admin` |
| **Pickup Executive** | `pickup1@uniex.in` | `admin123456` | `/pickup-executive` or `/delivery` |
| **Customer (Email)** | `jebakumar45@gmail.com` | `admin123456` | `/customer` |
| **Customer (Mobile OTP)** | `+91 9944784251` | *SMS OTP Simulator* | `/login` $\to$ `/customer` |

---

## 📡 Comprehensive API Endpoint Reference

### 🔐 Authentication & Accounts (`/api/auth`, `/api/users`)
- `POST /api/auth/register` — Customer account registration.
- `POST /api/auth/login` — Password authentication returning JWT access + refresh tokens.
- `POST /api/auth/phone/otp/send` — Request 6-digit SMS OTP (with dev simulator code).
- `POST /api/auth/phone/otp/verify` — Verify SMS OTP and auto-provision customer session.
- `POST /api/auth/refresh` — Rotate refresh token family.
- `GET /api/users/me` — Current user profile and permissions.

### 💰 Pricing & Carrier Quote Comparison (`/api/pricing`, `/api/carriers`)
- `POST /api/pricing/calculate` — Live rate calculation with volumetric weight, remote area surcharges, and carrier options.
- `GET /api/carriers/registry` — Dynamic carrier registry with provider capabilities.
- `GET /api/carriers/shipments/{id}/eligible-options` — Filtered linehaul quote options.
- `POST /api/carriers/shipments/{id}/allocate` — Assign linehaul carrier to shipment.
- `POST /api/carriers/shipments/{id}/create-shipment` — Create provider consignment & generate carrier AWB.
- `GET /api/carriers/shipments/{id}/label` — Stream carrier shipping label (PDF/ZPL).

### 🔄 Automated Carrier Tracking & Polling (`/api/carriers`)
- `POST /api/carriers/shipments/{id}/sync-tracking` — Manual supervisor live tracking sync.
- `POST /api/carriers/tracking/poll-active` — Background poller worker for active linehauls.
- `POST /api/carriers/webhook/{carrier_code}` — Ingest HMAC-authenticated carrier webhooks.
- `GET /api/carriers/tracking/telemetry` — Telemetry on sync status, failures, and latency.

### 💳 Payments & Customer Wallet (`/api/payments`, `/api/wallet`)
- `POST /api/payments/create-order` — Create Razorpay order ID.
- `POST /api/payments/verify` — Verify Razorpay HMAC-SHA256 signature.
- `GET /api/wallet/balance` — Current customer wallet balance.
- `POST /api/wallet/topup` — Add prepaid credits to wallet account.
- `POST /api/wallet/pay` — Deduct freight booking amount from wallet.
- `GET /api/wallet/transactions` — Full prepaid credit/debit transaction ledger.

### 🛵 Field Operations, POD & Cash OTP (`/api/shipments`, `/api/field`)
- `POST /api/shipments/{id}/cash-otp` — Generate Cash-on-Pickup OTP.
- `POST /api/shipments/{id}/verify-cash-otp` — Rider validates OTP at doorstep.
- `POST /api/shipments/{id}/pod` — Record Proof of Delivery (Signature + GPS, Write-Once).
- `POST /api/shipments/{id}/ndr` — Log Non-Delivery Report exception.
- `GET /api/field/run-sheet` — Rider 3-bucket run sheet (Pickups, Hub Handovers, Deliveries).

### 🏢 Operations, Staff Incentives & Day-End P&L (`/api/admin`, `/api/incentives`)
- `GET /api/admin/shipments` — Paginated shipment management table.
- `GET /api/admin/reports/day-end?date=YYYY-MM-DD` — Day-End P&L report with gross/net revenue, GST, carrier linehaul costs, and gross margins.
- `GET /api/incentives/summary` — Staff incentive metrics and commission payouts.
- `GET /api/incentives/my` — Rider/executive personal commission ledger.

---

## ⚙️ Environment Configuration Reference

### Backend `.env`
```ini
ENVIRONMENT=development
DEBUG=True
JWT_SECRET=your_super_secret_jwt_hmac_key_min_32_chars
JWT_ALGORITHM=HS256
JWT_EXPIRE_MINUTES=480
REFRESH_TOKEN_DAYS=30

DATABASE_URL=postgresql://uniex:changeme@localhost:15432/uniex?sslmode=require
ALLOW_SQLITE_FALLBACK=True
SQLITE_FALLBACK_URL=sqlite:///./icms.db

ALLOWED_ORIGINS=["http://localhost:3000","https://uniex.santhoshv.xyz","https://admin.santhoshv.xyz","https://superadmin.santhoshv.xyz","https://pickup.santhoshv.xyz"]
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000

RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your_razorpay_secret_key

TWOFACTOR_API_KEY=your_2factor_api_key
TWILIO_ACCOUNT_SID=your_twilio_account_sid
TWILIO_AUTH_TOKEN=your_twilio_auth_token
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
OTP_DEBUG_LOG=True
```

### Frontend `.env.local`
```ini
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_your_key_id
```

---

## 🧪 Testing, Quality Assurance & Evidence Matrix

### 1. Automated Test Suites Execution
```bash
cd backend
python -m pytest tests/ -v
```
- **Universal Carrier Acceptance Suite**: `test_universal_carrier_acceptance_suite.py` (5/5 Passed)
- **Carrier Tracking & Polling Suite**: `test_carrier_automated_tracking.py` (8/8 Passed)
- **Carrier Layer Suite**: `test_universal_carrier_layer.py` (7/7 Passed)
- **Full Backend Suite**: **`108 Passed, 0 Failed`** across all core and regression suites.

### 2. Frontend Production Verification
```bash
cd frontend
npm run build
```
- Compiles all 39 static and dynamic Next.js routes with zero TypeScript or Turbopack errors.

### 3. Authoritative Client Evidence Matrix & Demo Playbooks
- [`UNIEX_FINAL_CLIENT_EVIDENCE_MATRIX.md`](./UNIEX_FINAL_CLIENT_EVIDENCE_MATRIX.md) — 10-column evidence matrix classifying all features across 5 verification tiers.
- [`UNIEX_CLIENT_DEMO_SCRIPT.md`](./UNIEX_CLIENT_DEMO_SCRIPT.md) — 9-step operator demonstration script covering all personas.
- [`UNIEX_CLIENT_REQUIREMENTS_COMPLIANCE_REPORT.md`](./UNIEX_CLIENT_REQUIREMENTS_COMPLIANCE_REPORT.md) — Detailed compliance audit against client acceptance checklists.

---

## 🐳 Production Deployment & Network Architecture

### 1. Docker Compose Deployment
```bash
docker compose up -d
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
