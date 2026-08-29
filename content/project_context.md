# Project Context — UniEx ICMS
Last updated: 2026-08-25

---

## What This Project Is

**UniEx International Courier Management System (ICMS)** — a full-stack web platform for UniEx International Courier & Freight Services Pvt Ltd (Chennai, India).

Customers can:
- Get instant international shipping rates from DHL, FedEx, UPS, Aramex
- Book shipments with doorstep pickup across India
- Track shipments live using a booking number
- Manage their shipment history via a personal dashboard
- Download tax invoices (GST receipts) for each booking

Staff and admins can:
- View all shipments, update status, set AWB numbers, add tracking events
- Assign pickup executives to pending shipments
- Create and manage staff accounts with role-based access
- View revenue reports, country/courier analytics
- Manage customer accounts

---

## Business Context

- **18+ years** in international courier from India
- Ships to **220+ countries** via DHL, FedEx, UPS, Aramex
- Special product: **University Express** — discounted rates for student document shipments
- Pricing model: base rate × zone multiplier + 18% fuel surcharge + 18% GST
- WhatsApp: `+91 96008 79666` — primary support channel
- Email: `uniexam@gmail.com`

---

## Technology Stack

### Frontend
- **Next.js 16.3.2** (App Router, Turbopack)
- **React 19**
- **TypeScript**
- **Tailwind CSS 4**
- `'use client'` directive on all interactive components
- Port: **3000**

### Backend
- **FastAPI** (Python)
- **SQLAlchemy ORM** + **SQLite** (dev) → PostgreSQL (prod)
- **Pydantic v2** for request/response schemas
- **python-jose** for JWT (`HS256`, 30-day expiry)
- **bcrypt** direct for password hashing (NOT passlib — incompatible with bcrypt ≥ 4.0)
- Port: **8081** (8000 was occupied by old PHP site, now deleted)

### Environment Variables
```
# frontend/.env.local
NEXT_PUBLIC_API_URL=http://localhost:8081

# backend/.env
SECRET_KEY=<random_secret>
DATABASE_URL=sqlite:///./icms.db
```

---

## Repository Structure

```
uniex.in/
├── frontend/           Next.js app
│   └── src/
│       ├── app/        Pages (App Router) — 20 routes
│       ├── components/ NavbarClient
│       ├── contexts/   AuthContext
│       └── lib/        api.ts (typed API client)
├── backend/            FastAPI app
│   └── app/
│       ├── api/        auth, pricing, shipments, tracking, users, admin, operations
│       ├── models/     SQLAlchemy models (User, Shipment, TrackingEvent, Address)
│       ├── schemas/    Pydantic schemas
│       ├── services/   auth_service, shipment_service
│       └── core/       deps.py, security.py, config.py
├── content/            Project memory (read before coding)
├── prd.pdf / prd.txt   Product Requirements Document
├── ICMS_10Day_Sprint_Plan.docx
├── Pricing_Architecture.md
├── docker-compose.yml  PostgreSQL + Redis for production
└── README.md           Full project documentation
```

Note: The old PHP/CodeIgniter site (`application/`, `system/`, `old/`, `php/`, `webnew/`) was deleted — 3,900+ files removed.

---

## Key Architectural Decisions

| Decision | Rationale |
|---|---|
| SQLite in dev | Zero setup; swap DATABASE_URL for Postgres in prod |
| bcrypt direct (no passlib) | passlib breaks with bcrypt ≥ 4.0 |
| `allow_credentials=False` | Required when `allow_origins=["*"]`; JWT sent in Authorization header, not cookie |
| JWT in localStorage | Simpler than httpOnly cookies for this SPA pattern |
| `/api/tracking/` not `/api/shipments/track/` | Original endpoint always existed; new one requires backend restart |
| Port 8081 | 8000 was occupied by old PHP site (now removed) |
| Booking numbers `ICMS-YYYYMMDD-XXXX` | Human-readable, date-prefixed, 4-digit random suffix |

---

## User Roles (RBAC)

| Role | Subdirectory / Route | Access |
|---|---|---|
| `superadmin` | `/superadmin` | Platform control tower, tenant management, system health, audit logs |
| `admin` | `/admin-pickup-executive` | Operations console, AWB tracking, shipment updates, support desks |
| `pickup_executive` | `/admin-pickup-executive` | Field executive run sheet, door-step collection status updates |
| `customer` (default) | `/customer` | Personal booking dashboard, rate estimator, live tracking, invoice downloads |
| `superadmin` | Full access to all endpoints and admin sections |

Admin panel sections per role:
- **superadmin**: Dashboard + Shipments + Staff Management + Pickup + Reports + Customers
- **operations**: Dashboard + Shipments + Pickup Management
- **finance**: Dashboard + Reports
- **crm**: Dashboard + Customers

---

## Pricing Model

```
chargeable_weight  = max(actual_weight, L × W × H ÷ 5000)
base_rate          = chargeable_weight × per_kg_rate × zone_multiplier
fuel_surcharge     = base_rate × 0.18
subtotal           = base_rate + fuel_surcharge
gst                = subtotal × 0.18
total              = subtotal + gst
```

Plan tiers shown to customer:
- **Basic** — slowest courier option (lowest price)
- **Standard** — mid-tier (most popular badge)
- **Premium** — fastest option (highest price)

---

## UI Design Tokens

| Token | Value |
|---|---|
| Primary green | `#125A33` |
| Hover green | `#0F4728` |
| WhatsApp green | `#25D366` |
| Error red | `#cc2200` |
| Font | System sans-serif (Tailwind default) |
| Logo font | Georgia, serif (SVG text) |

WhatsApp floating button appears on every page (bottom-right, fixed position).
