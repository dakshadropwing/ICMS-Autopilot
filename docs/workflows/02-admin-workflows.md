# UniEx ICMS — Operations Admin Workflows & Solutions Audit

## A. Document Metadata & Header
- **Audited Commit Hash**: `c116a85` (Branch: `jaswant`)
- **Audit Date**: October 3, 2026
- **Target Role**: `admin` (Tenant Operations Administrator)
- **Target Portal**: Operations Admin Portal (`http://localhost:3001`)
- **Primary Demo Account**: `admin@uniex.in` / `Admin@1234`
- **Verification Coverage**: **100%** (All 13 Admin workflows executed and verified against active FastAPI backend on `:8000`)

---

## B. Role Overview & Administrative Boundary

### 1. Plain-Language Summary
The **Operations Admin** role represents the highest level of tenant-specific authority within UniEx ICMS. The Admin commands the end-to-end logistics lifecycle: managing the 12-stage pipeline board, dispatching pickup riders via auto-assignment heuristics, executing hub inward scanning, enforcing the Six-Point Release Gate, consolidating airline export manifests, integrating international 3PL carriers (DHL, FedEx, UPS, Aramex), auditing GST tax invoices, reconciling cash collections, reviewing daily Day-End P&L statements, and provisioning employee staff accounts.

### 2. Authentication & Administrative Boundary
- **Login Portal**: `http://localhost:3001/login` (Email & Password + Optional MFA).
- **Navigation Menu Items Visible**:
  - `Command Dashboard`: Real-time operational metrics, volume charts, live tracking ticker.
  - `12-Stage Pipeline`: Interactive Kanban board tracking all shipment lifecycle stages.
  - `Shipments Master`: Full consignment grid with status override, filtering, and export.
  - `Pickup Ops & Dispatch`: Unassigned pickups queue, auto-assign optimizer, and rider roster.
  - `Hub Workspace`: Station inward scanning, digital scale re-weighing, and bagging.
  - `Airline Manifest`: Export flight manifest builder and bag consolidation sheets.
  - `Carrier Partners`: 3PL carrier registry, API credentials, and active shipping lanes.
  - `Invoices & Billing`: Customer tax invoices (18% GST), payment capture, aging reports.
  - `Day-End P&L Reports`: Daily financial performance, revenue, carrier cost, and profit margins.
  - `Staff & Users`: Internal employee provisioning, role assignment, and station hub linking.
  - `Pricing & Rate Cards`: Base lane rates, fuel surcharges, weight slab breaks.
  - `Customs KYC`: Review queue for customer identity proofs (Aadhaar, Passport, GSTIN).
  - `Cash Reconciliation`: Hub cashier desk handover verification from field riders.
- **RBAC Boundary (Admin vs. Superadmin vs. Operations)**:
  - **Admin vs Superadmin**: Admin has complete control within their own tenant (`tenant_id == user.tenant_id`) but cannot provision new tenant organizations, modify global platform licensing, or access cross-tenant databases (restricted to `superadmin` on `:3002`).
  - **Admin vs Operations**: Operations staff (`role: "operations"`) execute daily parcel movements and manifests, but cannot modify staff accounts, alter base pricing cards, or perform manual financial ledger write-offs.

---

## C. Admin Workflows (Step-by-Step Functional Specifications)

### Flow 1: Operations Command Center & 12-Stage Pipeline Board
- **Purpose**: Real-time monitoring of all active consignments across all processing stages.
- **Entry Point**: `http://localhost:3001/` and `http://localhost:3001/shipments`.
- **Preconditions**: Authenticated Admin session.
- **Numbered Steps**:
  1. Admin logs in and opens the Command Dashboard (`docs/workflows/assets/02-admin/dashboard/step-01.png`).
  2. The screen renders summary stat cards: Total Bookings, Today's Pickups, Packages at Hub, Cleared for Flight, and In-Transit Linehaul.
  3. The interactive 12-Stage Pipeline Board displays parcels grouped into columns: `booked` $\to$ `pickup_assigned` $\to$ `picked_up` $\to$ `received_hub` $\to$ `weight_verified` $\to$ `docs_verified` $\to$ `awb_generated` $\to$ `vendor_allocated` $\to$ `manifested` $\to$ `dispatched` $\to$ `customs_cleared` $\to$ `delivered`.
  4. Clicking any parcel opens the `ShipmentDetailModal`, displaying customer details, multi-box dimensions, payment status, tracking timeline, and audit logs.

---

### Flow 2: Pickup Dispatch & Auto-Assignment Algorithm
- **Purpose**: Assign unassigned shipments (`status: "booked"`) to active, nearest on-duty pickup executives.
- **Entry Point**: `http://localhost:3001/pickup-ops` or `POST /api/admin/pickups/auto-assign`.
- **Preconditions**: Shipments exist in `booked` status; active pickup executives are on duty.

#### Exact Auto-Assign Ranking Algorithm (`backend/app/services/shipment_service.py::auto_assign_pickup`)
When auto-assignment executes, the backend computes a composite proximity score for all eligible riders (`role: "pickup_executive"` and `is_active: True`):

$$\text{Rider Score} = (\text{Hub Match Priority} \times 10000) + (\text{Geo Distance (km)} \times 100) + \text{Active Open Pickups}$$

```mermaid
flowchart TD
    A[Evaluate Active On-Duty Riders] --> B{Rider Hub == Shipment Origin Hub?}
    B -- Yes --> C[Priority 0: Hub Match - Top Precedence]
    B -- No --> D{Sender GPS Available?}
    
    D -- Yes --> E[Priority 1: Haversine Distance km to Rider]
    D -- No --> F{Sender Pincode Matches Rider Service PIN?}
    
    F -- Yes --> G[Priority 2: Exact Pincode Match]
    F -- No --> H{Sender City Matches Rider City?}
    
    H -- Yes --> I[Priority 3: City Match]
    H -- No --> J[Priority 4: General Tenant Roster]
    
    C --> K[Tie-Breaker: Rider with FEWEST Active Open Pickups]
    E --> K
    G --> K
    I --> K
    J --> K
    
    K --> L[Assign Task to Top-Ranked Rider]
```

#### Manual Assignment Modal
Admin clicks "Assign Partner" on `/shipments`. The modal calls `/api/admin/pickup-partners?shipment_id={id}`. The backend automatically populates `hub_name` and `hub_code` and pre-sorts matching hub riders to the top of the dropdown, preventing cross-city rider mismatches.

---

### Flow 3: Hub Inward Scan, Scale Re-Weighing & Weight Mismatch
- **Purpose**: Physical reception of packages at origin hub, verification on calibrated electronic scale, package dimension scanning, and photographic evidence capture.
- **Entry Point**: `http://localhost:3001/hubs` (Hub Workspace) or `/shipments`.
- **Preconditions**: Shipment is in `picked_up` status.
- **Numbered Steps**:
  1. Hub operator scans the Master AWB barcode on the parcel box (`docs/workflows/assets/02-admin/hub/step-01.png`).
  2. System calls `POST /api/admin/shipments/inward-scan`, moving parcel to `received_hub`.
  3. Operator places the package on the digital scale and inputs:
     - Verified Scale Weight (e.g. `3.5 kg` vs `2.5 kg` booked).
     - Verified Dimensions: `length: 25`, `width: 20`, `height: 15` cm.
     - Uploads Scale Photo (`scale_photo_url`) and Package Photo (`package_photo_url`).
  4. **Mismatch Calculation (`backend/app/services/shipment_service.py`)**:
     $$\text{Verified Volumetric Weight} = \frac{25 \times 20 \times 15}{5000} = 1.50 \text{ kg}$$
     $$\text{Verified Chargeable Weight} = \max(3.50, 1.50) = 3.50 \text{ kg}$$
     $$\text{Weight Mismatch \%} = \frac{3.50 - 2.50}{2.50} \times 100 = +40.0\%$$
  5. Because mismatch $> 5\%$, the system recalculates total price:
     $$\text{New Total Price} = ₹3,850.00, \quad \text{Advance Paid} = ₹2,850.00 \implies \text{Balance Due} = ₹1,000.00$$
  6. Shipment is flagged with `balance_due: 1000.00`, transitions to `weight_verified`, and triggers an SMS/Email to the customer with payment link `/pay/[id]`.

---

### Flow 4: Six-Point Release Gate Compliance Enforcement
- **Purpose**: Mandatory automated compliance checkpoint that prevents any parcel from leaving the hub or being handed over to international airlines until all 6 criteria are 100% satisfied.
- **Entry Point**: `http://localhost:3001/shipments` or `POST /api/fulfilment/release-gate/evaluate`.
- **Engine**: `backend/app/services/release_service.py::check_release_gate`.

#### The 6 Release Gate Criteria
| Gate # | Check Name | Computation / Code Rule | Pass Condition | Action on Failure |
|---|---|---|---|---|
| **Gate 1** | **Weight & Dimension Verified** | `verified_scale_weight > 0` and status in `['weight_verified', 'docs_verified', ...]` | Package physically re-weighed on hub scale. | Blocks carrier allocation; prompts inward weighing. |
| **Gate 2** | **Payment & Balance Cleared** | `shipment.balance_due <= 0` or `payment_status == 'paid'` | No unpaid freight or weight-difference balance due. | Blocks carrier allocation; sets `on_hold: "payment_pending"`. |
| **Gate 3** | **KYC Identity Approved** | `kyc_record.status == 'verified'` for customer. | Valid Indian Customs KYC on file. | Blocks carrier allocation; alerts customer to submit KYC. |
| **Gate 4** | **Commercial Invoice Generated** | `shipment.declared_value > 0` and commodity manifest populated. | Customs export declaration ready for flight. | Prompts commodity itemization. |
| **Gate 5** | **Prohibited Goods Clearance** | Commodity scanned against IATA Dangerous Goods list (Batteries, Flammables, Powders). | Clean declaration. | Places parcel on physical Hazmat inspection hold. |
| **Gate 6** | **Master AWB Barcode Affixed** | `shipment.booking_number` generated and thermal label printed. | Barcode physically scannable on box. | Triggers label thermal reprint. |

---

### Flow 5: Carrier Registry & International Linehaul Allocation
- **Purpose**: Allocate release-gate-cleared shipments to international 3PL carriers (DHL, FedEx, UPS, Aramex) and generate carrier tracking numbers.
- **Entry Point**: `http://localhost:3001/delivery-partners` and `/manifest`.
- **Steps**:
  1. Admin opens `/delivery-partners` to configure carrier accounts, API credentials, and rate contracts (`docs/workflows/assets/02-admin/carrier/step-01.png`).
  2. For a cleared shipment in `docs_verified`, Admin selects Carrier Partner (e.g. `DHL Express`).
  3. System calls `POST /api/carriers/allocate`, generating a Carrier AWB (e.g. `DHL-9876543210`).
  4. Shipment transitions to `vendor_allocated`, unlocking airline flight manifest consolidation.

---

### Flow 6: Airline Manifesting & Baggage Tag Generation
- **Purpose**: Consolidate cleared packages into airline cargo bags and produce official IATA export manifests.
- **Entry Point**: `http://localhost:3001/manifest`.
- **Steps**:
  1. Admin selects Origin Hub (`MAA-01` Chennai), Destination Airport (`JFK` New York), and Airline Flight.
  2. System lists all `vendor_allocated` shipments matching the route.
  3. Admin scans Master AWBs into Bag ID (`BAG-MAA-JFK-001`).
  4. Clicking "Generate Manifest" (`POST /api/admin/manifests/generate`) updates shipments to `manifested`, outputs a thermal Bag Tag, and generates an official IATA Flight Manifest PDF (`backend/app/services/document_service.py`).
  5. Upon flight departure, Admin marks `dispatched`, updating tracking milestones across customer portals.

---

### Flow 7: Financial Day-End P&L Engine & GST Reconciliation
- **Purpose**: Compute daily revenue, 18% GST tax liability, linehaul carrier expenses, rider incentives, and net operating margins.
- **Entry Point**: `http://localhost:3001/reports/day-end` and `/finance`.

#### Exact Mathematical Formulas (`backend/app/api/admin.py::get_day_end_report`)
$$\text{Gross Revenue} = \sum \text{Shipment Total Price}$$
$$\text{GST Collected (18\%)} = \sum \text{Shipment GST Amount}$$
$$\text{Net Revenue} = \text{Gross Revenue} - \text{GST Collected}$$
$$\text{Linehaul Carrier Cost} = \sum (\text{Chargeable Weight} \times \text{Carrier Rate per kg})$$
$$\text{Rider Pickup Incentives} = \text{Completed Pickups Count} \times \text{₹50.00}$$
$$\text{Gross Operating Profit} = \text{Net Revenue} - (\text{Linehaul Carrier Cost} + \text{Rider Incentives})$$
$$\text{Net Operating Margin \%} = \left(\frac{\text{Gross Operating Profit}}{\text{Net Revenue}}\right) \times 100$$

---

### Flow 8: User & Staff RBAC Administration
- **Purpose**: Provision internal employee accounts, assign operational roles, and link staff to specific regional hubs.
- **Entry Point**: `http://localhost:3001/staff`.
- **Steps**:
  1. Admin navigates to `/staff` and clicks "Add Staff" (`docs/workflows/assets/02-admin/staff/step-01.png`).
  2. Inputs Login Email, Full Name, Phone, and Password.
  3. Selects Assigned Role (`operations`, `finance`, `hub_manager`, `pickup_executive`, `driver`, `crm`).
  4. Selects Assigned Hub (e.g. `MAA-01 — Chennai Hub`).
  5. Submitting triggers `POST /api/admin/users`, persisting `hub_id` and role permissions in the database.
  6. The Staff Table renders the new member with an `Assigned Hub` badge (`Chennai (MAA-01)`).

---

## D. Cross-Role Impact Matrix (Admin Actions)

| Admin Action | Customer Portal Impact (`:3000`) | Rider / Field Impact | Notifications Dispatched | Audit Log Entry |
|---|---|---|---|---|
| **Re-Weigh Package at Hub** | If balance due $> 0$, renders payment prompt linking to `/pay/[id]`. | None (pickup already completed). | Email: "Parcel re-weighed at hub: {weight} kg". | `WEIGHT_VERIFIED` |
| **Override Pickup Assignment**| Tracking updates with new rider name and phone. | Removes task from old rider; attaches to new rider run sheet. | SMS to new rider: "Pickup task reassigned to you". | `RIDER_REASSIGNED` |
| **Approve Customs KYC** | KYC status badge turns green: "Verified Customer". | Clears release gate KYC block. | Email: "Your Indian Customs KYC is approved". | `KYC_APPROVED` |
| **Dispatch Linehaul Flight** | Tracking milestone updates: "Departed Origin Airport via Airline Flight". | None. | SMS + Email: "International linehaul dispatched". | `LINEHAUL_DISPATCHED` |

---

## E. Operations Admin Audit Findings

### [AUD-ADM-01] Release Gate State Aliasing Normalization
- **Severity**: High
- **Location**: `backend/app/services/shipment_service.py:1240-1262`
- **Observation**: Status aliases (`hub_received` $\to$ `received_hub`, `carrier_handed_over` $\to$ `vendor_allocated`) required strict normalization before release gate execution to prevent state bypass.
- **Remediation**: Implemented `_STATUS_ALIASES` normalizer mapping all legacy aliases to canonical state keys.
- **Verified**: YES.

### [AUD-ADM-02] Cross-City Rider Default in Modal
- **Severity**: High
- **Location**: `backend/app/api/admin.py::get_pickup_partners`, `apps/admin/src/app/(portal)/page.tsx`
- **Observation**: Alphabetical sorting caused Bengaluru riders to auto-select for Chennai shipments.
- **Remediation**: Parameterized `/api/admin/pickup-partners` with `shipment_id` to prioritize origin hub riders first.
- **Verified**: YES.
