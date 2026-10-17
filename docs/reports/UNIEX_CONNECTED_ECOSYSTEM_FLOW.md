# UNIEX ICMS — CONNECTED ECOSYSTEM FLOW
**Architecture, Platform Personas & Inter-Service Data Synchronizations**

---

## 1. System Overview & Architectural Topology

The UniEx Integrated Courier Management System (ICMS) operates as a single distributed platform serving 6 operational tiers with synchronized state:

```
                  ┌─────────────────────────────────────────────────────────┐
                  │                 SUPERADMIN / PLATFORM                   │
                  │   Tenant Management • Global Rate Cards • Analytics     │
                  └───────────────────────────┬─────────────────────────────┘
                                              │
                  ┌───────────────────────────▼─────────────────────────────┐
                  │               BRANCH & OPERATIONS ADMIN                 │
                  │  Booking • Rate Engine • Dispatch • Hub QA • Release    │
                  └──────────┬─────────────────────────────┬────────────────┘
                             │                             │
        ┌────────────────────▼─────────┐         ┌─────────▼────────────────────┐
        │       CUSTOMER PORTAL        │         │   FIELD / RIDER PORTAL       │
        │ Rate Quote • Booking • Pay   │         │ Run-Sheet • Pickup OTP       │
        │ KYC Upload • Live Tracking   │         │ Cash OTP • Hub Inward        │
        └────────────────────┬─────────┘         └─────────┬────────────────────┘
                             │                             │
                             └──────────────┬──────────────┘
                                            │
                  ┌─────────────────────────▼──────────────────────────────┐
                  │               CORE BACKEND FASTAPI ENGINE               │
                  │   Rate Engine • Universal Carrier Layer • Document Gen │
                  │   Release Gate • Notifications (WhatsApp/SMS) • Audit  │
                  └─────────────────────────┬──────────────────────────────┘
                                            │
                  ┌─────────────────────────▼──────────────────────────────┐
                  │           EXTERNAL INTEGRATIONS & CARRIERS             │
                  │  Razorpay • 2Factor SMS • DHL / FedEx / Aramex APIs     │
                  └────────────────────────────────────────────────────────┘
```

---

## 2. End-to-End Persona Lifecycle Flow

### Step 1: Customer Ingestion & Quoting
- **Persona**: Customer or Branch Booking Agent
- **Interface**: Web Portal (`/pricing`, `/book`) or Admin Booking Screen (`/shipments/create`)
- **Actions**:
  1. Origin Pincode entered $\to$ auto-resolved to local pickup branch / hub (e.g., `600032` $\to$ Chennai Hub).
  2. Destination country selected from verified list (US, UK, CA, AU, UAE, SG, DE, etc.).
  3. Package dimensions & weight entered $\to$ volumetric weight computed:
     $$\text{Volumetric Weight (kg)} = \frac{L \times W \times H \text{ (cm)}}{5000}$$
  4. Instant tariff lookup returns multi-carrier quote with express vs economy service levels.

### Step 2: Order Booking & KYC Compliance
- **Persona**: Customer
- **Interface**: Checkout & Order Confirmation Screen
- **Actions**:
  1. Complete sender and consignee contact details entered.
  2. KYC identity documents uploaded (Aadhaar / Passport / Tax ID).
  3. System assigns authoritative booking number (`UNX-YYYY-NNNNN`) and generates preliminary QR/Barcode.
  4. System locks quote and initiates payment requirement.

### Step 3: Payment Verification & Gateway
- **Persona**: Customer / Payment Gateway
- **Interface**: Razorpay Checkout Modal / Wallet Balance / Cash-on-Pickup Toggle
- **Actions**:
  1. **Prepaid Online**: Razorpay order created; customer pays; signature verified idempotently via `/api/payments/verify`. Webhook fallback catches dropped sessions (`payment.captured`).
  2. **Wallet Debit**: Customer uses corporate/prepaid balance (`/api/wallet/pay-with-wallet`).
  3. **Cash on Pickup**: Flagged as `payment_mode="cash"`, `payment_status="pending"`; triggers Cash OTP verification gate at pickup.

### Step 4: Dispatch & Field Pickup
- **Persona**: Dispatcher (Admin) & Pickup Executive (Rider)
- **Interface**: Admin Assignment Modal $\to$ Field Executive Mobile Run-Sheet (`/field/run-sheet`)
- **Actions**:
  1. Dispatcher assigns rider; shipment appears instantly on rider's mobile device.
  2. Rider navigates to sender address; inspects package condition.
  3. Rider taps "Verify Pickup" $\to$ System generates secure 4-digit `Pickup OTP` sent to sender's mobile.
  4. Sender provides OTP to rider; rider verifies on app (`/api/field/verify-pickup-otp`).
  5. If Cash on Pickup: Rider triggers `Cash OTP`, verifies customer payment, and records collected amount in digital cash register.
  6. Status transitions to `picked_up`; tracking event logged.

### Step 5: Operations Hub Processing & Re-weigh
- **Persona**: Hub Inward Supervisor / Quality Inspector
- **Interface**: Hub Scanner & Inward Terminal (`/api/field/hub-inward`)
- **Actions**:
  1. Rider hands over parcels at operations hub; supervisor scans AWB barcode.
  2. Parcel placed on calibrated scale; actual dimensions measured.
  3. If chargeable weight > booked weight:
     - Discrepancy logged; system flags shipment as `weight_discrepancy`.
     - Automated WhatsApp message with payment link for differential freight sent to customer.
     - Release Gate automatically sets `is_weight_verified = False` and locks dispatch.
  4. Once cleared, supervisor marks `received_hub` and packaging verified.

### Step 6: 6-Point Release Gate Evaluation
- **Persona**: Automated System Gatekeeper (`release_service.py`)
- **Prerequisites**:
  - [x] **Payment Verified**: `payment_status == 'paid'` (Prepaid or Cash Verified).
  - [x] **Weight Verified**: Scale check complete with no pending discrepancy charge.
  - [x] **Destination Valid**: Address validated with valid country/pincode format.
  - [x] **Carrier Assigned**: Forwarding carrier mapped and route approved.
  - [x] **Documents Verified**: Mandatory KYC and customs invoice approved by compliance.
  - [x] **No Exception Hold**: No security, prohibited item, or legal hold flagged.
- **Outcome**: When all 6 conditions evaluate to `True`, shipment is released to Carrier Allocation.

### Step 7: Universal Carrier Allocation & Manifest
- **Persona**: Operations Dispatch Lead / Universal Carrier Worker
- **Interface**: Carrier Dispatch Dashboard (`/api/universal-carriers`)
- **Actions**:
  1. System selects contracted carrier (DHL Express, FedEx International, Aramex, etc.) based on zone, weight bracket, and target delivery SLA.
  2. Universal Carrier Layer formats payload and calls carrier API:
     - Generates Carrier Master AWB.
     - Retrieves carrier routing barcode and shipping label PDF.
  3. System generates master shipment manifest for airport linehaul handover.

### Step 8: Linehaul, Customs & Last-Mile Delivery
- **Persona**: External Carrier Network & Consignee
- **Interface**: Public Tracking Page (`/track`) & WhatsApp Milestone Alerts
- **Actions**:
  1. Parcel flies to destination gateway.
  2. Carrier webhook or polling daemon receives checkpoints (e.g. `ARRIVED_HUB_DXB`, `CUSTOMS_CLEARED_JFK`, `OUT_FOR_DELIVERY`).
  3. Status normalized to UniEx standard taxonomy and displayed on public tracking timeline.
  4. Delivery completed: Electronic Proof of Delivery (POD) / receiver signature captured.
  5. If non-delivery occurs: NDR ticket generated with automated customer self-service link for reattempt.

---

## 3. Synchronized Database Entities (Single Source of Truth)

```
  ┌─────────────────────────────────────────────────────────────┐
  │                         Shipment                            │
  │ id, booking_number, awb_number, customer_id, tenant_id      │
  │ status, payment_status, payment_mode, total_price           │
  │ sender_*, receiver_*, actual_weight, chargeable_weight      │
  └──────────┬──────────────┬──────────────┬─────────────┬──────┘
             │              │              │             │
      1:N    │       1:N    │       1:N    │      1:1    │
 ┌───────────▼──┐ ┌─────────▼──┐ ┌─────────▼──┐ ┌────────▼──────────┐
 │TrackingEvent │ │ShipmentDoc │ │ NDR Record │ │ReleaseGateStatus  │
 │status, title │ │doc_type    │ │reason,     │ │payment_ok,        │
 │location, time│ │status, url │ │action_plan │ │weight_ok, is_open │
 └──────────────┘ └────────────┘ └────────────┘ └───────────────────┘
```

By anchoring all platform interactions to the central `Shipment` record and enforcing automated gate evaluations on every state change, UniEx ICMS completely eliminates duplicate data re-entry, prevents revenue leakage from unbilled weight, and delivers a unified logistics experience.
