# ICMS Standard: SaaS Subscription Plans, Modular Plugins & Tenant Onboarding

**Document Reference:** `ICMS-DOC-2026-SUB-V2`  
**Edition:** ICMS Standard (Pure Deterministic Enterprise Logistics ERP — Zero-AI Baseline)  
**System Architecture:** Multi-Tenant PostgreSQL Row-Level Security (RLS) with Fail-Closed Feature Entitlements  
**Published Date:** November 1, 2026  
**Compiled PDF Specification:** [`docs/ICMS_STANDARD_SUBSCRIPTION_PLANS_AND_MOBILE_APPS.pdf`](./ICMS_STANDARD_SUBSCRIPTION_PLANS_AND_MOBILE_APPS.pdf)

---

## 1. Executive Summary & Commercial Philosophy

The International Courier Management System (**ICMS Standard**) is an enterprise multi-tenant software-as-a-service (SaaS) platform engineered specifically for domestic and cross-border express courier operators, freight forwarders, and 3PL logistics networks.

### Core Architecture: 100% Pure Deterministic Software
ICMS Standard is built with **zero dependencies on artificial intelligence (AI) agents, non-deterministic large language models (LLMs), or probabilistic heuristics**:
* **Financial & Billing Integrity**: Volumetric weight calculations ($L \times W \times H / 5000$), weight slab breakups, remote area surcharges (RAS), and fuel surcharges require exact decimal arithmetic.
* **Customs Compliance**: Harmonized System (HS) code classification and commercial invoice generation require binary regulatory compliance.
* **Sub-Millisecond Response Times**: Sorting hub barcode scanning operations achieve $<35\,\text{ms}$ latency without external LLM roundtrips.
* **Absolute Auditability**: Every state transition from `booked` to `delivered` is cryptographically linked to an authenticated user ID, a timestamp, and an immutable audit log.
* **Cost Predictability**: Pure software eliminates token fees, preserving SaaS operating margins as volume scales from hundreds to millions of shipments.

---

## 2. Comprehensive 6-Step Tenant Onboarding Lifecycle

### 2.1. Visual Representation: Automated Onboarding Pipeline

```mermaid
flowchart TD
    subgraph Step1["Step 1: Workspace Provisioning"]
        A1["Tenant Signup Form"] --> A2["Generate UUID & Slug"]
        A2 --> A3["Provision PostgreSQL RLS Boundary"]
        A3 --> A4["Default Plan Quotas Applied"]
    end

    subgraph Step2["Step 2: Legal & Tax Setup"]
        B1["Input GSTIN / VAT / Tax ID"] --> B2["Verify IEC Import/Export Code"]
        B2 --> B3["S3 KYC Document Vault (PAN/Docs)"]
    end

    subgraph Step3["Step 3: Hubs & Postal Coverage"]
        C1["Define Origin & Gateway Hubs"] --> C2["Map Last-Mile Delivery Stations"]
        C2 --> C3["Import Pincode & RAS Coverage Matrix"]
    end

    subgraph Step4["Step 4: Rate Cards & Carrier UCL"]
        D1["Set Volumetric Divisor (L*W*H/5000)"] --> D2["Define Weight Breaks & Zone Slabs"]
        D2 --> D3["Configure Carrier Credentials (DHL, FedEx, UPS)"]
    end

    subgraph Step5["Step 5: Staff Provisioning & RBAC"]
        E1["SuperAdmin / Owner Profile"] --> E2["Hub Operations Managers"]
        E2 --> E3["Field Riders (Mobile Run-Sheet)"]
        E3 --> E4["Billing & Support Agents"]
    end

    subgraph Step6["Step 6: Edge Domain & White-Label"]
        F1["CNAME: portal.courier.com"] --> F2["Caddy On-Demand Auto TLS"]
        F2 --> F3["Branded Portal & Vector Labels"]
    end

    Step1 --> Step2
    Step2 --> Step3
    Step3 --> Step4
    Step4 --> Step5
    Step5 --> Step6
```

### 2.2. Detailed Stage Breakdown

#### Step 1: Workspace Provisioning & Security Isolation
* **Tenant Profile Initialization**: Generates a cryptographic UUID and unique slug (e.g., `skyline-express`).
* **PostgreSQL Row-Level Security (RLS)**: Enforces physical database partition isolation via:
  ```sql
  SET LOCAL app.current_tenant_id = 'tenant-uuid';
  ```
  Guarantees that no tenant can read, modify, or leak another tenant's records, even in the event of an application-level SQL flaw.
* **Ingress Route**: Automatically provisions a default tenant subdomain (e.g., `skyline.uniex.in`).

#### Step 2: Legal Entity, Regulatory Compliance & Tax Setup
* **Tax Identification**: Validates GSTIN (India), VAT/TRN (Middle East / EU), or Federal EIN, enabling automated split GST calculation (CGST, SGST, IGST) on domestic bookings.
* **Import/Export Code (IEC)**: Mandatory verification for international cross-border customs declarations and commercial invoices.
* **Encrypted KYC Repository**: Dedicated Amazon S3 private storage bucket with pre-signed upload URLs for company incorporation certificates, PAN cards, and customs broker credentials.

#### Step 3: Logistics Hubs, Sorting Topology & Postal Coverage
* **Gateway Hubs**: Primary facilities where consignments are collected, dimensioned, screened, and sealed into Master Bags.
* **Delivery Stations**: Last-mile local branches managing rider run-sheets, Cash-on-Delivery (COD) reconciliation, and doorstep handovers.
* **Coverage Matrix Engine**: Ingests serviceable postal codes, remote area surcharge (RAS) zones, and COD delivery pin-code boundaries.

#### Step 4: Universal Carrier Lane (UCL) & Rate Card Engine
* **Volumetric Divisor Rules**: Configured per freight type ($5000\,\text{cm}^3/\text{kg}$ for international air express; $4000\,\text{cm}^3/\text{kg}$ for domestic surface).
* **Zone & Weight Break Matrices**: Origin-destination rate matrices (Zone A through Zone H) with non-linear weight break tiers ($0.5\,\text{kg}$, $1.0\,\text{kg}$, $5.0\,\text{kg}$, $>50\,\text{kg}$).
* **Dynamic Surcharges**: Percentage-based fuel index and emergency security surcharges automatically calculated on base freight.
* **Carrier Gateway Connectivity**: Encrypted credential storage for integrated aggregators and carriers (DHL XML-PI, FedEx Web Services, Aramex).

#### Step 5: Multi-Tenant RBAC & Staff Provisioning
* **SuperAdmin / Organization Owner**: Full platform control, billing management, and audit logs.
* **Hub Operations Manager**: Bagging, dispatch manifesting, scale weight verification, and transit tracking.
* **Field Pickup & Delivery Executive (Rider)**: Restricted to mobile run-sheet, contactless e-POD, and doorstep Cash OTP collection.
* **Commercial Billing Officer**: Corporate credit limits, consolidated B2B billing, and tax reports.
* **Support Agent**: Read-only tracking lookup and ticket management.

#### Step 6: Edge Routing & Custom White-Label Domain
* **DNS Ingress**: The tenant points a CNAME (e.g., `portal.expresscourier.com`) to the ICMS edge cluster.
* **Automatic TLS**: Caddy edge proxy automatically issues and auto-renews Let's Encrypt / ZeroSSL TLS certificates on-the-fly.
* **Brand Customization**: Custom primary brand palette, company logo, branded customer email templates, and watermark elimination on 4×6 Airway Bills.

---

## 3. SaaS Subscription Plans & Monetization Matrix

### 3.1. Visual Representation: Subscription & Feature Hierarchy

```mermaid
flowchart TD
    subgraph CoreTiers["Core SaaS Subscription Tiers"]
        T1["Starter Plan (₹2,999/mo)<br>500 Shipments • 5 Users • 1 Hub"]
        T2["Professional Plan (₹7,999/mo)<br>5,000 Shipments • 25 Users • 5 Hubs"]
        T3["Enterprise Plan (₹19,999/mo)<br>50,000 Shipments • 200 Users • Unlimited Hubs"]
        T4["Custom Hyper-Scale (Quote)<br>Unlimited Shipments • Dedicated VPC"]
    end

    subgraph NativeMobile["Native Flutter Applications Suite"]
        M1["Customer Mobile App<br>(Web / Flutter Native)"]
        M2["Field Delivery Executive App<br>(Offline SQLite Run-Sheet)"]
    end

    subgraph ModularPlugins["Standalone Software Plugins (Catalog)"]
        P1["MOD-HUB: Advanced Hub Sortation (₹1,999/mo)"]
        P2["MOD-CRM: Corporate B2B Ledger (₹2,499/mo)"]
        P3["MOD-NOTIF: WhatsApp & SMS API (₹1,499/mo)"]
        P4["MOD-LABEL: White-Label Edge Domain (₹2,999/mo)"]
        P5["MOD-PRINT: Direct Thermal ZPL (₹999/mo)"]
        P6["MOD-FIN: Branch COD Reconciliation (₹1,999/mo)"]
        P7["MOD-API: Developer REST API (₹3,499/mo)"]
    end

    subgraph CapacityGuard["Metered Capacity & Overage"]
        O1["Normal (<80% Usage)"]
        O2["Warning (80%-99% Usage)"]
        O3["Overage Active (>=100% Usage)<br>Non-Blocking Micro-Surcharge"]
    end

    T1 --> M1
    T2 --> M1 & M2
    T3 --> M1 & M2 & ModularPlugins
    T4 --> M1 & M2 & ModularPlugins
    CoreTiers --> CapacityGuard
```

---

### 3.2. Detailed Subscription Plans Matrix

| Commercial & Technical Attribute | **Starter Plan** | **Professional (Growth)** | **Enterprise Plan** | **Custom / Hyper-Scale** |
| :--- | :---: | :---: | :---: | :---: |
| **Plan Identifier (`code`)** | `starter` | `growth` / `professional` | `enterprise` | `custom` |
| **Monthly Pricing (INR)** | **₹2,999 / mo** | **₹7,999 / mo** | **₹19,999 / mo** | **Custom Quote** |
| **Annual Pricing (-15% Discount)** | **₹30,590 / yr** | **₹81,590 / yr** | **₹2,03,990 / yr** | **Custom Contract** |
| **Target Logistics Operator** | Boutique single-hub couriers & city startups | Multi-branch regional logistics operators | National / multi-country cross-border networks | Hyper-scale 3PLs & carrier aggregators |
| **Monthly Included Shipments** | **500** shipments/mo | **5,000** shipments/mo | **50,000** shipments/mo | **Unlimited / Negotiated** |
| **Included Staff User Seats** | **5** users | **25** users | **200** users | **Unlimited** |
| **Active Customer Profiles** | **1,000** accounts | **10,000** accounts | **100,000** accounts | **Unlimited** |
| **Branch / Sorting Hubs** | **1** Origin Hub | **Up to 5** Hubs/Stations | **Unlimited** Hubs | **Dedicated Multi-Region VPC** |
| **API Throughput Limit** | 60 RPM | 300 RPM | 1,200 RPM | Dedicated Queue / Unlimited |
| **AWB Thermal Label Engine** | Standard 4×6 PDF | Batch 4×6 PDF | High-Speed ZPL II & EPL | Custom Formats & Streams |
| **Customer Mobile App** | Responsive Web Portal | Native Flutter App | White-Labeled Flutter App | Dedicated Store Build |
| **Field Delivery Mobile App** | Web Run-Sheet | Native Flutter App | Native Offline SQLite App | Custom Fleet Application |
| **Custom White-Label Domain** | Optional Add-on | Optional Add-on | Included | Multi-Domain Edge Ingress |
| **Service Level Agreement (SLA)**| 99.0% (Best Effort) | 99.5% (Business Hours) | 99.9% (24/7 Production) | 99.99% (Dedicated Line) |
| **Support Turnaround Time** | 24 Hours (Email) | 4 Hours (Priority Ticket) | 30 Mins (Dedicated AM) | 15 Mins Hotline |

---

### 3.3. Tier-by-Tier In-Depth Specification

#### Starter Plan (`starter` — ₹2,999 / mo)
* **Target Audience**: Single-branch express couriers, airport cargo booking desks, and local parcel delivery startups.
* **Core Functionality**:
  * Single-branch counter booking with automatic volumetric weight computation.
  * Excel Rate Matrix integration for domestic and primary international lanes (US, UK, EU, UAE, CA, AU, SG).
  * Standard 4×6 inch vector PDF Airway Bill (AWB) generation with Code-128 barcodes.
  * Public shipment tracking portal via booking number or AWB.
  * GST-compliant tax invoicing and customer receipt PDF downloads.
* **Constraints**: Capped at 1 hub station, 5 staff users, and 500 shipments/mo. Custom white-label domains and direct raw thermal ZPL streaming require add-ons or plan upgrade.

#### Professional / Growth Plan (`growth` — ₹7,999 / mo)
* **Target Audience**: Expanding courier enterprises managing multiple pickup hubs, delivery dispatch stations, and corporate clients.
* **Core Functionality**:
  * **Multi-Branch Topology**: Up to 5 sorting hubs and last-mile delivery centers with localized run-sheet generation.
  * **Universal Carrier Lane (UCL)**: Multi-carrier rate comparison and carrier routing.
  * **Native Flutter Mobile Suite**: Full access to native iOS & Android Customer Portal and Field Delivery Executive applications.
  * **Batch Label Operations**: Multi-AWB thermal printing and bulk manifest PDF generation.
  * **Cash & COD Ledger**: Cash-on-pickup and cash-on-delivery tracking with daily cashier reconciliation.
* **Constraints**: Capped at 5 hubs, 25 staff seats, and 5,000 shipments/mo.

#### Enterprise Plan (`enterprise` — ₹19,999 / mo)
* **Target Audience**: High-volume national courier operations, cross-border freight consolidators, and master franchise logistics providers.
* **Core Functionality**:
  * **Unlimited Topological Scope**: Unlimited sorting hubs, transit gateways, and delivery branches across multiple states and countries.
  * **White-Label Edge Domain**: Automated Caddy On-Demand TLS edge proxy (`portal.yourdomain.com`) with complete vendor watermark elimination.
  * **Direct Thermal Printing (ZPL II / EPL)**: Zero-driver streaming to Zebra, TSC, and Citizen industrial label printers over TCP port 9100 or local USB spoolers.
  * **Advanced Hub Sortation**: Barcode Master AWB (MAWB) bagging, cage tracking, and $>1.5\%$ scale weight discrepancy audit alarm.
  * **Developer Webhooks & API**: Full REST API keys, granular RBAC token scopes, and HMAC SHA-256 outbound webhook streaming.
  * **Dedicated Support**: 24/7 uptime SLA (99.9%) and 30-minute response time with a named technical account manager.

#### Custom / Hyper-Scale Tier (Custom Contract)
* **Target Audience**: Multinational 3PL networks, postal services, and high-frequency e-commerce marketplaces handling $>100,000$ shipments monthly.
* **Enterprise Features**: Dedicated multi-region AWS VPC cluster, custom carrier integrations, custom thermal label sizing (e.g., 6×8 inch customs declarations), bespoke ERP integration (SAP, Oracle NetSuite), and 99.99% dedicated SLA.

---

## 4. Usage Metering, Alert Thresholds & Overage Rates

ICMS Standard enforces a **graceful non-blocking capacity model**: customer bookings and sorting dock operations are never rejected or locked when monthly volume quotas are reached.

```
                       ┌───────────────────────────────┐
                       │   Capacity Utilization Check  │
                       └───────────────┬───────────────┘
                                       │
                 ┌─────────────────────┼─────────────────────┐
                 ▼                     ▼                     ▼
             < 80% Cap             80% - 99% Cap          >= 100% Cap
       ┌───────────────────┐ ┌───────────────────┐ ┌───────────────────┐
       │ Status: NORMAL    │ │ Status: WARNING   │ │ Status: OVERAGE   │
       │ Green Banner      │ │ Amber Notice      │ │ Red Metric        │
       │ Standard Billing  │ │ Automated Email   │ │ Overage Metering  │
       └───────────────────┘ └───────────────────┘ └─────────┬─────────┘
                                                             │
                                                             ▼
                                                ┌───────────────────────────┐
                                                │ Bookings Continue Normal  │
                                                │ Measured at Unit Surcharge│
                                                └───────────────────────────┘
```

### 4.1. Surcharge Schedule
* **Shipment Overages**:
  * **Starter Plan**: ₹3.50 per additional shipment
  * **Professional Plan**: ₹2.00 per additional shipment
  * **Enterprise Plan**: ₹1.20 per additional shipment
* **Additional Staff User Seats**: ₹199 per user seat / month (across all plans)
* **Additional Customer Accounts**: ₹500 per block of 5,000 active customer accounts
* **Monthly Reset Cycle**: Quotas reset on the **1st of each calendar month at 00:00:00 UTC**.
* **Automated Capacity Warnings**: System alerts trigger automatically at $80\%$ (informational), $90\%$ (warning), and $100\%$ (overage active) utilization thresholds.

---

## 5. Modular Software Plugins Catalog

Tenants can customize their software stack by toggling modular add-on plugins directly from the Admin Portal (`/plugins`):

| Module Code | Plugin Key | Monthly Fee | Primary Functional Capabilities | Key API Endpoint |
| :---: | :--- | :---: | :--- | :--- |
| **MOD-HUB** | `hub_sortation` | **₹1,999 / mo** | Barcode Master AWB (MAWB) bagging, cage tracking, and $>1.5\%$ scale weight discrepancy audit alarm. | `POST /api/hubs/{id}/bags`<br>`GET /api/hubs/{id}/manifests` |
| **MOD-CRM** | `crm` | **₹2,499 / mo** | Corporate B2B credit contracts, dynamic credit caps, balance lockout guards, and consolidated monthly GST invoices. | `GET /api/crm/ledger`<br>`POST /api/crm/corporate-invoices` |
| **MOD-NOTIF** | `whatsapp_api` | **₹1,499 / mo** | Meta WhatsApp Cloud API and 2Factor SMS gateway for OTP dispatch, doorstep PIN verification, and transit alerts. | `POST /api/notifications/whatsapp`<br>`POST /api/auth/phone/otp/send` |
| **MOD-LABEL** | `custom_branding` | **₹2,999 / mo** | Automated Caddy On-Demand TLS edge proxy, custom CNAME mapping, branded email SMTP, and watermark elimination. | `POST /api/tenant/domain/verify`<br>`PATCH /api/tenant/branding` |
| **MOD-PRINT** | `direct_thermal` | **₹999 / mo** | Direct 4×6 inch ZPL II / EPL barcode code streaming for industrial Zebra, TSC, and Citizen label printers. | `GET /api/shipments/{id}/thermal-zpl`<br>`POST /api/shipments/batch-labels` |
| **MOD-FIN** | `branch_cod_reconciliation` | **₹1,999 / mo** | Multi-branch cashier ledger, rider cash-in-hand tracking, cash handover OTP validation, and daily deposit reconciliation. | `GET /api/cash/my-transactions`<br>`POST /api/cash/handover` |
| **MOD-API** | `developer_webhooks` | **₹3,499 / mo** | Programmatic REST API keys, granular role tokens, and HMAC SHA-256 webhook event streaming for e-commerce platforms. | `POST /api/developer/keys`<br>`POST /api/developer/webhooks` |

---

## 6. Technical Enforcement & Backend Architecture

The subscription plans, usage quotas, and modular plugins are enforced fail-closed at the database and API gateway layers:

### 6.1. Database Schema
* **`plans` table** ([`backend/app/models/tenant.py`](file:///home/ashwin/Beyawned/Uniex/backend/app/models/tenant.py)):
  ```sql
  CREATE TABLE plans (
      id SERIAL PRIMARY KEY,
      name VARCHAR NOT NULL,
      code VARCHAR UNIQUE NOT NULL,      -- starter, growth, enterprise, custom
      price_monthly DOUBLE PRECISION NOT NULL,
      price_yearly DOUBLE PRECISION NOT NULL,
      max_users INTEGER NOT NULL,
      max_shipments_per_month INTEGER NOT NULL,
      max_customers INTEGER NOT NULL,
      features JSONB DEFAULT '[]'::jsonb
  );
  ```
* **`tenants` table**:
  Tracks `plan_id`, `plan_status` (`trial`, `active`, `past_due`, `cancelled`), `custom_features` (active add-on plugins), and `current_period_end`.

### 6.2. Fail-Closed Feature Guardrails (`require_tenant_feature`)
Defined in [`backend/app/core/tenant.py`](file:///home/ashwin/Beyawned/Uniex/backend/app/core/tenant.py):
```python
def require_tenant_feature(feature_key: str):
    """Fail-closed dependency verifying plan or plugin entitlement."""
    def dependency(tenant: Tenant = Depends(get_current_tenant)):
        # 1. Check purchased standalone add-ons
        if feature_key in (tenant.custom_features or []):
            return True
        # 2. Check base subscription plan features
        if tenant.plan and feature_key in (tenant.plan.features or []):
            return True
        # 3. Fail-closed: reject unauthorized requests with HTTP 403
        raise HTTPException(
            status_code=403,
            detail={
                "error": "feature_not_entitled",
                "feature_key": feature_key,
                "message": f"Feature '{feature_key}' requires an upgrade or add-on subscription."
            }
        )
    return dependency
```

### 6.3. Subscription & Plugin Management APIs
* `GET /api/tenant/plan`: Inspect current plan metadata, active quota usage, and capacity percentage.
* `GET /api/tenant/plugins`: List all 7 canonical add-ons with pricing and enablement status.
* `POST /api/tenant/plugins/{plugin_key}/toggle`: Enable or disable an add-on with an immutable audit log.
* `PATCH /api/tenant/plugins/{plugin_key}/config`: Update plugin JSON configuration credentials.

---

## 7. Native Flutter Mobile Applications Integration

The subscription plan matrix governs access to the native Flutter mobile applications suite:

### 7.1. Customer Mobile App (`uniex_customer`)
* **Live Endpoints**:
  * Phone OTP authentication (`POST /auth/phone/otp/send`, `POST /auth/phone/otp/verify`)
  * Real-time rate calculator engine (`POST /pricing/calculate` with live debounce fallback)
  * Booking creation stepper (`POST /shipments`)
  * My shipments feed with 6-point release-gate and document enrichment (`GET /shipments/my-shipments`, `/release-gate`, `/documents`)
  * Public tracking lookup (`GET /shipments/track/{booking_number}`)
  * Support tickets & notification feed (`/support/tickets`, `/notifications`)
* **Entitlement Gate**: Included in Professional and Enterprise tiers; available as responsive web portal for Starter.

### 7.2. Field Delivery Executive App (`delivery_app`)
* **Live Endpoints**:
  * Dynamic 3-bucket run-sheet (`GET /api/field/run-sheet` mapping pickups, station handovers, and deliveries via `RiderBackendMappers`)
  * Doorstep dimension & scale weight verification (`PATCH /api/shipments/{id}/measurements`)
  * Cash-on-Pickup collection & Cash OTP validation (`POST /api/shipments/{id}/verify-cash-otp`)
  * Contactless Proof-of-Delivery (`POST /api/shipments/{id}/pod` with vector signature points, recipient metadata, and manual GPS fallback)
  * Non-Delivery Exception logging (`POST /api/shipments/{id}/ndr` with exact 8 NDR reasons and 6 actions)
  * Cash ledger & station handover (`GET /cash/my-transactions`, `POST /cash/handover`)
* **Offline Resilience**: Integrated SQLite / Drift local action queue ensures riders can scan barcodes, capture e-POD signatures, and verify OTPs with 100% offline continuity.

---

## 8. Invoicing & Billing Lifecycle

1. **14-Day Free Trial**: New organizations initiate on a 14-day free trial on the Starter tier (full features, capped at 100 test shipments).
2. **Prepaid Billing Options**: Tenants select Monthly prepaid billing or Annual prepaid billing (15% discount applied automatically).
3. **Prorated Upgrades**: Mid-cycle upgrades calculate prorated credit for remaining days and immediately expand shipment quotas and staff seats.
4. **GST Tax Compliance**: Invoices generate compliant Tax Invoices featuring 18% GST (CGST+SGST for intra-state, IGST for inter-state) downloadable in PDF format directly from the Tenant Billing console.
