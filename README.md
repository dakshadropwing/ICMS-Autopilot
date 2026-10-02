# UniEx ICMS — International Courier Management System

> **Enterprise-grade, Multi-Tenant Logistics SaaS Platform**  
> Built for **UniEx International Courier & Freight Services Pvt Ltd, Chennai**.  
> End-to-end international logistics automation covering dynamic protected rate calculations, multi-box booking, prepaid digital wallet ledgers, SMS OTP authentication, Razorpay gateway integration, dynamic AWB label streaming, customs commercial invoices, 12-stage carrier pipeline, 6-point compliance release gates, mobile-first field executive run sheets, Universal Carrier linehaul integration (DHL, FedEx, UPS, Aramex, DPD, Atlantic), automated background tracking poller, granular multi-tenant RBAC, station hub assignments, CMS & blog management, and Day-End P&L margin reconciliation.
>
> Full **white-label SaaS architecture**: resellers and franchise tenants onboard independently, apply their own branding (custom logos, colors, portal name, favicon, custom domains with DNS verification), and receive signed lifecycle webhooks — all managed centrally from the Super Admin Control Tower.

---

## 📑 Table of Contents
1. [Architecture & Technology Stack](#️-architecture--technology-stack)
2. [Monorepo Structure](#-monorepo-structure)
3. [Documentation Suite & Audit Reports](#-documentation-suite--audit-reports)
4. [Role-Based Access Control (RBAC) & Portals](#-role-based-access-control-rbac--portals)
5. [Universal Carrier Integration & Tracking Engine](#-universal-carrier-integration--automated-tracking-engine)
6. [🛡️ Super Admin Control Tower (Port 3002)](#️-super-admin-control-tower-deep-dive)
7. [🏢 Operations Admin Console (Port 3001)](#-operations-admin-console-deep-dive)
8. [📦 Customer Self-Service Portal & Digital Wallet (Port 3000)](#-customer-self-service-portal--digital-wallet)
9. [🛵 Delivery & Field Executive Run Sheet](#-delivery--field-executive-run-sheet-deep-dive)
10. [🔄 The 12-Stage Canonical Operational Lifecycle](#-the-12-stage-canonical-operational-lifecycle)
11. [🚀 Quick Start & Local Setup](#-quick-start--local-setup)
12. [🗄️ Database Synchronization & Seed Data](#️-database-synchronization--seed-data)
13. [📡 Comprehensive API Endpoint Reference](#-comprehensive-api-endpoint-reference)
14. [⚙️ Environment Configuration Reference](#️-environment-configuration-reference)
15. [🧪 Testing & Quality Assurance](#-testing-quality-assurance--verification)
16. [🐳 Production Deployment & Network Architecture](#-production-deployment--network-architecture)
17. [📞 Business Support & Contact](#-business-support--contact)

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
| **PDF Engine** | ReportLab 4.x / Chromium Canvas | Native | Dynamic streaming 100x150mm Master AWB barcode labels and A4 customs commercial invoices |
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
├── docs/                         # Architecture, Workflow & Audit Documentation
│   ├── _inventory.md             # Route-to-Component-to-API-to-DB system inventory
│   └── workflows/                # 3 Canonical Workflow & Audit Specifications
│       ├── 01-customer-workflows.md     # Customer role flows & lifecycle (Port 3000)
│       ├── 02-admin-workflows.md        # Operations Admin flows & engine (Port 3001)
│       └── 03-other-roles-workflows.md  # Superadmin, ops, finance, CRM, riders & RBAC matrix
│
├── start.py                      # 1-Click Master Launcher (All backends + frontends)
├── docker-compose.yml            # Full production Docker orchestration
├── turbo.json                    # Turborepo pipeline configuration
└── pnpm-workspace.yaml           # Workspace package links
```

---

## 📚 Documentation Suite & Audit Reports

The system implementation has been audited and documented under [`docs/workflows/`](docs/workflows/):

| Document | Link | Core Focus |
|---|---|---|
| **System Inventory** | [`docs/_inventory.md`](docs/_inventory.md) | Full route-to-component-to-API-to-DB mapping and 3rd-party integrations inventory. |
| **01. Customer Workflows** | [`docs/workflows/01-customer-workflows.md`](docs/workflows/01-customer-workflows.md) | Auth, Address Book, Rate Calculator, 5-Step Booking Wizard, Pay on Pickup, Wallet, Live Tracking, and Doorstep Cash OTP Handshake. |
| **02. Admin Workflows** | [`docs/workflows/02-admin-workflows.md`](docs/workflows/02-admin-workflows.md) | Command Dashboard, Multi-Factor Auto-Assign Algorithm, Hub Inward Scale Re-Weighing, Six-Point Release Gate, Airline Manifests, and Day-End P&L Engine. |
| **03. Other Roles & RBAC Matrix** | [`docs/workflows/03-other-roles-workflows.md`](docs/workflows/03-other-roles-workflows.md) | Superadmin, Operations, Finance, CRM, Support, Content Manager, Rider Run Sheets, and the complete Master RBAC Matrix (10 Roles × Pages × APIs). |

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
│    Port 3002     │      │    Port 3001     │              │    Port 3001     │      │    Port 3000     │
│ `http://...:3002`│      │ `http://...:3001`│              │`/pickup-ops`     │      │ `http://...:3000`│
│ Backend API: 8100│      │ Backend API: 8000│              │  or `/delivery`  │      │ Backend API: 8000│
└──────────────────┘      └──────────────────┘              └──────────────────┘      └──────────────────┘
```

| Persona / Role | Portal Route / Port | Primary Responsibilities |
|---|---|---|
| **superadmin** | `http://localhost:3002` (`/`) | Tenant lifecycle, SaaS plan quotas, carrier registry, feature flags, global pricing surcharges, and tenant impersonation. |
| **admin** | `http://localhost:3001` (`/`) | 12-stage shipment pipeline, rider dispatch, scale re-weighing, 6-point release gate, customs commercial invoices, staff accounts, and Day-End P&L reports. |
| **operations** | `http://localhost:3001` (`/shipments`, `/hubs`, `/manifest`) | Daily parcel operations, inward scanning, re-weighing, linehaul carrier allocation, bag manifesting, and status transitions. |
| **finance** | `http://localhost:3001` (`/invoices`, `/finance`, `/reports/day-end`) | Invoices, wallet ledgers, cash collection reconciliation, GST reports, and Day-End gross margin analysis. |
| **hub_manager** | `http://localhost:3001` (`/hubs`, `/pickup-ops`) | Station-level hub workspace: rider attendance, parcel inwarding, scale verification, and container bag sealing. |
| **crm** | `http://localhost:3001` (`/crm`, `/kyc`) | Lead follow-ups, quote inquiries, corporate customer onboarding, and customer Indian Customs KYC document reviews. |
| **support** | `http://localhost:3001` (`/support`, `/live-support`) | Customer live chat, ticket management, escalations, and issue resolution tracking. |
| **content_manager** | `http://localhost:3001` (`/cms`, `/blog`, `/media`) | Public landing page banners, promotional popups, blog articles, SEO, and media library assets. |
| **pickup_executive** | `http://localhost:3001/pickup-ops` | Mobile run sheet (Pickups, Hub Handovers), scale weight entry, photo evidence, and doorstep Cash OTP verification. |
| **driver** | `http://localhost:3001/delivery` | Final-mile delivery run sheet, recipient verification, write-once Proof of Delivery (POD) signature & GPS capture, and NDR logs. |
| **customer** | `http://localhost:3000` (`/dashboard`, `/book`, `/pricing`, `/track`) | Instant SMS OTP login, dynamic international tariff lookup, multi-box rate quotes, online Razorpay / wallet payment, and real-time tracking. |

---

## 🌐 Universal Carrier Integration & Automated Tracking Engine

The Universal Carrier Layer connects UniEx to international logistics linehauls via dynamic adapters:

```mermaid
flowchart TD
    Hub["Origin Sorting Hub (Inward Scan & Scale Re-Weigh)"] --> RG["Six-Point Release Gate & Compliance Audit"]
    RG --> Reg["Dynamic Carrier Registry (/api/delivery-partners)"]
    Reg --> Alloc["Carrier Allocation (/api/carriers/allocate)"]
    Alloc --> CS["Carrier Consignment Creation & AWB Demarcation"]
    
    CS --> Linehaul["International Airline Linehaul Transit"]
    Linehaul --> Poller["Background Tracking Poller (/api/tracking/poll)"]
    Linehaul --> Webhook["HMAC Carrier Webhook Ingestion (/api/tracking/webhook)"]
    
    Poller --> Dedup["Deterministic Event Deduplication (SHA-256 Hash)"]
    Webhook --> Dedup
    Dedup --> Norm["Canonical Status Normalization & Stage Hierarchy"]
    Norm --> Hist["Timeline Audit & Customer Notification Push"]
```

---

## 🛡️ Super Admin Control Tower Deep-Dive

**Primary Routes**: `http://localhost:3002` (`/tenants`, `/plans`, `/features`, `/integrations`, `/master-data`, `/audit-logs`, `/system-health`)  
**Backend API**: `http://localhost:8100` (`superadmin-backend`)  
**Required Role**: `superadmin`

### Key Capabilities:
- **Multi-Tenant Lifecycle**: Provision, suspend, and configure organizations with dedicated database scoping.
- **Tenant Impersonation**: One-click temporary scoped authentication for debugging and operator support with immutable audit trail stamping.
- **Carrier Health Telemetry**: Live ping and latency monitors for carrier endpoints and SMS/WhatsApp gateways.
- **Global Surcharge Matrix**: Configure base rate cards, fuel surcharges, remote area pincode rules, and medicine/electronics tariffs.
- **White-Label Branding**: Per-tenant logo, portal name, primary/secondary colors, and favicon.
- **Usage Metering & Quota Enforcement**: Monthly counters (shipments, customers, users) per tenant via `TenantUsage` model.

---

## 🏢 Operations Admin Console Deep-Dive

**Primary Routes**: `http://localhost:3001` (`/`, `/shipments`, `/pickup-ops`, `/pickup-executives`, `/hubs`, `/manifest`, `/invoices`, `/finance`, `/reports/day-end`, `/staff`, `/pricing`, `/crm`, `/kyc`)  
**Backend API**: `http://localhost:8000` (`backend`)  
**Required Roles**: `superadmin`, `admin`, `operations`, `finance`, `crm`, `support`, `content_manager`

### Key Capabilities:
1. **12-Stage Lifecycle Pipeline**: Real-time operations board tracking shipments from `booked` $\to$ `delivered`.
2. **Proximity-Aware Auto-Assignment**: Multi-factor algorithm matching shipment origin hub (`hub_id`), GPS distance, pincode, and rider open workload.
3. **Six-Point Compliance Release Gate (`/api/fulfilment/release-gate/evaluate`)**:
   - Mandatory check before international export: (1) Weight & Dimension Verified, (2) Payment & Balance Cleared, (3) Indian Customs KYC Approved, (4) Commercial Invoice Generated, (5) Prohibited / Hazmat Cleared, (6) Master AWB Barcode Affixed.
4. **Day-End Financial Reconciliation & P&L Reports (`/api/admin/reports/day-end`)**:
   - Gross freight revenue vs net revenue after 18% GST.
   - Cash collected by riders vs digital payments.
   - Linehaul carrier buy-rate costs vs realized gross profit margins.
   - Staff incentive commission deductions (₹50/pickup) and net branch profit.
5. **Staff Hub Association**: Link staff and field riders to specific stations (`MAA-01` Chennai, `BLR-01` Bengaluru) with station-filtered auto-dispatch.

---

## 🛵 Delivery & Field Executive Run Sheet Deep-Dive

**Primary Routes**: `http://localhost:3001/pickup-ops`, `http://localhost:3001/delivery`  
**Required Roles**: `superadmin`, `admin`, `operations`, `pickup_executive`, `driver`

### Key Capabilities:
1. **Dynamic 3-Bucket Run Sheet (`GET /api/field/run-sheet`)**:
   - **Pickups**: Assigned doorstep collections with 1-tap WhatsApp, phone dialer, and navigation.
   - **Hub Handovers**: Collected parcels awaiting central hub inward re-weigh scan.
   - **Deliveries**: Consignments dispatched for final recipient handover.
2. **Doorstep Cash OTP Verification (`POST /api/field/verify-pickup-otp`)**:
   - Customer receives a 4-digit cryptographically generated OTP. Rider verifies OTP on physical handover to confirm cash collection without leakages.
3. **Write-Once Proof of Delivery (POD) (`POST /api/field/pod`)**:
   - Captures recipient signature, GPS coordinates, and package photos. Immutable (HTTP 409 on duplicate attempts).
4. **Non-Delivery Report (NDR) Handling (`POST /api/field/ndr`)**:
   - Standardized exception reason codes with automatic reschedule tracking.

---

## 📦 Customer Self-Service Portal & Digital Wallet

**Primary Routes**: `http://localhost:3000` (`/dashboard`, `/book`, `/pricing`, `/pay/[shipmentId]`, `/track`, `/profile`)  
**Required Roles**: `customer` (or Public Guest)

### Key Capabilities:
- **Instant Mobile SMS OTP Login**: 6-digit phone authentication with account auto-provisioning.
- **5-Step Multi-Box Booking Wizard**: Dynamic country tariff lookups, box dimension calculator, commodity itemization, and payment selection (Pay on Pickup, Wallet, Razorpay).
- **Dedicated Payment Settlement (`/pay/[shipmentId]`)**: Fast payment portal for settling weight-mismatch balance dues.
- **Customer Prepaid Wallet (`/api/wallet`)**: Dedicated wallet balance with credit/debit transaction ledgers.
- **Privacy-Masked Tracking (`/track`)**: Chronological event milestones with recipient name privacy masking (`J*** K****`).

---

## 🔄 The 12-Stage Canonical Operational Lifecycle

```mermaid
stateDiagram-v2
    [*] --> payment_pending: Online Payment Awaited
    [*] --> booked: Customer / Admin Booking (Pay on Pickup)

    payment_pending --> booked: Payment Captured
    payment_pending --> cancelled: Cancelled / Expired

    booked --> pickup_assigned: Rider Auto / Manual Assigned
    booked --> cancelled: Customer / Ops Cancelled

    pickup_assigned --> picked_up: Doorstep Pickup (Cash OTP Verified)
    pickup_assigned --> ndr: Pickup Exception Logged
    
    ndr --> pickup_assigned: Rescheduled Dispatch

    picked_up --> received_hub: Origin Hub Inward Scan
    received_hub --> weight_verified: Scale Re-Weigh & Dimension Verified
    weight_verified --> docs_verified: Six-Point Release Gate Passed
    
    weight_verified --> on_hold: Weight Mismatch Balance Due
    on_hold --> docs_verified: Balance Settled via /pay/[id]

    docs_verified --> awb_generated: Thermal Master AWB Label Printed
    awb_generated --> vendor_allocated: Linehaul Carrier Assigned (DHL/FedEx)
    vendor_allocated --> manifested: Consolidated in Airline Export Bag
    manifested --> dispatched: Linehaul Flight Departed Airport
    
    dispatched --> in_transit: International Air Freight Transit
    in_transit --> customs_cleared: Destination Customs Cleared
    customs_cleared --> out_for_delivery: Final Last-Mile Dispatch
    
    out_for_delivery --> delivered: POD Recorded (Signature + Photo)
    out_for_delivery --> ndr: Delivery Exception Logged
    ndr --> out_for_delivery: Re-attempt Rescheduled
    ndr --> return_to_origin: RTO Initiated

    delivered --> [*]
    return_to_origin --> [*]
    cancelled --> [*]
```

---

## 🚀 Quick Start & Local Setup

### 1. Prerequisites
- **Python**: 3.11+ (Python 3.12 / 3.14 supported)
- **Node.js**: 18.x+ or 20.x+
- **pnpm**: 9.0+ (`npm install -g pnpm`)
- **PostgreSQL**: 16+ (or local SQLite fallback)

---

### 2. 🌟 1-Click Master Launch (Recommended)

Start the entire ecosystem (Core Backend, Superadmin Backend, and all 3 Next.js Frontends) simultaneously:

```bash
# In the repository root (Uniex/):
python start.py
```

*Or with pnpm:*
```bash
pnpm dev:all
```

The master launcher automatically runs database migrations, seeds default delivery partners and staff credentials, and boots all services:
- **Core Backend API**: `http://localhost:8000` (Swagger: `http://localhost:8000/docs`)
- **Super Admin Backend API**: `http://localhost:8100` (Swagger: `http://localhost:8100/docs`)
- **Customer Portal**: `http://localhost:3000`
- **Operations Admin Portal**: `http://localhost:3001`
- **Super Admin Portal**: `http://localhost:3002`

---

### 3. Individual Service Setup (Manual)

#### A. Install Monorepo Dependencies
```bash
pnpm install
```

#### B. Core Backend API
```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate | macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
python -m alembic upgrade head
python seed_delivery_partners.py
python seed_staff_roles.py
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### C. Superadmin Backend API
```bash
cd superadmin-backend
pip install -r requirements.txt
python -m alembic upgrade head
python seed_fresh.py
python -m uvicorn app.main:app --host 0.0.0.0 --port 8100 --reload
```

#### D. Frontend Portals (Turborepo)
```bash
pnpm dev
# Or build production bundles:
pnpm build
```

---

## 🗄️ Database Synchronization & Seed Data

### Pre-Seeded Working Demo Accounts

| Persona / Role | Demo Email / Username | Password | Target Portal & URL |
|---|---|---|---|
| **Super Admin** | `superadmin@uniex.in` | `SuperAdmin@2026` | `http://localhost:3002` (`/`) |
| **Operations Admin** | `admin@uniex.in` | `Admin@1234` | `http://localhost:3001` (`/`) |
| **Operations Staff** | `ops@uniex.in` | `Ops@123456` | `http://localhost:3001` (`/shipments`) |
| **Finance Manager** | `finance@uniex.in` | `Finance@123456` | `http://localhost:3001` (`/invoices`) |
| **Hub Manager** | `hubmanager@uniex.in` | `Hub@123456` | `http://localhost:3001` (`/hubs`) |
| **Field Pickup Rider** | `pickup1@uniex.in` | `admin123456` | `http://localhost:3001` (`/pickup-ops`) |
| **CRM / Marketing** | `marketing@uniex.in` | `Marketing@123456` | `http://localhost:3001` (`/crm`) |
| **Customer (Email)** | `jebakumar45@gmail.com` | `admin123456` | `http://localhost:3000` (`/dashboard`) |
| **Customer (Mobile OTP)** | `+91 9840112345` | *SMS OTP Simulator (123456)* | `http://localhost:3000/login` |

---

## 📡 Comprehensive API Endpoint Reference

### 🔐 Authentication & Accounts (`/api/auth`, `/api/users`)
- `POST /api/auth/register` — Customer account registration.
- `POST /api/auth/token` — Password authentication returning JWT access + refresh tokens.
- `POST /api/auth/request-otp` — Request 6-digit SMS OTP.
- `POST /api/auth/verify-otp` — Verify SMS OTP and authenticate customer session.
- `POST /api/auth/refresh` — Rotate refresh token family.
- `GET /api/users/me` — Current user profile and permissions.

### 💰 Pricing & Shipping (`/api/pricing`, `/api/shipments`)
- `POST /api/pricing/calculate` — Live rate calculation with volumetric weight, fuel surcharges, and remote area fees.
- `POST /api/shipments` — Create multi-box international shipment booking.
- `GET /api/shipments` — Customer personal shipment list.
- `GET /api/shipments/{id}` — Shipment details and status milestones.

### 🏢 Operations, Manifests & Gate Check (`/api/admin`, `/api/fulfilment`, `/api/hubs`)
- `GET /api/admin/metrics` — Command dashboard summary statistics.
- `GET /api/admin/shipments` — Paginated admin shipment management master grid.
- `POST /api/admin/pickups/auto-assign` — Multi-factor auto-assign rider dispatch optimizer.
- `POST /api/admin/shipments/inward-scan` — Hub inward barcode scan.
- `POST /api/admin/shipments/re-weigh` — Scale weight and dimension verification with photo proof.
- `POST /api/fulfilment/release-gate/evaluate` — Six-Point Release Gate compliance audit.
- `POST /api/carriers/allocate` — Allocate 3PL linehaul carrier (DHL, FedEx, UPS, Aramex).
- `POST /api/admin/manifests/generate` — Generate IATA Airline Cargo Manifest and Bag Tags.
- `GET /api/admin/reports/day-end` — Day-End P&L report with gross/net revenue, 18% GST, linehaul costs, and gross margins.

### 🛵 Field Operations, POD & Cash OTP (`/api/field`)
- `GET /api/field/run-sheet` — Rider 3-bucket run sheet (Pickups, Hub Handovers, Deliveries).
- `POST /api/field/verify-pickup-otp` — Doorstep Cash OTP verification and cash collection handshake.
- `POST /api/field/pod` — Record Proof of Delivery (Signature + GPS, Write-Once).
- `POST /api/field/ndr` — Log Non-Delivery Report exception.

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
- **Auto-Assign & Hub Isolation**: `tests/test_auto_assign_pickup.py` (6/6 passing)
- **Address Validation & Sender Geocoding**: `tests/test_address_validation_sender.py` (5/5 passing)
- **Role-Based Access Control Matrix**: `tests/test_rbac_matrix.py` (4/4 passing)
- **Cross-Role Event Propagation**: `tests/test_cross_role_propagation.py` (2/2 passing)
- **Full End-to-End Workflow Pipeline**: `tests/test_e2e_workflow.py` (19/19 passing)

### 2. Frontend Monorepo Build Verification
```bash
# In repository root:
pnpm build
```
- Builds all Next.js apps (`apps/unified-portal`, `apps/admin`, `apps/super-admin`) with 0 TypeScript or compile errors.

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
