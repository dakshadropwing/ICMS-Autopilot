# Project Context — UniEx ICMS
Last updated: 2026-08-25

---

## What This Project Is

**UniEx International Courier Management System (ICMS)** — a full-stack web platform for UniEx International Courier & Freight Services Pvt Ltd (Chennai, India).

Customers can:
- Get instant international shipping rates from DHL, FedEx, UPS, Aramex
- Book shipments with doorstep pickup across India
- Track shipments live using a booking number
- Manage their shipment history via a dashboard

Operators/admins can:
- View all shipments, update status, set AWB numbers, add tracking events
- See aggregate revenue and operational stats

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
- Port: **8081** (8000 conflicts with existing PHP server)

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
│       ├── app/        Pages (App Router)
│       ├── components/ NavbarClient, etc.
│       ├── contexts/   AuthContext
│       └── lib/        api.ts (typed API client)
├── backend/            FastAPI app
│   └── app/
│       ├── api/        Routers: auth, pricing, shipments, tracking, users, admin
│       ├── models/     SQLAlchemy models
│       ├── schemas/    Pydantic schemas
│       ├── services/   Business logic
│       └── core/       deps.py, security.py, config.py
└── content/            Project memory (this folder)
    ├── project_context.md    ← you are here
    ├── current_state.md      ← live state + known issues
    ├── checklist.md          ← task completion tracking
    ├── completed_tasks.md    ← chronological work log
    └── api_contract.md       ← API reference (if maintained)
```

---

## Key Architectural Decisions

| Decision | Rationale |
|---|---|
| SQLite in dev | Zero setup; swap DATABASE_URL for Postgres in prod |
| bcrypt direct (no passlib) | passlib breaks with bcrypt ≥ 4.0 |
| `allow_credentials=False` | Required when `allow_origins=["*"]`; JWT sent in Authorization header, not cookie |
| JWT in localStorage | Simpler than httpOnly cookies for this SPA pattern |
| `/api/tracking/` not `/api/shipments/track/` | Original endpoint always existed; new one requires backend restart |
| Port 8081 | 8000 is occupied by existing PHP site |
| Booking numbers `ICMS-YYYYMMDD-XXXX` | Human-readable, date-prefixed, 4-digit random suffix with uniqueness check |

---

## User Roles

| Role | Access |
|---|---|
| `customer` (default) | Own shipments only |
| `operations` | Can update shipment status, add tracking events, set AWB |
| `superadmin` | Full access including `/api/admin/*` endpoints |

---

## Pricing Model

```
base_rate = per_kg_rate × chargeable_weight × zone_multiplier
fuel_surcharge = base_rate × 0.18
total_before_gst = base_rate + fuel_surcharge
gst = total_before_gst × 0.18
total = total_before_gst + gst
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
