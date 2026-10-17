# UniEx Platform Ecosystem 🚀

Welcome to the **UniEx Ecosystem** repository. This monorepo contains the entire suite of applications that power UniEx's multi-tenant logistics and courier management SaaS. 

The ecosystem is divided into **Five Core Platforms**, strictly isolated by domain boundaries but unified through a seamless network architecture.

---

## 🏗️ 1. Architecture Overview

```mermaid
flowchart TD
    %% Portals
    Customer[Customer Portal\n:3000]
    Admin[Admin Panel\n:3001]
    SuperAdmin[Super Admin Console\n:3002]

    %% APIs
    Backend[Core Backend API\n:8000]
    SABackend[Superadmin Backend API\n:8100]

    %% Databases
    DB1[(Tenant Postgres\nDB)]
    DB2[(Superadmin Postgres\nDB)]
    Redis[(Redis Cache)]

    %% Connections
    Customer -->|REST API| Backend
    Admin -->|REST API| Backend
    SuperAdmin -->|REST API| SABackend
    
    SABackend <-->|Internal S2S Auth| Backend
    
    Backend --> DB1
    Backend --> Redis
    SABackend --> DB2
```

---

## 📦 2. Platform Details

### 🌐 A. Unified Customer Portal (`apps/unified-portal`)
**Target Audience**: End-users, Walk-in Customers, B2B Clients
**Tech Stack**: Next.js 14 (App Router), TailwindCSS, Framer Motion, TypeScript

**Core Features**:
- **Dynamic Booking Engine**: Multi-step wizard for domestic and international shipments, supporting volumetric weight calculation, HS code lookup, and prohibited items validation.
- **Smart Quoting**: Live rate calculator combining zone pricing, fuel surcharges, remote area fees, and promotional coupon application.
- **Wallet & Payments**: Integrated Razorpay (UPI, Cards, NetBanking), custom wallet credits, and advance/cash-on-pickup true-up flows.
- **Real-Time Tracking**: Visual milestone timeline syncing with global 3PL carrier webhooks (DHL, FedEx, Shiprocket).
- **Kyc & Address Book**: Secure KYC document uploads with watermarking, and sender/receiver address book management.

### 🏢 B. Tenant Admin Panel (`apps/admin`)
**Target Audience**: Branch Managers, Hub Operations, Finance, CRM Staff, Pickup Riders
**Tech Stack**: Next.js 14, TailwindCSS, Recharts (Analytics)

**Core Features**:
- **Role-Based Access Control (RBAC)**: Distinct views for Hub Managers, Finance, CRM, and Field Executives.
- **Operations & Shipments**: Comprehensive shipment data tables with bulk actions, sorting, and inline editing.
- **Universal Carrier Dispatch**: Bulk dispatch shipments to 3PL carriers via unified adapters, generating native AWB labels.
- **Manifest Generation**: Automated IATA-compliant dispatch manifests and bag tag PDF generation.
- **Finance & Reconciliation**: Pending balance collection, offline cash handling, vendor bill reconciliation, and wallet ledgers.
- **CRM & Follow-ups**: Dedicated workspaces for lead management, quotation drafting, pipeline tracking, and daily follow-up tasks.
- **Pickup App Module**: Mobile-first views for field executives to scan inward packages and verify doorstep Cash OTPs.

### 👑 C. Super Admin Console (`apps/super-admin`)
**Target Audience**: Platform Owners, SaaS Operators, Billing Managers
**Tech Stack**: Next.js 14, TailwindCSS

**Core Features**:
- **Tenant Management**: Provision new logistics companies (tenants) on the platform, manage their active states, and define their domain mapping.
- **SaaS Billing & Subscriptions**: Manage tenant subscription tiers (Starter, Pro, Enterprise), invoice generation, and usage tracking.
- **Platform Analytics**: Global insights across all tenants, revenue aggregations, and system health metrics.
- **Feature Flags**: Toggle beta modules, maintenance mode, and carrier integrations globally.
- **Audit Trails**: Centralized security audit logs tracking critical actions across all tenant admins.

### ⚙️ D. Core Backend API (`backend`)
**Role**: The Monolith Engine driving operations, pricing, and carrier connectivity.
**Tech Stack**: Python 3.13, FastAPI, SQLAlchemy, Alembic, Pydantic, Celery/Arq

**Core Features**:
- **Multi-Tenancy (Row-Level)**: Strict `tenant_id` isolation across all 40+ database models.
- **Universal Carrier Layer (UCL)**: Polymorphic carrier architecture unifying DHL, FedEx, Aramex, and Shiprocket under a single adapter interface.
- **Dynamic Pricing Engine**: Computes exact rates based on volumetric rules, geo-zoning, customer-specific overrides, and markup logic.
- **Release Gate Service**: A strict compliance engine blocking manifesting or dispatching if KYC is missing, payments are pending, or balances are due.
- **PDF Engine**: Server-side generation of Proforma Invoices, Air Waybills (AWB), and Dispatch Manifests using ReportLab.
- **Webhook Processing**: Asynchronous ingestion of carrier tracking updates and payment gateway callbacks.

### 🛡️ E. Superadmin Backend API (`superadmin-backend`)
**Role**: Global orchestration, tenant provisioning, and billing.
**Tech Stack**: Python 3.13, FastAPI, SQLAlchemy

**Core Features**:
- **Database Isolation**: Uses a completely separate PostgreSQL database (`uniex_superadmin`) to prevent cross-contamination with operational logistics data.
- **Tenant Provisioning Engine**: Creates new tenants, provisions default roles, and seeds initial data in the Core Backend via secure internal Server-to-Server (S2S) communication.
- **Impersonation Minting**: Generates secure, short-lived JWTs allowing Superadmins to seamlessly "login as" a tenant admin for support purposes without requiring their password.

---

## 🚀 3. Quick Start & Deployment

### Development Mode (1-Click Launch)
Ensure you have `pnpm`, `python 3.13`, and `docker` installed.

```bash
# Clone the repository
git clone https://github.com/ashwindropwing-cyber/Uniex.git
cd Uniex

# Run the master launcher
pnpm dev:all
# Or: python start.py
```

### Production Deployment (Docker Compose)
The entire ecosystem is fully containerized.

```bash
# Build and start all 7 containers in detached mode
docker compose up -d --build
```
**Containers Spun Up:**
1. `uniex_postgres` (Operations DB)
2. `uniex_postgres_superadmin` (Platform DB)
3. `uniex_redis` (Caching & Task Queues)
4. `uniex_backend` (Port 8000)
5. `uniex_superadmin_backend` (Port 8100)
6. `uniex_portal` (Customer Portal - Port 3000)
7. `uniex_admin` (Admin/SuperAdmin - Port 3001)

---

## 🧪 4. Testing & Verification

**Backend Tests:**
```bash
cd backend
python -m pytest tests/ -v
```

**Frontend Build Verification:**
```bash
pnpm build
```

---

## 🔒 5. Security & Authentication

- **JWT Authentication**: Asymmetric RS256 / HS256 JWTs with rolling refresh tokens.
- **Role-Based Access**: 12 discrete roles mapped to specific API actions (e.g., `pickup_executive`, `finance`, `hub_manager`).
- **Internal S2S Secret**: A high-entropy shared secret encrypts backchannel communication between the Superadmin Backend and the Core Backend.
- **Environment Isolation**: Production environments enforce strict signature verifications and disable mock payment endpoints.
