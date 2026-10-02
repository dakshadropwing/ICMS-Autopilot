# UniEx ICMS — Architecture, Role & Lifecycle Overview

## Table of Contents
1. [Plain-Language Executive Summary](#1-plain-language-executive-summary)
2. [High-Level Technical Architecture](#2-high-level-technical-architecture)
3. [Portal & Role Map](#3-portal--role-map)
4. [Domain Glossary & Core Concepts](#4-domain-glossary--core-concepts)
5. [The 12-Stage Shipment Lifecycle State Machine](#5-the-12-stage-shipment-lifecycle-state-machine)

---

## 1. Plain-Language Executive Summary

UniEx International Courier Management System (ICMS) is an enterprise multi-tenant SaaS platform built to manage international express freight from end to end. 

- **For Customers**: It provides a self-service booking portal to estimate shipping costs, schedule doorstep package pickups, submit customs declaration documentation, verify addresses, track shipments in real time, and pay via online cards, UPI, digital wallet, or Pay on Pickup.
- **For Operations & Hub Staff**: It provides a unified command center to assign pickup executives to nearest customer locations, inward packages at local hubs, verify scale weights, generate barcode AWB labels, enforce a 6-point customs and balance release gate, manifest airline bags, allocate international carriers (DHL, FedEx, UPS, Aramex), and track deliveries across global destinations.
- **For Management & Finance**: It calculates automated gross/net margins, GST (18%), linehaul airline carrier costs, rider delivery incentives, and daily P&L reconciliation reports.

---

## 2. High-Level Technical Architecture

The platform is architected as a Turborepo monorepo with separate frontend applications, a high-performance Python FastAPI Core Backend, a Superadmin Management Backend, an SQLite/PostgreSQL relational database, and integrated third-party logistics/payment microservices.

```mermaid
graph TB
    subgraph Client Portals [Frontend Tier - Next.js 16 + React 19]
        CP[Customer Portal<br>apps/unified-portal<br>Port :3000]
        AP[Admin & Ops Portal<br>apps/admin<br>Port :3001]
        SAP[Super Admin Portal<br>apps/super-admin<br>Port :3002]
    end

    subgraph Backend Services [API Tier - FastAPI Python 3.12+]
        CORE[FastAPI Core Backend<br>backend/app<br>Port :8000]
        SABACK[Superadmin Backend<br>superadmin-backend/app<br>Port :8100]
    end

    subgraph Data Stores [Persistence Tier]
        DB[(Primary Relational DB<br>SQLite / PostgreSQL)]
        REDIS[(Redis Cache / Memory Store)]
    end

    subgraph External Integrations [Third-Party Services]
        GEO[Geocoding & Address Service<br>Google Maps / Docker Nominatim :8080]
        RZP[Razorpay Payment Gateway<br>Webhooks + Orders API]
        SMS[SMS & OTP Gateway<br>2Factor / MSG91 / Twilio]
        MAIL[Email Delivery Engine<br>SMTP / SendGrid / SES]
        CARRIERS[Carrier Webhooks & APIs<br>DHL, FedEx, UPS, Aramex]
    end

    CP -->|REST / WebSockets| CORE
    AP -->|REST / WebSockets| CORE
    SAP -->|REST| SABACK

    CORE --> DB
    SABACK --> DB
    CORE --> REDIS

    CORE --> GEO
    CORE --> RZP
    CORE --> SMS
    CORE --> MAIL
    CORE --> CARRIERS
```

---

## 3. Portal & Role Map

UniEx implements strict multi-tenant Role-Based Access Control (RBAC) enforced via JWT bearer tokens and FastAPI security dependencies (`backend/app/core/deps.py::get_current_user`, `backend/app/core/rbac.py`).

| Role ID | Target Portal | Login Route | Authentication Mechanism | Primary Scope & Access Privileges |
|---|---|---|---|---|
| `customer` | Unified Portal (`:3000`) | `/login` | Email/Password or Phone OTP (`/api/auth/token`, `/api/auth/verify-otp`) | Book parcels, view personal shipments, download invoices/labels, manage wallet, submit KYC and support tickets. Isolated to `customer_id == current_user.id`. |
| `admin` | Admin Portal (`:3001`) | `/login` | Email/Password + Optional MFA (`/api/auth/token`) | Full tenant administrative power: pricing rules, staff accounts, financial ledgers, audit trails, and master configuration. |
| `operations` | Admin Portal (`:3001`) | `/login` | Email/Password (`/api/auth/token`) | Daily shipment lifecycle execution: pickup dispatch, inward scanning, re-weighing, release gates, airline manifests, and carrier allocation. |
| `finance` | Admin Portal (`:3001`) | `/login` | Email/Password (`/api/auth/token`) | Invoices, GST tax ledgers, vendor carrier bills, wallet adjustments, Day-End P&L reports, and rider cash reconciliations. |
| `hub_manager` | Admin Portal (`:3001`) | `/login` | Email/Password (`/api/auth/token`) | Station-level hub workspace: rider attendance, parcel inwarding, bag bagging/sealing, and outbound dispatch. |
| `pickup_executive` | Admin Portal (`:3001`) | `/login` | Email/Password + OTP Verification | Doorstep parcel collection run sheet, scale weight entry, photo upload, cash OTP verification, and hub handover. |
| `driver` | Admin Portal (`:3001`) | `/login` | Email/Password | Local delivery run sheet, recipient OTP verification, proof of delivery (POD) capture, and NDR logging. |
| `crm` / `marketing` | Admin Portal (`:3001`) | `/login` | Email/Password | Sales leads, quotation generation, pipeline management, promo coupons, and customer follow-up tasks. |
| `superadmin` | Super Admin (`:3002`)| `/login` | Root Superadmin Credentials (`:8100/api/auth/token`) | Cross-tenant orchestration, tenant provisioning, global carrier licensing, and master platform telemetry. |

---

## 4. Domain Glossary & Core Concepts

- **Master AWB (Air Waybill)**: The internal UniEx unique barcode identifier (e.g. `AWB-261003-1000`) generated at booking and affixed to the package. Tracks the parcel through pickup, hub inwarding, customs, and airline consolidation.
- **Carrier AWB**: The secondary tracking number assigned by international 3PL carrier partners (DHL, FedEx, Aramex) upon final handover (`vendor_allocated`).
- **Hub**: A regional consolidation and sorting facility (e.g. `MAA-01` Chennai, `BLR-01` Bengaluru) where shipments are received, re-weighed, X-rayed, and bagged for export.
- **Pay on Pickup (POP)**: A booking payment mode allowing customers to pay in cash or UPI at their doorstep directly to the pickup executive during parcel collection.
- **Cash OTP Verification**: A cryptographic 4-digit code generated on the customer's phone upon doorstep payment that the pickup executive must enter to complete cash collection (`backend/app/services/cash_service.py`).
- **Six-Point Release Gate**: An automated security and compliance checkpoint (`backend/app/services/release_service.py`) that must be 100% satisfied before a shipment can be handed over to international airlines or carriers.
- **Run Sheet**: A digital manifest assigned to a field executive listing all pending doorstep pickups or deliveries scheduled for a specific time slot and route.
- **NDR (Non-Delivery Report)**: An exception log generated when a pickup or delivery attempt fails (e.g. customer unavailable, incorrect address, door locked).
- **RTO (Return to Origin)**: An irreversible operational state where a package is sent back to the sender due to unresolvable customs holds or repeated delivery failures.
- **POD (Proof of Delivery)**: Tamper-evident delivery confirmation consisting of recipient signature, doorstep photograph, GPS coordinates, and timestamp.

---

## 5. The 12-Stage Shipment Lifecycle State Machine

As implemented in `backend/app/services/shipment_service.py` (`VALID_TRANSITIONS` & `_STATUS_ALIASES`), shipments strictly transition through the following state machine:

```mermaid
stateDiagram-v2
    [*] --> booked: Customer Books Online / POP
    [*] --> payment_pending: Online Payment Awaited

    payment_pending --> booked: Payment Captured
    payment_pending --> cancelled: Expired / Cancelled

    booked --> pickup_assigned: Auto / Manual Dispatch
    booked --> picked_up: Direct Counter Drop-off
    booked --> cancelled: Customer / Ops Cancel

    pickup_assigned --> picked_up: Doorstep OTP & Weight Verified
    pickup_assigned --> ndr: Pickup Attempt Failed
    pickup_assigned --> on_hold: Address / Customer Delay
    pickup_assigned --> cancelled: Cancelled

    ndr --> pickup_assigned: Re-scheduled Dispatch
    ndr --> cancelled: Rejected by Customer

    picked_up --> received_hub: Inwarded at Local Hub
    picked_up --> on_hold: Damaged / Prohibited

    received_hub --> weight_verified: Re-weighed & Dimension Scanned
    received_hub --> on_hold: Packaging Issue

    weight_verified --> docs_verified: KYC & Commercial Invoice Cleared
    weight_verified --> on_hold: KYC Rejection / Valuation Dispute

    docs_verified --> awb_generated: Thermal Master AWB Printed
    
    awb_generated --> vendor_allocated: Carrier Assigned (DHL/FedEx)
    awb_generated --> manifested: Consolidated into Flight Bag

    vendor_allocated --> manifested: Bagged for Export
    vendor_allocated --> dispatched: Handed Over to Airline / Carrier

    manifested --> dispatched: Airline Flight Takeoff

    dispatched --> in_transit: Linehaul Transit & Customs Processing
    dispatched --> customs_cleared: Destination Port Cleared
    dispatched --> on_hold: Customs Inspection Hold

    in_transit --> arrived_destination: Port of Entry Arrival
    arrived_destination --> customs_cleared: Customs Clearance Approved
    
    customs_cleared --> out_for_delivery: Assigned to Final Mile Driver
    customs_cleared --> on_hold: Import Duty Balance Due

    out_for_delivery --> delivered: Final POD Captured & Signed
    out_for_delivery --> ndr: Recipient Unavailable
    out_for_delivery --> return_to_origin: Customer Refused / Return

    on_hold --> pickup_assigned: Hold Released
    on_hold --> received_hub: Hold Released
    on_hold --> dispatched: Hold Released
    on_hold --> out_for_delivery: Hold Released
    on_hold --> return_to_origin: Abandoned / Rejected
    on_hold --> cancelled: Terminated

    delivered --> [*]
    return_to_origin --> [*]
    cancelled --> [*]
```

### Transition Permission Rules
1. **Customer**: Can cancel only in `booked` or `payment_pending`.
2. **Pickup Executive**: Can update `pickup_assigned` $\to$ `picked_up` (requires valid Cash OTP or Prepaid verification) and `ndr`.
3. **Hub Staff / Ops**: Can update `picked_up` $\to$ `received_hub` $\to$ `weight_verified` $\to$ `docs_verified` $\to$ `awb_generated` $\to$ `vendor_allocated` $\to$ `manifested` $\to$ `dispatched`.
4. **Driver**: Can update `out_for_delivery` $\to$ `delivered` (requires POD photo/signature) and `ndr`.
5. **System / Webhooks**: Can update carrier milestones: `dispatched` $\to$ `in_transit` $\to$ `customs_cleared` $\to$ `out_for_delivery` $\to$ `delivered`.
