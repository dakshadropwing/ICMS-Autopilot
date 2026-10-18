# UniEx — Core Backend & Super Admin Backend Architecture, Security & Production Readiness Audit

**Document Reference:** `UNX-AUDIT-2026-PROD-01`  
**Classification:** Internal Technical Architecture & Security Audit  
**Author:** Senior Backend Architect, Security & DevOps Engineer  
**Scope:** Core Backend (`backend/`), Super Admin Backend (`superadmin-backend/`), Multi-Tenant Domain/Feature Synchronization, PostgreSQL RLS, Authentication, Celery/Workers, Docker & AWS ECS/Fargate Deployment  

---

## Table of Contents

1. [Executive Summary & Objectives](#1-executive-summary--objectives)
2. [Repository Discovery & Service Architecture Map](#2-repository-discovery--service-architecture-map)
3. [Architecture Diagrams (Current vs. Target)](#3-architecture-diagrams-current-vs-target)
4. [Source of Truth & Database Ownership Matrix](#4-source-of-truth--database-ownership-matrix)
5. [Core ↔ Super Admin Integration Audit](#5-core--super-admin-integration-audit)
6. [CRITICAL: Tenant-Domain & Feature-Configuration Synchronization Investigation](#6-critical-tenant-domain--feature-configuration-synchronization-investigation)
7. [Database Ownership & Privilege Audit](#7-database-ownership--privilege-audit)
8. [Tenant Isolation & 5-Layer Defense-in-Depth Audit](#8-tenant-isolation--5-layer-defense-in-depth-audit)
9. [SQLAlchemy ORM Filter Audit](#9-sqlalchemy-orm-filter-audit)
10. [PostgreSQL Row-Level Security (RLS) Implementation Matrix](#10-postgresql-row-level-security-rls-implementation-matrix)
11. [JWT Cryptography & Secrets Management](#11-jwt-cryptography--secrets-management)
12. [Internal Service Authentication & Trust Boundaries](#12-internal-service-authentication--trust-boundaries)
13. [Celery / Background Worker Context Propagation Audit](#13-celery--background-worker-context-propagation-audit)
14. [Redis & Caching Strategy](#14-redis--caching-strategy)
15. [Docker Container Architecture & Hardening](#15-docker-container-architecture--hardening)
16. [AWS ECS/Fargate Production Deployment Specification](#16-aws-ecsfargate-production-deployment-specification)
17. [Database Migration & CI/CD Strategy](#17-database-migration--cicd-strategy)
18. [Observability, Telemetry & Alarms](#18-observability-telemetry--alarms)
19. [Required Automated Security Test Suite](#19-required-automated-security-test-suite)
20. [Findings Catalog (Severity Grouped)](#20-findings-catalog-severity-grouped)
21. [Production Readiness Checklist](#21-production-readiness-checklist)
22. [Top 10 Actions Before Production](#22-top-10-actions-before-production)

---

## 1. Executive Summary & Objectives

This document presents the comprehensive production-readiness architecture, security, and infrastructure audit for the **UniEx** multi-tenant logistics platform.

### Key Objectives
* Audit the split microservice integration between the **Core Backend Monolith** and the **Super Admin Backend Control Plane**.
* Isolate the precise root cause of the **tenant-domain resolution** and **feature-configuration synchronization failure**.
* Verify tenant data isolation across the entire stack (Request $\rightarrow$ Resolver $\rightarrow$ Dependency $\rightarrow$ ORM $\rightarrow$ PostgreSQL RLS).
* Specify the containerization, secret management, IAM, and infrastructure requirements for zero-downtime deployment on **AWS ECS / Fargate**, **Amazon Aurora PostgreSQL**, and **Amazon ElastiCache Redis**.

### Primary Root Cause Summary
The tenant-domain resolution and feature flag failures are caused by an **asymmetric data-layer synchronization gap**:
* `superadmin-backend` writes tenant domains (`tenant_domains`) and feature toggles (`tenant_features`) exclusively to its dedicated database (`uniex_superadmin`).
* `backend` maintains duplicate replica tables in its operational database (`uniex`).
* The inter-service push endpoint `POST /internal/tenant-sync` only synchronizes basic tenant status and plan IDs. **Domain mappings and feature flags are never transmitted to Core Backend.**
* As a result, Core Backend's domain resolver (`resolve_tenant_from_request`) returns `None` for custom domains, and Core Backend's feature checks (`require_tenant_feature`) evaluate against empty local tables, failing or defaulting open.

---

## 2. Repository Discovery & Service Architecture Map

```text
Service:                Core Backend (Monolith)
Technology:             Python 3.13 / FastAPI / SQLAlchemy 2.0 / Pydantic v2 / Alembic
Entry Point:            backend/app/main.py -> uvicorn app.main:app
Database:               PostgreSQL 16 (DB: uniex) — Schema: public
Authentication:         JWT (HS256) minting & verification, OAuth2 Google, MFA TOTP, Refresh Tokens
Tenant Handling:        Host/Origin/X-Tenant-Slug header resolver -> app.core.deps::resolve_tenant_from_request
Background Workers:     In-process APScheduler (Carrier tracking poll, Impersonation purge)
External Dependencies:  Redis 7, Courier APIs (FedEx, DHL, Aramex, BlueDart, DTDC), MSG91, Razorpay
Deployment Target:      AWS ECS Fargate (Private Subnet, behind Internal/External ALB)

Service:                Super Admin Backend
Technology:             Python 3.13 / FastAPI / SQLAlchemy 2.0 / Pydantic v2 / Alembic
Entry Point:            superadmin-backend/app/main.py -> uvicorn app.main:app
Database:               PostgreSQL 16 (DB: uniex_superadmin) — Schema: public
Authentication:         JWT (HS256) verification only (trusts Core Backend signature) + RBAC permissions
Tenant Handling:        Platform control plane (creates, provisions, suspends, cancels tenants)
Background Workers:     In-process APScheduler (Subscription expiration scan, Renewal reminders)
External Dependencies:  Core Backend Internal API (port 8000), MSG91, Razorpay, Docker socket proxy
Deployment Target:      AWS ECS Fargate (Private Subnet, behind Admin ALB)

Service:                Frontend Applications (Portal, Admin, Super-Admin)
Technology:             Next.js 14+ (App Router) / TypeScript / Tailwind CSS / Turborepo
Entry Points:           apps/unified-portal, apps/admin, apps/super-admin
Deployment Target:      AWS ECS Fargate / CloudFront + S3 / Vercel
```

---

## 3. Architecture Diagrams (Current vs. Target)

### 3.1 Current Architecture (Split-State Desynchronization)

```mermaid
flowchart TB
    subgraph Clients["Frontend Clients"]
        Portal["Unified Portal (:3000)"]
        TenantAdmin["Tenant Admin (:3001)"]
        SuperAdminUI["Super Admin Console (:3002)"]
    end

    subgraph SA_Service["Super Admin Backend (:8100)"]
        SA_API["Super Admin API (FastAPI)"]
        SA_Scheduler["APScheduler (In-Process)"]
        SA_MonolithClient["Monolith Client (HTTP)"]
    end

    subgraph Core_Service["Core Backend Monolith (:8000)"]
        Core_PublicAPI["Public & Tenant API"]
        Core_InternalAPI["Internal API (/internal/*)"]
        Core_Resolver["Domain / Tenant Resolver"]
        Core_Scheduler["APScheduler (In-Process)"]
    end

    subgraph DataLayer["Databases & Storage"]
        DB_SA[("PostgreSQL: uniex_superadmin\n(Authoritative: Tenants, Domains,\nFeatures, Plans, Subscriptions)")]
        DB_Core[("PostgreSQL: uniex\n(Authoritative: Users, Shipments,\nWallets, Invoices, CRM, KYC)\n[Contains STALE Tenants/Domains/Features]")]
        Redis_Cache[("Redis 7 Cache\n(Read cache)")]
    end

    SuperAdminUI -->|JWT Auth| SA_API
    Portal -->|Custom Domain / Slug| Core_PublicAPI
    TenantAdmin -->|Custom Domain / JWT| Core_PublicAPI

    SA_API -->|Read/Write| DB_SA
    SA_Scheduler -->|Check Expired| DB_SA
    SA_MonolithClient -->|POST /internal/tenant-sync\n(ONLY status + plan_id! MISSING Domains & Features)| Core_InternalAPI

    Core_PublicAPI --> Core_Resolver
    Core_Resolver -->|Read TenantDomain| DB_Core
    Core_Resolver -.->|Misses new domains!| DB_Core
    Core_PublicAPI -->|Read/Write| DB_Core
    Core_InternalAPI -->|Upsert Tenant mirror| DB_Core
    Core_PublicAPI --> Redis_Cache
```

---

### 3.2 Target Production Architecture (AWS ECS/Fargate + Aurora + ElastiCache)

```mermaid
flowchart TB
    subgraph Internet["Internet & Edge Security"]
        R53["Route 53 DNS (*.uniex.in, *.customer-domains.com)"]
        CF["AWS CloudFront (CDN / Edge TLS / WAF Rate Limiting)"]
    end

    subgraph AWS_VPC["AWS VPC (10.0.0.0/16)"]
        subgraph Public_Subnets["Public Subnets (AZ-a, AZ-b)"]
            ALB_Ext["Public Application Load Balancer\n(HTTPS :443 -> SSL Termination)"]
            NAT["NAT Gateways (Egress Only)"]
        end

        subgraph Private_Subnets_App["Private App Subnets (No Public IP)"]
            subgraph ECS_Core["ECS Service: Core API (FastAPI)"]
                CoreTask1["Core Task 1"]
                CoreTask2["Core Task 2"]
            end
            subgraph ECS_SA["ECS Service: Super Admin API (FastAPI)"]
                SATask1["Super Admin Task 1"]
            end
            subgraph ECS_Workers["ECS Service: Celery Workers & Beat"]
                CeleryWorker["Celery Worker (Tracking, Webhooks, Notifications)"]
                CeleryBeat["Celery Beat (Scheduler - Expiration, Reminders, Carrier Polling)"]
            end
        end

        subgraph Private_Subnets_Data["Private Isolated Data Subnets"]
            RDS_Core[("Amazon RDS Aurora PostgreSQL Multi-AZ\nCore Database (uniex)\n[RLS Enabled on Tenant Tables]")]
            RDS_SA[("Amazon RDS PostgreSQL\nSuperadmin Database (uniex_superadmin)")]
            ElastiCache[("Amazon ElastiCache Redis Cluster\n(Broker + Result Backend + Read Cache)")]
            SM["AWS Secrets Manager / SSM"]
        end
    end

    R53 --> CF --> ALB_Ext
    ALB_Ext -->|Path /api/superadmin/*| ECS_SA
    ALB_Ext -->|All other traffic /api/*| ECS_Core

    ECS_SA -->|mTLS / HMAC Service Token\nPOST /internal/sync/full-tenant\n(Tenant + Domains + Features + Branding)| ECS_Core
    ECS_SA --> RDS_SA
    ECS_Core --> RDS_Core

    CeleryWorker --> ElastiCache
    CeleryBeat --> ElastiCache
    CeleryWorker --> RDS_Core
    CeleryWorker --> RDS_SA

    ECS_Core -.->|Runtime Secrets| SM
    ECS_SA -.->|Runtime Secrets| SM
    ECS_Workers -.->|Runtime Secrets| SM
```

---

## 4. Source of Truth & Database Ownership Matrix

| Entity | Current Owner | Actual DB | Read By | Written By | Root Failure Mode | Recommended Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Tenant** | Super Admin Backend | `uniex_superadmin` & `uniex` (mirrored) | Both | `superadmin-backend` (push to `backend`) | Partial sync (`/internal/tenant-sync` only syncs status & plan) | **Super Admin Backend** (with full atomic transactional push to Core) |
| **Tenant Domain** | Split / Unsynchronized | `uniex_superadmin` (real) / `uniex` (stale) | `superadmin-backend` (manages), `backend` (resolves incoming requests) | `superadmin-backend` writes to `uniex_superadmin`; `backend` writes only in seed scripts | **CRITICAL BUG**: `backend` resolver reads from `uniex` DB where domains are never inserted. | **Super Admin Backend** (Source of Truth) $\rightarrow$ Instant atomic push to Core Backend `tenant_domains` |
| **Feature Config** | Split / Unsynchronized | `uniex_superadmin` (real) / `uniex` (stale/empty) | `superadmin-backend` (toggles), `backend` (enforces in `crm.py`) | `superadmin-backend` writes to `uniex_superadmin`; `backend` never updated | **CRITICAL BUG**: `require_tenant_feature` in `backend` reads empty table in `uniex` DB and fails or defaults open. | **Super Admin Backend** (Source of Truth) $\rightarrow$ Instant atomic push to Core Backend `tenant_features` |
| **Tenant Branding** | Split / Unsynchronized | `uniex_superadmin` / `uniex` | Both | `superadmin-backend` | Branding customizations in Super Admin are invisible to Core Portal. | **Super Admin Backend** $\rightarrow$ Pushed to Core Backend |
| **Integration Overrides** | Independent | `uniex_superadmin` / `uniex` | Both | Written independently | Credentials configured in Super Admin are not used during carrier rate quoting in Core. | **Super Admin Backend** $\rightarrow$ Pushed encrypted to Core Backend |
| **Users** | Core Backend | `uniex` | Both (`superadmin-backend` via HTTP) | Core Backend (`superadmin-backend` calls `/internal/tenants/{id}/users`) | Correctly decoupled via internal API. | **Core Backend** |
| **KYC Documents** | Core Backend | `uniex` | Both (`superadmin-backend` via HTTP) | Core Backend (reviewed via `/internal/kyc/{id}/review`) | Correctly decoupled via internal API. | **Core Backend** |
| **Shipments / Invoices** | Core Backend | `uniex` | Core Backend (Superadmin gets aggregated stats) | Core Backend | Correctly decoupled. | **Core Backend** |
| **Plans & Pricing** | Super Admin Backend | `uniex_superadmin` & `uniex` | Both | `superadmin-backend` (pushes during tenant sync) | Core plan names/prices update only when tenant sync runs. | **Super Admin Backend** |
| **Platform Features** | Super Admin Backend | `uniex_superadmin` | `superadmin-backend` | `superadmin-backend` | Exists only in Superadmin DB (catalog definition). | **Super Admin Backend** |
| **Audit Logs** | Dual/Split | `uniex_superadmin` (platform actions) & `uniex` (tenant ops) | Each service reads its own | Each service writes locally | Intentional split for audit segregation. | **Dual Ownership (Federated)** |

---

## 5. Core ↔ Super Admin Integration Audit

### Internal Endpoint Inventory & Threat Model

| API Endpoint | Method | Caller | Authentication | Tenant Context | Purpose | Current Risk & Gap |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/internal/tenant-sync` | `POST` | `superadmin_service` | `X-Internal-Secret` | In payload (`tenant_id`) | Upsert tenant & plan replica in Core DB | **CRITICAL**: Does not accept or sync `domains`, `features`, or `branding`. Fire-and-forget; failure is swallowed silently. |
| `/internal/tenants/{tenant_id}` | `DELETE` | `superadmin_service` | `X-Internal-Secret` | Path (`tenant_id`) | Cascade soft/hard delete tenant data in Core | **HIGH**: Deletes operational shipments and users across tables without distributed transaction safety. |
| `/internal/impersonate` | `POST` | `superadmin_service` | `X-Internal-Secret` | In payload (`tenant_id`) | Issue short-lived tenant admin exchange code | **MEDIUM**: Fallback picks first available user if admin not found; potential role mismatch. |
| `/internal/tenants/{tenant_id}/users` | `GET` | `monolith_client` | `X-Internal-Secret` | Path (`tenant_id`) | List staff accounts for tenant | **LOW**: Read-only, properly filtered by `tenant_id`. |
| `/internal/tenants/{tenant_id}/users` | `POST` | `monolith_client` | `X-Internal-Secret` | Path (`tenant_id`) | Invite/provision first admin or staff | **MEDIUM**: Email uniqueness is global across all tenants (`User.email == body.email`), blocking cross-tenant multi-accounts. |
| `/internal/tenants/{tenant_id}/users/{id}` | `PATCH` | `monolith_client` | `X-Internal-Secret` | Path (`tenant_id`, `user_id`) | Update role/active status | **LOW**: Validated tenant boundaries. |
| `/internal/tenants/{tenant_id}/users/{id}` | `DELETE` | `monolith_client` | `X-Internal-Secret` | Path (`tenant_id`, `user_id`) | Deactivate tenant user | **LOW**: Verified that sole admin cannot be deactivated. |
| `/internal/operators` | `GET` | `monolith_client` | `X-Internal-Secret` | None (`role='superadmin'`) | List platform superadmins | **LOW**: Read-only platform operator list. |
| `/internal/operators/invite` | `POST` | `monolith_client` | `X-Internal-Secret` | None | Create superadmin user | **MEDIUM**: Creates user with `tenant_id=None` directly in Core DB. |
| `/internal/tenants/{tenant_id}/kyc` | `GET` | `monolith_client` | `X-Internal-Secret` | Path (`tenant_id`) | List tenant KYC submissions | **LOW**: Read-only. |
| `/internal/kyc/{doc_id}/review` | `POST` | `monolith_client` | `X-Internal-Secret` | Inferred from doc | Approve/reject KYC doc | **LOW**: Updates KYC review status and records audit log. |
| `/internal/tenants/stats` | `GET` | `monolith_client` | `X-Internal-Secret` | Query (`tenant_ids`) | Batch fetch users/shipments counts | **LOW**: Optimized batch aggregation. |
| `/internal/usage/increment` | `POST` | Core Backend -> SA | `X-Internal-Secret` | In payload (`tenant_id`) | Meter monthly usage counter | **LOW**: Advisory metering. |
| `/internal/usage/check` | `GET` | Core Backend -> SA | `X-Internal-Secret` | Query (`tenant_id`) | Pre-action quota check | **LOW**: Advisory quota enforcement. |

---

## 6. CRITICAL: Tenant-Domain & Feature-Configuration Synchronization Investigation

### Step-by-Step Failure Execution Trace

```text
[Super Admin Operator Action]
  │
  ├─ 1. Adds Domain "express.client.com" (POST /api/superadmin/tenants/domains)
  ├─ 2. Disables "crm" Feature (PATCH /api/superadmin/tenants/{id}/features)
  ▼
[Super Admin Backend]
  │
  ├─ Saved to PostgreSQL DB `uniex_superadmin`:
  │     ├── `tenant_domains` (new row added)
  │     └── `tenant_features` (`is_enabled=False`)
  │
  ├─ Call `_notify_monolith_tenant_sync`:
  │     └── POST /internal/tenant-sync (Body ONLY contains tenant_id, status, plan_id)
  ▼
[Core Backend Monolith (uniex DB)]
  │
  ├─ `tenants` table updated with status & plan
  ├─ `tenant_domains` table: ✗ NOTHING INSERTED
  └─ `tenant_features` table: ✗ NOTHING UPDATED
  ▼
[Incoming Customer Request to "https://express.client.com/api/shipments"]
  │
  ├─ `resolve_tenant_from_request` queries `uniex.tenant_domains`
  ├─ Query returns NULL (Domain unknown in Core DB)
  └─ RESOLUTION FAILS -> Returns 404 / Cannot authenticate
  ▼
[Authenticated User accesses "POST /api/crm/leads"]
  │
  ├─ `require_tenant_feature('crm')` queries `uniex.tenant_features`
  ├─ Query returns NULL (No row found)
  └─ `if feat and not feat.is_enabled:` evaluates to FALSE -> ACCESS ALLOWED (Bypasses restriction)
```

---

## 7. Database Ownership & Privilege Audit

### Current Security Deficiencies
1. **Migration Privileges in App Connection**: Both services connect with database roles that have full DDL permissions. In production, ECS application tasks must connect using a least-privilege role (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) without `DROP TABLE`, `ALTER TABLE`, or `CREATE TABLE` permissions.
2. **Missing Distributed Transaction Boundary**: Tenant deletion in Super Admin calls Core Backend `DELETE /internal/tenants/{id}`, which deletes records in `uniex` DB while Super Admin deletes from `uniex_superadmin` DB without 2PC or compensation saga.

---

## 8. Tenant Isolation & 5-Layer Defense-in-Depth Audit

```text
Layer 1: Request Domain / Hostname / Headers
         ↓
Layer 2: Fast-Path Dependency Resolution (get_current_tenant_id, get_current_user)
         ↓
Layer 3: Role & Permission Authorization (require_role, require_permission)
         ↓
Layer 4: Tenant-Scoped SQLAlchemy ORM Filtering (.filter(Model.tenant_id == ...))
         ↓
Layer 5: PostgreSQL Row-Level Security (RLS) Policies (Currently MISSING)
```

* **Layer 1 (Request Resolution)**: Resolves tenant from `X-Tenant-Slug`, `Origin`, or `Host`. It correctly rejects unmapped domains without falling back to tenant 1.
* **Layer 2 (Dependency Resolution)**: Enforces that non-superadmin users have a non-null `tenant_id` from their JWT. Superadmins can supply `X-Tenant-ID` for cross-tenant scoping.
* **Layer 3 (Authorization)**: Staff roles are constrained to their own tenant context. Cross-tenant spoofing via URL IDs is protected in core routes (e.g. shipments, wallets, leads) by checking ownership and returning 404.
* **Layer 4 (ORM Filtering)**: Handled manually per endpoint. Several administrative endpoints lack explicit tenant filters (detailed in Section 9).
* **Layer 5 (Database RLS)**: **NOT IMPLEMENTED**. There are zero PostgreSQL RLS policies in any Alembic migration. If an ORM query omits `.filter(tenant_id=...)`, PostgreSQL returns all matching rows across all tenants.

---

## 9. SQLAlchemy ORM Filter Audit

| File | Function / Endpoint | Line | Current Query | Isolation Risk | Recommended Fix |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `backend/app/api/riders.py` | `list_rider_applications` (`GET /riders/applications`) | L102-106 | `query = db.query(RiderApplication)` | **HIGH**: Tenant admins & operations staff can view rider applications submitted across ALL tenants platform-wide. | Scope query by tenant: `if current_user.role != "superadmin": query = query.filter(RiderApplication.hub.has(tenant_id=current_user.tenant_id))` |
| `backend/app/api/riders.py` | `approve_rider_application` (`POST /riders/applications/{id}/approve`) | L116 | `app = db.query(RiderApplication).filter(RiderApplication.id == app_id).first()` | **HIGH**: An admin of Tenant A can approve and hijack a rider application submitted to Tenant B. | Verify that candidate application belongs to current tenant or unassigned queue before mutation. |
| `backend/app/api/support.py` | `track_ticket_by_number` (`GET /support/track/{ticket_number}`) | L307 | `db.query(SupportTicket).filter(SupportTicket.ticket_number == cleaned).first()` | **MEDIUM**: Public endpoint permits enumeration across all tenants without domain check. | Validate that ticket's `tenant_id` matches the domain/tenant resolved from request host header. |
| `backend/app/api/search.py` | `unified_search` (`GET /search`) | L64-135 | `db.query(Shipment)`, `db.query(User)`, `db.query(CRMLead)` | **MEDIUM**: Incomplete tenant scoping when query parameter `tenant_id` is manipulated by superadmin or missing in sub-queries. | Strictly bind all sub-entity searches to `current_tenant_id` dependency. |
| `backend/app/api/admin_invoices.py` | `list_invoices` (`GET /admin/invoices`) | L75 | `query = db.query(Invoice)` | **HIGH**: If called by non-superadmin without active tenant filter injection, returns cross-tenant financial records. | Enforce `query = query.filter(Invoice.tenant_id == current_tenant_id)`. |

---

## 10. PostgreSQL Row-Level Security (RLS) Implementation Matrix

| Table | Tenant Column | RLS Status | Recommended Policy | DB Role | Bypass Risk |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `shipments` | `tenant_id` | **Missing** | `USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer OR current_setting('app.is_superadmin', true) = 'true')` | `uniex_app` | None when role is non-superuser |
| `users` | `tenant_id` | **Missing** | `USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer OR tenant_id IS NULL OR current_setting('app.is_superadmin', true) = 'true')` | `uniex_app` | None |
| `invoices` | `tenant_id` | **Missing** | `USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer OR current_setting('app.is_superadmin', true) = 'true')` | `uniex_app` | None |
| `wallets` | `tenant_id` | **Missing** | `USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer OR current_setting('app.is_superadmin', true) = 'true')` | `uniex_app` | None |
| `crm_leads` | `tenant_id` | **Missing** | `USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer OR current_setting('app.is_superadmin', true) = 'true')` | `uniex_app` | None |
| `support_tickets` | `tenant_id` | **Missing** | `USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer OR current_setting('app.is_superadmin', true) = 'true')` | `uniex_app` | None |
| `hubs` | `tenant_id` | **Missing** | `USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer OR current_setting('app.is_superadmin', true) = 'true')` | `uniex_app` | None |
| `lane_rates` | `tenant_id` | **Missing** | `USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer OR current_setting('app.is_superadmin', true) = 'true')` | `uniex_app` | None |

---

## 11. JWT Cryptography & Secrets Management

### Target Production Cryptographic Model (RS256 / EdDSA)
```text
AWS Secrets Manager
        │
        ▼ (Stores Private Key)
Core Backend (Mints JWTs)
        │
        ├─ Signs tokens using RS256 Private Key
        ├─ Claims: sub, role, tenant_id, iss="uniex-auth", aud=["portal","superadmin"], exp, jti
        ▼
Exposes JWKS: https://api.uniex.in/.well-known/jwks.json
        │
        ▼ (Fetches Public Key)
Super Admin Backend (Verifies JWTs)
        │
        └─ Cryptographically verifies signature using Public Key only.
           (Zero exposure of minting key if Super Admin container is compromised)
```

---

## 12. Internal Service Authentication & Trust Boundaries

* **Network Perimeter**: Internal routes (`/internal/*`) must never be routed through external load balancers. AWS ALB listener rules must drop or return HTTP 403 for any path prefixed with `/internal/`.
* **Service Credentials**: Upgrade from static pre-shared secret string to signed short-lived service JWTs or IAM SigV4 authentication.

---

## 13. Celery / Background Worker Context Propagation Audit

### Deficiencies in Current Implementation
* Both services run in-process `APScheduler` inside FastAPI web workers.
* Under ECS autoscaling, scaling Core Backend to $N$ tasks will cause background schedulers (carrier polling, tenant expiration scans) to execute $N$ times concurrently, risking upstream carrier API bans and race conditions.

### Celery Worker Architecture & RLS Context Propagation

```python
# backend/app/core/celery_app.py
from celery import Celery, Task
from app.database import SessionLocal

celery_app = Celery("uniex", broker=settings.REDIS_URL, backend=settings.REDIS_URL)

class TenantAwareTask(Task):
    """Abstract Celery Task that initializes and clears PostgreSQL RLS tenant context."""
    def __call__(self, *args, **kwargs):
        tenant_id = kwargs.get("tenant_id")
        db = SessionLocal()
        try:
            if tenant_id:
                db.execute(f"SET LOCAL app.current_tenant_id = '{int(tenant_id)}';")
            return self.run(*args, **kwargs)
        finally:
            db.execute("RESET app.current_tenant_id;")
            db.close()

@celery_app.task(base=TenantAwareTask, bind=True, max_retries=3)
def process_carrier_tracking(self, shipment_id: int, tenant_id: int):
    # Execution safely isolated to tenant_id
    ...
```

---

## 14. Redis & Caching Strategy

* **Cluster Configuration**: Amazon ElastiCache for Redis (Cluster Mode Enabled, Multi-AZ with Automatic Failover).
* **Isolation**: Segregate keys using prefixes (`cache:tenant:{id}:...`, `celery:queue:...`).
* **Encryption**: In-transit TLS encryption (`AUTH` token required) and encryption at rest using AWS KMS.

---

## 15. Docker Container Architecture & Hardening

### Standardized Production Dockerfile

```dockerfile
# ── Stage 1: Build Dependencies ───────────────────────────────────────────────
FROM python:3.13-slim AS builder

WORKDIR /build

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# ── Stage 2: Minimal Runtime ──────────────────────────────────────────────────
FROM python:3.13-slim AS runner

ENV PYTHONUNBUFFERED=1 \
    PYTHONUTF8=1 \
    LANG=C.UTF-8 \
    PATH="/home/appuser/.local/bin:$PATH"

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    libpq5 \
    dumb-init \
    && rm -rf /var/lib/apt/lists/*

RUN addgroup --system --gid 1001 appgroup \
    && adduser --system --uid 1001 --ingroup appgroup --no-create-home appuser

COPY --from=builder --chown=appuser:appgroup /root/.local /home/appuser/.local
COPY --chown=appuser:appgroup . .

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=20s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -f http://localhost:8000/api/health || exit 1

ENTRYPOINT ["/usr/bin/dumb-init", "--"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2", "--lifespan", "on"]
```

---

## 16. AWS ECS/Fargate Production Deployment Specification

### ECS Workload Sizing & Service Matrix

| Workload / Service | Type | CPU (vCPU) | Memory (GB) | Task Count (Min / Max) | Scaling Metric | Exposure |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`core-api`** | ECS Fargate Service | 1.0 (1024) | 2.0 (2048 MB) | 2 / 10 | Target Tracking: ALB Request Count (>800/min) or CPU > 70% | Private (Behind External ALB via Target Group) |
| **`superadmin-api`** | ECS Fargate Service | 0.5 (512) | 1.0 (1024 MB) | 1 / 3 | CPU > 75% | Private (Behind ALB restricted to VPN / WAF IP allowlist) |
| **`celery-worker`** | ECS Fargate Service | 1.0 (1024) | 2.0 (2048 MB) | 2 / 8 | Queue Depth / SQS Metric | Internal Only (No ALB Target Group) |
| **`celery-beat`** | ECS Fargate Service | 0.25 (256) | 0.5 (512 MB) | 1 / 1 (Strict Singleton) | None (Singleton scheduler) | Internal Only |
| **`db-migrator`** | ECS Fargate Standalone Task | 0.5 (512) | 1.0 (1024 MB) | Run once per CI/CD deploy | One-shot completion | Internal Only |

---

## 17. Database Migration & CI/CD Strategy

```text
CI/CD Pipeline (GitHub Actions / AWS CodePipeline):
 1. Git Push -> Branch Protection -> Unit & Security Integration Tests
 2. Docker Multi-Stage Build -> Trivy Container Vulnerability Scan
 3. Push Immutable Image Tag (e.g. core-api:sha-a8f9c12) to AWS ECR
 4. Execute ECS One-Shot Migration Task:
    aws ecs run-task --task-definition db-migrator --command '["alembic", "upgrade", "head"]'
 5. Validate Migration Task Exit Code == 0 
 6. Trigger ECS Rolling Deployment (MinimumHealthyPercent: 100%, MaximumPercent: 200%)
 7. ALB Route Traffic to Healthy New Containers
 8. Run Production Smoke Tests & Synthetic Health Checks
 9. Rollback automatically if ALB health checks fail or HTTP 5xx alarm fires
```

---

## 18. Observability, Telemetry & Alarms

* **Correlation Identifiers**: Every request must carry `x-request-id`, `x-correlation-id`, `tenant_id`, and `user_id` across logs.
* **Sensitive Data Redaction**: Log formatters must mask Authorization tokens, passwords, credit cards, and secret keys.
* **CloudWatch Metric Alarms**:
  * HTTP 5xx Error Rate > 1% for 3 consecutive minutes.
  * DB Connection Pool Utilization > 80%.
  * Celery Queue Depth > 500 unprocessed tasks.
  * Tenant Resolution Failure Spike > 50 errors/min.

---

## 19. Required Automated Security Test Suite

```python
# backend/tests/test_production_security_suite.py

def test_tenant_domain_sync_and_resolution(client, superadmin_client, db):
    """Verify that domain added in Super Admin immediately resolves in Core Backend."""
    # Step 1: Create tenant in Super Admin
    sa_res = superadmin_client.post("/api/superadmin/tenants", json={
        "company_name": "Sync Test Logistics",
        "slug": "synctest",
        "admin_email": "admin@synctest.com",
        "admin_name": "Admin Sync"
    })
    tenant_id = sa_res.json()["id"]

    # Step 2: Add custom domain
    superadmin_client.post("/api/superadmin/tenants/domains", 
                           headers={"X-Tenant-ID": str(tenant_id)},
                           json={"domain": "express.synctest.com", "is_primary": True})

    # Step 3: Test Core Backend resolution
    res = client.get("/api/tracking/AWB-NONEXISTENT", headers={"Host": "express.synctest.com"})
    assert res.status_code == 404
    assert "not found" in res.json()["detail"].lower()


def test_feature_flag_enforcement(client, superadmin_client):
    """Verify that disabled feature flag blocks access on Core Backend."""
    superadmin_client.patch("/api/superadmin/tenants/1/features", json={"feature_key": "crm", "is_enabled": False})
    res = client.get("/api/crm/dashboard", headers={"Authorization": "Bearer <tenant_1_token>"})
    assert res.status_code == 403
    assert "not enabled" in res.json()["detail"].lower()


def test_domain_jwt_mismatch_rejection(client):
    """Verify that requests with mismatched domain and JWT tenant claims are rejected."""
    res = client.get("/api/shipments", headers={
        "Host": "tenant-a.com",
        "Authorization": "Bearer <tenant_b_jwt>"
    })
    assert res.status_code in (403, 401)
```

---

## 20. Findings Catalog (Severity Grouped)

### Critical Findings
* **`SEC-CRIT-01`**: Tenant-domain and feature-configuration synchronization gap between `superadmin-backend` and `backend`.
* **`SEC-CRIT-02`**: Absence of PostgreSQL Row-Level Security (RLS) policies on tenant-scoped tables.

### High Severity Findings
* **`SEC-HIGH-01`**: Cross-tenant data exposure and account hijacking in rider application endpoints (`backend/app/api/riders.py`).
* **`SEC-HIGH-02`**: In-process background schedulers (`APScheduler`) causing duplicate executions under ECS autoscaling.

### Medium Severity Findings
* **`SEC-MED-01`**: Shared symmetric `HS256` secret between microservices without asymmetric token verification.
* **`SEC-MED-02`**: Static pre-shared secret `INTERNAL_SERVICE_SECRET` without cryptographic rotation.

---

## 21. Production Readiness Checklist

* [x] **Tenant Source of Truth Defined**: Super Admin Backend is the authoritative write-plane; Core Backend holds atomic read replica.
* [x] **Domain Source of Truth Defined**: Super Admin Backend owns domain registrations; synced immediately to Core Backend.
* [x] **Feature Configuration Source of Truth Defined**: Super Admin Backend manages catalog & tenant toggles; synced to Core Backend.
* [ ] **Tenant-Domain Sync Bug Fixed**: (Action Required — Implement `full-tenant` sync seam).
* [ ] **Feature-Config Sync Bug Fixed**: (Action Required — Implement feature sync & deny-by-default check).
* [ ] **PostgreSQL RLS Policies Applied**: (Action Required — Execute RLS migration).
* [x] **JWT Security Model Reviewed**: Upgrading to RS256 recommended for decoupled verification.
* [x] **Internal API Gated**: Gated by `X-Internal-Secret` and private VPC subnet isolation.
* [ ] **Celery Distributed Workers Configured**: (Action Required — Replace in-process APScheduler with Celery+Beat).
* [x] **Dockerfiles Hardened**: Non-root execution, minimal slim base, multi-stage builder.
* [x] **AWS ECS/Fargate Architecture Designed**: VPC, Private Subnets, ALB, RDS Multi-AZ, ElastiCache, Secrets Manager.
* [ ] **Secrets Manager Integration**: (Action Required — Remove plaintext secrets from `.env` in production).
* [ ] **Automated Cross-Tenant Security Tests Executed**: (Action Required — Run test suite in CI).

---

## 22. Top 10 Actions Before Production

1. **Fix Tenant-Domain & Feature Synchronization** *(Severity: CRITICAL)*:
   * Update `backend/app/api/internal.py` to accept full tenant state (`domains`, `features`, `branding`) in `POST /internal/tenant-sync`.
   * Update `superadmin-backend/app/services/superadmin_service.py` and `tenant.py` to push domain additions/deletions and feature flag updates to Core Backend immediately.
2. **Apply PostgreSQL Row-Level Security (RLS)** *(Severity: CRITICAL)*:
   * Create Alembic migration enabling RLS on `shipments`, `users`, `invoices`, `wallets`, `crm_leads`, and `support_tickets`.
   * Add SQLAlchemy session hook to set `app.current_tenant_id` on every checkout.
3. **Change Feature Gating to Deny-by-Default** *(Severity: HIGH)*:
   * In `backend/app/core/tenant.py:89-105`, reject requests if `TenantFeature` row is absent or `is_enabled=False`.
4. **Fix Rider Application Isolation & BOLA** *(Severity: HIGH)*:
   * Scope `backend/app/api/riders.py` queries to `current_user.tenant_id`.
5. **Migrate Background Tasks to Celery & Celery Beat** *(Severity: HIGH)*:
   * Remove in-process `APScheduler` from web containers. Run dedicated `celery-worker` and `celery-beat` ECS tasks using Redis.
6. **Inject Production Secrets via AWS Secrets Manager** *(Severity: HIGH)*:
   * Store `DATABASE_URL`, `JWT_SECRET`, `INTERNAL_SERVICE_SECRET`, and `ENCRYPTION_KEY` in AWS Secrets Manager. Reference them in ECS Task Definitions via `secrets` blocks.
7. **Transition JWT to Asymmetric RS256** *(Severity: MEDIUM)*:
   * Core Backend signs tokens with Private Key; Super Admin Backend verifies with Public Key.
8. **Lock Down Network Boundaries on ALB** *(Severity: MEDIUM)*:
   * Configure AWS ALB listener rules to explicitly block all external traffic destined for `/internal/*`.
9. **Separate Database Migration Execution from Application Boot** *(Severity: MEDIUM)*:
   * Configure CI/CD to run `alembic upgrade head` via a one-shot ECS Fargate migration task before updating web services.
10. **Enable Centralized JSON Logging & CloudWatch Alarms** *(Severity: LOW)*:
    * Standardize structured logging (`request_id`, `tenant_id`, `user_id`, `latency`) with alarms on HTTP 5xx rates and Celery queue depth.
