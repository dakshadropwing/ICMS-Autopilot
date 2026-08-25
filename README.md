# UniEx ICMS — International Courier Management System

> Full-stack platform for UniEx International Courier & Freight Services Pvt Ltd, Chennai.  
> Customers book international shipments, track live status, and manage their history.  
> Staff manage shipments, pickups, and reports through a role-based admin panel.

---

## Live Stack

| Layer | Tech | Port |
|---|---|---|
| Frontend | Next.js 16.3 · React 19 · TypeScript · Tailwind CSS 4 | 3000 |
| Backend | FastAPI · SQLAlchemy ORM · SQLite (dev) | 8081 |
| Auth | JWT via `python-jose` · bcrypt direct (no passlib) | — |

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

# Start the server (auto-creates icms.db on first run)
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
from app.database import SessionLocal, Base, engine
from app.models.user import User
Base.metadata.create_all(bind=engine)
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
│           └── api.ts             Typed API client (authApi, shipmentsApi, etc.)
│
├── backend/                    FastAPI app
│   └── app/
│       ├── api/
│       │   ├── auth.py            /api/auth — register, login, me, change-password
│       │   ├── pricing.py         /api/pricing — calculate rates
│       │   ├── shipments.py       /api/shipments — CRUD + status/AWB/tracking
│       │   ├── tracking.py        /api/tracking — public tracking (stable)
│       │   ├── users.py           /api/users — profile, addresses
│       │   ├── admin.py           /api/admin — full admin RBAC endpoints
│       │   ├── operations.py      /api/operations — ops-role shipment view
│       │   └── router.py          Assembles all routers
│       ├── models/                SQLAlchemy models (User, Shipment, TrackingEvent, Address)
│       ├── schemas/               Pydantic v2 schemas
│       ├── services/              Business logic (auth, shipment creation)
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
SECRET_KEY=your-random-secret-key-here
DATABASE_URL=sqlite:///./icms.db
```

> For production swap `DATABASE_URL` to `postgresql://user:pass@host/db`

---

## All Pages

| Route | Access | Description |
|---|---|---|
| `/` | Public | Homepage with rate calculator (DHL/FedEx/UPS/Aramex) |
| `/customise` | Public | Weight, packaging, insurance options |
| `/book` | Auth required | 3-step booking: Sender → Receiver → Payment |
| `/confirmation` | Auth required | Booking confirmed, WhatsApp link |
| `/track` | Public | Search by booking number, live status |
| `/faq` | Public | 18 FAQs, search + category filter |
| `/about` | Public | Company story, stats, teams |
| `/services` | Public | 4 service types |
| `/contact` | Public | Contact form + WhatsApp |
| `/login` | Public | JWT login |
| `/register` | Public | Account registration |
| `/dashboard` | Auth required | Customer shipment list |
| `/dashboard/shipments/[id]` | Auth required | Shipment detail + tracking timeline |
| `/profile` | Auth required | Edit name/phone, change password |
| `/receipt` | Auth required | Tax invoice with GST breakdown |
| `/admin` | Staff only | Role-based admin panel (see below) |

---

## Admin Panel — Role-Based Access

Log in with a staff account → click **Admin Panel** in the navbar.

| Role | Sections visible |
|---|---|
| `superadmin` | Dashboard · Shipments · Staff Management · Pickup · Reports · Customers |
| `operations` | Dashboard · Shipments · Pickup Management |
| `finance` | Dashboard · Reports |
| `crm` | Dashboard · Customers |

**Creating staff accounts** — log in as superadmin → Admin Panel → Staff → Add Staff.

---

## User Roles

| Role | Description |
|---|---|
| `customer` | Default. Can book and track own shipments only |
| `superadmin` | Full access to all admin endpoints |
| `operations` | Can update shipment status, add tracking events, assign pickups |
| `finance` | Can view revenue reports and analytics |
| `crm` | Can view customer accounts |
| `pickup_executive` | Field pickup staff (future) |
| `driver` | Delivery driver (future) |
| `vendor` | Partner vendor (future) |

---

## API Overview

All endpoints are prefixed with `/api/`. Interactive docs at `/docs` when backend is running.

### Auth
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Register new account |
| POST | `/api/auth/login` | — | Get JWT token |
| GET | `/api/auth/me` | Bearer | Get current user |
| POST | `/api/auth/change-password` | Bearer | Change own password |

### Tracking (Public)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/tracking/{booking_number}` | — | Live tracking (always stable) |

### Shipments
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/shipments` | Bearer | Create booking |
| GET | `/api/shipments` | Bearer | Own shipments list |
| PATCH | `/api/shipments/{id}/status` | ops/superadmin | Update status |
| POST | `/api/shipments/{id}/tracking` | ops/superadmin | Add tracking event |
| PATCH | `/api/shipments/{id}/awb` | ops/superadmin | Set AWB number |

### Admin
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/admin/stats` | ops/finance/superadmin | Basic KPIs |
| GET | `/api/admin/shipments` | superadmin | All shipments |
| GET | `/api/admin/shipments/pending-pickups` | ops/superadmin | Pending pickups |
| PATCH | `/api/admin/shipments/{id}/assign-pickup` | ops/superadmin | Assign executive |
| GET | `/api/admin/users` | superadmin | All users |
| POST | `/api/admin/users` | superadmin | Create staff account |
| PATCH | `/api/admin/users/{id}` | superadmin | Update user |
| GET | `/api/admin/reports/overview` | finance/superadmin | Revenue KPIs |
| GET | `/api/admin/reports/shipments` | finance/superadmin | Aggregates by country/courier |
| GET | `/api/operations/shipments` | ops/superadmin | Shipments (ops view) |

---

## Booking Number Format

```
ICMS-YYYYMMDD-XXXX
Example: ICMS-20250825-4731
```

---

## Pricing Formula

```
chargeable_weight  = max(actual_weight, length × width × height ÷ 5000)
base_rate          = chargeable_weight × per_kg_rate × zone_multiplier
fuel_surcharge     = base_rate × 0.18
subtotal           = base_rate + fuel_surcharge
gst                = subtotal × 0.18
total              = subtotal + gst
```

---

## Tech Notes

- **bcrypt direct** — do NOT add passlib; bcrypt ≥ 4.0 breaks passlib
- **CORS** — `allow_credentials=False` required when `allow_origins=["*"]`; JWT sent in `Authorization` header
- **Tracking endpoint** — always use `/api/tracking/{booking_number}` (stable); `/api/shipments/track/` requires backend restart
- **Port 8081** — 8000 was occupied by the old PHP server
- **SQLite** — dev only; switch `DATABASE_URL` to PostgreSQL for production

---

## Production (Docker)

```bash
# Start PostgreSQL + Redis
docker-compose up -d

# Update backend/.env
DATABASE_URL=postgresql://icms_user:icms_password@localhost:5432/icms_db

# Build frontend
cd frontend && npm run build

# Run backend with production settings
cd backend && uvicorn app.main:app --host 0.0.0.0 --port 8081 --workers 4
```

---

## WhatsApp Support

All pages have a floating WhatsApp button → **+91 96008 79666**  
Pre-filled messages include the booking number where applicable.

---

*Built with Next.js 16 + FastAPI · UniEx International Courier & Freight Services Pvt Ltd, Chennai*
