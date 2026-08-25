# ICMS Build Checklist
Last updated: 2026-08-25

---

## ✅ COMPLETED

### Backend Infrastructure
- [x] FastAPI app with clean package structure (`app/`)
- [x] SQLAlchemy ORM models: User, Shipment, TrackingEvent, Address
- [x] Pydantic v2 schemas for all entities
- [x] JWT authentication via `python-jose` — 30-day tokens, `HS256`
- [x] Password hashing using `bcrypt` directly (NOT passlib — incompatible with bcrypt 4.x)
- [x] CORS: `allow_origins=["*"]`, `allow_credentials=False`
- [x] Settings via `pydantic-settings` (reads `.env`)
- [x] Dependency injection: `get_db`, `get_current_user`, `require_role`
- [x] SQLite database (`icms.db`) — auto-created on first run

### Backend API Endpoints

#### Auth (`/api/auth`)
- [x] POST `/api/auth/register`
- [x] POST `/api/auth/login`
- [x] GET  `/api/auth/me`

#### Pricing (`/api/pricing`)
- [x] POST `/api/pricing/calculate` — 4 couriers, volumetric weight, fuel surcharge, 18% GST

#### Shipments (`/api/shipments`)
- [x] POST `/api/shipments` — creates booking number `ICMS-YYYYMMDD-XXXX`, initial tracking event
- [x] GET  `/api/shipments` — authenticated user's own shipments
- [x] GET  `/api/shipments/{id}` — single shipment (owner only)
- [x] PATCH `/api/shipments/{id}/status` — ops/superadmin, auto-creates tracking event
- [x] POST  `/api/shipments/{id}/tracking` — ops/superadmin, manual tracking event
- [x] PATCH `/api/shipments/{id}/awb` — ops/superadmin, sets AWB number

#### Tracking (`/api/tracking`) — PUBLIC
- [x] GET `/api/tracking/{booking_number}` — no auth required, returns ShipmentOut with tracking_events

#### Users (`/api/users`)
- [x] GET  `/api/users/me` — authenticated user profile
- [x] PATCH `/api/users/me` — update own name/phone (any role)
- [x] GET  `/api/users/addresses`
- [x] POST `/api/users/addresses`

#### Admin (`/api/admin`) — superadmin role required (except where noted)
- [x] GET `/api/admin/stats` — basic KPIs (superadmin + operations + finance)
- [x] GET `/api/admin/shipments` — all shipments paginated (superadmin only)
- [x] GET `/api/admin/shipments/pending-pickups` — booked/pending shipments (ops/superadmin)
- [x] PATCH `/api/admin/shipments/{id}/assign-pickup` — assign executive, set confirmed (ops/superadmin)
- [x] GET `/api/admin/users` — all users paginated (superadmin only)
- [x] POST `/api/admin/users` — create staff account with role (superadmin only)
- [x] PATCH `/api/admin/users/{id}` — update staff role/name/phone/is_active (superadmin only)
- [x] GET `/api/admin/reports/overview` — full KPI stats with top countries (superadmin + finance)
- [x] GET `/api/admin/reports/shipments` — per-country/courier/status aggregates (superadmin + finance)

#### Operations (`/api/operations`)
- [x] GET `/api/operations/shipments` — all shipments with status filter (ops/superadmin)

### RBAC Role System
- [x] `superadmin` — full access: all /api/admin/* endpoints, all sections
- [x] `operations` — shipments view/update, pickup management, /api/operations/shipments
- [x] `finance` — reports/overview and reports/shipments endpoints
- [x] `crm` — customers section (frontend only, reads /api/admin/users)
- [x] `customer` (default) — own shipments only
- [x] `require_role(*roles)` helper in `deps.py`

### Frontend Architecture
- [x] `src/lib/api.ts` — typed API client: `authApi`, `pricingApi`, `shipmentsApi`, `trackingApi`, `adminApi`
- [x] `src/contexts/AuthContext.tsx` — login/logout/register, JWT persisted in localStorage as `icms_token`
- [x] `NavbarClient.tsx` — topbar, SVG logo, nav links, active highlighting, mobile hamburger drawer
- [x] Role-based "Admin Panel" nav link for superadmin/admin/operations/finance/crm
- [x] Profile avatar links to /profile page
- [x] `.env.local` — `NEXT_PUBLIC_API_URL=http://localhost:8081`

### Frontend Pages — all match video frames

| Route | Status | Notes |
|---|---|---|
| `/` | ✅ | Rate calculator → 3 plan cards → Book Now → /customise |
| `/customise` | ✅ | Weight, packaging, insurance, DHL windows, courier compare |
| `/book` | ✅ | 3-step wizard: Sender → Receiver → Payment (UPI/Card/Net) |
| `/confirmation` | ✅ | Booking #, order summary, WhatsApp, track link, dashboard |
| `/track` | ✅ | Public search, 5-step progress bar, events, WhatsApp |
| `/login` | ✅ | Auth form wired to API |
| `/register` | ✅ | Registration form wired to API |
| `/dashboard` | ✅ | Protected, stats (pending/in-transit/delivered/total), table |
| `/dashboard/shipments/[id]` | ✅ | Shipment detail, tracking timeline, sender/receiver/pricing, receipt link |
| `/admin` | ✅ | **Full RBAC panel**: Dashboard, Shipments, Staff Management, Pickup, Reports, Customers — role-filtered sidebar |
| `/faq` | ✅ | 18 FAQs across 4 categories, search, category filter, accordion, WhatsApp CTA |
| `/profile` | ✅ | Edit name/phone, change password, account details |
| `/receipt` | ✅ | Tax invoice with breakdown, print/PDF download |
| `/about` | ✅ | Story, stats, values, teams, CTA |
| `/services` | ✅ | 4 service cards, How It Works, CTA |
| `/contact` | ✅ | Info, WhatsApp CTA, contact form |

### Admin Panel — RBAC Sections

| Section | Roles | Endpoint(s) |
|---|---|---|
| Dashboard | all admin roles | /api/admin/reports/overview (with stats fallback) |
| Shipments | superadmin, operations | /api/admin/shipments (SA) / /api/operations/shipments (ops) |
| Staff Management | superadmin only | /api/admin/users GET/POST/PATCH |
| Pickup Management | superadmin, operations | /api/admin/shipments/pending-pickups + assign-pickup |
| Reports | superadmin, finance | /api/admin/reports/overview + reports/shipments |
| Customers | superadmin, crm | /api/admin/users (customer filter) |

### UI/UX Polish
- [x] WhatsApp floating button on every page (bottom-right, `#25D366`)
- [x] Responsive — mobile hamburger, tablet, desktop
- [x] Active nav link highlighting (green)
- [x] Loading skeletons on dashboard and detail page
- [x] Empty state on dashboard (no shipments yet)
- [x] Error state on dashboard and detail page
- [x] Success state on contact form
- [x] All status badges cover: `pending`, `booked`, `confirmed`, `picked_up`, `in_transit`, `out_for_delivery`, `delivered`, `cancelled`

### Bug Fixes Applied
- [x] Tracking API endpoint stabilised — uses `/api/tracking/` (always-existing) not `/api/shipments/track/` (requires restart)
- [x] Shipment detail page — removed double-fetch, correct field mapping from `ShipmentOut`
- [x] Track page — reads `?q=` query param (sent by confirmation page), falls back to `?id=`
- [x] Track page — auto-searches on page load if query param present
- [x] Customise page — TypeScript `multiplier` possibly-undefined fix (`?? 1`)
- [x] `npm run build` — passes cleanly, 20 routes, zero TypeScript errors

---

## 🔲 REMAINING

### Backend
- [ ] `POST /api/auth/change-password` endpoint (for profile page password change)
- [ ] Email notifications (pickup confirmation, AWB assigned)
- [ ] Alembic migrations (currently auto-create via `Base.metadata.create_all`)
- [ ] Rate limiting on `/api/auth/*` endpoints
- [ ] Redis caching for pricing endpoint
- [ ] PostgreSQL migration (currently SQLite for dev)
- [ ] **Backend restart required** to activate all new endpoints added in sessions 3–5

### Deployment (SKIPPED per user request)
- [ ] Production `.env` (SECRET_KEY, DATABASE_URL, etc.)
- [ ] Docker / PM2 configuration
- [ ] Domain + SSL setup
