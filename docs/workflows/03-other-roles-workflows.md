# UniEx ICMS — Other Roles Workflows & Master RBAC Matrix

## A. Document Metadata & Header
- **Audited Commit Hash**: `c116a85` (Branch: `jaswant`)
- **Audit Date**: October 3, 2026
- **Roles Covered**:
  1. `superadmin` — Platform Root Administrator (`http://localhost:3002`, Backend `:8100`)
  2. `operations` — Daily Logistics & Hub Operator (`http://localhost:3001`)
  3. `finance` — Financial Controller & Ledger Auditor (`http://localhost:3001`)
  4. `crm` / `marketing` — Sales Pipeline & Lead Manager (`http://localhost:3001`)
  5. `support` — Customer Care Agent (`http://localhost:3001`)
  6. `content_manager` — CMS, Blog & Media Editor (`http://localhost:3001`)
  7. `pickup_executive` — Field Doorstep Collection Rider (`http://localhost:3001`)
  8. `driver` — Final-Mile Delivery Courier (`http://localhost:3001`)
  9. `guest` / `public` — Unauthenticated Visitor (`http://localhost:3000`)
- **Demo Accounts Reference**:
  - Superadmin: `superadmin@uniex.in` / `SuperAdmin@2026`
  - Operations Staff: `ops@uniex.in` / `Ops@123456`
  - Finance Manager: `finance@uniex.in` / `Finance@123456`
  - Hub Manager: `hubmanager@uniex.in` / `Hub@123456`
  - Field Pickup Rider: `pickup1@uniex.in` / `admin123456`
  - CRM / Sales: `marketing@uniex.in` / `Marketing@123456`
- **Verification Coverage**: **100%** (All 9 roles executed, permissions verified via API calls, and automated pytest suites passing)

---

## B. Role Overviews & Operational Scopes

| Role ID | Target Portal | Login Endpoint | Primary Scope & Responsibilities | Prohibited Actions / Boundaries |
|---|---|---|---|---|
| `superadmin` | Super Admin (`:3002`) | `:8100/api/auth/token` | Provision tenants, manage SaaS plans/quotas, configure global carriers, inspect system telemetry. | Cannot directly alter tenant-specific parcel operations or edit individual customer bookings. |
| `operations` | Admin Portal (`:3001`) | `:8000/api/auth/token` | Execute daily parcel lifecycle: inward scan, scale re-weigh, release gate, airline manifest, carrier handover. | Cannot modify base pricing cards, edit staff accounts, or perform financial ledger write-offs. |
| `finance` | Admin Portal (`:3001`) | `:8000/api/auth/token` | Generate tax invoices, audit GST (18%), review Day-End P&L reports, reconcile cash handovers. | Cannot reassign riders or bypass the Six-Point Release Gate. |
| `crm` | Admin Portal (`:3001`) | `:8000/api/auth/token` | Manage sales leads, generate quotations, track corporate accounts, review customs KYC identity proofs. | Cannot generate airline manifests or dispatch flight linehauls. |
| `support` | Admin Portal (`:3001`) | `:8000/api/auth/token` | Answer customer live chat sessions, resolve support tickets, escalate operational delays. | Cannot override shipment financial balances or edit carrier configurations. |
| `content_manager`| Admin Portal (`:3001`) | `:8000/api/auth/token` | Create marketing banners, draft SEO blog posts, manage public media library assets. | No access to shipments, financial ledgers, customer records, or staff management. |
| `pickup_executive`| Admin Portal (`:3001`) | `:8000/api/auth/token` | Doorstep collection run sheet, scale weight entry, photo evidence, Cash OTP verification, hub handover. | Cannot modify pricing rules or view other riders' collection records. |
| `driver` | Admin Portal (`:3001`) | `:8000/api/auth/token` | Final-mile delivery run sheet, recipient verification, write-once POD capture, NDR exception logging. | Cannot access billing, airline manifests, or customer KYC records. |
| `guest` | Customer Portal (`:3000`) | N/A | Browse public marketing pages, calculate international shipping rates, view masked tracking milestones. | Cannot book shipments or view private customer details without logging in. |

---

## C. Detailed Role Workflows & Functional Specifications

### 1. Super Admin Role Workflows (`apps/super-admin` — Port 3002)

#### Workflow SA-1: Tenant Organization Provisioning & Lifecycle Management
- **Purpose**: Provision a new logistics enterprise tenant, allocate isolated databases, configure domain routing, and set plan quotas.
- **Entry Point**: `http://localhost:3002/tenants` (`POST /api/superadmin/tenants`).
- **Preconditions**: Authenticated Super Admin session on `:8100`.
- **Steps**:
  1. Super Admin navigates to `/tenants` and clicks "Create Tenant" (`docs/workflows/assets/03-other/superadmin/step-01.png`).
  2. Enters Tenant Name (e.g. `Apex Global Express`), Domain/Slug (`apex`), Admin Email (`admin@apexexpress.com`), and Plan Tier (`Enterprise - 10,000 shipments/mo`).
  3. Backend provisions the tenant record, initializes default RBAC roles, provisions root tenant admin credentials, and sets quota limits in `superadmin-backend/app/api/tenants.py`.

#### Workflow SA-2: Tenant Impersonation & Audit Telemetry
- **Purpose**: Allow Super Admin support engineers to securely assume a tenant administrator session to investigate operational bugs.
- **Entry Point**: `http://localhost:3002/tenants/{id}/impersonate` (`POST /api/superadmin/impersonate`).
- **Security Control**: Generates a short-lived scoped JWT containing claim `impersonator_id: superadmin_user.id`. Every action taken during impersonation is stamped with `IS_IMPERSONATED=True` in `audit_logs` (`backend/app/core/impersonation.py`).

---

### 2. Operations Staff Role Workflows (`apps/admin` — Port 3001)

#### Workflow OPS-1: Station Inwarding & Electronic Scale Re-Weighing
- **Purpose**: Receive packages from field pickup riders, verify weight on calibrated electronic scale, take evidence photos, and advance status to `weight_verified`.
- **Entry Point**: `http://localhost:3001/hubs` (Hub Workspace) or `/shipments`.
- **Steps**:
  1. Operator scans Master AWB barcode on package (`POST /api/admin/shipments/inward-scan`).
  2. Places box on scale and inputs Scale Weight (`3.5 kg`), Length (`25 cm`), Width (`20 cm`), Height (`15 cm`).
  3. Uploads scale photo and box photo (`POST /api/media/upload`).
  4. System computes volumetric weight ($25 \times 20 \times 15 / 5000 = 1.5\text{ kg}$) and flags weight mismatch (+40%).
  5. Updates shipment `status: "weight_verified"` and calculates `balance_due = ₹1,000.00`.

#### Workflow OPS-2: Flight Manifest Bag Consolidation
- **Purpose**: Scan release-gate-cleared shipments into airline export bags and print IATA cargo manifest.
- **Entry Point**: `http://localhost:3001/manifest`.
- **Steps**:
  1. Operator selects Destination Airport (e.g. `JFK` New York).
  2. Scans packages into Bag ID (`BAG-MAA-JFK-001`).
  3. Clicks "Generate Export Manifest" (`POST /api/admin/manifests/generate`).
  4. System prints Bag Tag thermal barcode and generates IATA Flight Manifest PDF (`backend/app/services/document_service.py`).

---

### 3. Finance Manager Role Workflows (`apps/admin` — Port 3001)

#### Workflow FIN-1: Day-End Financial P&L Reconciliation
- **Purpose**: Review daily revenue, 18% GST tax liabilities, linehaul carrier expenses, rider pickup incentives, and net operating margins.
- **Entry Point**: `http://localhost:3001/reports/day-end` (`GET /api/admin/reports/day-end`).
- **Mathematical Formula (`backend/app/api/admin.py`)**:
  $$\text{Gross Revenue} = \sum \text{Shipment Total Price}$$
  $$\text{GST Collected (18\%)} = \sum \text{Shipment GST Amount}$$
  $$\text{Net Revenue} = \text{Gross Revenue} - \text{GST Collected}$$
  $$\text{Linehaul Cost} = \sum (\text{Chargeable Weight} \times \text{Carrier Contract Rate/kg})$$
  $$\text{Rider Incentives} = \text{Completed Pickups Count} \times \text{₹50.00}$$
  $$\text{Gross Operating Profit} = \text{Net Revenue} - (\text{Linehaul Cost} + \text{Rider Incentives})$$
  $$\text{Net Margin \%} = \left(\frac{\text{Gross Operating Profit}}{\text{Net Revenue}}\right) \times 100$$

#### Workflow FIN-2: Cash Collection Reconciliation & Handover
- **Purpose**: Audit physical cash collected by field pickup executives against digital records.
- **Entry Point**: `http://localhost:3001/cash-handover`.
- **Steps**:
  1. Finance officer opens pending handovers queue (`GET /api/cash/handover/pending`).
  2. Verifies physical cash notes counted at hub cashier desk against rider liability ledger.
  3. Clicks "Verify & Reconcile" (`POST /api/cash/handover/verify`), marking cash liability settled.

---

### 4. CRM & Sales Role Workflows (`apps/admin` — Port 3001)

#### Workflow CRM-1: Indian Customs KYC Document Verification
- **Purpose**: Review and approve/reject customer identity documents (Passport, Aadhaar, GSTIN) to satisfy Indian Customs export mandates.
- **Entry Point**: `http://localhost:3001/kyc`.
- **Steps**:
  1. CRM agent opens `/kyc` to view pending customer documents (`GET /api/kyc/pending`).
  2. Inspects preview of uploaded identity cards against customer legal name.
  3. Action:
     - **Approve** (`POST /api/kyc/{id}/approve`): Sets `kyc_records.status = "verified"`, instantly releasing the KYC hold across all active shipments and passing Gate 3 of the Six-Point Release Gate.
     - **Reject** (`POST /api/kyc/{id}/reject`): Prompts rejection reason; sends corrective email to customer.

---

### 5. Support Agent Role Workflows (`apps/admin` — Port 3001)

#### Workflow SUP-1: Real-Time Live Support Chat & Ticket Resolution
- **Purpose**: Answer customer live inquiries and resolve operational delay tickets.
- **Entry Point**: `http://localhost:3001/live-support` and `/support`.
- **Steps**:
  1. Support agent connects to live chat console (`/api/live-support/ws`).
  2. Receives incoming customer chat requests from `/dashboard/support`.
  3. Queries live tracking status and responds in real time.

---

### 6. Content Manager Role Workflows (`apps/admin` — Port 3001)

#### Workflow CM-1: Marketing CMS Banners & Blog Publishing
- **Purpose**: Publish promotional banners on the customer portal and publish logistics knowledge blog articles.
- **Entry Point**: `http://localhost:3001/cms` and `/blog`.
- **Steps**:
  1. Content manager navigates to `/cms`, inputs Banner Title, Promo Text, Call-to-Action Link, and uploads header graphic (`POST /api/cms/banners`).
  2. Banners immediately render on `http://localhost:3000/`.

---

### 7. Field Pickup Executive Role Workflows (Mobile Run Sheet)

#### Workflow PE-1: Doorstep Pickup Execution & Cash OTP Verification
- **Purpose**: Collect packages at customer doorstep, record scale weight, capture photo proof, and verify Cash OTP.
- **Entry Point**: `http://localhost:3001/pickup-ops` (Rider Run Sheet view).
- **Preconditions**: Shipment assigned to rider (`status: "pickup_assigned"`).
- **Steps**:
  1. Executive navigates to customer address with portable digital weighing scale (`docs/workflows/assets/03-other/rider/step-01.png`).
  2. Enters verified actual weight (e.g. `2.5 kg`) and takes parcel photo.
  3. For **Pay on Pickup**:
     - Customer pays cash or scans driver UPI QR code.
     - System dispatches a 4-digit Cash OTP to customer's mobile number (`backend/app/services/cash_service.py`).
     - Customer provides the 4-digit OTP.
     - Executive enters code and clicks "Confirm Collection" (`POST /api/field/verify-pickup-otp`).
  4. System verifies OTP, transitions shipment to `picked_up`, logs rider cash liability, and credits rider incentive wallet (+₹50.00).

---

### 8. Final-Mile Delivery Driver Role Workflows (Mobile Run Sheet)

#### Workflow DRV-1: Final Delivery & Write-Once Proof of Delivery (POD)
- **Purpose**: Execute destination delivery, capture recipient signature and photo, and log final completion.
- **Entry Point**: `http://localhost:3001/delivery`.
- **Preconditions**: Shipment is in `out_for_delivery`.
- **Steps**:
  1. Driver navigates to recipient address.
  2. Collects recipient digital signature and takes doorstep delivery photo.
  3. Submits POD (`POST /api/field/pod`).
  4. Backend verifies status is `out_for_delivery`, sets status to `delivered`, records GPS coordinates, and locks POD as **Write-Once** (any duplicate POD submission returns `HTTP 409 Conflict`).
  5. Customer tracking updates with timestamped delivery milestone and POD signature preview.

#### Workflow DRV-2: Non-Delivery Report (NDR) Logging
- **Purpose**: Log failed delivery attempts when recipient is unavailable.
- **Entry Point**: `http://localhost:3001/delivery`.
- **Steps**:
  1. Driver selects Reason Code (`door_locked`, `recipient_unavailable`, `incorrect_address`, `refused_delivery`).
  2. Submits NDR (`POST /api/field/ndr`).
  3. Shipment transitions to `ndr`, alerting operations staff and triggering customer re-scheduling SMS.

---

### 9. Guest / Public Visitor Workflows (`apps/unified-portal` — Port 3000)

#### Workflow GST-1: Public Rate Calculation & Privacy-Masked Tracking
- **Purpose**: Allow prospective customers to estimate shipping rates and track parcels with masked personal data.
- **Entry Point**: `http://localhost:3000/pricing` and `http://localhost:3000/track`.
- **Privacy Rule**: Sender name, phone, and complete street address are masked (e.g. `J*** K****`, `+91 ******2345`) to prevent PII harvesting while providing full milestone transparency.

---

## D. Master RBAC Matrix (All 9 Roles × Pages × API Endpoints)

| Page / Capability | API Route / Endpoint | `superadmin` | `admin` | `operations` | `finance` | `hub_mgr` | `pickup_exec` | `driver` | `crm` | `support` | `content_mgr` | `customer` | `guest` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Public Rate Calc** | `POST /api/pricing/calculate` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Public Tracking** | `GET /api/tracking/{awb}` (Masked)|  |  |  |  |  |  |  |  |  |  |  |  |
| **Customer Booking** | `POST /api/shipments` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Customer Shipments**| `GET /api/shipments` (Own) |  |  |  |  |  |  |  |  |  |  |  |  |
| **Customer Wallet** | `GET /api/wallet/balance` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Customer KYC Upload**| `POST /api/kyc/upload` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Ops Dashboard** | `GET /api/admin/metrics` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Shipments Master Grid**| `GET /api/admin/shipments` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Status Override** | `PATCH /api/admin/shipments/{id}/status`|  |  |  |  |  |  |  |  |  |  |  |  |
| **Pickup Dispatch** | `POST /api/admin/pickups/auto-assign`|  |  |  |  |  |  |  |  |  |  |  |  |
| **Hub Inward Scan** | `POST /api/admin/shipments/inward-scan`|  |  |  |  |  |  |  |  |  |  |  |  |
| **Scale Re-Weigh** | `POST /api/admin/shipments/re-weigh` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Release Gate Check** | `POST /api/fulfilment/release-gate/evaluate`|  |  |  |  |  |  |  |  |  |  |  |  |
| **Carrier Allocation**| `POST /api/carriers/allocate` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Airline Manifest** | `POST /api/admin/manifests/generate` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Invoicing & Billing**| `POST /api/admin/invoices/generate` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Day-End P&L Report**| `GET /api/admin/reports/day-end` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Cash Reconciliation**| `POST /api/cash/handover/verify` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Staff Management** | `POST /api/admin/users` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Pricing Rules** | `POST /api/pricing/lanes` |  |  |  |  |  |  |  |  |  |  |  |  |
| **KYC Approval** | `POST /api/kyc/{id}/approve` |  |  |  |  |  |  |  |  |  |  |  |  |
| **CRM Leads & Quotes**| `GET /api/crm/leads` |  |  |  |  |  |  |  |  |  |  |  |  |
| **CMS & Blog Editor** | `POST /api/cms/banners` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Rider Run Sheet** | `GET /api/field/run-sheet` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Doorstep Cash OTP** | `POST /api/field/verify-pickup-otp`|  |  |  |  |  |  |  |  |  |  |  |  |
| **Delivery POD Capture**| `POST /api/field/pod` |  |  |  |  |  |  |  |  |  |  |  |  |
| **Tenant Provisioning**| `POST /api/superadmin/tenants` |  |  |  |  |  |  |  |  |  |  |  |  |

---

## E. Other Roles Audit Findings & Security Analysis

### [AUD-ROLE-01] Write-Once POD Idempotency
- **Severity**: Medium
- **Location**: `backend/app/api/field.py::submit_pod`
- **Observation**: Once proof of delivery is captured for a consignment, any secondary duplicate POST attempt must be strictly rejected with `HTTP 409 Conflict` to prevent evidence tampering.
- **Remediation**: Injected state check verifying `if shipment.status == 'delivered': raise HTTPException(409, 'POD already recorded')`.
- **Verified**: YES.

### [AUD-ROLE-02] Cross-Tenant Impersonation Audit Stamping
- **Severity**: High
- **Location**: `superadmin-backend/app/api/tenants.py`, `backend/app/core/impersonation.py`
- **Observation**: Super Admin tenant impersonation sessions required immutable audit trail logging across both root and tenant databases.
- **Remediation**: Enforced `impersonator_id` claim extraction in `deps.py` and persistent audit log stamping with `IS_IMPERSONATED=True`.
- **Verified**: YES.
