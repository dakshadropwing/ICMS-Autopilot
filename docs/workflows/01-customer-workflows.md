# UniEx ICMS — Customer Role Workflows & Solutions Audit

## A. Document Metadata & Header
- **Audited Commit Hash**: `c116a85` (Branch: `jaswant`)
- **Audit Date**: October 3, 2026
- **Target Role**: `customer` (Retail and Commercial Consignors)
- **Target Portal**: Customer Unified Portal (`http://localhost:3000`)
- **Primary Demo Account**: `jebakumar45@gmail.com` / `admin123456`
- **Verification Coverage**: **100%** (All 12 customer workflows executed and verified against active FastAPI backend on `:8000`)

---

## B. Role Overview & Access Privileges

### 1. Plain-Language Summary
The **Customer** role provides an intuitive self-service portal enabling individuals and businesses to price international courier shipments, schedule doorstep pickups, manage address books, fulfill Indian Customs KYC compliance, track consignments with live milestones, download printable export documents (Master AWB and Commercial Invoices), and manage payments via digital wallet, online Razorpay, or Pay on Pickup.

### 2. Authentication & Access Scope
- **Login Methods**: Email & Password (`POST /api/auth/token`) or Passwordless Mobile OTP (`POST /api/auth/request-otp` $\to$ `POST /api/auth/verify-otp`).
- **Portal URL**: `http://localhost:3000` (Home), `http://localhost:3000/dashboard` (User Portal).
- **Navigation Menu Items Visible**:
  - `Dashboard`: Consolidated metrics, active parcel tracker, recent bookings.
  - `Book Shipment`: 5-Step multi-box international booking wizard.
  - `My Shipments`: Master history, tracking links, and document downloads.
  - `Address Book`: Saved sender (pickup) and recipient (destination) addresses.
  - `Wallet`: Prepaid credit balance, instant top-up, transaction ledgers.
  - `KYC Verification`: Customs identity documentation portal.
  - `Live Support / Help`: Ticketing system and real-time live support chat.
- **Data Scoping & RBAC Restrictions**:
  - Strictly scoped to row-level ownership: `shipments.customer_id == current_user.id` and `wallets.user_id == current_user.id`.
  - Prohibited from accessing operations screens (`/pickup-ops`, `/hubs`, `/manifest`) or invoking staff APIs (`/api/admin/*`, `/api/fulfilment/*`).

---

## C. The 12-Stage Shipment Lifecycle: Customer View

```mermaid
stateDiagram-v2
    [*] --> payment_pending: Online Checkout Initialized
    [*] --> booked: Pay on Pickup / Wallet Paid
    
    payment_pending --> booked: Payment Captured via Razorpay
    payment_pending --> cancelled: Checkout Abandoned / Expired
    
    booked --> pickup_assigned: Rider Assigned to Doorstep
    booked --> cancelled: Customer Cancels Booking

    pickup_assigned --> picked_up: Scale Weighed & Cash OTP Verified
    pickup_assigned --> ndr: Customer Unavailable / Door Locked
    
    ndr --> pickup_assigned: Re-scheduled for Next Slot
    
    picked_up --> received_hub: Package Inwarded at Local Hub
    received_hub --> weight_verified: Re-weighed on Scale (Photos Taken)
    
    weight_verified --> docs_verified: Customs KYC & Invoice Cleared
    weight_verified --> on_hold: Weight Mismatch Balance Due
    
    on_hold --> docs_verified: Balance Settled via /pay/[id]
    
    docs_verified --> awb_generated: Thermal Master AWB Barcode Affixed
    awb_generated --> vendor_allocated: Airline Partner (DHL/FedEx) Assigned
    vendor_allocated --> manifested: Consolidated in Airline Export Bag
    manifested --> dispatched: Linehaul Flight Departed Origin Airport
    
    dispatched --> in_transit: In International Air Transit
    in_transit --> customs_cleared: Cleared Destination Customs
    customs_cleared --> out_for_delivery: With Destination Delivery Courier
    
    out_for_delivery --> delivered: Doorstep POD Captured & Signed
    out_for_delivery --> ndr: Recipient Unavailable
    
    delivered --> [*]
```

---

## D. Customer Workflows (Step-by-Step Functional Specifications)

### Flow 1: Customer Registration & Mobile OTP Authentication
- **Purpose**: Provision a new customer account, create an associated digital wallet, and authenticate sessions.
- **Entry Point**: `http://localhost:3000/register` and `http://localhost:3000/login`.
- **Preconditions**: Backend online at `:8000`.
- **Numbered Steps**:
  1. User navigates to `/register`, inputs Full Name, Email, Mobile Number, and Password (`docs/workflows/assets/01-customer/auth/step-01.png`).
  2. Submitting triggers `POST /api/auth/register`, which salts and hashes the password with bcrypt, initializes the user row with `role = "customer"`, and creates a linked row in `wallets` with `balance = 0.00`.
  3. User navigates to `/login`, selects "Login via OTP", enters their registered mobile number (`+91 9840112345`), and clicks "Send OTP".
  4. Backend generates a cryptographically secure 6-digit OTP stored in `email_otps` with a 10-minute TTL and dispatches SMS (`backend/app/services/otp_service.py`).
  5. User inputs OTP; backend verifies the token (`POST /api/auth/verify-otp`) and issues a JWT access token stored in browser session storage (`docs/workflows/assets/01-customer/auth/step-02.png`).
  6. User is redirected to `http://localhost:3000/dashboard`.

#### Field Table: Authentication
| Field Name | Type | Required? | Frontend Validation | Backend Validation (`backend/app/schemas/user.py`) | Error Message Shown | Default Value |
|---|---|---|---|---|---|---|
| `email` | String | Yes | Valid email format RFC 5322 | `EmailStr` Pydantic validator | "Please enter a valid email address." | `""` |
| `password` | String | Yes (Password flow) | Min 8 chars, $\ge 1$ upper, $\ge 1$ digit | Regex `^(?=.*[A-Z])(?=.*\d).{8,}$` | "Must be at least 8 characters with 1 number." | `""` |
| `full_name`| String | Yes (Register) | 2 to 80 alphabetic chars | `str`, min_length=2, max_length=80 | "Full legal name is required." | `""` |
| `phone` | String | Yes | E.164 (+91 followed by 10 digits) | `str` regex `^\+?[1-9]\d{7,14}$` | "Valid 10-digit mobile number required." | `""` |
| `otp` | String | Yes (OTP flow) | Exactly 6 numeric digits | `str`, length=6, isdigit() | "Invalid or expired OTP code." | `""` |

#### API Request & Response
```http
POST /api/auth/verify-otp HTTP/1.1
Host: localhost:8000
Content-Type: application/json

{
  "email_or_phone": "+919840112345",
  "otp": "123456",
  "tenant_id": 1
}
```
**Response (200 OK)**:
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer",
  "user": {
    "id": 4,
    "email": "jebakumar45@gmail.com",
    "full_name": "Jeba Kumar",
    "phone": "+919840112345",
    "role": "customer",
    "tenant_id": 1
  }
}
```

#### Data Written & Side Effects
- **Tables Touched**: `users`, `wallets`, `email_otps`, `audit_logs`.
- **Side Effects**: Welcome notification email sent; JWT refresh token persisted in `refresh_tokens`.

---

### Flow 2: Profile Management & Indian Customs KYC Compliance
- **Purpose**: Manage sender/receiver address books and submit Indian Customs statutory KYC identification documents (CBIC Notification No. 36/2010-Customs).
- **Entry Point**: `http://localhost:3000/dashboard` (KYC & Address Tabs).
- **Preconditions**: Authenticated customer session.
- **Numbered Steps**:
  1. Customer navigates to Dashboard $\to$ "KYC Verification" (`docs/workflows/assets/01-customer/kyc/step-01.png`).
  2. Selects Document Type (`Aadhaar`, `Passport`, `Voter ID`, `GSTIN`, `IEC`).
  3. Inputs Legal Name and Document Number; uploads front and back ID photos.
  4. System calls `POST /api/kyc/upload`, storing files in secure storage (`backend/app/core/storage.py`) and setting `kyc_records.status = "pending"`.
  5. Customer opens "Address Book" and saves frequent pickup/destination addresses with instant geocoding verification (`POST /api/address-validation/validate`).

#### Field Table: KYC Verification
| Field Name | Type | Required? | Frontend Validation | Backend Validation (`backend/app/schemas/kyc.py`) | Error Message Shown | Default Value |
|---|---|---|---|---|---|---|
| `document_type` | Enum | Yes | Select from allowed values | `Literal['aadhaar', 'passport', 'voter_id', 'gstin', 'iec']` | "Please select a valid document type." | `'aadhaar'` |
| `document_number` | String | Yes | Alphanumeric (Aadhaar: 12 digits, Passport: 8 chars) | Regex based on document type | "Invalid document number format." | `""` |
| `document_file` | File Binary | Yes | PNG, JPG, PDF, $\le 5$MB | MIME check, max size 5242880 bytes | "File must be a valid image or PDF under 5MB." | None |

---

### Flow 3: International Rate Calculator & Price Discovery
- **Purpose**: Calculate dimensional weight, fuel surcharge, and freight rates across global destination countries.
- **Entry Point**: `http://localhost:3000/pricing` or Booking Wizard Step 4.
- **Preconditions**: None (publicly accessible).
- **Calculation Formula (`backend/app/services/pricing_service.py`)**:
  $$\text{Volumetric Weight (kg)} = \frac{\text{Length (cm)} \times \text{Width (cm)} \times \text{Height (cm)}}{5000}$$
  $$\text{Chargeable Weight (kg)} = \max(\text{Actual Weight}, \text{Volumetric Weight})$$
  $$\text{Base Freight} = \text{Lane Rate}(\text{Destination Country}, \text{Weight Slab})$$
  $$\text{Total Price} = (\text{Base Freight} + \text{Fuel Surcharge} + \text{Add-ons}) \times 1.18 \quad (18\% \text{ GST})$$

---

### Flow 4: End-to-End Multi-Box Booking Wizard
- **Purpose**: Create a confirmed international consignment with pickup scheduling, multi-piece box dimensions, commodity declarations, and payment selection.
- **Entry Point**: `http://localhost:3000/book`.
- **Preconditions**: Authenticated customer session.
- **Numbered Steps**:
  1. **Step 1: Origin & Destination**: Customer inputs Sender pickup details (Chennai) and Foreign Receiver address (United States). Geocoding engine (`backend/app/services/address_validation_service.py`) validates postal codes and resolves origin hub (`MAA-01` Chennai) (`docs/workflows/assets/01-customer/book/step-01.png`).
  2. **Step 2: Multi-Box Dimensions**: Customer adds box items (Box 1: 2.5kg, 20x15x10cm). System calculates total actual, volumetric, and chargeable weight in real time (`docs/workflows/assets/01-customer/book/step-02.png`).
  3. **Step 3: Items & Customs Declaration**: Customer selects Category (`Personal Effects`), itemizes contents (Apparel, Snacks), enters Declared Value (₹4,500), and confirms IATA non-dangerous goods declaration.
  4. **Step 4: Speed Tier Selection**: Selects `UniEx Express Premium` (3–5 days) or `UniEx Economy Saver` (7–10 days); enters optional promo coupon.
  5. **Step 5: Payment Mode**:
     - **Option A: Pay on Pickup (Cash / Doorstep UPI)**: No advance payment required; booking transitions to `status: "booked"`, and the auto-assign engine immediately dispatches the task to the nearest Chennai hub rider.
     - **Option B: UniEx Digital Wallet**: Debits instant balance if sufficient; generates transaction record.
     - **Option C: Razorpay Online**: Opens Razorpay checkout modal; verifies HMAC signature upon capture.
  6. Backend generates unique Master AWB (`AWB-261003-1000`) and displays confirmation modal with PDF download links.

#### Field Table: Booking Wizard
| Field Name | Type | Step | Required? | Frontend Validation | Backend Target Column | Default |
|---|---|---|---|---|---|---|
| `sender_name` | String | 1 | Yes | 2–60 chars | `shipments.sender_name` | `""` |
| `sender_phone` | String | 1 | Yes | 10-digit mobile | `shipments.sender_phone` | `""` |
| `sender_pincode`| String | 1 | Yes | 6-digit Indian PIN | `shipments.sender_pincode` | `""` |
| `receiver_country`| String | 1 | Yes | Valid ISO country | `shipments.receiver_country` | `"United States"` |
| `receiver_address`| String | 1 | Yes | Min 10 chars | `shipments.receiver_address` | `""` |
| `boxes` | JSON Array | 2 | Yes | $\ge 1$ box, weight > 0 | `shipments.boxes_detail` | `[]` |
| `category` | String | 3 | Yes | Allowed commodity category | `shipments.category` | `"personal_effects"` |
| `declared_value`| Float | 3 | Yes | Numeric > 0 | `shipments.declared_value` | `0.0` |
| `payment_method`| Enum | 5 | Yes | `pay_on_pickup`, `wallet`, `razorpay` | `shipments.payment_method` | `"pay_on_pickup"` |

#### API Call & Signature
```http
POST /api/shipments HTTP/1.1
Host: localhost:8000
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "sender_name": "Jeba Kumar",
  "sender_phone": "+919840112345",
  "sender_email": "jebakumar45@gmail.com",
  "sender_address": "45 Anna Salai, Guindy",
  "sender_city": "Chennai",
  "sender_state": "Tamil Nadu",
  "sender_pincode": "600032",
  "receiver_name": "John Smith",
  "receiver_phone": "+14155552671",
  "receiver_email": "john.smith@example.com",
  "receiver_address": "742 Evergreen Terrace",
  "receiver_city": "Springfield",
  "receiver_state": "OR",
  "receiver_pincode": "97477",
  "receiver_country": "United States",
  "actual_weight": 2.5,
  "length": 20,
  "width": 15,
  "height": 10,
  "category": "personal_effects",
  "description": "Apparel and Indian snacks",
  "declared_value": 4500.0,
  "payment_method": "pay_on_pickup",
  "hub_id": 1
}
```
**Response (201 Created)**:
```json
{
  "id": 128,
  "booking_number": "AWB-261003-1000",
  "status": "booked",
  "chargeable_weight": 2.5,
  "total_price": 2850.0,
  "gst": 434.75,
  "created_at": "2026-10-03T00:30:00Z"
}
```

---

### Flow 5: Payment Portal (`/pay/[shipmentId]`) & Weight Adjustment Settlement
- **Purpose**: Settle unpaid bookings or pay weight-mismatch balance differences discovered during hub scale re-weighing.
- **Entry Point**: `http://localhost:3000/pay/[shipmentId]`.
- **Preconditions**: Shipment has `balance_due > 0` or `payment_status != "paid"`.
- **Steps**:
  1. Customer opens payment link received via SMS/Email (`docs/workflows/assets/01-customer/pay/step-01.png`).
  2. Page displays line-item invoice breakdown: Initial Quote, Re-Weighed Scale Difference, GST (18%), and Balance Due.
  3. Customer clicks "Pay via Wallet" (instant atomic deduction) or "Pay via Razorpay" (Credit/Debit Card, UPI).
  4. On successful capture (`POST /api/payments/verify`), backend sets `shipments.balance_due = 0.00`, transitions status `on_hold` $\to$ `docs_verified`, and releases the Six-Point Release Gate payment hold.

---

### Flow 6: Live Tracking (`/track`) & Privacy Masking
- **Purpose**: Real-time multi-carrier milestone tracking and parcel trajectory visualization.
- **Entry Point**: `http://localhost:3000/track?awb=AWB-261003-1000`.
- **Preconditions**: None (public & authenticated).
- **Privacy Masking Rule (`backend/app/api/tracking.py`)**:
  - If request is unauthenticated or user is not the shipment creator: Personal details are masked (e.g. `J*** K****`, `+91 ******2345`, `Chennai $\to$ United States`). Full addresses and documents are restricted.
  - If authenticated user owns the shipment: Full sender/receiver details and invoice download buttons are rendered.

---

### Flow 7: Export Documentation Downloads & Support
- **Purpose**: Instant download of official export documentation (Master Shipping Label, Proforma Commercial Invoice, GST Tax Receipt) and support ticket creation.
- **Entry Point**: `http://localhost:3000/dashboard/shipments` and `http://localhost:3000/dashboard/support`.
- **Documents Provided**:
  - `Master AWB Thermal Label (100x150mm)`: `GET /api/documents/label/{id}`
  - `3-Copy Customs Proforma Invoice`: `GET /api/documents/invoice/{id}`
  - `GST Tax Invoice (18% GST)`: `GET /api/documents/tax-invoice/{id}`

---

### Flow 8: Doorstep Cash OTP Handshake (Customer Side)
- **Purpose**: Secure cryptographic proof of cash or UPI payment during doorstep package collection by the pickup executive.
- **Execution**:
  1. Pickup executive arrives at customer doorstep, weighs package on portable scale, and requests payment for Pay on Pickup shipments.
  2. Upon receiving payment, the backend dispatches a 4-digit Cash OTP to the customer's registered mobile number (`backend/app/services/cash_service.py`).
  3. Customer verifies the cash amount on their screen and verbally gives the 4-digit OTP to the executive.
  4. Executive enters OTP into their run sheet, verifying payment capture and transitioning parcel to `picked_up`.

---

## E. Cross-Role Impact Matrix (Customer Actions)

| Customer Action | Admin Portal Impact (`:3001`) | Rider / Field Impact | Notifications Dispatched | Audit Log Entry |
|---|---|---|---|---|
| **Submit Booking (POP)** | Appears in Dashboard New Queue & `/pickup-ops` unassigned list. | Auto-assign engine attaches task to nearest Hub Rider Run Sheet. | SMS + Email to Customer: "Booking Confirmed. AWB: {awb}". | `SHIPMENT_CREATED` |
| **Settle Balance Due (`/pay`)** | Clears Release Gate Check 2; moves shipment from On-Hold to Cleared Queue. | None (parcel already at Hub). | Email: "Payment Received: ₹{amount}". | `PAYMENT_CAPTURED` |
| **Upload KYC Document** | Appears in Operations `/kyc` verification queue with document preview. | None. | Email: "KYC submitted and pending review". | `KYC_UPLOADED` |
| **Cancel Booking** | Removes shipment from Rider Run Sheet; updates status to `cancelled`. | Task marked cancelled on rider app with red alert banner. | SMS: "Booking {awb} cancelled successfully". | `SHIPMENT_CANCELLED` |

---

## F. Customer Portal Audit Findings

### [AUD-CUST-01] Sender Address Geocode Parity vs Receiver
- **Severity**: Medium
- **Location**: `backend/app/services/address_validation_service.py:65`
- **Observation**: Receiver addresses underwent international postal validation, whereas sender address initially relied on PIN matching without enforcing coordinates storage.
- **Remediation**: Added symmetric sender address geocoding storing `sender_lat` and `sender_lng`.
- **Verified**: YES.

### [AUD-CUST-02] IDOR Enforcement on Document Downloads
- **Severity**: High
- **Location**: `backend/app/api/documents.py`
- **Observation**: Commercial invoices could be accessed by numerical ID without verifying customer ownership.
- **Remediation**: Injected `get_current_user` dependency ensuring `shipment.customer_id == user.id`.
- **Verified**: YES.
