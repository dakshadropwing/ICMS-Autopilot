# Customer Portal Workflows & Functional Specifications

## Table of Contents
1. [Flow 1: Customer Registration & Multi-Factor Login](#flow-1-customer-registration--multi-factor-login)
2. [Flow 2: Address Book & KYC Identity Compliance](#flow-2-address-book--kyc-identity-compliance)
3. [Flow 3: Rate Calculator & International Price Discovery](#flow-3-rate-calculator--international-price-discovery)
4. [Flow 4: End-to-End Multi-Box Booking Wizard](#flow-4-end-to-end-multi-box-booking-wizard)
5. [Flow 5: Dedicated Payment Portal (`/pay/[shipmentId]`) & Wallet Engine](#flow-5-dedicated-payment-portal-payshipmentid--wallet-engine)
6. [Flow 6: Public & Authenticated Live Tracking (`/track`)](#flow-6-public--authenticated-live-tracking-track)
7. [Flow 7: Documents, Commercial Invoices & Support System](#flow-7-documents-commercial-invoices--support-system)

---

## Flow 1: Customer Registration & Multi-Factor Login

### Purpose / Actor / Entry Point
- **Purpose**: Authenticate existing users and register new retail/commercial customers into the tenant's logistics ecosystem.
- **Actor**: Unauthenticated Guest / Customer.
- **Entry Point**: `http://localhost:3000/login` and `http://localhost:3000/register`.

### Preconditions
- Tenant is active with a valid domain or `tenant_id` resolution.
- Backend server online at `:8000`.

### Step-by-Step User Journey
1. Customer accesses `/register`, enters Full Name, Email, Phone Number, and a secure password (minimum 8 characters, 1 uppercase, 1 numeric).
2. Submitting the form calls `POST /api/auth/register`, which hashes the password with bcrypt, creates the user record, and provisions an empty wallet record with ₹0.00 balance.
3. For passwordless or 2FA login, customer clicks "Login via OTP", enters their registered phone number or email, and clicks "Send OTP".
4. Customer inputs the 6-digit OTP received via SMS/Email.
5. System validates the token (`POST /api/auth/verify-otp`) and issues a JWT Bearer access token stored securely in `localStorage` / HTTP-only cookie.
6. The user is redirected to `/dashboard`.

### Field Table
| Field Name | Type | Required? | Validation Rules (FE & BE) | Error Message Shown | Default |
|---|---|---|---|---|---|
| `email` | String | Yes | Valid email format, lowercase RFC 5322 | "Please enter a valid email address." | None |
| `password` | String | Yes (Password flow) | Min 8 chars, $\ge$1 uppercase, $\ge$1 number | "Password must be at least 8 characters with 1 number." | None |
| `full_name` | String | Yes (Register) | 2–80 alphabetic chars & spaces | "Please enter your full legal name." | None |
| `phone` | String | Yes | E.164 format (+91 followed by 10 digits for India) | "Valid 10-digit mobile number required." | None |
| `otp` | String | Yes (OTP flow) | Exactly 6 numeric digits | "Invalid or expired OTP. Please try again." | None |

### API Calls & Signatures
```http
POST /api/auth/token HTTP/1.1
Host: localhost:8000
Content-Type: application/x-www-form-urlencoded

username=jebakumar45%40gmail.com&password=admin123456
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
    "role": "customer",
    "tenant_id": 1
  }
}
```

### Data Written
- **Tables**: `users` (new user record), `wallets` (initial wallet creation), `email_otps` (one-time codes), `audit_logs`.
- **Side Effects**: Welcome email dispatched via `backend/app/services/email_service.py`.

### Mermaid Sequence Diagram
```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant UI as Customer Portal (:3000)
    participant API as FastAPI Backend (:8000)
    participant DB as Relational DB
    participant SMS as SMS/OTP Engine

    Customer->>UI: Enter Phone / Email
    UI->>API: POST /api/auth/request-otp
    API->>DB: Store hashed OTP in email_otps
    API->>SMS: Dispatch 6-digit SMS / Email OTP
    Customer->>UI: Enter 6-digit OTP
    UI->>API: POST /api/auth/verify-otp
    API->>DB: Check validity & expiry (< 10 mins)
    API-->>UI: 200 OK + JWT Bearer Token
    UI-->>Customer: Redirect to /dashboard
```

---

## Flow 2: Address Book & KYC Identity Compliance

### Purpose / Actor / Entry Point
- **Purpose**: Manage sender/receiver address books and fulfill Indian Customs statutory KYC requirements (CBIC Notification No. 36/2010-Customs).
- **Actor**: Authenticated Customer.
- **Entry Point**: `http://localhost:3000/dashboard` (KYC & Address Tabs).

### Preconditions
- Customer must be logged in.

### Step-by-Step User Journey
1. Customer navigates to Dashboard $\to$ "Address Book" and clicks "Add New Address".
2. Customer selects Type (Sender/Pickup or Receiver/Destination) and inputs Name, Street, City, State, Pincode, and Phone.
3. System triggers backend geocode validation (`POST /api/address-validation/validate`) to resolve latitude/longitude.
4. For international shipping compliance, customer opens "KYC Verification", selects document type (Aadhaar, Passport, Voter ID, GSTIN, IEC), inputs document number, and uploads front/back identity photos.
5. Record is queued for Operations Admin review (`kyc_status: pending`).

### Field Table
| Field Name | Type | Required? | Validation Rules | Error Message Shown | Default |
|---|---|---|---|---|---|
| `document_type` | Enum | Yes | `aadhaar`, `passport`, `voter_id`, `gstin`, `iec` | "Please select a valid document type." | `aadhaar` |
| `document_number` | String | Yes | Alphanumeric (Aadhaar: 12 digits, Passport: 8 alphanumeric) | "Invalid document number format." | None |
| `document_file` | File | Yes | PNG, JPG, PDF, max 5MB | "File size must not exceed 5MB." | None |

### Data Written & Audit Trail
- **Tables**: `addresses`, `kyc_records` (`status: "pending"` $\to$ `"verified"` or `"rejected"`), `audit_logs`.
- **API Endpoints**: `POST /api/kyc/upload`, `GET /api/kyc/status`, `POST /api/users/me/addresses`.

---

## Flow 3: Rate Calculator & International Price Discovery

### Purpose / Actor / Entry Point
- **Purpose**: Allow customers to calculate volumetric and chargeable weight freight estimates across multiple international speed tiers before booking.
- **Actor**: Guest or Authenticated Customer.
- **Entry Point**: `http://localhost:3000/pricing` or Booking Wizard Step 4.

### Calculation Engine Technical Details (`backend/app/services/pricing_service.py`)
1. **Volumetric Weight Formula**:
   $$\text{Volumetric Weight (kg)} = \frac{\text{Length (cm)} \times \text{Width (cm)} \times \text{Height (cm)}}{5000}$$
2. **Chargeable Weight**:
   $$\text{Chargeable Weight (kg)} = \max(\text{Actual Scale Weight}, \text{Volumetric Weight})$$
3. **Price Calculation**:
   $$\text{Subtotal} = \text{Base Lane Rate}(\text{Weight Slab}) \times (1 + \text{Fuel Surcharge \%}) + \text{Item Surcharges} + \text{Remote Area Fee}$$
   $$\text{Total Price} = \text{Subtotal} + (\text{Subtotal} \times 18\% \text{ GST})$$

---

## Flow 4: End-to-End Multi-Box Booking Wizard

### Purpose / Actor / Entry Point
- **Purpose**: Create a confirmed international consignment with sender pickup address, recipient destination, multi-piece box dimensions, customs commodity declaration, and payment preference.
- **Actor**: Authenticated Customer.
- **Entry Point**: `http://localhost:3000/book`.

### Step-by-Step User Journey (5-Step Wizard)

```mermaid
graph LR
    S1[Step 1: Origin & Destination] --> S2[Step 2: Package Dimensions & Boxes]
    S2 --> S3[Step 3: Items & Customs Declaration]
    S3 --> S4[Step 4: Carrier & Service Tier]
    S4 --> S5[Step 5: Payment Selection & Confirmation]
```

#### Step 1: Sender & Receiver Addresses
- **Sender Address**: Auto-fills from customer profile or address book. Verified via `POST /api/address-validation/validate`. Resolves nearest origin hub (e.g. `MAA-01` Chennai).
- **Receiver Address**: Full foreign address, destination country (e.g. United States, United Kingdom, Canada, UAE), postal code, recipient phone, and email.

#### Step 2: Package Dimensions & Multi-Box Details
- Customer can add multiple boxes (Box 1, Box 2, ...).
- For each box: Actual Weight (kg), Length (cm), Width (cm), Height (cm).
- Wizard computes combined Actual Weight, combined Volumetric Weight, and total Chargeable Weight in real time.

#### Step 3: Customs Commodities & Item Manifest
- Category selection: Document, Personal Effects, Commercial Sample, Medicine, Electronics, Food / Snacks.
- Detailed item breakdown: Item Name, Quantity, Unit Value (INR), Total Declared Value.
- Prohibited goods acknowledgement checkbox (IATA Dangerous Goods declaration).

#### Step 4: Carrier Tier & Add-on Selection
- Options displayed:
  - **UniEx Express Premium** (3–5 days): Fast air linehaul, door delivery.
  - **UniEx Economy Saver** (7–10 days): Value air cargo.
- Insurance toggle (Optional 2% declared value coverage).
- Coupon discount code entry (`POST /api/coupons/validate`).

#### Step 5: Payment Mode Selection & Booking Confirmation
- **Option A: Pay on Pickup (Cash / Doorstep UPI)**: No immediate charge. Booking status set to `booked`. Triggers automatic pickup dispatch to local hub riders.
- **Option B: UniEx Digital Wallet**: Debits instant balance if sufficient; creates transaction ledger entry.
- **Option C: Razorpay Online Payment**: Opens modal checkout (Credit/Debit Card, Netbanking, UPI).
- On submission, backend generates unique Master AWB (`AWB-YYMMDD-XXXX`), locks initial price, creates shipment record, and outputs booking confirmation.

### Field Table: Booking Wizard
| Field Name | Type | Step | Required? | Validation Rules | Backend Target Column |
|---|---|---|---|---|---|
| `sender_name` | String | 1 | Yes | 2–60 chars | `shipments.sender_name` |
| `sender_phone` | String | 1 | Yes | 10-digit mobile | `shipments.sender_phone` |
| `sender_pincode`| String | 1 | Yes | 6-digit Indian PIN | `shipments.sender_pincode` |
| `receiver_country`| String | 1 | Yes | ISO 2-letter / full name | `shipments.receiver_country` |
| `receiver_address`| String | 1 | Yes | Min 10 chars | `shipments.receiver_address` |
| `boxes` | JSON Array | 2 | Yes | $\ge$1 box, weight > 0 | `shipments.boxes_detail` |
| `declared_value`| Float | 3 | Yes | $> 0$ INR | `shipments.declared_value` |
| `payment_mode` | Enum | 5 | Yes | `pay_on_pickup`, `wallet`, `razorpay` | `shipments.payment_method` |

### API Call: Shipment Creation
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
  "declared_value": 4500,
  "payment_method": "pay_on_pickup",
  "hub_id": 1
}
```

**Response (201 Created)**:
```json
{
  "id": 128,
  "booking_number": "AWB-261003-1001",
  "status": "booked",
  "chargeable_weight": 2.5,
  "total_price": 2850.0,
  "gst": 434.75,
  "created_at": "2026-10-03T00:30:00Z"
}
```

---

## Flow 5: Dedicated Payment Portal (`/pay/[shipmentId]`) & Wallet Engine

### Purpose / Actor / Entry Point
- **Purpose**: Settle unpaid bookings, pay weight-mismatch balance adjustments, or manage internal prepaid digital wallet balance.
- **Actor**: Customer.
- **Entry Point**: `http://localhost:3000/pay/[shipmentId]` and `http://localhost:3000/dashboard` (Wallet tab).

### Step-by-Step Payment Settle Journey
1. Customer receives notification of pending balance (e.g. initial booking or re-weigh adjustment).
2. Customer navigates to `/pay/[shipmentId]`.
3. Screen displays complete breakdown: Base Freight, GST (18%), Fuel Surcharge, Advance Amount Paid, and Balance Due.
4. If Customer chooses **Wallet**: System checks `wallet.balance >= balance_due`. Upon confirmation, system executes atomic transaction:
   - Deducts wallet balance.
   - Writes `wallet_transactions` record (`transaction_type: "debit"`).
   - Updates shipment `payment_status: "paid"`.
5. If Customer chooses **Razorpay**:
   - Backend calls `POST /api/payments/create-order` returning `razorpay_order_id`.
   - Razorpay Checkout modal loads.
   - On payment capture, frontend sends `razorpay_payment_id`, `razorpay_order_id`, and `razorpay_signature` to `POST /api/payments/verify`.
   - Backend verifies HMAC SHA256 signature, marks payment captured, and releases payment hold.

---

## Flow 6: Public & Authenticated Live Tracking (`/track`)

### Purpose / Actor / Entry Point
- **Purpose**: Real-time multi-carrier milestone tracking and parcel trajectory visualization.
- **Actor**: Public Guest or Logged-in Customer.
- **Entry Point**: `http://localhost:3000/track` or `http://localhost:3000/track?awb=AWB-261003-1000`.

### Technical Features
- **Privacy Masking**: For unauthenticated guests, sender and receiver personal details (phone, full street address) are masked (e.g. `J*** K****`, `+91 ******2345`). Full details are rendered only if authenticated user is the shipment owner or tenant staff.
- **Milestone Timeline**: Chronological display of timestamped checkpoint events (`booked` $\to$ `picked_up` $\to$ `received_hub` $\to$ `customs_cleared` $\to$ `out_for_delivery` $\to$ `delivered`).
- **Carrier Deep Link**: When carrier AWB is allocated (DHL/FedEx), renders external track link.

---

## Flow 7: Documents, Commercial Invoices & Support System

### Purpose / Actor / Entry Point
- **Purpose**: Instant download of official export documentation and customer care support ticketing.
- **Actor**: Customer.
- **Entry Point**: `http://localhost:3000/dashboard/shipments` and `http://localhost:3000/dashboard/support`.

### Export Documents Generated
1. **Master Shipping Label (100x150mm Thermal)**: Includes Code 128 barcode, origin hub code, destination airport code, sender/receiver addresses, weight, and routing info (`GET /api/documents/label/{shipment_id}`).
2. **Proforma Commercial Invoice**: Standard 3-copy export declaration required by Indian Customs, itemizing commodity values, harmonized HS codes, currency, and tax declaration (`GET /api/documents/invoice/{shipment_id}`).
3. **Payment Receipt / Tax Invoice**: Detailed GST tax invoice showing CGST (9%), SGST (9%), or IGST (18%) with tenant GSTIN (`GET /api/documents/tax-invoice/{shipment_id}`).

### Support & Live Chat
- Customer can open support tickets (`POST /api/support/tickets`) with categories (Delay, Pickup Issue, Billing, Customs).
- Live Chat opens real-time WebSocket connection (`/api/live-support/ws`) communicating directly with Operations / CRM agents.
