# UniEx ICMS — International Courier Management System

> Enterprise-grade full-stack platform for **UniEx International Courier & Freight Services Pvt Ltd, Chennai**.  
> Automating end-to-end international courier operations: real-time rate engine quotes, 3-step online booking, Razorpay checkout, automated AWB & commercial invoice PDF generation, carrier linehaul management, 6-point compliance release gates, real-time public tracking, pickup executive field workflows, customer KYC verification, support ticket desks, and automated P&L margin reconciliation.

---

## 🏗️ Architecture & Technology Stack

| Layer | Technology | Default Port | Description |
|---|---|---|---|
| **Frontend** | Next.js 16.3 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Framer Motion | `3000` | High-performance responsive web application & portals |
| **Backend** | FastAPI (Python 3.11+) · Pydantic v2 · SQLAlchemy ORM · ReportLab | `8000` (or `8081`) | Async RESTful API with automated docs (`/docs`) |
| **Database** | PostgreSQL 16 (Production) / SQLite 3 (Development Fallback) | `15432` / `5432` | Relational storage with Alembic migrations |
| **Payments** | Razorpay SDK (`rzp_test_...`) | Cloud | Online payment gateway with HMAC-SHA256 signature validation |
| **PDF Engine** | ReportLab | Native | Streamed A6 landscape AWB barcode labels and A4 customs invoices |
| **Messaging** | 2Factor.in (Primary SMS) · MSG91 (Fallback) · Twilio (WhatsApp) | Cloud | Multi-channel SMS and WhatsApp milestone notifications |
| **Auth & Security** | JWT (`python-jose`) · Direct bcrypt · HTTPBearer / Query Token fallback | — | Role-Based Access Control (RBAC) across 7 personas |

---

## 🚀 Quick Start Guide

### 1. Prerequisites
- **Python**: 3.11 or newer
- **Node.js**: 18.x or newer (npm 9+)
- **Git**: Installed

### 2. Backend Setup
```bash
cd backend

# 1. Create and activate Python virtual environment
python -m venv venv
venv\Scripts\activate          # Windows
# source venv/bin/activate     # Mac/Linux

# 2. Install dependencies
pip install -r requirements.txt

# 3. Configure environment
copy .env.example .env         # Windows (.env with RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET)

# 4. Sync tables and seed lane rate cards
python sync_sqlite.py          # Creates schema
python import_rate_cards.py    # Imports 9 destination lanes & 44 country rates

# 5. Start the backend server
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
* Backend API: **http://localhost:8000**
* Interactive API Documentation (Swagger): **http://localhost:8000/docs**

---

### 3. Frontend Setup
```bash
cd frontend

# 1. Install dependencies
npm install

# 2. Configure environment
copy .env.example .env.local   # Windows (NEXT_PUBLIC_API_URL=http://localhost:8000)

# 3. Start Next.js Turbopack dev server
npm run dev
```
* Web Application: **http://localhost:3000**

---

### 4. Seed Superadmin Account
```bash
cd backend
python -c "
import bcrypt
from app.database import SessionLocal
from app.models.user import User
db = SessionLocal()
if not db.query(User).filter(User.email == 'admin@uniex.in').first():
    hashed = bcrypt.hashpw(b'admin123', bcrypt.gensalt()).decode()
    u = User(email='admin@uniex.in', hashed_password=hashed, full_name='Super Admin', role='superadmin', is_active=True, is_verified=True)
    db.add(u); db.commit()
    print('Superadmin created: admin@uniex.in / admin123')
else:
    print('Admin account already exists.')
db.close()
"
```
Log in at **http://localhost:3000/login** using `admin@uniex.in` / `admin123` to access the Admin & Operations Suite.

---

### 5. Run the Test Suite
```bash
cd backend && python -m pytest tests/ -q
```
Each test gets its own throwaway SQLite database built from the real Alembic
migrations, so the suite also proves the migration chain works.
`tests/test_e2e_workflow.py` drives the whole lifecycle **over HTTP as each
persona** — rate, book, pay, AWB, ops pipeline, run sheet, cash OTP, POD, NDR,
release gate, day-end report — and asserts RBAC on every field endpoint.

> `test_pricing.py` and `test_security.py` **skip** (39 tests) unless the
> "EX MUM" rate workbook is present locally. `test_e2e_workflow.py` seeds its own
> deterministic lane and always runs.

### 6. Run the Narrated Lifecycle Demo
```bash
cd backend && DATABASE_URL="sqlite:///./demo.db" python demo_e2e_flow.py
```
*Prints a live test booking (`#ICMS-...`), allocates an AWB, creates a Razorpay
order, renders both PDFs, records 11 milestones and computes the P&L margin.*

> This calls the **service layer directly** — no routing, request validation or
> RBAC is exercised, and its "POD VERIFICATION" step only counts tracking events:
> it sets `status = "delivered"` by hand rather than calling the POD endpoint.
> Use it as a readable walkthrough; use the test suite for verification.
> **Set `DATABASE_URL`** or it writes into whatever database is configured.

---

## 🔄 The 9-Stage End-to-End Workflow

```mermaid
flowchart LR
    A[1. Rate Engine] --> B[2. Booking & Pickup]
    B --> C[3. Razorpay Payment]
    C --> D[4. Auto AWB & Invoices]
    D --> E[5. Carrier Operations]
    E --> F[6. Live Tracking]
    F --> G[7. Delivery & POD]
    G --> H[8. Financial P&L]
```

### Stage 1: Rate Engine & Price Protection
- **Volumetric Divisor Formula**:
  $$\text{Volumetric Weight (kg)} = \frac{\text{Length (cm)} \times \text{Width (cm)} \times \text{Height (cm)}}{5000}$$
- **Chargeable Weight**:
  $$\text{Chargeable Weight} = \max(\text{Actual Weight}, \text{Volumetric Weight})$$
- **Protected Price Rule**:
  $$\text{Protected Price} = \max(\text{Base} + 22\%, \text{Base} + ₹1200, \text{Base} + ₹150 \times \text{Chargeable KG})$$
- **Tax Calculation**:
  $$\text{Subtotal} = \text{Base Freight} + \text{Fuel Surcharge (18\%)}, \quad \text{Total Payable} = \text{Subtotal} + \text{GST (18\%)}$$

### Stage 2: Booking & Scheduled Pickup Automation
- 3-step booking wizard (`/book`) with address quick-fill from saved customer addresses.
- Assigns morning (`9 AM–12 PM`), afternoon (`12 PM–3 PM`), or evening (`3 PM–6 PM`) pickup time slots.
- Generates unique tracking identifier format: `ICMS-YYYYMMDD-XXXX`.

### Stage 3: Razorpay Payment Gateway
- Live test mode checkout integration supporting UPI (GPay, PhonePe, Paytm), Cards, and NetBanking.
- Server-side cryptographic HMAC-SHA256 signature verification (`POST /api/payments/verify`).
- Transaction and Reference ID auditing recorded in database and visible in Admin → Payments.

### Stage 4: Automated AWB & Commercial Customs Invoices (ReportLab PDF)
- **AWB Label PDF** (`GET /api/documents/shipments/{id}/awb`): A6 landscape label with barcode reference, shipper/consignee routing codes, carrier details, and chargeable weight.
- **Commercial Customs Invoice PDF** (`GET /api/documents/shipments/{id}/invoice`): A4 portrait commercial customs invoice detailing line items, declared values, HS codes, freight subtotal, fuel surcharge, GST breakdown, and legal declarations.

### Stage 5: Operations Pipeline & Carrier Linehaul
11-stage state machine:
1. `booked` $\rightarrow$ Booking confirmed.
2. `pickup_assigned` $\rightarrow$ Field rider assigned.
3. `picked_up` $\rightarrow$ Package collected from sender.
4. `received_hub` $\rightarrow$ Inward scan at Chennai central operations hub.
5. `weight_verified` $\rightarrow$ Physical re-weigh & certified volumetric measurement.
6. `awb_generated` $\rightarrow$ Barcode label applied.
7. `vendor_allocated` $\rightarrow$ Carrier assigned (UPS / DHL / FedEx / Aramex / DPD).
8. `dispatched` $\rightarrow$ Transferred to Airport Cargo Terminal (MAA).
9. `in_transit` $\rightarrow$ International flight in transit.
10. `customs_cleared` $\rightarrow$ Destination customs clearance completed.
11. `out_for_delivery` $\rightarrow$ Last-mile courier dispatch.
12. `delivered` $\rightarrow$ Consignment delivered to recipient.

### Stage 6: Real-Time Tracking & Six-Point Release Gate
- Public tracking timeline (`/track`) with recipient name masking for privacy protection (e.g. `Ra*** Ku***`).
- Six-point release gate audit: Payment verification, Weight verification, Destination validation, Carrier assignment, Documents/KYC verification, and Exception hold checks.

### Stage 7: Multi-Channel Notifications
- **Email**: Automated HTML booking confirmations and delivery receipts via `email_service.py`.
- **SMS & WhatsApp**: Automated OTP and milestone departure/delivery alerts via `notification_service.py`.

### Stage 8: Delivery Confirmation, Proof of Delivery (POD) & NDR Handling
- **Proof of Delivery (POD)**: Capture receiver name, relationship, digital signature, and delivery timestamp (`POST /api/shipments/{id}/pod`).
- **Non-Delivery Reports (NDR)**: Log exception reasons (`consignee_unavailable`, `address_incorrect`, `premises_closed`, `cash_not_ready`) and trigger automated rescheduling workflows (`POST /api/shipments/{id}/ndr`).

### Stage 9: Financial Settlement, Carrier Cost Reconciliation & P&L
- Real-time margin audit:
  $$\text{Net Revenue} = \text{Customer Price} - \text{GST (18\%)}$$
  $$\text{Gross Profit} = \text{Net Revenue} - \text{Carrier Linehaul Cost}$$
  $$\text{Gross Margin \%} = \frac{\text{Gross Profit}}{\text{Net Revenue}} \times 100 \quad (\text{Target } > 22\%)$$

---

## 🛵 Delivery Executive Portal (`/delivery`)

Mobile-first field portal for `pickup_executive` and `driver` roles. Signing in
with either role routes straight to `/delivery`; `operations` and `superadmin`
may also open it to see exactly what riders see.

- **Route Run Sheet**: Three tabs — Pickups, Hub Handover, Deliveries — with
  one-tap call, WhatsApp and Google Maps per job. Contact details flip to the
  consignee on the delivery leg.
- **Cash-on-Pickup OTP Verification**: `POST /api/shipments/{id}/verify-cash-otp`.
  An uncollected cash booking **blocks** "Mark picked up" until the money is
  taken, so cash cannot enter the network unaccounted (spec 7.3).
- **Proof of Delivery**: Receiver name/phone/relationship, drawn signature,
  camera photo and a GPS fix. Location is best-effort — a device that refuses
  permission records `FALLBACK_MANUAL` and delivery is never blocked.
- **On-site NDR Exception Logging**: The eight reasons and six actions from
  spec 5.7. A failed *pickup* stays on the pickup leg; only a shipment that was
  actually collected moves to the delivery leg.
- **Central Hub Handover**: Inward scan on return to the hub (`received_hub`).

> **Run sheet scope.** `shipments` has no `assigned_executive_id` column, so the
> run sheet is **branch-wide** — every field user sees the same shared pool.
> Per-rider filtering requires that column first. Cash *collected* is per-rider
> (`CashTransaction.collector_id`).

---

## 👥 Role-Based Access Control (RBAC) Suite

| User Role | Accessible Pages & Features |
| :--- | :--- |
| **`customer`** | Rate calculator, booking wizard (`/book`), shipment dashboard (`/dashboard`), KYC upload, invoice/AWB PDF download, support tickets. |
| **`superadmin`** | Complete access: Ops Console, Shipments, Staff Management, Rate matrix overrides, Invoices, Financial reports, CRM. |
| **`operations`** | Shipments status updates, AWB generation, Pickup management, Hub inward scan, Carrier allocations, Support tickets. |
| **`finance`** | Razorpay transactions, Payment reference audit, Day-end cash reconciliation, Revenue & Margin reports. |
| **`crm`** | Customer directory, KYC verification, Customer support ticket resolution. |
| **`pickup_executive`** / **`driver`** | `/delivery` field portal: run sheet (pickup / handover / delivery), Cash OTP verification, On-site NDR logging, POD capture with signature + GPS. |

---

## 📂 Project Directory Structure

```
Uniex/
├── frontend/                     Next.js App Router Frontend
│   └── src/
│       ├── app/
│       │   ├── page.tsx          / — Homepage with instant rate calculator
│       │   ├── customise/        /customise — Packaging, insurance & courier options
│       │   ├── book/             /book — 3-step booking wizard with live pricing
│       │   ├── confirmation/     /confirmation — Booking confirmed page
│       │   ├── pay/              /pay/[id] — Razorpay payment modal checkout
│       │   ├── track/            /track — Public tracking timeline
│       │   ├── dashboard/        /dashboard — Customer shipments & KYC upload
│       │   ├── admin/            /admin — Role-based operations & executive suite
│       │   │   └── components/   Section components (Payments, Invoices, Tracking, etc.)
│       │   ├── delivery/         /delivery — Mobile-first delivery executive portal
│       │   │   └── components/   RunSheetSection, PodSheet, ExceptionSheet
│       │   ├── login/            /login — JWT authentication
│       │   ├── register/         /register — Account creation with OTP verification
│       │   ├── faq/              /faq — Searchable FAQ accordion
│       │   └── countries/        /countries — 44 international destination lanes catalog
│       ├── components/           Navbar, WhatsApp button, modals
│       ├── contexts/             AuthContext (JWT session state)
│       └── lib/
│           └── api.ts            Unified API client with error parsing & blob downloads
│
├── backend/                      FastAPI Python Backend
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth.py           Authentication, registration, OTP send/verify, profile
│   │   │   ├── pricing.py        Rate calculator & courier options
│   │   │   ├── shipments.py      Shipment CRUD, status updates, tracking timeline
│   │   │   ├── tracking.py       Public tracking by booking number
│   │   │   ├── payments.py       Razorpay order creation & signature verification
│   │   │   ├── documents.py      PDF streaming endpoints (AWB & Invoice)
│   │   │   ├── fulfilment.py     POD, NDR exception logging & Cash-on-Pickup OTP
│   │   │   ├── field.py          Delivery executive run sheet & day counters
│   │   │   ├── kyc.py            Multipart KYC file uploads & compliance approval
│   │   │   ├── support.py        Customer support tickets & staff response threads
│   │   │   ├── coupons.py        Promo code validation & redemption engine
│   │   │   └── admin.py          Staff management, stats, pickup assignment
│   │   ├── core/                 Security, JWT config, dependency injection, IST day boundaries
│   │   ├── models/               SQLAlchemy ORM models
│   │   ├── schemas/              Pydantic v2 DTO schemas
│   │   └── services/             Pricing engine, Document PDF service, Payment service, Notifications
│   ├── import_rate_cards.py      Seeder for 9 destination lanes & 44 country rate slabs
│   ├── demo_e2e_flow.py          Narrated demo of the lifecycle (service layer, not HTTP)
│   ├── tests/
│   │   └── test_e2e_workflow.py  E2E lifecycle over HTTP incl. field portal & RBAC
│   └── sync_sqlite.py            Schema migration & column synchronizer for SQLite
│
├── README.md                     Full project technical and operational documentation
└── docker-compose.yml            Docker configuration for PostgreSQL and Redis
```

---

## 📡 API Endpoint Reference

### 🔐 Authentication & Profile (`/api/auth`)
- `POST /api/auth/register`: Create new customer account.
- `POST /api/auth/login`: Authenticate and receive JWT bearer token.
- `POST /api/auth/otp/send`: Trigger 6-digit SMS/WhatsApp verification OTP.
- `POST /api/auth/otp/verify`: Validate OTP and mark account verified.
- `GET /api/auth/me`: Fetch current user session profile.

### 💰 Pricing & Rates (`/api/pricing`)
- `POST /api/pricing/calculate`: Compute volumetric/chargeable weight and rates across carriers.

### 📦 Shipments & Tracking (`/api/shipments`, `/api/tracking`)
- `POST /api/shipments`: Create new international courier booking.
- `GET /api/shipments`: List customer's own shipments.
- `GET /api/tracking/{bookingNumber}`: Public tracking timeline with masked privacy.
- `PATCH /api/shipments/{id}/status`: Transition shipment status and append milestone event.
- `POST /api/shipments/{id}/tracking`: Append custom tracking checkpoint event.

### 💳 Payments (`/api/payments`)
- `POST /api/payments/create-order`: Generate Razorpay order ID for checkout.
- `POST /api/payments/verify`: Cryptographically verify Razorpay HMAC-SHA256 signature.

### 📄 Documents & Invoices (`/api/documents`)
- `GET /api/documents/shipments/{id}/awb`: Download A6 landscape AWB barcode label PDF.
- `GET /api/documents/shipments/{id}/invoice`: Download A4 portrait Commercial Customs Invoice PDF.
- `POST /api/kyc/upload`: Upload multipart identity/business verification documents.

### 🚚 Fulfillment, POD & Cash (`/api/shipments`)
- `POST /api/shipments/{id}/cash-otp`: **Operations** issues the confirmation code to the *customer*. The rider must obtain it from them — it is never shown in the rider app.
- `POST /api/shipments/{id}/verify-cash-otp`: Verify customer cash OTP and record collected cash.
- `POST /api/shipments/{id}/ndr`: Log a failed attempt — eight reasons, six actions (spec 5.7).
- `POST /api/shipments/{id}/pod`: Record proof of delivery with receiver signature, GPS and timestamp. Write-once; a second POST returns `409`.
- `GET /api/shipments/{id}/release-gate`: Six-condition release status.

### 🛵 Field Executive Run Sheet (`/api/field`)
Roles: `pickup_executive`, `driver`, `operations`, `superadmin`.
- `GET /api/field/run-sheet`: Branch-wide jobs bucketed into `pickups`, `handovers` and `deliveries`, each flattened with the contact details **for that leg**, cash status, POD status and NDR history.
- `GET /api/field/summary`: Day counters — pending jobs, cash to collect, cash collected by the signed-in rider, delivered today, NDRs open.

### 📊 Admin Reports (`/api/admin/reports`)
- `GET /api/admin/reports/overview`: Dashboard KPIs, including `total_users` / `active_users`.
- `GET /api/admin/reports/day-end?date=YYYY-MM-DD`: Summary for **one IST calendar day**. `total_bookings` / `total_revenue` count shipments *created* that day; `picked_up` / `in_transit` / `delivered` / `cancelled` / `ndr` count shipments that *entered* that status that day; plus `cash_collected` and `cash_unreconciled` for the daily cash reconciliation spec 7.3 requires.

---

## 🐳 Production Deployment (Docker)

```bash
# 1. Start PostgreSQL 16 & Redis
docker-compose up -d

# 2. Run database migrations
cd backend && alembic upgrade head

# 3. Build optimized frontend production bundle
cd ../frontend && npm run build

# 4. Run backend with multi-worker Uvicorn
cd ../backend && uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
```

---

## 📞 Support & Business Contact

- **Headquarters**: UniEx International Courier & Freight Services Pvt Ltd, Chennai, Tamil Nadu, India.
- **WhatsApp Support**: **+91 96008 79666**
- **Email**: `support@uniex.in` / `admin@uniex.in`
