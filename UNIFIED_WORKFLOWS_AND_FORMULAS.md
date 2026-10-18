# UniEx Complete Operations Guide: Workflows, Rate Formulas & Functional Features

> **Document Type:** Master Operational & Engineering Specification  
> **Classification:** Platform-Wide Functional Blueprint  
> **Version:** 2.4.0 (Production Release)  
> **Last Updated:** 2026-10-09  

---

## Table of Contents
1. [Authoritative Rate Calculation Formulas & Mathematical Engine](#1-authoritative-rate-calculation-formulas--mathematical-engine)
   - [Dimensional & Volumetric Weight Model](#dimensional--volumetric-weight-model)
   - [Step A: Effective Base Rate & Fuel Surcharge](#step-a-effective-base-rate--fuel-surcharge)
   - [Step B: Emergency / COVID & Operational Surcharges](#step-b-emergency--covid--operational-surcharges)
   - [Step C: Goods & Services Tax (GST)](#step-c-goods--services-tax-gst)
   - [Step D: Profit Margin & Customer Discount](#step-d-profit-margin--customer-discount)
   - [Step E: Margin Floor Enforcement & CEO Approval](#step-e-margin-floor-enforcement--ceo-approval)
   - [Derived Partner Pricing Formula](#derived-partner-pricing-formula)
2. [End-to-End Operational & System Workflows](#2-end-to-end-operational--system-workflows)
   - [Workflow 1: Shipment Lifecycle & Booking](#workflow-1-shipment-lifecycle--booking)
   - [Workflow 2: Field Rider Dispatch & Inbound Pickup](#workflow-2-field-rider-dispatch--inbound-pickup)
   - [Workflow 3: Hub Warehouse Intake & Weighing](#workflow-3-hub-warehouse-intake--weighing)
   - [Workflow 4: Bag Consolidation & Master Manifest](#workflow-4-bag-consolidation--master-manifest)
   - [Workflow 5: Linehaul Handover & External Carrier Booking](#workflow-5-linehaul-handover--external-carrier-booking)
   - [Workflow 6: Customs Clearance & Document Processing](#workflow-6-customs-clearance--document-processing)
   - [Workflow 7: Webhook Tracking Ingestion & Milestone Timeline](#workflow-7-webhook-tracking-ingestion--milestone-timeline)
   - [Workflow 8: Last-Mile Delivery & Proof of Delivery (POD)](#workflow-8-last-mile-delivery--proof-of-delivery-pod)
   - [Workflow 9: Invoicing & Carrier Vendor Bill Reconciliation](#workflow-9-invoicing--carrier-vendor-bill-reconciliation)
   - [Workflow 10: Customer Digital Wallet & Razorpay Payment](#workflow-10-customer-digital-wallet--razorpay-payment)
   - [Workflow 11: CRM Sales Pipeline & Quotation Generation](#workflow-11-crm-sales-pipeline--quotation-generation)
   - [Workflow 12: Shipper KYC Verification](#workflow-12-shipper-kyc-verification)
   - [Workflow 13: Customer Support & Live Chat](#workflow-13-customer-support--live-chat)
   - [Workflow 14: White-Label Tenant Provisioning & Domain Setup](#workflow-14-white-label-tenant-provisioning--domain-setup)
3. [Exhaustive Functional Feature Directory](#3-exhaustive-functional-feature-directory)
   - [Customer Portal Features (`apps/unified-portal`)](#customer-portal-features-appsunified-portal)
   - [Tenant Admin Console Features (`apps/admin`)](#tenant-admin-console-features-appsadmin)
   - [Platform Super-Admin Features (`apps/super-admin`)](#platform-super-admin-features-appssuper-admin)
   - [Core Monolith Backend Engine (`backend/`)](#core-monolith-backend-engine-backend)
   - [DevOps, Security & Reliability Features](#devops-security--reliability-features)

---

# 1. Authoritative Rate Calculation Formulas & Mathematical Engine

The UniEx pricing engine implements the authoritative 5-step billing formula defined in `backend/app/services/pricing_service.py` and `backend/app/services/partner_rate_service.py`.

```mermaid
flowchart TD
    Box[Box Dimensions: L x W x H & Scale Weight] --> VolWt[Calculate Volumetric Weight = L*W*H / 5000]
    VolWt --> ChgWt[Determine Chargeable Weight = Max Scale, Min Floor]
    ChgWt --> StepA[Step A: Base Rate + Fuel Surcharge]
    StepA --> StepB[Step B: + Emergency / COVID + Surcharges + Fees]
    StepB --> StepC[Step C: + 18% GST on Landed Cost]
    StepC --> StepD[Step D: Apply Margin Divisor & Discount]
    StepD --> StepE{Step E: Margin Floor Check >= 3%?}
    StepE -- Yes --> Final[Customer Price Confirmed Safe]
    StepE -- No --> Flag[Flagged: Requires CEO / Exec Approval]
```

---

### Dimensional & Volumetric Weight Model

International air express freight utilizes the standard International Air Transport Association (IATA) volumetric divisor of $5000\text{ cm}^3/\text{kg}$.

1. **Per-Box Volumetric Weight ($W_{\text{vol}, i}$):**
   $$\text{For each box } i:\quad W_{\text{vol}, i} = \frac{L_i \times W_i \times H_i}{D_{\text{divisor}}}$$
   - Where $L_i, W_i, H_i$ are dimensions in centimetres ($\text{cm}$).
   - Default dimensional divisor $D_{\text{divisor}} = 5000.0$ (configurable in `PricingConfig`).

2. **Total Actual Weight ($W_{\text{actual}}$):**
   $$W_{\text{actual}} = \sum_{i=1}^{n} \text{Scale Weight}_i$$

3. **Total Volumetric Weight ($W_{\text{vol}}$):**
   $$W_{\text{vol}} = \sum_{i=1}^{n} W_{\text{vol}, i}$$

4. **Total Chargeable Weight ($W_{\text{chg}}$):**
   $$W_{\text{chg}} = \max\left(W_{\text{actual}},\, W_{\text{min\_chargeable}}\right)$$
   - Minimum chargeable threshold $W_{\text{min\_chargeable}} = 0.5\text{ kg}$.
   - *(Note: Per commit `7c21989c`, customer billing strictly charges on actual weight while retaining volumetric tracking for cargo cube utilization and bag manifest limits).*

---

### Step A: Effective Base Rate & Fuel Surcharge

1. **Base Rate Lookup ($C_{\text{base}}$):**
   Resolved from `PartnerRateSlab` matching carrier, destination zone, commodity type (`DOC` vs `PARCEL`), and chargeable weight slab $[W_{\text{min}}, W_{\text{max}}]$.
   - If carrier has a minimum cost threshold ($C_{\text{min}}$):
     $$\text{Effective Base Rate } (C_{\text{base}}) = \max\left(\text{Lookup Rate},\, C_{\text{min}}\right)$$

2. **Fuel Surcharge ($S_{\text{fuel}}$):**
   Carrier-specific fuel percentage $P_{\text{fuel}}$ (e.g., DHL $= 28.5\%$, FedEx $= 26.0\%$):
   $$S_{\text{fuel}} = \text{round}\left(C_{\text{base}} \times \frac{P_{\text{fuel}}}{100},\, 2\right)$$

3. **Subtotal 1:**
   $$\text{Subtotal}_1 = C_{\text{base}} + S_{\text{fuel}}$$

---

### Step B: Emergency / COVID & Operational Surcharges

1. **Emergency / COVID Surcharge ($S_{\text{covid}}$):**
   $$S_{\text{covid}} = \text{round}(\text{covid\_base},\, 2)$$

2. **AWB Waybill Generation Fee ($S_{\text{awb}}$):**
   Standard air waybill administrative charge (typically ₹50.00 – ₹100.00).

3. **Percentage Surcharge ($S_{\text{pct}}$):**
   Applied for designated carrier lanes:
   $$S_{\text{pct}} = \text{round}\left(C_{\text{base}} \times \frac{P_{\text{surcharge}}}{100},\, 2\right)$$

4. **Per-KG Surcharge ($S_{\text{pkg}}$):**
   Applied on oversized / heavy cargo:
   $$S_{\text{pkg}} = \text{round}\left(W_{\text{chg}} \times R_{\text{pkg\_surcharge}},\, 2\right)$$

5. **Category-Specific Special Handling Surcharges:**
   - **Commercial Cargo ($S_{\text{comm}}$):**
     $$S_{\text{comm}} = \text{round}\left(\min\left(W_{\text{chg}} \times 25.0,\, 1500.0\right),\, 2\right)$$
   - **Food / Herbal Items ($S_{\text{food}}$):**
     Flat fee $S_{\text{food}} = ₹450.00$
   - **Medicines & Pharmaceuticals ($S_{\text{med}}$):**
     Flat documentation fee $S_{\text{med}} = ₹450.00$
   - **Electronics & Lithium Battery Goods ($S_{\text{elec}}$):**
     Dangerous goods handling fee $S_{\text{elec}} = ₹350.00$
   - **Remote Area / Extended Delivery Area ($S_{\text{remote}}$):**
     Carrier-specific remote postal code surcharge $S_{\text{remote}}$.
   - **Declared Value Insurance ($S_{\text{ins}}$):**
     $$S_{\text{ins}} = \text{round}\left(\text{Declared Value} \times \frac{1.5}{100},\, 2\right) \quad (\text{if Declared Value} > 0)$$

6. **Total Surcharges ($S_{\text{total}}$):**
   $$S_{\text{total}} = S_{\text{comm}} + S_{\text{food}} + S_{\text{med}} + S_{\text{elec}} + S_{\text{remote}} + S_{\text{ins}} + S_{\text{pct}} + S_{\text{pkg}}$$

7. **Subtotal 2 (Total Landed Carrier Cost):**
   $$\text{Subtotal}_2 = \text{round}\left(\text{Subtotal}_1 + S_{\text{covid}} + S_{\text{awb}} + S_{\text{total}},\, 2\right)$$

---

### Step C: Goods & Services Tax (GST)

Goods and Services Tax is calculated on top of the total vendor cost plus operational surcharges:
$$T_{\text{gst}} = 18.0\% \quad (\text{Global default, overridable per partner})$$
$$\text{GST Amount} = \text{round}\left(\text{Subtotal}_2 \times \frac{T_{\text{gst}}}{100},\, 2\right)$$
$$\text{Subtotal}_3 = \text{round}\left(\text{Subtotal}_2 + \text{GST Amount},\, 2\right)$$

---

### Step D: Profit Margin & Customer Discount

UniEx uses a margin-on-selling-price formula to guarantee targeted gross profit margins:

1. **Margin Divisor Model:**
   For a configured margin percentage $M_{\text{margin}}$ (default $= 22.0\%$):
   $$\text{Margin Divisor} = 1.0 - \frac{M_{\text{margin}}}{100}$$
   $$\text{Gross Customer Rate } (P_{\text{gross}}) = \text{round}\left(\frac{\text{Subtotal}_3}{\text{Margin Divisor}},\, 2\right)$$

2. **Customer Discount Application:**
   For customer promo discount $D_{\text{pct}}$:
   $$\text{Final Customer Price } (P_{\text{customer}}) = \text{round}\left(P_{\text{gross}} \times \left(1.0 - \frac{D_{\text{pct}}}{100}\right),\, 2\right)$$
   $$\text{Discount Amount} = \text{round}(P_{\text{gross}} - P_{\text{customer}},\, 2)$$

---

### Step E: Margin Floor Enforcement & CEO Approval

To protect against underpricing on high-discount accounts or carrier surcharge spikes:

1. **Realized Net Margin ($M_{\text{net}}$):**
   $$M_{\text{net}} = \text{round}(P_{\text{customer}} - \text{Subtotal}_2,\, 2)$$

2. **Realized Gross Profit Margin Percentage ($G_{\text{margin}}$):**
   $$G_{\text{margin}} = \text{round}\left(\frac{M_{\text{net}}}{P_{\text{customer}}} \times 100,\, 2\right)$$

3. **Margin Floor Safety Threshold:**
   Minimum permitted margin floor $F_{\text{min}} = 3.0\%$ (configurable in `PricingConfig`).
   $$\text{If } G_{\text{margin}} < F_{\text{min}} \implies \begin{cases} \text{margin\_floor\_status} = \text{"WARNING\_BELOW\_FLOOR"} \\ \text{requires\_approval} = \text{True (CEO / Director sign-off required)} \end{cases}$$
   $$\text{If } G_{\text{margin}} \ge F_{\text{min}} \implies \begin{cases} \text{margin\_floor\_status} = \text{"SAFE"} \\ \text{requires\_approval} = \text{False} \end{cases}$$

---

### Derived Partner Pricing Formula

For secondary carriers whose rates are calculated relative to a primary reference courier (e.g., `Aramex = DHL - 15%`):

$$\text{Derived Base Rate} = \text{Reference Courier Base Rate} \times \left(1 + \frac{\text{Adjustment \%}}{100}\right)$$

---

# 2. End-to-End Operational & System Workflows

```mermaid
stateDiagram-v2
    [*] --> Booked: 1. Booking & KYC
    Booked --> Pickup_Assigned: 2. Rider Dispatched
    Pickup_Assigned --> Inbound_Hub: 3. Scale Check & Hub Intake
    Inbound_Hub --> Manifested: 4. Bagging & Master Manifest
    Manifested --> Linehaul_Handover: 5. Carrier Tender (DHL/FedEx)
    Linehaul_Handover --> Customs: 6. Customs Export/Import
    Customs --> Out_For_Delivery: 7. In-Flight Tracking
    Out_For_Delivery --> Delivered: 8. POD Capture & Wallet Reconciliation
    Delivered --> [*]
```

---

### Workflow 1: Shipment Lifecycle & Booking

```mermaid
sequenceDiagram
    autonumber
    actor Shipper as Customer / Shipper
    participant Portal as apps/unified-portal
    participant API as backend:8000
    participant DB as PostgreSQL (uniex)

    Shipper->>Portal: Enter box dimensions, destination, category
    Portal->>API: POST /api/pricing/calculate
    API-->>Portal: List of courier options with transit days & prices
    Shipper->>Portal: Select courier & enter sender/consignee address
    Shipper->>Portal: Attach KYC / invoice documents
    Portal->>API: POST /api/shipments
    API->>DB: Insert Shipment record (status: 'booked')
    API->>DB: Generate tracking AWB (e.g. UNX-2026-XXXX)
    API-->>Portal: Booking confirmation + PDF waybill receipt
```

1. **Input Parameters:** Sender address, consignee destination country and postal code, box array $(L, W, H, \text{weight})$, declared value, package category.
2. **Instant Rating:** System calls `pricing_service.py` to calculate rates across DHL, FedEx, UPS, and Aramex.
3. **Consignee Address Auto-Fill:** System validates international postal codes via `postal_verification_service.py`.
4. **Waybill (AWB) Generation:** Unique tracking identifier generated with Code128 barcode format.

---

### Workflow 2: Field Rider Dispatch & Inbound Pickup

```mermaid
sequenceDiagram
    autonumber
    actor Ops as Operations Desk
    participant Admin as apps/admin
    participant API as backend:8000
    actor Rider as Pickup Executive

    Ops->>Admin: Review new bookings in /booking or /shipments
    Ops->>Admin: Allocate pickup to Field Rider
    Admin->>API: PATCH /api/operations/shipments/{id}/assign-rider
    API-->>Rider: Mobile Push / In-App Notification (Status: 'pickup_assigned')
    Rider->>Shipper: Arrive at doorstep, weigh box on mobile scale
    Rider->>API: POST /api/field/pickup-complete (actual_weight, OTP)
    API->>API: Transition shipment status to 'picked_up'
```

1. **Rider Allocation:** Operations staff assigns pickup to executive based on postal code zone.
2. **Doorstep Scale Verification:** Field executive verifies gross scale weight.
3. **Pickup OTP Verification:** Secure handover OTP sent to customer ensures zero unauthorized collections.
4. **Cash Collection Ledger:** If shipment is marked COD/Cash-at-pickup, cash collection entry is added to `CashCollection` table.

---

### Workflow 3: Hub Warehouse Intake & Weighing

1. **Inbound Barcode Scan:** Hub intake operator scans incoming parcel AWB at `/hubs` workspace.
2. **Security & Physical Dimension Check:** Dimensions and weight verified on digital calibrated scale.
3. **Status Update:** Shipment transitions from `picked_up` to `hub_inbound`.
4. **Discrepancy Trigger:** If actual weight exceeds booked weight by $> 500\text{g}$, automated supplementary charge is created on customer wallet (`ShipmentBalancePayment`).

---

### Workflow 4: Bag Consolidation & Master Manifest

1. **Destination Bag Creation:** Hub staff creates consolidation bag (e.g., `BAG-USA-EAST-01`).
2. **Scanning Items into Bag:** Parcels scanned sequentially into the bag until weight capacity (e.g., $32.0\text{ kg}$) is reached.
3. **Bag Seal:** Bag is assigned a tamper-evident physical barcode seal.
4. **Master Air Waybill (MAWB) Manifest:** System generates PDF manifest containing itemized contents, declared values, HS tariff codes, and gross weights.
5. **Status Update:** All enclosed shipments transition to `manifested`.

---

### Workflow 5: Linehaul Handover & External Carrier Booking

1. **Carrier Allocation:** Manifested bags are handed over at airport/hub depot to external carrier (DHL Express, FedEx International Priority, UPS Worldwide, Aramex).
2. **Linehaul AWB Cross-Referencing:** Carrier master tracking number linked to internal UniEx AWB in database.
3. **Status Update:** Shipment transitions to `linehaul_handover`.

---

### Workflow 6: Customs Clearance & Document Processing

1. **Export Declaration:** Shipment commercial invoice, packing list, and sender KYC (IEC/GSTIN) compiled into PDF bundle.
2. **Port of Origin Clearance:** Customs screening at export airport.
3. **Port of Destination Processing:** Destination customs assess duties/taxes based on declared commodity value.
4. **Status Update:** Milestones logged: `customs_cleared_export` and `customs_processing_import`.

---

### Workflow 7: Webhook Tracking Ingestion & Milestone Timeline

```mermaid
sequenceDiagram
    autonumber
    participant Carrier as AfterShip / Carrier Webhook
    participant API as backend:8000 (/api/carriers/webhook)
    participant Celery as Celery Task / Worker
    participant DB as PostgreSQL (uniex)
    actor Shipper as Customer

    Carrier->>API: POST webhook payload with HMAC signature
    API->>API: Verify HMAC-SHA256 signature against secret
    API->>DB: Append ShipmentMilestone (timestamp, location, description)
    API->>DB: Update Shipment.status (e.g. 'in_transit', 'out_for_delivery')
    API->>Celery: Trigger notification task (WhatsApp / SMS / Email)
    Celery-->>Shipper: Real-time WhatsApp/SMS tracking notification
```

1. **Signature Validation:** AfterShip sends HMAC-SHA256 signature in `aftership-hmac-sha256` header.
2. **Milestone Normalization:** Carrier raw status codes mapped to normalized UniEx stages (`in_transit`, `out_for_delivery`, `delivery_attempted`, `exception`).
3. **Resilient Notification Delivery:** Notification dispatched via WhatsApp/SMS/Email. If Redis/Celery broker is unavailable, gracefully falls back to synchronous HTTP execution.

---

### Workflow 8: Last-Mile Delivery & Proof of Delivery (POD)

1. **Courier Out for Delivery:** Parcel loaded onto delivery vehicle in destination country.
2. **Proof of Delivery (POD):** Electronic signature or OTP captured upon consignee receipt.
3. **Delivery Confirmation:** System records final status `delivered`.
4. **Financial Closure:** Booking transaction marked completed.

---

### Workflow 9: Invoicing & Carrier Vendor Bill Reconciliation

```mermaid
flowchart TD
    CarrierBill[Carrier Monthly Invoice CSV/Excel] --> Upload[Upload via /vendor-bills]
    Upload --> Parser[Extract Carrier AWB, Billed Weight, Charges]
    Parser --> Match[Match with Internal UniEx Shipments DB]
    Match --> Compare{Billed Weight == Scale Weight?}
    Compare -- Matches --> Approve[Mark Vendor Bill Verified]
    Compare -- Discrepancy Found --> Dispute[Flag Weight Dispute: Highlight Overcharge INR]
    Dispute --> AuditReport[Generate Vendor Chargeback Audit Sheet]
```

1. **Proforma Invoice Generation:** Automated customer tax invoice generated upon booking completion (`/invoices`).
2. **Vendor Bill Upload:** Carrier invoices uploaded at `/vendor-bills`.
3. **Automated Audit Algorithm:**
   $$\text{Discrepancy Weight} = \text{Carrier Billed Weight} - \text{UniEx Hub Weight}$$
   $$\text{Overcharge Amount} = \text{Discrepancy Weight} \times \text{Carrier Base Rate}$$
4. **Chargeback Export:** Automated reconciliation sheet exported to dispute erroneous carrier weight adjustments.

---

### Workflow 10: Customer Digital Wallet & Razorpay Payment

1. **Top-Up Initiation:** Shipper initiates wallet top-up in Customer Portal.
2. **Razorpay Order Creation:** Backend generates `rzp_order_...` with exact INR amount.
3. **Payment Completion:** Customer pays via UPI, Credit/Debit Card, or Net Banking.
4. **HMAC Signature Verification:** Backend validates `razorpay_signature` using shared secret.
5. **Atomic Ledger Credit:** Wallet balance credited inside an ACID database transaction.
6. **Booking Deduction:** When shipping, chargeable cost is debited with idempotency protection.

---

### Workflow 11: CRM Sales Pipeline & Quotation Generation

1. **Lead Ingestion:** Inbound leads captured via website, phone, or marketing campaign.
2. **Pipeline Progression:** Sales team advances lead stages:
   $$\text{New} \longrightarrow \text{Qualified} \longrightarrow \text{Requirement Identified} \longrightarrow \text{Quotation Sent} \longrightarrow \text{Negotiation} \longrightarrow \text{Won / Lost}$$
3. **Quotation Builder:** Sales executive configures destination, package details, and custom margin percentages.
4. **Automated PDF Quotation:** Customer receives branded PDF quote with interactive approval link.
5. **One-Click Lead Conversion:** When won, lead is converted into active customer account with secure credentials (`secrets.token_urlsafe(16)`).

---

### Workflow 12: Shipper KYC Verification

1. **Document Upload:** Shipper submits ID proof (Passport, Aadhaar, Voter ID) and commercial proof (GSTIN, Import Export Code).
2. **Verification Queue:** Operations staff reviews document clarity and legal validity at `/kyc`.
3. **Decision Pipeline:**
   - **Approved:** Shipper marked KYC compliant; booking restrictions unlocked.
   - **Rejected:** Shipper notified via SMS/email with specific rejection reason.

---

### Workflow 13: Customer Support & Live Chat

1. **Helpdesk Tickets:** Shippers open tickets at `/support` (subject, category, priority, message).
2. **Ticket Routing:** Operations staff responds, changes priority, and marks resolved.
3. **Live Chat Support:** Real-time messaging between shippers and support representatives at `/live-support`.

---

### Workflow 14: White-Label Tenant Provisioning & Domain Setup

```mermaid
sequenceDiagram
    autonumber
    actor SA as Super-Admin Operator
    participant SAC as apps/super-admin
    participant SAB as superadmin-backend:8100
    participant Core as backend:8000
    participant DNS as Public DNS

    SA->>SAC: Create new Tenant (Company, Slug, Plan)
    SAC->>SAB: POST /api/superadmin/tenants
    SAB->>SAB: Insert Tenant in uniex_superadmin DB
    SAB->>Core: POST /internal/tenants/{id}/users (Create tenant admin)
    SAB-->>SAC: Tenant created + DNS TXT verification token
    SA->>DNS: Add TXT record: uniex-verification=TOKEN
    SA->>SAC: Click "Verify Domain"
    SAC->>SAB: POST /api/public/domain-verification
    SAB->>DNS: Resolve DNS TXT records
    DNS-->>SAB: Token verified
    SAB->>SAB: Mark domain active & inject custom CSS branding
```

---

# 3. Exhaustive Functional Feature Directory

### Customer Portal Features (`apps/unified-portal`)

| Module | Feature | Technical Implementation |
|---|---|---|
| **Public Site** | Dynamic Tariff Badge | Dynamic month/year pill badge on tariff card (`HomeClient.tsx`). |
| **Public Site** | Instant Rate Calculator | Real-time quote engine comparing courier rates without requiring login. |
| **Public Site** | Country Directory | Destination delivery country guides with customs rules and transit times. |
| **Auth** | Dual Authentication | Email + Password and Google OAuth2 Single Sign-On (SSO). |
| **Dashboard** | Active Shipments Tracker | Visual status cards for ongoing shipments with progress bars. |
| **Dashboard** | Box Dimension Wizard | Add multiple packages with $(L, W, H)$ in cm and gross scale weights. |
| **Address Book** | Saved Contacts | One-click auto-fill for frequent senders and international recipients. |
| **Wallet** | Digital Balance | View balance, add funds via Razorpay, review itemized transaction history. |
| **Tracking** | Interactive Timeline | Full milestone timeline with timestamps, geographic locations, and notes. |
| **Waybills** | Aero-Bill PDF Viewer | View and print official AWB receipts with Code128 barcodes. |
| **Mobile PWA** | Progressive Web App | Service worker caching, mobile viewport optimization, offline manifests. |

---

### Tenant Admin Console Features (`apps/admin`)

| Module | Feature | Technical Implementation |
|---|---|---|
| **Operations** | Shipments Kanban | Drag-and-drop shipment management across lifecycle stages. |
| **Operations** | New Booking On Behalf | Staff can book on behalf of walking-in or corporate customers. |
| **Operations** | Day-End Report | Daily operational summary of manifests, packages received, and dispatched weights. |
| **Operations** | Package Categories | Master catalog of commodity types, restricted items, and customs flags. |
| **Hubs** | Inbound Barcode Intake | Barcode scanner workflow for warehouse parcel reception. |
| **Hubs** | Master Bag Manifest | Group parcels into linehaul bags and export signed manifest documents. |
| **Pricing** | Consolidated Pricing Console | Unified portal at `/pricing` managing carriers, zones, slabs, and rules. |
| **Pricing** | Rates & Zones Editor | Edit tiered weight slabs (0.5kg, 1kg increments) and country zone mappings. |
| **Pricing** | AI Rate Card Importer | AWS Textract OCR parser for uploading partner Excel/PDF rate sheets. |
| **Pricing** | Dynamic Margin Controls | Configure global margin % and customer-specific markup/discount rules. |
| **Finance** | Proforma Invoices | Generate, download, and email GST compliant proforma tax invoices. |
| **Finance** | Carrier Vendor Bills | Audit linehaul carrier monthly billing sheets against actual scale weights. |
| **Finance** | Cash Reconciliation | Reconcile field rider cash collections against hub receipts. |
| **Finance** | Incentives Ledger | Calculate and approve delivery rider and pickup commission payouts. |
| **CRM** | Sales Lead Pipeline | Visual kanban board for leads from initial inquiry to closed deal. |
| **CRM** | Interactive Quote Builder | Generate client quotations with automated gross margin floor protection. |
| **CRM** | Follow-Ups & Tasks | Schedule sales reminders with Cancel, Reschedule, and Done actions. |
| **People** | Customer 360 View | Complete customer profile showing shipment history, wallet, and custom rates. |
| **People** | Staff Credential Control | RBAC staff management with role-restricted permissions. |
| **People** | KYC Approval Desk | Review government identity and commercial IEC/GST certificates. |
| **Support** | Ticket Helpdesk | Create tickets on behalf of customers, assign priorities, and track resolutions. |
| **Support** | Live Support Chat | Real-time support messaging with customer portals. |
| **System** | Dark/Light Mode Theme | Theme tokens across all operational views. |
| **System** | Command Palette | Global quick search (`Cmd+K` / `Ctrl+K`) for fast page navigation. |

---

### Platform Super-Admin Features (`apps/super-admin`)

| Module | Feature | Technical Implementation |
|---|---|---|
| **Tenants** | Tenant Provisioning | Automated tenant provisioning state machine (`trial`, `active`, `suspended`). |
| **Tenants** | Operator Impersonation | Secure impersonation exchange codes for accessing tenant admin panels. |
| **White-Label** | Dynamic CSS Branding | Injects tenant primary colors, logos, and custom portal titles. |
| **Domains** | Custom Domain Verifier | Automated DNS TXT record lookup for verified custom domains. |
| **Subscriptions** | Plan Quotas & Metering | Set monthly limits on shipments, active users, and storage. |
| **Security** | Fernet Credential Vault | AES-128-CBC encryption at rest for third-party carrier API keys. |
| **Telemetry** | Docker Socket Proxy | Live streaming of container logs and health stats via port 2375 proxy. |
| **Audit** | Global Audit Trail | Immutable audit logging of all platform operator actions. |

---

### Core Monolith Backend Engine (`backend/`)

| Module | Feature | Technical Implementation |
|---|---|---|
| **API** | 33 REST Routers | Modular FastAPI routers using Pydantic v2 validation. |
| **Database** | 29 Relational Models | SQLAlchemy models with Alembic schema migrations. |
| **Multi-Tenancy** | Air-Gapped Scoping | Strict `tenant_id` column-level query isolation in `deps.py`. |
| **Security** | Brute-Force Lockout | Dual-threshold account and IP-based exponential backoff lockout. |
| **Security** | MFA TOTP | RFC 6238 time-based OTP with encrypted backup recovery codes. |
| **Security** | Rate Limiting | SlowAPI endpoint protection (Auth: 10/min, Tracking: 20/min). |
| **Payments** | Payment Bypass Guards | Production guards preventing `mock_` order IDs from capturing funds. |
| **Async** | Resilient Notifications | Celery background tasks with synchronous execution fallback. |
| **Carriers** | AfterShip Webhooks | HMAC-SHA256 signature verification on incoming carrier updates. |

---

### DevOps, Security & Reliability Features

| Category | Feature | Technical Implementation |
|---|---|---|
| **Containerization** | Docker Compose Stack | 9 coordinated containers in `docker-compose.pi.yml`. |
| **Build System** | Turbopack Standalone | Next.js standalone output tracing workspace package dependencies. |
| **Deployment** | Automated CI/CD Script | `deploy.sh` supporting full and partial deployments (`--portal-only`). |
| **Backups** | Dual-DB Nightly Cron | `scripts/backup.sh` dumps both core and superadmin DBs with 7-day retention. |
| **Pre-Flight Guards** | Production Assertions | Backend startup halts if `ENV=production` and `PAYMENT_MOCK_MODE=True`. |
| **Regression Tests** | Automated Security Tests | 18/18 pytest test suite covering tenant isolation and payment bypass. |

---

\vspace{1cm}
\begin{center}
    \rule{0.5\textwidth}{0.4pt}\\[0.2cm]
    \textbf{End of Unified Operations Guide}
\end{center}
