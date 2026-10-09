# UniEx Platform Architecture & Technical Specification

> **Version:** 2.4.0 (Production Release)  
> **Classification:** Comprehensive Technical Documentation & System Blueprints  
> **Last Updated:** 2026-10-09  
> **Target Audience:** Core Engineers, Solutions Architects, DevOps, and Platform Administrators

---

## Table of Contents
1. [Executive Overview & Platform Mission](#1-executive-overview--platform-mission)
2. [Monorepo Structure & Service Topology](#2-monorepo-structure--service-topology)
3. [Multi-Tenancy & Data Isolation Model](#3-multi-tenancy--data-isolation-model)
4. [Backend Core Monolith Service (`backend/`)](#4-backend-core-monolith-service-backend)
5. [Super-Admin Platform Service (`superadmin-backend/`)](#5-super-admin-platform-service-superadmin-backend)
6. [Shared TypeScript Packages (`packages/`)](#6-shared-typescript-packages-packages)
7. [Frontend Applications (`apps/`)](#7-frontend-applications-apps)
8. [Enterprise Pricing & Tariff Engine](#8-enterprise-pricing--tariff-engine)
9. [Shipment Lifecycle, Hubs & Tracking Flow](#9-shipment-lifecycle-hubs--tracking-flow)
10. [Financial Engine, Invoicing & Payments](#10-financial-engine-invoicing--payments)
11. [Security, Authentication & RBAC Hierarchy](#11-security-authentication--rbac-hierarchy)
12. [DevOps, Containerization & Disaster Recovery](#12-devops-containerization--disaster-recovery)

---

## 1. Executive Overview & Platform Mission

**UniEx** is a multi-tenant, enterprise-grade International Courier, Freight Forwarding, and Cross-Border Logistics Management SaaS. Designed as a unified logistics operating system, UniEx bridges customer-facing booking portals, carrier-grade operational dispatch, real-time tracking, dynamic tariff matrix engines, automated invoice reconciliation, and platform-level white-label multi-tenancy.

### Core Capabilities
* **Dynamic Multi-Carrier Pricing:** Volumetric vs. gross weight comparison, weight slabs, emergency surcharges, fuel indexation, and real-time partner rate lookups.
* **End-to-End Shipment Lifecycles:** Booking, digital KYC verification, air waybill (AWB) generation, hub intake, bag manifesting, carrier handover, linehaul tracking, and last-mile delivery.
* **Financial Integrity & Invoicing:** Automated proforma invoice generation, wallet balances, idempotency-protected payment gateway hooks, and vendor-bill carrier chargeback auditing.
* **Strict White-Label Multi-Tenancy:** Single or multi-domain routing, custom styling/branding per tenant, and air-gapped tenant data isolation.

```mermaid
graph TD
    User([Customer / Shipper]) -->|Port 3000| Portal[apps/unified-portal]
    Staff([Tenant Operations / Finance]) -->|Port 3001| Admin[apps/admin]
    SuperAdmin([Platform Super-Admin]) -->|Port 3002| SAConsole[apps/super-admin]

    Portal -->|REST API| CoreAPI[backend:8000]
    Admin -->|REST API| CoreAPI
    SAConsole -->|REST API| SAAPI[superadmin-backend:8100]

    SAAPI -->|Internal Secrets / X-Internal-Secret| CoreAPI
    SAAPI -->|Docker Socket Proxy :2375| DockerProxy[uniex_docker_log_proxy]

    CoreAPI --> CoreDB[(PostgreSQL: uniex)]
    CoreAPI --> Redis[(Redis: uniex_redis)]
    SAAPI --> SADB[(PostgreSQL: uniex_superadmin)]
```

---

## 2. Monorepo Structure & Service Topology

The codebase is organized as a high-performance **pnpm workspace** for frontend and shared JavaScript packages, accompanied by isolated Python environments for backends.

```
/home/ashwin/Beyawned/Uniex/
├── apps/
│   ├── unified-portal/         # Customer portal & public marketing site (Port 3000)
│   ├── admin/                  # Tenant staff & operations management panel (Port 3001)
│   └── super-admin/            # Platform & white-label admin console (Port 3002)
├── backend/                    # Core operations monolith FastAPI backend (Port 8000)
│   ├── app/
│   │   ├── api/                # 33 REST API router modules
│   │   ├── carriers/           # Carrier integrations (AfterShip, DHL, etc.)
│   │   ├── core/               # Auth, security, DB session, config & deps
│   │   ├── models/             # 29 SQLAlchemy relational models
│   │   ├── schemas/            # Pydantic request/response validators
│   │   └── services/           # Domain business logic (Pricing, Payments, CRM)
│   ├── alembic/                # Database migrations for core database
│   └── tests/                  # Pytest unit & regression test suites
├── superadmin-backend/         # Standalone platform & tenant lifecycle service (Port 8100)
│   ├── app/
│   │   ├── api/                # Superadmin, public branding, usage & domain APIs
│   │   ├── core/               # RBAC rules, Fernet encryption, tenant tokens
│   │   ├── models/             # Tenant subscriptions, plans, integrations
│   │   └── services/           # Monolith client, Razorpay webhook, DNS TXT check
│   └── alembic/                # Dedicated platform DB migrations
├── packages/
│   ├── api-client/             # Fully-typed API client SDK for all portal apps
│   ├── shared-ui/              # Unified UI component library (Buttons, modals, badges)
│   ├── auth/                   # Shared authentication state and token decoders
│   └── tenant-config/          # Dynamic branding and custom domain contexts
├── scripts/                    # Backup, database migration, and operations scripts
├── docker-compose.yml          # Production multi-container orchestration
├── docker-compose.pi.yml       # Self-hosted production configuration
└── deploy.sh                   # Monorepo continuous deployment orchestration script
```

---

## 3. Multi-Tenancy & Data Isolation Model

UniEx utilizes a hybrid multi-tenant architecture designed to optimize operational efficiency while guaranteeing enterprise data isolation.

### 1. Database Separation
* **Platform & Provisioning DB (`uniex_superadmin`):** Contains platform plans, billing history, white-label tenant records, DNS verification challenges, and encrypted credentials. Completely air-gapped from day-to-day operations.
* **Operational DB (`uniex`):** Houses customer records, shipments, quotations, and financial transactions. Every single business table carries a strict, indexed `tenant_id` foreign key.

### 2. Tenant Resolution Pipeline
Incoming HTTP requests resolve the tenant identity via `app.core.deps.get_tenant_id`:

```mermaid
flowchart TD
    Req[Incoming HTTP Request] --> AuthCheck{Is Bearer Token Present?}
    AuthCheck -- Yes --> TokenDecode[Decode JWT Token via app.core.security]
    AuthCheck -- No --> DomainResolve[Resolve Tenant via Host Header / Domain]
    
    TokenDecode --> RoleCheck{User Role == superadmin?}
    RoleCheck -- Yes --> HeaderCheck{X-Tenant-ID Header Provided?}
    HeaderCheck -- Yes --> UseHeader[Context Tenant = int X-Tenant-ID]
    HeaderCheck -- No --> FallbackSA[Context Tenant = 1 Platform Default]
    
    RoleCheck -- No --> TokenTenant[Context Tenant = current_user.tenant_id]
    UseHeader --> ValidateDB[Execute Query scoped to Tenant]
    FallbackSA --> ValidateDB
    TokenTenant --> ValidateDB
    DomainResolve --> ValidateDB
```

> [!IMPORTANT]
> **Cross-Tenant Hardening (P0 Fix):** Standard tenants and regular administrators **cannot** supply an `X-Tenant-ID` header override. Any non-superadmin user attempting to pass an arbitrary tenant header is restricted exclusively to their JWT-bound `tenant_id`.

---

## 4. Backend Core Monolith Service (`backend/`)

The Core Monolith backend is built on **FastAPI**, **SQLAlchemy ORM**, **Pydantic v2**, and **PostgreSQL 16**. It handles high-throughput logistics tasks and mission-critical workflows.

### Key API Subsystems

| Router Module | Path Prefix | Purpose |
|---|---|---|
| `auth.py`, `auth_google.py` | `/api/auth` | JWT issuance, Google OAuth2 SSO, MFA challenge completion, password reset |
| `shipments.py` | `/api/shipments` | Booking engine, AWB generation, label generation, status updates |
| `pricing.py` | `/api/pricing` | Dynamic rate calculation, customer discount matrix, margin overrides |
| `payments.py`, `wallet.py` | `/api/payments`, `/api/wallet` | Razorpay webhook verification, wallet ledger, transaction receipts |
| `crm.py` | `/api/crm` | Sales leads, pipeline tracking, deal stages, quotation builder |
| `manifest.py` | `/api/manifest` | Master shipment bag manifests, airport handovers, export sheets |
| `hubs.py`, `field.py` | `/api/hubs`, `/api/field` | Regional warehouse intake, bag segregation, rider dispatch |
| `kyc.py` | `/api/kyc` | Shipper identity verification (Passport, Aadhaar, GSTIN, IEC) |
| `vendor_bills.py` | `/api/vendor-bills` | Carrier billing reconciliation, weight discrepancy auditing |
| `tracking.py` | `/api/tracking` | Public & authenticated multi-stage shipment milestone timeline |

### Core Database Model Schema

```mermaid
erDiagram
    TENANTS ||--o{ USERS : owns
    TENANTS ||--o{ SHIPMENTS : handles
    TENANTS ||--o{ CRM_LEADS : tracks
    TENANTS ||--o{ PARTNER_ZONES : configures

    USERS ||--o{ SHIPMENTS : books
    USERS ||--o{ WALLETS : maintains
    USERS ||--o{ KYC_DOCUMENTS : submits

    SHIPMENTS ||--o{ SHIPMENT_MILESTONES : records
    SHIPMENTS ||--o{ SHIPMENT_DOCUMENTS : attaches
    SHIPMENTS ||--o{ INVOICES : generates

    DELIVERY_PARTNERS ||--o{ PARTNER_RATE_SLABS : defines
    DELIVERY_PARTNERS ||--o{ VENDOR_BILLS : issues
```

---

## 5. Super-Admin Platform Service (`superadmin-backend/`)

The Super-Admin backend runs on port `8100` and manages white-label platform operations. It does not contain customer or shipment tables.

### Architecture Highlights
1. **Zero-Trust Monolith Bridge:** The superadmin service communicates with the core monolith backend via `/internal/*` routes authenticated through a high-entropy secret passed in `X-Internal-Secret`.
2. **Credential Encryption at Rest:** Integration secrets (e.g. Razorpay credentials, AfterShip API keys, SMTP credentials) are stored encrypted with **Fernet (AES-128-CBC)** using an application-level encryption key (`ENCRYPTION_KEY`).
3. **Container Monitoring via Proxy:** Talks to `uniex_docker_log_proxy` (Port 2375) using a read-only socket wrapper, allowing real-time container log retrieval without exposing the host's raw Docker socket.

### Platform Services Summary

```
superadmin-backend/app/
├── api/
│   ├── superadmin.py      # Tenant lifecycle, plans, subscriptions, global audit
│   ├── public.py          # Dynamic branding CSS, domain verification, self-service trial
│   └── usage.py           # Monthly quotas (shipments, customers, API limits)
├── core/
│   ├── security.py        # Fernet credential encryption / masking
│   └── rbac.py            # Superadmin operator permissions
└── services/
    ├── monolith_client.py # Synchronous HTTP bridge to Core Backend
    └── domain_verify.py   # Automated DNS TXT record challenge validation
```

---

## 6. Shared TypeScript Packages (`packages/`)

To eliminate code duplication across frontends, shared logic is centralized in the `packages/` directory:

* **`@uniex/api-client`**: Fully-typed Fetch wrapper. Contains SDK methods for shipments, auth, invoices, CRM, delivery partners, and vendor bills. Includes dynamic API URL resolution (`getApiBaseUrl()`).
* **`@uniex/shared-ui`**: Tailwind-based atomic UI components (`Button`, `Modal`, `StatusBadge`, `Dropdown`, `Input`).
* **`@uniex/auth`**: React context providers for token storage (`localStorage`), user role inspection, and session renewal.
* **`@uniex/tenant-config`**: Injects white-label branding variables (brand colors, logo URLs, legal company names, contact numbers) into the DOM.

---

## 7. Frontend Applications (`apps/`)

All frontends are built with **Next.js 16 (App Router)** and **React 19**, styled using **Tailwind CSS**, and optimized for standalone Docker deployment.

```mermaid
graph LR
    subgraph Frontend Portals
        P[apps/unified-portal :3000]
        A[apps/admin :3001]
        S[apps/super-admin :3002]
    end

    subgraph User Roles
        Cust[Shippers / Customers] --> P
        Ops[Operations / Logistics] --> A
        Fin[Finance Officers] --> A
        Mktg[CRM & Sales] --> A
        SA[Platform Operator] --> S
    end
```

### 1. `apps/unified-portal` (Port 3000)
* **Public Pages:** Live tariff calculator, destination country guide, tracking search, blog, FAQ.
* **Customer Dashboard:** Booking wizard, address book, saved consignees, digital wallet, payment status, AWB label downloads.
* **PWA Enabled:** Offline caching manifest for mobile shippers.

### 2. `apps/admin` (Port 3001)
* **Operations:** Real-time shipment status kanban, hub scan intake, bag manifests, field rider allocation.
* **CRM & Sales:** Lead capture, sales stage pipeline, quote generation with margin approval thresholds.
* **Finance:** Proforma invoice management, payment reconciliation, vendor bill discrepancy audits, wallet adjustments.
* **Pricing Console (`/pricing`):** Complete vendor matrix configuration, slab adjustments, fuel surcharge indexing, Textract OCR rate card importer.

### 3. `apps/super-admin` (Port 3002)
* Tenant provisioning state machine (`trial`, `active`, `suspended`, `cancelled`).
* Custom domain management with live DNS TXT lookup.
* Global integration settings and live Docker container logs.

---

## 8. Enterprise Pricing & Tariff Engine

UniEx features a sophisticated automated rating engine that guarantees margin safety before booking confirmation:

$$Chargeable\ Weight = \max\left(Actual\ Weight,\ \frac{Length \times Width \times Height}{5000}\right)$$

```mermaid
flowchart TD
    Dim[Dimensions: L x W x H cm] --> Vol[Volumetric Wt: L*W*H / 5000]
    Gross[Gross Scale Weight kg] --> Comp{Compare Weights}
    Vol --> Comp
    Comp --> ChgWt[Chargeable Weight = Max Vol, Gross]

    ChgWt --> Slabs[Locate Partner Rate Slab: Base + Incr]
    Dest[Destination Country] --> Zone[Map Country to Partner Zone]
    Zone --> Slabs

    Slabs --> BaseCost[Carrier Base Cost]
    BaseCost --> Fuel[+ Fuel Surcharge %]
    Fuel --> Emergency[+ Emergency / Remote Area Surcharges]
    Emergency --> TotalVendor[Total Vendor Cost]

    TotalVendor --> Margin[Apply Global / Customer Margin %]
    Margin --> FloorCheck{Margin >= Minimum Floor?}
    FloorCheck -- No --> FlagCEO[Flag: Requires CEO Approval]
    FloorCheck -- Yes --> AddGST[+ GST / Taxes 18%]
    FlagCEO --> AddGST
    AddGST --> FinalPrice[Final Customer Price Quote]
```

### Dynamic Surcharge Indexation
* **Fuel Surcharge:** Centrally updated monthly per carrier.
* **Customs Clearance & Handling:** Calculated based on declared commodity value and HS codes.
* **Derived Carrier Tariffs:** Configurable carrier rates calculated as a percentage adjustment against market leaders (e.g. `FedEx Economy = DHL Express - 12%`).

---

## 9. Shipment Lifecycle, Hubs & Tracking Flow

Shipments progress through a deterministic state machine:

```mermaid
stateDiagram-v2
    [*] --> Booked: Shipper creates shipment
    Booked --> Pickup_Assigned: Rider dispatched
    Pickup_Assigned --> Picked_Up: Actual weight verified
    Picked_Up --> Hub_Inbound: Received at local Hub
    Hub_Inbound --> KYC_Verified: Documents approved
    KYC_Verified --> Manifested: Assigned to Bag / Master AWB
    Manifested --> Linehaul_Handover: Transferred to Linehaul Carrier (DHL/FedEx)
    Linehaul_Handover --> Customs_Clearance: Port of Entry processing
    Customs_Clearance --> Out_For_Delivery: Last-mile courier allocated
    Out_For_Delivery --> Delivered: Proof of Delivery (POD) signed
    Delivered --> [*]
```

### Multi-Carrier Webhook Pipeline
When linehaul tracking updates occur externally, webhook listeners in `backend/app/carriers/` parse payloads from AfterShip or carrier APIs. Every incoming payload is validated against secret HMAC keys before state updates trigger real-time WhatsApp, SMS, and email alerts.

---

## 10. Financial Engine, Invoicing & Payments

The UniEx financial architecture ensures balanced ledger accounting for every transaction:

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant Portal as unified-portal
    participant Core as backend
    participant PG as Razorpay Gateway
    participant Ledger as Wallet / Finance DB

    Customer->>Portal: Initiate Wallet Top-Up / Shipment Pay
    Portal->>Core: POST /api/payments/create-order
    Core->>PG: Create Razorpay Order
    PG-->>Core: Order ID (rzp_order_...)
    Core-->>Portal: Order Details & Checkout Options
    Customer->>PG: Complete Payment via Card / UPI
    PG-->>Portal: Payment Success (Payment ID + Signature)
    Portal->>Core: POST /api/payments/verify
    Core->>Core: Verify HMAC SHA-256 Signature
    Core->>Ledger: Atomic Credit / Debit Ledger Transaction
    Core-->>Portal: Payment Verified (200 OK)
```

### Reconciliation Audits
Vendor bills submitted by carriers are checked automatically by uploading carrier Excel/CSV invoices. The system cross-references each carrier AWB against internal dimensions and automatically highlights discrepancies where the carrier billed for higher volumetric weights.

---

## 11. Security, Authentication & RBAC Hierarchy

### Role-Based Access Control (RBAC)

| Role | Access Scope |
|---|---|
| `superadmin` | Unrestricted global access, tenant provisioning, system audit |
| `admin` | Full access within tenant boundaries (Staff, Finance, Ops, CRM) |
| `operations` | Shipments, Manifests, Hub Workspaces, Delivery Partners, KYC |
| `finance` | Invoices, Payments, Vendor Bills, Cash Recon, Pricing Console |
| `hub_manager` | Local Hub intake, bag manifesting, driver check-in |
| `crm` / `marketing` | Leads, Pipelines, Quotations, Coupons, Blog, Helpdesk |
| `pickup_executive` | Field rider app, mobile pickups, manifest scan |
| `customer` | Self-service bookings, tracking, saved addresses, wallet |

### Defense-in-Depth Measures
* **Production Payment Bypass Guards:** All development `mock_` bypasses are hard-blocked when `ENV=production`.
* **Zero Hardcoded Secrets:** Cryptographically secure random tokens (`secrets.token_urlsafe(16)`) generate default credentials.
* **Brute-Force Lockout:** Account-wide and IP-based exponential backoff lockouts prevent automated credential stuffing.
* **Safe Celery Degradation:** Asynchronous notification brokers gracefully fall back to synchronous execution during Redis broker outages.

---

## 12. DevOps, Containerization & Disaster Recovery

### Container Cluster Deployment

```mermaid
graph TB
    subgraph Host Network / Reverse Proxy
        Nginx[Nginx / Cloudflare Edge]
    end

    subgraph Docker Bridge Network: uniex-network
        Nginx -->|Port 3000| Portal[uniex_portal]
        Nginx -->|Port 3001| Admin[uniex_admin]
        Nginx -->|Port 3002| SuperAdmin[uniex_superadmin]
        Nginx -->|Port 8000| CoreBackend[uniex_backend]
        Nginx -->|Port 8100| SABackend[uniex_superadmin_backend]

        CoreBackend --> CoreDB[(uniex_postgres :5432)]
        CoreBackend --> Cache[(uniex_redis :6379)]
        SABackend --> SADB[(uniex_postgres_superadmin :5432)]
        SABackend --> LogProxy[uniex_docker_log_proxy :2375]
    end
```

### Automated Backup Pipeline ([`scripts/backup.sh`](file:///home/ashwin/Beyawned/Uniex/scripts/backup.sh))
The automated backup script runs nightly via cron, creating gzipped database snapshots with a strict 7-day retention policy:
1. Dumps the core database (`uniex_postgres` ➔ `db-backups/uniex_backup_YYYY-MM-DD.sql.gz`).
2. Dumps the superadmin database (`uniex_postgres_superadmin` ➔ `db-backups/uniex_superadmin_backup_YYYY-MM-DD.sql.gz`).
3. Automatically prunes snapshots older than 7 days.
