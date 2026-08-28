# UniEx ICMS — International Courier Management System

> Full-stack platform for UniEx International Courier & Freight Services Pvt Ltd, Chennai.  
> Customers book international shipments, track live status, pay online, verify KYC, submit support tickets, and manage their history.  
> Staff manage shipments, pickups, documents, support tickets, and reports through a role-based admin panel.

---

## Live Stack

| Layer | Tech | Port |
|---|---|---|
| Frontend | Next.js 16.3 · React 19 · TypeScript · Tailwind CSS 4 | 3000 |
| Backend | FastAPI · SQLAlchemy ORM · PostgreSQL (Cloudflare Tunnel / Local Docker) | 8081 |
| Database | PostgreSQL 16 · Alembic Migrations | 15432 / 5432 |
| Auth | JWT via `python-jose` · bcrypt direct (no passlib) · OTP Verification | — |
| Messaging | SMS via **2Factor.in** (Primary) / MSG91 · WhatsApp via Twilio | — |
| Payments | Razorpay Integration (Live / Mock fallback) | — |

---

## Quick Start

### 1 — Backend

```bash
cd backend

# Create virtual environment
python -m venv venv
venv\Scripts\activate          # Windows
# source venv/bin/activate     # Mac/Linux

# Install dependencies
pip install -r requirements.txt

# Copy env file
copy .env.example .env         # Windows
# cp .env.example .env         # Mac/Linux

# Run database migrations (Alembic)
alembic upgrade head

# Start the server
uvicorn app.main:app --port 8081 --reload
```

Backend runs at **http://localhost:8081**  
Interactive API docs: **http://localhost:8081/docs**

### 2 — Frontend

```bash
cd frontend

# Install dependencies
npm install

# Copy env file
copy .env.example .env.local   # Windows
# cp .env.example .env.local   # Mac/Linux

# Start dev server
npm run dev
```

Frontend runs at **http://localhost:3000**

### 3 — Seed a superadmin account

```bash
cd backend
python -c "
import bcrypt
from app.database import SessionLocal, engine
from app.models.user import User
db = SessionLocal()
hashed = bcrypt.hashpw(b'admin123', bcrypt.gensalt()).decode()
u = User(email='admin@uniex.in', hashed_password=hashed, full_name='Super Admin', role='superadmin', is_active=True, is_verified=True)
db.add(u); db.commit()
print('Superadmin created: admin@uniex.in / admin123')
"
```

Then log in at `http://localhost:3000/login` → navbar shows **Admin Panel**.

---

## Project Structure

```
uniex.in/
├── frontend/                   Next.js app (App Router)
│   └── src/
│       ├── app/                Pages
│       │   ├── page.tsx           / — Homepage rate calculator
│       │   ├── customise/         /customise — Shipment options
│       │   ├── book/              /book — 3-step booking wizard
│       │   ├── confirmation/      /confirmation — Booking confirmed
│       │   ├── pay/               /pay/[shipmentId] — Razorpay payment page
│       │   ├── countries/         /countries — 28 Destination countries catalog
│       │   ├── track/             /track — Public tracking
│       │   ├── dashboard/         /dashboard — Customer shipments
│       │   │   └── shipments/[id]/   — Shipment detail + receipt link
│       │   ├── admin/             /admin — RBAC admin panel
│       │   ├── faq/               /faq — FAQ accordion
│       │   ├── profile/           /profile — Edit name/phone/password
│       │   ├── receipt/           /receipt — Tax invoice / PDF
│       │   ├── about/             /about
│       │   ├── services/          /services
│       │   ├── contact/           /contact
│       │   ├── login/             /login
│       │   └── register/          /register
│       ├── components/
│       │   └── NavbarClient.tsx   Global navbar (topbar + mobile hamburger)
│       ├── contexts/
│       │   └── AuthContext.tsx    JWT auth state (isLoggedIn, user, logout)
│       └── lib/
│           └── api.ts             Typed API client (authApi, shipmentsApi, supportApi, etc.)
│
├── backend/                    FastAPI app
│   └── app/
│       ├── api/
│       │   ├── auth.py            /api/auth — register, login, OTP send/verify, me, change-password
│       │   ├── pricing.py         /api/pricing — calculate rates
│       │   ├── shipments.py       /api/shipments — CRUD + status/AWB/tracking
│       │   ├── tracking.py        /api/tracking — public tracking (stable)
│       │   ├── users.py           /api/users — profile, addresses
│       │   ├── payments.py        /api/payments — Razorpay order creation, verification, mock pay
│       │   ├── documents.py       /api/documents — Document upload & KYC management
│       │   ├── support.py          /api/support — Customer support tickets & responses
│       │   ├── admin.py           /api/admin — full admin RBAC endpoints
│       │   ├── operations.py      /api/operations — ops-role shipment view
│       │   └── router.py          Assembles all routers
│       ├── models/                SQLAlchemy models (User, Shipment, TrackingEvent, Address, KYC, SupportTicket, etc.)
│       ├── schemas/               Pydantic v2 schemas
│       ├── services/              Business logic (auth, OTP, notification_service via 2Factor/Twilio)
│       └── core/
│           ├── deps.py            get_current_user, require_role(*roles)
│           ├── security.py        JWT encode/decode
│           └── config.py          Settings (reads .env)
│
├── content/                    Project memory (read first before coding)
│   ├── project_context.md
│   ├── current_state.md
│   ├── checklist.md
│   ├── completed_tasks.md
│   └── api_endpoints.md
│
├── alembic/                    Alembic database migration scripts
├── prd.pdf / prd.txt           Product Requirements Document
├── ICMS_10Day_Sprint_Plan.docx Sprint plan
├── docker-compose.yml          PostgreSQL + Redis for production
└── .well-known/                Domain/SSL verification
```

---

## Environment Variables

### `frontend/.env.local`
```env
NEXT_PUBLIC_API_URL=http://localhost:8081
```

### `backend/.env`
```env
DATABASE_URL=postgresql://uniex:password@localhost:15432/uniex?sslmode=require
JWT_SECRET=your-random-secret-key-here
JWT_ALGORITHM=HS256
JWT_EXPIRE_MINUTES=480

# Razorpay Payments
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=

# SMS Notifications via 2Factor (2factor.in)
TWOFACTOR_API_KEY=your_2factor_api_key
TWOFACTOR_SENDER_ID=UNIEX

# Fallback SMS via MSG91 (Optional)
MSG91_API_KEY=
MSG91_SENDER_ID=UNIEX
MSG91_TEMPLATE_BOOKING=

# WhatsApp Notifications via Twilio (Optional)
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_WHATSAPP_FROM=whatsapp:+14155238886
```

---

## All Pages

| Route | Access | Description |
|---|---|---|
| `/` | Public | Homepage with rate calculator (DHL/FedEx/UPS/Aramex) |
| `/customise` | Public | Weight, packaging, insurance options |
| `/book` | Auth required | 3-step booking: Sender → Receiver → Payment |
| `/confirmation` | Auth required | Booking confirmed, WhatsApp & SMS triggers |
| `/pay/[shipmentId]` | Auth required | Online payment via Razorpay / Mock payment |
| `/countries` | Public | Catalog of 28 destination countries with transit times |
| `/track` | Public | Search by booking number, live status timeline |
| `/faq` | Public | FAQs, search + category filter |
| `/about` | Public | Company story, stats, teams |
| `/services` | Public | Service types breakdown |
| `/contact` | Public | Contact form + WhatsApp |
| `/login` | Public | JWT login |
| `/register` | Public | Account registration + OTP verification |
| `/dashboard` | Auth required | Customer shipment list & status badges |
| `/dashboard/shipments/[id]` | Auth required | Shipment detail, KYC status, invoice download |
| `/profile` | Auth required | Edit profile, phone number, change password |
| `/receipt` | Auth required | Tax invoice with GST breakdown |
| `/admin` | Staff only | Role-based admin panel (see below) |

---

## Admin Panel — Role-Based Access

Log in with a staff account → click **Admin Panel** in the navbar.

| Role | Sections visible |
|---|---|
| `superadmin` | Dashboard · Shipments · Staff Management · Pickup · Reports · Customers · Support Tickets |
| `operations` | Dashboard · Shipments · Pickup Management · Support Tickets |
| `finance` | Dashboard · Reports · Payments |
| `crm` | Dashboard · Customers · Support Tickets |

---

## User Roles

| Role | Description |
|---|---|
| `customer` | Default. Can book, track, pay, and view own shipments |
| `superadmin` | Full access to all admin endpoints |
| `operations` | Can update shipment status, assign pickups, manage documents |
| `finance` | Can view revenue reports, payment transactions |
| `crm` | Can view customer accounts and respond to support tickets |
| `pickup_executive` | Field pickup staff |
| `driver` | Delivery driver |

---

## API Overview

All endpoints are prefixed with `/api/`. Interactive docs at `/docs` when backend is running.

### Auth & OTP
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Register new account |
| POST | `/api/auth/login` | — | Get JWT token |
| POST | `/api/auth/otp/send` | — | Generate & send 6-digit OTP |
| POST | `/api/auth/otp/verify` | — | Validate OTP & verify user account |
| GET | `/api/auth/me` | Bearer | Get current user profile |
| POST | `/api/auth/change-password` | Bearer | Change own password |

### Tracking (Public)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/tracking/{booking_number}` | — | Live tracking timeline (public) |

### Shipments
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/shipments` | Bearer | Create booking |
| GET | `/api/shipments` | Bearer | Customer's shipments list |
| PATCH | `/api/shipments/{id}/status` | ops/superadmin | Update shipment status |
| POST | `/api/shipments/{id}/tracking` | ops/superadmin | Add tracking timeline event |
| PATCH | `/api/shipments/{id}/awb` | ops/superadmin | Assign carrier AWB number |

### Payments (Razorpay)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/payments/create-order` | Bearer | Create Razorpay order ID |
| POST | `/api/payments/verify` | Bearer | Verify Razorpay payment signature |
| POST | `/api/payments/mock-pay` | Bearer | Auto-approve mock payment for testing |

### Support & Tickets
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/support/tickets` | Bearer | Create support ticket |
| GET | `/api/support/tickets` | Bearer | List customer or admin support tickets |

---

## Booking Number Format

```
ICMS-YYYYMMDD-XXXX
Example: ICMS-20260826-4731
```

---

## Pricing Formula

```
chargeable_weight  = max(actual_weight, length × width × height ÷ 5000)
base_rate          = chargeable_weight × per_kg_rate × zone_multiplier
protected_price    = max(base_rate + 22%, base_rate + 1200, base_rate + 150 × chargeable_weight)
fuel_surcharge     = protected_price × 0.18
subtotal           = protected_price + fuel_surcharge
gst                = subtotal × 0.18
total              = subtotal + gst
```

---

## Complete End-to-End Workflow & Modules

The platform implements the complete 9-stage international courier lifecycle:

1. **Rate Engine & Price Protection** (`/api/pricing/calculate`, `/customise`):
   - Computes dimensional volumetric weight ($L \times W \times H / 5000$) vs. actual weight.
   - Enforces the protected minimum margin rule across 9 international destination zones (USA, UK, Europe Zones 1–3, Canada, Australia, New Zealand, UAE).
   - Dynamically calculates base freight, 18% fuel surcharge, and 18% GST.

2. **Booking & Scheduled Pickup Automation** (`/book`, `POST /api/shipments`):
   - 3-step booking flow (Sender details, Consignee address, Scheduled pickup date and slot).
   - Generates unique `ICMS-YYYYMMDD-XXXX` tracking booking numbers.

3. **Razorpay Payment Gateway Integration** (`POST /api/payments/create-order`, `POST /api/payments/verify`):
   - Direct integration with Razorpay Checkout for UPI, Cards, and NetBanking.
   - Server-side cryptographic HMAC-SHA256 signature verification to mark payments as `PAID`.
   - Real-time transaction and reference ID auditing under Admin → Payments.

4. **Automated AWB & Customs Commercial Invoice Generation** (`/api/documents/shipments/{id}/awb`, `.../invoice`):
   - **AWB Label PDF**: A6 landscape shipping label with barcode, routing codes, and package weights.
   - **Commercial Customs Invoice PDF**: Itemized customs description, declared values, HS codes, and tax breakdown.

5. **Operations Pipeline & Carrier Linehaul**:
   - 11 milestone event transitions: `booked` → `pickup_assigned` → `picked_up` → `received_hub` → `weight_verified` → `awb_generated` → `vendor_allocated` (UPS / DHL / FedEx / Aramex) → `dispatched` → `in_transit` → `customs_cleared` → `out_for_delivery` → `delivered`.

6. **Real-time Tracking & Six-Point Release Gate** (`/track`, `/api/tracking/{bookingNumber}`):
   - Public tracking timeline with recipient name masking for security.
   - Six-point automated release gate (Payment, Weight, Destination, Carrier, Documents, Exception Hold).

7. **Multi-Channel Notifications** (`email_service.py`, `notification_service.py`):
   - Automated HTML booking confirmation and delivery receipts.
   - SMS and WhatsApp alerts on pickup, flight departure, and out-for-delivery events.

8. **Proof of Delivery (POD) & Non-Delivery Report (NDR)** (`/api/fulfilment`):
   - Digital POD capture with receiver name, signature, and timestamp.
   - Structured NDR logging with reasons and automated re-attempt rescheduling.

9. **Financial Reconciliation & P&L Margin Audit**:
   - Automated breakdown comparing customer price, GST liability, carrier linehaul costs, and gross margins (target $> 22\%$).

---

## Pickup Executive & Field Operations Portal

Field riders and pickup executives (`pickup_executive`, `driver` roles) manage first-mile tasks:
- **Assigned Pickups**: Route run sheets with sender phone (one-click call/WhatsApp) and Google Maps links.
- **Cash-on-Pickup OTP Verification**: Secure collection of cash with customer SMS/WhatsApp OTP.
- **On-site NDR Exception Logging**: Record reasons (`customer_unavailable`, `premises_closed`, `cash_not_ready`) and reschedule dates.
- **Hub Inward Scan**: Handover scan at Central Operations Hub (`received_hub`).

---

## Running the End-to-End Trial Verification Demo

A verification script is included to simulate the entire 9-stage pipeline programmatically:

```bash
cd backend
python demo_e2e_flow.py
```

This generates a live test shipment (`#ICMS-...`), allocates an AWB (`AWB-...`), creates a Razorpay order, renders both PDF documents, records all 11 milestone tracking events, and calculates the final P&L margin.

---

## Messaging & SMS Integration

- **Primary Provider**: **2Factor.in** (`TWOFACTOR_API_KEY`, `TWOFACTOR_SENDER_ID`)
- **Fallback Provider**: MSG91 (`MSG91_API_KEY`)
- **WhatsApp Provider**: Twilio (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`)
- **Stub Mode**: Active automatically during local development if API keys are omitted.

---

## Production (Docker)

```bash
# Start PostgreSQL + Redis
docker-compose up -d

# Update backend/.env
DATABASE_URL=postgresql://uniex:password@localhost:5432/uniex

# Apply Alembic Migrations
cd backend && alembic upgrade head

# Build frontend
cd frontend && npm run build

# Run backend with production workers
cd backend && uvicorn app.main:app --host 0.0.0.0 --port 8081 --workers 4
```

---

## Support & Contact

All pages feature floating WhatsApp support → **+91 96008 79666**

---

*Built with Next.js 16 + FastAPI · UniEx International Courier & Freight Services Pvt Ltd, Chennai*

