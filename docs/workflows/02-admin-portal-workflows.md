# Admin & Operations Portal Workflows & Functional Specifications

## Table of Contents
1. [Module 1: Operations Command Center & 12-Stage Pipeline](#module-1-operations-command-center--12-stage-pipeline)
2. [Module 2: Pickup Dispatch & Auto-Assignment Algorithm](#module-2-pickup-dispatch--auto-assignment-algorithm)
3. [Module 3: Hub Inward Scan, Re-Weighing & Weight Mismatch](#module-3-hub-inward-scan-re-weighing--weight-mismatch)
4. [Module 4: Six-Point Release Gate & Compliance Enforcement](#module-4-six-point-release-gate--compliance-enforcement)
5. [Module 5: Airline Manifesting & International Carrier Allocation](#module-5-airline-manifesting--international-carrier-allocation)
6. [Module 6: Billing, Invoicing & Financial Day-End P&L Engine](#module-6-billing-invoicing--financial-day-end-pl-engine)
7. [Module 7: CRM, Sales Pipeline & Customs KYC Review](#module-7-crm-sales-pipeline--customs-kyc-review)
8. [Module 8: Field Executive Run Sheet, Cash OTP & POD Execution](#module-8-field-executive-run-sheet-cash-otp--pod-execution)

---

## Module 1: Operations Command Center & 12-Stage Pipeline

### Purpose / Actor / Entry Point
- **Purpose**: Real-time visibility and command over all active consignments across all processing stages.
- **Actor**: `admin`, `operations`, `hub_manager`.
- **Entry Point**: `http://localhost:3001/` and `http://localhost:3001/shipments`.

### 12-Stage Pipeline Board Architecture
The Operations Dashboard renders interactive Kanban columns grouped by the shipment's canonical stage:
1. `booked` / `payment_pending` — Awaiting pickup scheduling or online payment.
2. `pickup_assigned` — Dispatched to field executive run sheet.
3. `picked_up` — Collected from customer; in transit to local hub.
4. `received_hub` — Arrived at hub, pending inward scale weighing.
5. `weight_verified` — Re-weighed on calibrated scale; photos recorded.
6. `docs_verified` — KYC, Commercial Invoice, and Prohibited checks approved.
7. `awb_generated` — Master shipping thermal label printed.
8. `vendor_allocated` — Carrier partner (DHL/FedEx/Aramex) assigned.
9. `manifested` — Consolidated into airline export bag.
10. `dispatched` / `in_transit` — Airline linehaul flight departure.
11. `customs_cleared` / `out_for_delivery` — Arrived destination; final mile dispatch.
12. `delivered` — POD captured; consignment completed.

---

## Module 2: Pickup Dispatch & Auto-Assignment Algorithm

### Purpose / Actor / Entry Point
- **Purpose**: Assign unassigned shipments (`status: "booked"`) to active, nearest on-duty pickup executives.
- **Actor**: `operations`, `admin`, or Automated Background Worker.
- **Entry Point**: `http://localhost:3001/pickup-ops` or `POST /api/admin/pickups/auto-assign`.

### Exact Auto-Assign Ranking Algorithm (`backend/app/services/shipment_service.py::auto_assign_pickup`)

When auto-assignment executes for a shipment, the backend evaluates all eligible pickup executives (`role: "pickup_executive"` and `is_active: True`) using the following multi-factor priority ranking:

$$\text{Rider Score} = (\text{Hub Match Priority} \times 10000) + (\text{Geo Distance (km)} \times 100) + \text{Active Open Pickups}$$

```mermaid
flowchart TD
    Start[Evaluate Active Pickup Executives] --> HubCheck{Is rider assigned to Shipment's Origin Hub?}
    HubCheck -- Yes --> Rank0[Priority 0: Hub Match - Highest Precedence]
    HubCheck -- No --> GeoCheck{Are Sender GPS Coordinates Available?}
    
    GeoCheck -- Yes --> Rank1[Priority 1: Haversine Distance to Rider GPS]
    GeoCheck -- No --> PinCheck{Does Sender Pincode Match Rider Hub/Service Area?}
    
    PinCheck -- Yes --> Rank2[Priority 2: Exact Pincode Match]
    PinCheck -- No --> CityCheck{Does Sender City Match Rider City?}
    
    CityCheck -- Yes --> Rank3[Priority 3: City Match]
    CityCheck -- No --> Rank4[Priority 4: General Tenant Rider Roster]
    
    Rank0 --> LoadBalance[Tie-Breaker: Select Rider with FEWEST Active Open Pickups]
    Rank1 --> LoadBalance
    Rank2 --> LoadBalance
    Rank3 --> LoadBalance
    Rank4 --> LoadBalance
    
    LoadBalance --> Assign[Assign Shipment to Top Ranked Rider]
```

#### Manual Assignment Override
Operations staff can open the "Assign Pickup Partner" modal on `/shipments` or `/pickup-ops`. The dropdown pre-sorts riders belonging to the shipment's origin hub and displays rider phone, hub name, and active load count.

---

## Module 3: Hub Inward Scan, Re-Weighing & Weight Mismatch

### Purpose / Actor / Entry Point
- **Purpose**: Physical reception of packages at origin hub, verification on calibrated electronic scale, package dimension scanning, and photographic evidence capture.
- **Actor**: `hub_manager`, `operations`.
- **Entry Point**: `http://localhost:3001/hubs` (Hub Workspace) or `/shipments`.

### Workflow Steps
1. Hub operator scans the Master AWB barcode on the parcel.
2. System calls `POST /api/admin/shipments/inward-scan`, transitioning status `picked_up` $\to$ `received_hub`.
3. Operator places the parcel on the scale and enters:
   - `verified_scale_weight` (kg).
   - Dimensions: `length`, `width`, `height` (cm).
   - Photographic proof: `scale_photo_url` (photo of digital scale reading) and `package_photo_url`.
4. **Weight Mismatch & Balance Due Calculation**:
   $$\text{Verified Volumetric Weight} = \frac{L \times W \times H}{5000}$$
   $$\text{Verified Chargeable Weight} = \max(\text{Verified Scale Weight}, \text{Verified Volumetric Weight})$$
   $$\text{Weight Mismatch \%} = \frac{\text{Verified Chargeable Weight} - \text{Booked Chargeable Weight}}{\text{Booked Chargeable Weight}} \times 100$$
5. If $\text{Weight Mismatch \%} > 5\%$:
   - System recalculates total freight price.
   - Computes $\text{balance\_due} = \text{New Total Price} - \text{Advance / Initial Paid Amount}$.
   - Sets `weight_pending: False` and triggers customer notification with `/pay/[shipmentId]` payment link.

---

## Module 4: Six-Point Release Gate & Compliance Enforcement

### Purpose / Actor / Entry Point
- **Purpose**: Mandatory automated compliance checkpoint that prevents any parcel from leaving the hub or being handed over to international airlines until all 6 criteria are 100% satisfied.
- **Actor**: Automated Engine (`backend/app/services/release_service.py::check_release_gate`).
- **Trigger**: Attempting status transition to `vendor_allocated`, `manifested`, or `dispatched`.

### The 6 Release Gate Criteria
| Gate # | Check Name | Computation / Code Rule | Pass Condition | Action on Failure |
|---|---|---|---|---|
| **Gate 1** | **Weight & Dimension Verified** | `shipment.status` in `['weight_verified', 'docs_verified', ...]` and `verified_scale_weight > 0`. | Package physically re-weighed at hub. | Blocks handover; prompts inward scale weighing. |
| **Gate 2** | **Payment & Balance Cleared** | `shipment.balance_due <= 0` or `payment_status == 'paid'`. | No outstanding freight or weight-difference dues. | Blocks handover; sets `on_hold: "payment_pending"`. |
| **Gate 3** | **KYC Identity Approved** | `kyc_record.status == 'verified'` for customer. | Valid Indian Customs KYC on file. | Blocks handover; alerts customer to upload KYC. |
| **Gate 4** | **Commercial Invoice Generated** | `shipment.declared_value > 0` and item description manifest populated. | Customs export invoice ready for flight. | Prompts commodity itemization. |
| **Gate 5** | **Prohibited Goods Clearance** | Commodity description scanned against IATA Dangerous Goods list (Batteries, Flammables, Powders). | Clean declaration. | Places parcel on physical Hazmat inspection hold. |
| **Gate 6** | **Master AWB Barcode Affixed** | `shipment.booking_number` generated and thermal label printed. | Barcode physically scannable on box. | Triggers label thermal reprint. |

---

## Module 5: Airline Manifesting & International Carrier Allocation

### Purpose / Actor / Entry Point
- **Purpose**: Consolidate cleared shipments into flight export bags and hand over to international linehaul carriers (DHL, FedEx, UPS, Aramex).
- **Actor**: `operations`, `admin`.
- **Entry Point**: `http://localhost:3001/manifest` and `http://localhost:3001/delivery-partners`.

### Workflow Steps
1. Operations opens `/manifest`, selects Destination Hub/Airport (e.g. `JFK` New York, `LHR` London, `DXB` Dubai), and Carrier Partner.
2. System displays all release-gate-cleared shipments ready for consolidation.
3. Operator scans packages into Bag ID (e.g. `BAG-MAA-JFK-001`).
4. System generates Airline Bag Tag (with gross weight, piece count, and master flight number).
5. Operator clicks "Generate Export Manifest" (`POST /api/admin/manifests/generate`), producing official IATA Cargo Manifest PDF.
6. Carrier allocation generates Carrier AWB tracking number, transitioning status to `dispatched`.

---

## Module 6: Billing, Invoicing & Financial Day-End P&L Engine

### Purpose / Actor / Entry Point
- **Purpose**: Manage GST tax invoices, customer billing ledgers, carrier vendor bills, and daily financial profit & loss reconciliations.
- **Actor**: `finance`, `admin`.
- **Entry Point**: `http://localhost:3001/invoices`, `/finance`, and `/reports/day-end`.

### Day-End P&L Mathematical Model (`backend/app/api/admin.py::get_day_end_report`)

$$\text{Gross Revenue} = \sum \text{Shipment Total Price}$$
$$\text{GST Collected (18\%)} = \sum \text{Shipment GST Amount}$$
$$\text{Net Revenue} = \text{Gross Revenue} - \text{GST Collected}$$
$$\text{Linehaul Carrier Cost} = \sum \text{Chargeable Weight} \times \text{Carrier Contract Cost per kg}$$
$$\text{Rider Pickup Incentives} = \text{Completed Pickups Count} \times \text{Incentive Rate (₹50/pickup)}$$
$$\text{Gross Operating Profit} = \text{Net Revenue} - (\text{Linehaul Carrier Cost} + \text{Rider Incentives})$$
$$\text{Net Operating Margin \%} = \left(\frac{\text{Gross Operating Profit}}{\text{Net Revenue}}\right) \times 100$$

### Cash Reconciliation Table
- Tracks total cash collected by field pickup executives vs. physical cash deposited at hub cashier desks (`/cash-handover`).

---

## Module 7: CRM, Sales Pipeline & Customs KYC Review

### Purpose / Actor / Entry Point
- **Purpose**: Manage enterprise sales leads, quotations, corporate customer rate cards, and verify Indian Customs KYC submissions.
- **Actor**: `crm`, `marketing`, `operations`.
- **Entry Point**: `http://localhost:3001/crm` and `http://localhost:3001/kyc`.

### KYC Review Workflow
1. Operations opens `/kyc` to view pending customer documents.
2. Interface displays document type, ID number, and uploaded front/back images.
3. Staff verifies name matching against sender details.
4. Action:
   - **Approve** (`POST /api/kyc/{id}/approve`): Updates `kyc_records.status = "verified"`, releasing KYC hold on all active shipments.
   - **Reject** (`POST /api/kyc/{id}/reject`): Prompts rejection reason (e.g. "Blurry image", "Name mismatch"); notifies customer.

---

## Module 8: Field Executive Run Sheet, Cash OTP & POD Execution

### Purpose / Actor / Entry Point
- **Purpose**: Mobile-optimized operations interface for pickup executives and delivery riders to execute doorstep tasks.
- **Actor**: `pickup_executive`, `driver`.
- **Entry Point**: `http://localhost:3001/pickup-ops` or `/delivery`.

### Doorstep Pickup Verification Flow (`backend/app/services/cash_service.py`)
1. Executive arrives at customer doorstep with portable digital weighing scale.
2. Executive enters actual scale weight and takes a photo.
3. For **Pay on Pickup**:
   - Customer pays cash or scans driver UPI QR.
   - System triggers 4-digit Cash Verification OTP to customer's mobile.
   - Executive enters OTP into run sheet.
   - Backend validates OTP (`POST /api/field/verify-pickup-otp`), writes cash collection log, marks shipment `picked_up`, and credits rider incentive wallet.
4. If customer is unavailable: Executive logs NDR (`POST /api/field/ndr`) with reason code (e.g. `door_locked`, `customer_rescheduled`).
