# UniEx ICMS — International Courier Management System

> **Enterprise-grade, Multi-Tenant White-Label Logistics Platform**  
> Built for **UniEx International Courier & Freight Services Pvt Ltd, Chennai**.  
> End-to-end international logistics automation covering dynamic protected rate calculation, multi-box booking, prepaid digital wallet ledger, SMS OTP & MFA security, Razorpay gateway integration, dynamic AWB label streaming, ReportLab customs commercial invoices, 12-stage carrier pipeline, 6-point compliance release gates, mobile-first field executive run sheets, Universal Carrier linehaul integration (DHL, FedEx, UPS, Aramex, DPD, Atlantic), automated background tracking poller, granular RBAC & staff incentive commissions, CMS & blog management, and Day-End P&L margin reconciliation.
>
> Full **white-label SaaS architecture**: resellers and franchise tenants can onboard independently, apply their own branding (custom logos, colors, portal name, favicon, custom domains with DNS verification), and receive signed lifecycle webhooks — all managed centrally from the Super Admin Control Tower.

---

## 📑 Table of Contents
1. [Architecture & Technology Stack](#️-architecture--technology-stack)
2. [Monorepo Structure](#-monorepo-structure)
3. [Role-Based Access Control (RBAC) & Portals](#-role-based-access-control-rbac--portals)
4. [Universal Carrier Integration & Tracking Engine](#-universal-carrier-integration--tracking-engine)
5. [🛡️ Super Admin Control Tower (Port 3002)](#️-super-admin-control-tower-deep-dive)
6. [🏢 Operations Admin Console (Port 3001)](#-operations-admin-console-deep-dive)
7. [📦 Customer Self-Service Portal & Digital Wallet (Port 3000)](#-customer-self-service-portal--digital-wallet)
8. [🛵 Delivery & Field Executive Run Sheet](#-delivery--field-executive-run-sheet-deep-dive)
9. [🔄 12-Stage Operational Lifecycle](#-the-12-stage-canonical-operational-lifecycle)
10. [🚀 Quick Start & Local Setup](#-quick-start--local-setup)
11. [🗄️ Database Synchronization & Seed Data](#️-database-synchronization--seed-data)
12. [📡 API Endpoint Reference](#-comprehensive-api-endpoint-reference)
13. [⚙️ Environment Configuration Reference](#️-environment-configuration-reference)
14. [🧪 Testing & Quality Assurance](#-testing-quality-assurance--verification)
15. [🐳 Production Deployment & Network Architecture](#-production-deployment--network-architecture)
16. [📞 Business Support & Contact](#-business-support--contact)

---

## 🏗️ Architecture & Technology Stack

| Layer | Technology | Default Port | Description |
|---|---|---|---|
| **Customer / Unified Portal** | Next.js 16.3 (App Router Turbopack) · React 19 · TypeScript · Tailwind CSS 4 · Framer Motion | `3000` | High-performance public & customer web app (`apps/unified-portal`) |
| **Operations Admin Portal** | Next.js 16.3 · React 19 · TypeScript · Tailwind CSS 4 · Lucide Icons | `3001` | Operational branch dispatch, manifest, KYC, CMS/Blog, CRM & Day-End P&L reconciliation (`apps/admin`) |
| **Super Admin Portal** | Next.js 16.3 · React 19 · TypeScript · Tailwind CSS 4 · Recharts | `3002` | Multi-tenant control tower, SaaS subscriptions & white-label management (`apps/super-admin`) |
| **Core Backend API** | FastAPI (Python 3.11+) · Pydantic v2 · SQLAlchemy ORM · Uvicorn | `8000` | High-throughput async RESTful API with automated OpenAPI Swagger docs (`/docs`) |
| **Superadmin Backend API** | FastAPI (Python 3.11+) · Pydantic v2 · SQLAlchemy ORM · Uvicorn | `8100` | Tenant isolation, SaaS subscription billing, metering & white-label engine (`/docs`) |
| **Database** | PostgreSQL 16 (Production `db.santhoshv.xyz`) / SQLite 3 (Dev Fallback) | `15432` / `5432` | Relational multi-tenant schema with Alembic migrations (`backend` & `superadmin-backend`) |
| **Universal Carrier Engine** | Dynamic Carrier Adapters (DHL, FedEx, UPS, Aramex, DPD, Atlantic) | Internal | Extensible provider registry with capability matrix, label streaming, and polling daemon |
| **Payments & Wallet** | Razorpay SDK (`rzp_test_...`) + Customer Prepaid Wallet | Cloud | Online payment gateway + internal double-entry ledger wallet with instant checkout |
| **PDF Engine** | ReportLab 4.x | Native | Dynamic streaming A6 landscape AWB barcode labels and A4 customs commercial invoices |
| **Notifications & OTP** | Twilio (WhatsApp) · 2Factor.in (Primary SMS) · MSG91 (Secondary SMS) · SMTP (Email) | Cloud | Multi-channel real-time OTP routing, trial mode simulator, and milestone status push |
| **Auth & Security** | JWT (`python-jose`) · Cryptographic HMAC-SHA256 · Passlib Bcrypt · TOTP MFA | — | Multi-tenant RBAC with token blacklisting, refresh rotation, rate limiting, and brute-force protection |

---

## 📁 Monorepo Structure

The project is structured as a **Turborepo monorepo** managed with `pnpm workspaces`:

```
Uniex/
├── apps/                         # Frontend Web Applications
│   ├── unified-portal/           # Customer & Unified portal (Port 3000)
│   ├── admin/                    # Branch Operations Admin Console (Port 3001)
│   ├── super-admin/              # Multi-Tenant SaaS Control Tower (Port 3002)
│   └── customer-portal/          # Standalone customer portal workspace
│
├── packages/                     # Shared TypeScript Packages
│   ├── auth/                     # JWT tokens, RBAC permissions, session storage
│   ├── tenant-config/            # Dynamic tenant resolution, white-label branding
│   ├── shared-ui/                # Reusable UI components & Tailwind tokens
│   ├── api-client/               # Shared HTTP client & API typings
│   └── tsconfig/                 # Shared TypeScript configurations
│
├── backend/                      # Core FastAPI Service (Port 8000)
│   ├── app/                      # API endpoints, models, services, carriers
│   │   ├── api/                  # Route handlers (admin, shipments, cms, blog, etc.)
│   │   ├── carriers/             # Linehaul carrier provider adapters
│   │   ├── core/                 # RBAC permissions, auth, security & config
│   │   ├── models/               # SQLAlchemy ORM models
│   │   ├── schemas/              # Pydantic validation schemas
│   │   └── services/             # Shipment, pricing, wallet, notifications logic
│   ├── alembic/                  # Database migration scripts
│   ├── tests/                    # Pytest test suites (unit & integration)
│   ├── seed_demo_data.py         # Seed demo shipments, customers & rates
│   ├── seed_delivery_partners.py # Seed carrier delivery partners
│   ├── seed_staff_roles.py       # Seed granular staff roles and credentials
│   └── requirements.txt
│
├── superadmin-backend/           # Super Admin & Multi-Tenant Backend (Port 8100)
│   ├── app/                      # Tenant management, billing, usage metering
│   ├── alembic/                  # Superadmin DB migrations
│   ├── seed_fresh.py             # Tenant and SaaS plan seeders
│   └── requirements.txt
│
├── start.py                      # 1-Click Master Launcher (All backends + frontends)
├── docker-compose.yml            # Full production Docker orchestration
├── turbo.json                    # Turborepo pipeline configuration
└── pnpm-workspace.yaml           # Workspace package links
```

---

## 👥 Role-Based Access Control (RBAC) & Portals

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
│    Port 3002     │      │    Port 3001     │              │    Port 3000     │      │    Port 3000     │
│ `http://...:3002`│      │ `http://...:3001`│              │`/pickup-executive`│     │ `http://...:3000`│
│ Backend API: 8100│      │ Backend API: 8000│              │  or `/delivery`  │      │ Backend API: 8000│
└──────────────────┘      └──────────────────┘              └──────────────────┘      └──────────────────┘
```

| Persona / Role | Portal Route / Port | Primary Responsibilities |
|---|---|---|
| **superadmin** | `http://localhost:3002` (`/super-admin`) | Tenant lifecycle, SaaS plan quotas, carrier registry, feature flags, global pricing surcharges, and tenant impersonation. |
| **admin** | `http://localhost:3001` (`/admin`) | 12-stage shipment pipeline, rider dispatch, scale re-weighing, 6-point release gate, customs commercial invoice generation, and Day-End P&L reports. |
| **operations** | `http://localhost:3001` (`/admin`) | Daily parcel operations, re-weighing, linehaul carrier allocation, label printing, and status transitions. |
| **finance** | `http://localhost:3001` (`/admin/billing`, `/admin/reports`) | Invoices, wallet ledger, payment reconciliation, GST reports, and Day-End gross margin analysis. |
| **crm** | `http://localhost:3001` (`/admin/crm`) | Lead follow-ups, quote inquiries, corporate customer onboarding, and customer KYC document reviews. |
| **support** | `http://localhost:3001` (`/admin/support`, `/admin/live-support`) | Customer live chat, ticket management, escalations, and issue resolution tracking. |
| **content_manager** | `http://localhost:3001` (`/admin/cms`, `/admin/blog`) | Public landing page banners, CMS copy, promotional popups, blog articles, SEO, and media library. |
| **pickup_executive** | `http://localhost:3000/pickup-executive` or `http://localhost:3001/admin-pickup-executive` | Mobile run sheet (Pickups, Hub Handovers), doorstep Cash OTP verification, and package scans. |
| **driver** | `http://localhost:3000/delivery` | Delivery run sheet, recipient verification, write-once Proof of Delivery (POD) signature & GPS capture, and NDR logs. |
| **customer** | `http://localhost:3000` (`/customer`, `/book`, `/pricing`, `/track`) | Instant SMS OTP login, dynamic international tariff lookup, multi-box rate quote, online Razorpay / wallet payment, and real-time tracking. |

---

## 🌐 Universal Carrier Integration & Automated Tracking Engine

The Universal Carrier Layer connects UniEx to international logistics linehauls via dynamic adapters:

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
1. **Dynamic Provider Registry (`backend/app/carriers/registry.py`)**:
   - Discovers adapters for **DHL Express**, **FedEx**, **UPS**, **Aramex**, **DPD**, **Atlantic**, and custom linehaul providers.
   - Action buttons render dynamically by capability (`quote`, `create_shipment`, `generate_label`, `tracking`, `webhook`).
2. **Master UniEx AWB vs Carrier Linehaul AWB**:
   - **UniEx Master AWB** (e.g. `AWB-260831-273337`): Primary internal & customer tracking identifier.
   - **Carrier Tracking AWB** (e.g. `DHL-99182374`): Linehaul provider consignment tracking code.
3. **Automated Tracking Pipeline & Out-of-Order Protection**:
   - Automated ingestion worker maps provider event codes (`PU`, `AF`, `TR`, `CC`, `OD`, `OK`) into canonical UniEx stages.
   - **Stage Hierarchy**: Prevents delayed out-of-order events from regressing active delivery status.
   - **Deduplication**: SHA-256 event fingerprinting drops duplicate webhook or poller notifications.
   - **Terminal State Management**: Once marked `delivered`, `cancelled`, or `return_to_origin`, polling automatically halts.

---

## 🛡️ Super Admin Control Tower Deep-Dive

**Primary Routes**: `http://localhost:3002` (`/super-admin`, `/super-admin/tenants`, `/super-admin/plans`, `/super-admin/features`, `/super-admin/integrations`, `/super-admin/master-data`, `/super-admin/audit-logs`, `/super-admin/system-health`)  
**Backend API**: `http://localhost:8100` (`superadmin-backend`)  
**Required Role**: `superadmin`

### Key Capabilities:
- **Multi-Tenant Lifecycle**: Provision, suspend, and configure organizations with dedicated database scoping.
- **Tenant Impersonation**: One-click temporary scoped authentication for debugging and operator support.
- **Carrier Health Telemetry**: Live ping and latency monitors for carrier endpoints and SMS/WhatsApp gateways.
- **Global Surcharge Matrix**: Configure base rate cards, fuel surcharges, remote area pincode rules, and medicine/electronics tariffs.
- **White-Label Branding**: Per-tenant logo, portal name, primary/secondary colors, and favicon. Public CSS-vars endpoint (`/api/public/branding/{slug}/css`) for link-based theme injection.
- **DNS Domain Verification**: HMAC-SHA256 TXT challenge issued, verified by live `dnspython` lookup, persisted on `TenantDomain.verified_at`.
- **Usage Metering & Quota Enforcement**: Monthly counters (shipments, customers, users) per tenant via `TenantUsage` model.
- **Credential Encryption at Rest**: All `credentials_json` columns are Fernet-encrypted (AES-128-CBC) via `ENCRYPTION_KEY`.
- **Outbound Lifecycle Webhooks**: HMAC-signed `POST` to `Tenant.webhook_url` on 11 event types with 3-retry delivery.

---

## 🏢 Operations Admin Console Deep-Dive

**Primary Routes**: `http://localhost:3001` (`/admin`, `/admin/login`, `/admin/shipments`, `/admin/billing`, `/admin/reports`, `/admin/cms`, `/admin/blog`, `/admin-pickup-executive`)  
**Backend API**: `http://localhost:8000` (`backend`)  
**Required Roles**: `superadmin`, `admin`, `operations`, `finance`, `crm`, `support`, `content_manager`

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
6. **CMS & Blog Engine (`/api/cms`, `/api/blog`)**: Complete publishing interface for website banners, promotions, articles, and media assets.

---

## 🛵 Delivery & Field Executive Run Sheet Deep-Dive

**Primary Routes**: `http://localhost:3000/pickup-executive`, `http://localhost:3000/delivery`, `http://localhost:3001/admin-pickup-executive`  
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
   - Standardized exception reasons and corrective actions with automatic reschedule tracking.

---

## 📦 Customer Self-Service Portal & Digital Wallet

**Primary Routes**: `http://localhost:3000` (`/customer`, `/book`, `/pricing`, `/pay/[shipmentId]`, `/track`, `/profile`)  
**Required Roles**: `customer` (or Public Guest)

### Key Capabilities:
- **Instant Mobile SMS OTP Login**: 6-digit phone number authentication with account auto-provisioning and trial mode simulator.
- **Multi-Box Booking Wizard**: Dynamic country tariff lookups (233 countries, 14 global zones), box dimension calculator, category selection, and clean form inputs.
- **Uncapped Order Processing**: Seamlessly handles standard and high-value cargo without artificial ceiling caps.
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
- **Node.js**: 18.x+ or 20.x+
- **pnpm**: 9.0+ (`npm install -g pnpm`)
- **PostgreSQL**: 16+ (or local SQLite fallback)

---

### 2. 🌟 1-Click Master Launch (Recommended)

Start the entire ecosystem (Core Backend, Superadmin Backend, and all 3 Next.js Frontends) with a single command:

```bash
# In the repository root (Uniex/):
python start.py
```

*Or on Windows / PowerShell:*
```powershell
.\start.ps1   # or start.bat
```

*Or with npm / pnpm:*
```bash
pnpm dev:all
```

The launcher will automatically:
1. Validate and execute Alembic migrations on the Core Database.
2. Validate and execute Alembic migrations on the Super Admin Database.
3. Seed default delivery partners.
4. Launch all 5 servers concurrently:
   - **Core Backend API**: `http://localhost:8000` (Swagger: `http://localhost:8000/docs`)
   - **Super Admin Backend API**: `http://localhost:8100` (Swagger: `http://localhost:8100/docs`)
   - **Customer Portal**: `http://localhost:3000`
   - **Operations Admin**: `http://localhost:3001`
   - **Super Admin Portal**: `http://localhost:3002`

---

### 3. Individual Service Setup (Manual)

#### A. Install Monorepo Dependencies
```bash
# In root directory:
pnpm install
```

#### B. Core Backend API
```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate | macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
python -m alembic upgrade head
python import_rate_cards.py
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### C. Superadmin Backend API
```bash
cd superadmin-backend
pip install -r requirements.txt
python -m alembic upgrade head
python -m uvicorn app.main:app --host 0.0.0.0 --port 8100 --reload
```

#### D. Frontend Applications (Turborepo)
```bash
# In root directory:
pnpm dev
# Or build production bundles:
pnpm build
```

---

## 🗄️ Database Synchronization & Seed Data

### Pre-Seeded Working Demo Accounts

| Persona / Role | Demo Email / Username | Password | Portal Port & URL |
|---|---|---|---|
| **Super Admin** | `superadmin@uniex.in` | `SuperAdmin@2026` | `http://localhost:3002` (`/super-admin`) |
| **Operations Admin** | `admin@uniex.in` | `Admin@1234` | `http://localhost:3001` (`/admin`) |
| **Operations Staff** | `ops@uniex.in` | `Ops@1234` | `http://localhost:3001` (`/admin`) |
| **Finance Manager** | `finance@uniex.in` | `Finance@1234` | `http://localhost:3001` (`/admin/billing`) |
| **CRM Executive** | `crm@uniex.in` | `Crm@1234` | `http://localhost:3001` (`/admin/crm`) |
| **Content Manager** | `content@uniex.in` | `Content@1234` | `http://localhost:3001` (`/admin/blog`) |
| **Pickup Executive** | `pickup1@uniex.in` | `admin123456` | `http://localhost:3000/pickup-executive` |
| **Customer (Email)** | `jebakumar45@gmail.com` | `admin123456` | `http://localhost:3000/customer` |
| **Customer (Mobile OTP)** | `+91 9944784251` | *SMS OTP Simulator (123456)* | `http://localhost:3000/login` $\to$ `/customer` |

### Seeding Scripts
```bash
# Core Demo Data & Roles (Shipments, Customers, Staff)
cd backend
python seed_demo_data.py
python seed_delivery_partners.py
python seed_staff_roles.py

# Superadmin SaaS Data (Tenants, Plans, Integrations)
cd ../superadmin-backend
python seed_fresh.py
```

---

## 📡 Comprehensive API Endpoint Reference

### 🔐 Authentication & Accounts (`/api/auth`, `/api/users`)
- `POST /api/auth/register` — Customer account registration.
- `POST /api/auth/login` — Password authentication returning JWT access + refresh tokens.
- `POST /api/auth/phone/otp/send` — Request 6-digit SMS OTP (with dev simulator code).
- `POST /api/auth/phone/otp/verify` — Verify SMS OTP and auto-provision customer session.
- `POST /api/auth/refresh` — Rotate refresh token family.
- `GET /api/users/me` — Current user profile and permissions.

### 💰 Pricing & Carrier Linehauls (`/api/pricing`, `/api/carriers`)
- `POST /api/pricing/calculate` — Live rate calculation with volumetric weight, remote area surcharges, and carrier options.
- `GET /api/carriers/registry` — Dynamic carrier registry with provider capabilities.
- `GET /api/carriers/shipments/{id}/eligible-options` — Filtered linehaul quote options.
- `POST /api/carriers/shipments/{id}/allocate` — Assign linehaul carrier to shipment.
- `POST /api/carriers/shipments/{id}/create-shipment` — Create provider consignment & generate carrier AWB.
- `GET /api/carriers/shipments/{id}/label` — Stream carrier shipping label (PDF/ZPL).

### 🔄 Automated Tracking & Telemetry (`/api/carriers`)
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

### 🏢 Operations, CMS, Staff Incentives & Reports (`/api/admin`, `/api/cms`, `/api/blog`, `/api/incentives`)
- `GET /api/admin/shipments` — Paginated shipment management table.
- `GET /api/admin/reports/day-end?date=YYYY-MM-DD` — Day-End P&L report with gross/net revenue, GST, carrier linehaul costs, and gross margins.
- `GET /api/cms/content` & `PUT /api/cms/content` — CMS page content management.
- `GET /api/blog/posts` & `POST /api/blog/posts` — Blog post management.
- `POST /api/media/upload` — Media asset upload and CDN storage.
- `GET /api/incentives/summary` — Staff incentive metrics and commission payouts.
- `GET /api/incentives/my` — Rider/executive personal commission ledger.

---

## ⚙️ Environment Configuration Reference

### Backend `.env` (`backend/.env`)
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

ALLOWED_ORIGINS=["http://localhost:3000","http://localhost:3001","http://localhost:3002","https://uniex.santhoshv.xyz","https://admin.santhoshv.xyz","https://superadmin.santhoshv.xyz","https://pickup.santhoshv.xyz"]
CORS_ORIGINS=http://localhost:3000,http://localhost:3001,http://localhost:3002

RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your_razorpay_secret_key

TWOFACTOR_API_KEY=your_2factor_api_key
TWILIO_ACCOUNT_SID=your_twilio_account_sid
TWILIO_AUTH_TOKEN=your_twilio_auth_token
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
OTP_DEBUG_LOG=True
```

### Superadmin Backend `.env` (`superadmin-backend/.env`)
```ini
ENVIRONMENT=development
DEBUG=True
PORT=8100
DATABASE_URL=sqlite:///./superadmin.db
ENCRYPTION_KEY=your_fernet_256bit_encryption_key_base64
SUPERADMIN_JWT_SECRET=your_superadmin_jwt_secret_min_32_chars
INTERNAL_SECRET=shared_monolith_communication_secret
```

---

## 🧪 Testing, Quality Assurance & Verification

### 1. Backend Automated Test Execution
```bash
cd backend
python -m pytest tests/ -v
```
- **Universal Carrier Acceptance Suite**: `test_universal_carrier_acceptance_suite.py`
- **Carrier Tracking & Polling Suite**: `test_carrier_automated_tracking.py`
- **Pricing & Rate Engine Suite**: `test_pricing.py`
- **Carrier Layer Suite**: `test_universal_carrier_layer.py`

### 2. Frontend Monorepo Build Verification
```bash
# In repository root:
pnpm build
```
- Builds all Next.js apps (`apps/unified-portal`, `apps/admin`, `apps/super-admin`) with zero TypeScript or build errors.

---

## 🐳 Production Deployment & Network Architecture

### 1. Docker Compose Deployment
```bash
docker compose up -d
./deploy.sh
```

### 2. Cloudflare Edge & Subdomain Ecosystem
- `uniex.santhoshv.xyz` $\rightarrow$ Customer Web & Booking Portal (`:3000`)
- `admin.santhoshv.xyz` $\rightarrow$ Branch Operations & Admin Console (`:3001`)
- `superadmin.santhoshv.xyz` $\rightarrow$ Multi-Tenant SaaS Control Tower (`:3002`)
- `pickup.santhoshv.xyz` $\rightarrow$ Mobile Field Executive Run Sheet
- `api.santhoshv.xyz` $\rightarrow$ FastAPI Backend API Gateway (`:8000`)
- `db.santhoshv.xyz:15432` $\rightarrow$ High-Availability PostgreSQL 16 Cluster

---

## 📞 Business Support & Contact

- **Company**: UniEx International Courier & Freight Services Pvt Ltd
- **Headquarters**: Chennai, Tamil Nadu, India
- **Customer Support WhatsApp**: **+91 96008 79666**
- **Support Email**: `support@uniex.in`
- **Operations Email**: `admin@uniex.in`
- **Technical & API Support**: `tech@uniex.in`
