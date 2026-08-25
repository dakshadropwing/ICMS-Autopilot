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
- [x] GET  `/api/users/addresses`
- [x] POST `/api/users/addresses`

#### Admin (`/api/admin`) — superadmin role required
- [x] GET `/api/admin/stats` — total_shipments, pending_count, in_transit_count, delivered_count, total_revenue
- [x] GET `/api/admin/shipments` — all shipments paginated, includes user_email
- [x] GET `/api/admin/users` — all users paginated

### Frontend Architecture
- [x] `src/lib/api.ts` — typed API client: `authApi`, `pricingApi`, `shipmentsApi`, `trackingApi`, `adminApi`
- [x] `src/contexts/AuthContext.tsx` — login/logout/register, JWT persisted in localStorage as `icms_token`
- [x] `NavbarClient.tsx` — topbar, SVG logo, nav links, active highlighting, mobile hamburger drawer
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
| `/dashboard/shipments/[id]` | ✅ | Shipment detail, tracking timeline, sender/receiver/pricing |
| `/admin` | ✅ | Overview stats, shipments mgmt (status/AWB/tracking), users |
| `/about` | ✅ | Story, stats, values, teams, CTA |
| `/services` | ✅ | 4 service cards, How It Works, CTA |
| `/contact` | ✅ | Info, WhatsApp CTA, contact form |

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
- [x] `npm run build` — passes cleanly, 19 routes, zero TypeScript errors

---

## 🔲 REMAINING

### Frontend
- [ ] `/faq` — exists as stub, needs full redesign to match site style
- [ ] `/receipt` — invoice/receipt download page (PDF export)
- [ ] Profile/account edit page (`/profile`)
- [ ] Register page design polish

### Backend
- [ ] Email notifications (pickup confirmation, AWB assigned)
- [ ] Alembic migrations (currently auto-create via `Base.metadata.create_all`)
- [ ] Rate limiting on `/api/auth/*` endpoints
- [ ] Redis caching for pricing endpoint
- [ ] PostgreSQL migration (currently SQLite for dev)

### Deployment
- [ ] Production `.env` (SECRET_KEY, DATABASE_URL, etc.)
- [ ] Backend restart to activate new `/api/shipments/track/` and `/api/admin/users` routes
- [ ] Docker / PM2 configuration
- [ ] Domain + SSL setup
