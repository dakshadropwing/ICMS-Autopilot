# UNIEX ICMS — CLIENT LIVE DEMONSTRATION OPERATOR SCRIPT
**Exact Step-by-Step Operator Playbook for Client Trial Presentation**
*Version: 2.0.0 | Demo Target: Full End-to-End International Logistics Lifecycle*

---

## 1. Demo Flow Overview & Personas

This script details the precise sequential walkthrough to demonstrate the complete UniEx International Courier Management System (ICMS) to prospective clients and stakeholders.

### Persona Credentials & Accounts:
| Persona | Email / Identifier | Password / Role | Target Screen |
| :--- | :--- | :--- | :--- |
| **Customer** | `customer.demo@uniex.in` | `DemoPass123!` / `customer` | `http://localhost:3000/login` & `/book` |
| **Field Executive (Rider)** | `rider.demo@uniex.in` | `DemoPass123!` / `pickup_executive` | `http://localhost:3000/delivery` |
| **Operations Manager** | `ops.demo@uniex.in` | `DemoPass123!` / `operations` | `http://localhost:3000/admin` |
| **Finance Officer** | `admin.demo@uniex.in` | `DemoPass123!` / `admin` | `http://localhost:3000/admin` (Day-End) |
| **Superadmin** | `superadmin@uniex.in` | `DemoPass123!` / `superadmin` | `http://localhost:3000/superadmin` |

---

## 2. Step-by-Step Operator Execution Sequence

```
====================================================================================================
STAGE 1: CUSTOMER PERSONA — RATE CALCULATION & BOOKING
====================================================================================================
```

### Step 1.1: Customer Authentication (Mobile SMS OTP & Password)
- **Login / Persona**: Customer (`customer.demo@uniex.in` or Phone `9876543210`)
- **Screen**: `http://localhost:3000/login`
- **Action**:
  1. Demonstrate the "Email / Password" login tab.
  2. Switch to the "Mobile SMS OTP" tab.
  3. Enter phone number `9876543210` and click "Send Verification Code".
  4. Enter received OTP (or dev code `123456`) and click "Verify & Login".
- **Expected Result**: Successfully authenticates, issues JWT token, and redirects to `/customer` portal or `/book`.
- **Evidence Screenshot**: `01_customer_login_phone_sms_otp.png`
- **External API Involved**: **NO (Dev SMS Mode)** / **YES (when 2Factor/Twilio active)**

---

### Step 1.2: Interactive Rate Calculation & Volumetric Weight Derivation
- **Login / Persona**: Customer (or Public Guest)
- **Screen**: `http://localhost:3000/pricing`
- **Action**:
  1. Select Destination Country: `United States`.
  2. Enter Actual Weight: `3.5 kg`.
  3. Enter Dimensions: Length `30 cm`, Width `20 cm`, Height `15 cm`.
  4. Select Category: `Document & Parcels`.
  5. Click "Calculate Shipping Rate".
- **Expected Result**:
  - Calculates Volumetric Weight: $(30 \times 20 \times 15) / 5000 = 1.8\text{ kg}$.
  - Derives Chargeable Weight: $\max(3.5, 1.8) = 3.5\text{ kg}$.
  - Renders carrier options (UniEx Special ₹2,519.30, Atlantic ₹4,552.73, DHL ₹7,815.88, FedEx ₹10,217.30).
- **Evidence Screenshot**: `02_rate_calculator_volumetric_breakdown.png`
- **External API Involved**: **NO (Authoritative Server-Side Tariff Engine)**

---

### Step 1.3: Booking Wizard — Postal Validation, GPS Pin & Customs KYC
- **Login / Persona**: Customer (`customer.demo@uniex.in`)
- **Screen**: `http://localhost:3000/book`
- **Action**:
  1. **Step 1 (Package Specs)**: Enter destination `United States`, postal code `90210`. Verify green badge "Valid Postal Code". Select Medicine / Electronics surcharge if applicable.
  2. **Step 2 (Sender Details & Pickup Pin)**: Click "Locate Me" GPS pin to populate coordinates. Select tomorrow's date and "9 AM - 12 PM" slot.
  3. **Step 3 (Receiver & Customs KYC)**: Enter consignee details. Upload Aadhaar / KYC document. Point out the OCR status badge (`🟡 EXTERNAL CREDENTIAL REQUIRED`).
  4. **Step 4 (Wallet & Checkout)**: Apply coupon code `WELCOME50`. Toggle "Use Wallet Balance (₹1,500.00)" to deduct credit. Select payment method (Razorpay or Cash). Click "Confirm & Book Consignment".
- **Expected Result**: Consignment booked with unique number `#ICMS-20260831-XXXX`. Razorpay payment captured or Cash on Pickup flagged.
- **Evidence Screenshot**: `03_booking_step1_package_postal_validation.png` to `06_booking_step4_wallet_checkout.png`
- **External API Involved**: **YES (Browser GPS API + Razorpay Payment SDK)**

---

```
====================================================================================================
STAGE 2: FIELD EXECUTIVE PERSONA — DOORSTEP PICKUP & DUAL OTP
====================================================================================================
```

### Step 2.1: Mobile Run Sheet & Google Maps Navigation
- **Login / Persona**: Field Delivery Executive (`rider.demo@uniex.in`)
- **Screen**: `http://localhost:3000/delivery`
- **Action**:
  1. View assigned pickup card under the "Pickups" tab.
  2. Tap "Maps" to launch Google Maps deep link navigation to sender's address.
  3. Tap "Call" or "WhatsApp" to simulate contacting the customer.
  4. Tap "Doorstep Pickup Verification".
- **Expected Result**: Google Maps navigation opens in new tab with exact coordinates; Pickup verification modal appears.
- **Evidence Screenshot**: `07_delivery_portal_run_sheet.png`
- **External API Involved**: **YES (Google Maps Protocol & Device Telephony)**

---

### Step 2.2: Handover Pickup OTP & Cash Verification OTP Verification
- **Login / Persona**: Field Delivery Executive (`rider.demo@uniex.in`)
- **Screen**: `http://localhost:3000/delivery` (Pickup Modal)
- **Action**:
  1. Tap "Send Pickup OTP via WhatsApp".
  2. Enter 6-digit Pickup OTP shared by customer and click "Verify Handover".
  3. If Cash booking: Tap "Send Cash OTP". Enter 4-digit Cash OTP and physical receipt number. Click "Verify Cash Collected".
  4. Tap "Complete Pickup & Notify Customer".
- **Expected Result**:
  - Gating checks pass with green badges ("Handover OK", "Cash Collected").
  - Status updates to `picked_up`.
  - ₹50 staff incentive automatically accrues to rider's account.
- **Evidence Screenshot**: `07_delivery_portal_run_sheet.png`
- **External API Involved**: **NO (Local Cryptographic Verification)** / **YES (when WhatsApp provider configured)**

---

```
====================================================================================================
STAGE 3: CENTRAL HUB & OPERATIONS — INWARD SCAN & 6-POINT RELEASE GATE
====================================================================================================
```

### Step 3.1: Central Hub Inward & Scale Re-Weigh Station
- **Login / Persona**: Operations Supervisor (`ops.demo@uniex.in`)
- **Screen**: `http://localhost:3000/admin` (Ops Console / Shipments)
- **Action**:
  1. Locate the parcel in the shipment queue.
  2. Click "Check-in to Hub" $\to$ status advances to `received_hub`.
  3. Enter verified scale weight `3.5 kg`. Disparity calculates to $0.0\%$.
  4. (Optional Demo: Enter `4.5 kg` $\to$ Disparity $28.5\% \to$ Triggers "WEIGHT MISMATCH HOLD").
- **Expected Result**: Re-weighed weight recorded. 6-point release gate evaluates to "CLEAR FOR DISPATCH".
- **Evidence Screenshot**: `08_admin_ops_carrier_allocation.png` & `09_hub_handover.png`
- **External API Involved**: **NO (Local Operations Logic & Hardware Scale Hook)**

---

### Step 3.2: Universal Carrier Layer Allocation & Master AWB Label
- **Login / Persona**: Operations Supervisor (`ops.demo@uniex.in`)
- **Screen**: `http://localhost:3000/admin` (Carrier Allocator Modal)
- **Action**:
  1. Click "Carrier Allocation & Routing".
  2. Review carrier tariffs (DHL, Atlantic, FedEx, UPS). Note credential status badges (**`🟢 LIVE (REAL API)`** vs **`🟡 EXTERNAL CREDENTIAL REQUIRED`**).
  3. Click "Allocate" next to DHL Express or Atlantic.
  4. Click "Book Consignment with Carrier & Generate Label".
  5. Click "Download Carrier Label" to view barcoded PDF.
- **Expected Result**: Carrier allocated, distinct carrier tracking AWB assigned, and printable PDF shipping label generated.
- **Evidence Screenshot**: `08_admin_ops_carrier_allocation.png`
- **External API Involved**: **NO (Trial Tariff Mode)** / **YES (when live carrier API key present)**

---

```
====================================================================================================
STAGE 4: AUTOMATED TRACKING & CUSTOMER VISIBILITY
====================================================================================================
```

### Step 4.1: Automated Tracking Poller & Webhook Ingestion
- **Login / Persona**: System Background Poller / Operations
- **Screen**: `http://localhost:3000/admin`
- **Action**:
  1. Click "Sync Live Tracking" (or trigger poller daemon).
  2. Inspect timeline events appended (`in_transit`, `customs_cleared`, `out_for_delivery`, `delivered`).
- **Expected Result**: Timeline records chronological milestones with timestamps and location nodes without regressing status.
- **Evidence Screenshot**: `10_tracking.png`
- **External API Involved**: **YES (Carrier Webhook HMAC Security Endpoint)**

---

### Step 4.2: Privacy-Masked Customer Public Tracking
- **Login / Persona**: Public User / Consignee
- **Screen**: `http://localhost:3000/track/ICMS-20260831-XXXX`
- **Action**:
  1. Navigate to the tracking URL or enter booking number on `/track`.
  2. Review the public tracking stepper.
- **Expected Result**: Displays clean progress bar, estimated delivery date, and milestone history with internal staff names and vendor rates masked for privacy.
- **Evidence Screenshot**: `10_tracking_customer_milestone.png`
- **External API Involved**: **NO (Direct Next.js / FastAPI Service)**

---

```
====================================================================================================
STAGE 5: DELIVERY & PROOF OF DELIVERY (POD)
====================================================================================================
```

### Step 5.1: Proof of Delivery (POD) & E-Signature Capture
- **Login / Persona**: Field Delivery Executive (`rider.demo@uniex.in`)
- **Screen**: `http://localhost:3000/delivery` (Deliveries Tab)
- **Action**:
  1. Select shipment under "Deliveries".
  2. Tap "Record Proof of Delivery (POD)".
  3. Enter Received By name: "John Smith", Relationship: "Self".
  4. Draw E-signature on digital canvas.
  5. Tap "Confirm Delivery".
- **Expected Result**:
  - POD recorded with GPS geolocation stamp (`CAPTURED_GPS`).
  - Status transitions to `delivered`.
  - ₹75 delivery incentive awarded to rider.
- **Evidence Screenshot**: `12_delivered.png`
- **External API Involved**: **YES (Device Canvas & Geolocation)**

---

```
====================================================================================================
STAGE 6: FINANCE & SUPERADMIN — P&L AUDIT & INCENTIVE SETTLEMENT
====================================================================================================
```

### Step 6.1: Day-End Financial P&L Audit
- **Login / Persona**: Finance Officer / Admin (`admin.demo@uniex.in`)
- **Screen**: `http://localhost:3000/admin` (Day-End Report)
- **Action**:
  1. Click "Day-End Report" in the admin sidebar.
  2. Select today's date on the date picker.
  3. Review the Executive Financial P&L breakdown:
     - Gross Booked Revenue
     - Net Revenue (excl. 18% GST)
     - 18% GST Collected
     - Linehaul Carrier Cost
     - Gross Profit & Operating Margin %
     - Accrued Staff Incentives
     - Reconciled vs Unreconciled Cash
  4. Click "Print Report" to preview clean printable audit sheet.
- **Expected Result**: Fully balanced ledger matching database transaction records with zero manual calculation errors.
- **Evidence Screenshot**: `09_admin_day_end_pnl_report.png` & `13_pnl.png`
- **External API Involved**: **NO (Database Ledger Query)**

---

### Step 6.2: Superadmin Platform Control & Immutable Audit Logs
- **Login / Persona**: Superadmin (`superadmin@uniex.in`)
- **Screen**: `http://localhost:3000/superadmin`
- **Action**:
  1. Inspect Multi-Tenant overview, Tenant plan allocations, and System Health.
  2. Navigate to `Audit Logs` to view immutable audit records for all user actions, logins, status transitions, and overrides.
- **Expected Result**: Complete platform observability with full timestamped audit trails.
- **Evidence Screenshot**: `14_superadmin.png`
- **External API Involved**: **NO (Enterprise Audit Database)**

---

## 3. Demo Troubleshooting & Operator FAQ

| Issue / Question | Cause | Operator Response |
| :--- | :--- | :--- |
| **Why does the SMS OTP appear in terminal?** | Dev/Trial mode active (`OTP_DEBUG_LOG=true`). | Explain that in local trial mode, OTP is logged securely in server console to avoid burning third-party SMS credits. |
| **Why is OCR marked `CREDENTIAL REQUIRED`?** | Cloud Vision API key is not provisioned for local trial. | Highlight transparency: Show the clear UI badge and demonstrate the seamless manual KYC approval fallback. |
| **Can we test with cash on pickup?** | Yes, select "Cash" in Step 4. | Demonstrate the dual OTP flow where Cash OTP must be entered in addition to Pickup OTP. |
