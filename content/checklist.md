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
| Pickup Management | superadmin, operations | /api/admin/shipments/pending-pickups + assign-pickup |
| KYC Reviews | superadmin, operations | /api/kyc/admin/all + /api/kyc/admin/{id} (approve/reject) |
| Support Desk | superadmin, operations, crm | /api/support/admin/all + /api/support/admin/{id}/status + replies |
| Staff Management | superadmin only | /api/admin/users GET/POST/PATCH |
| Reports | superadmin, finance | /api/admin/reports/overview + reports/shipments |
| Customers | superadmin, crm | /api/admin/users (customer filter) |

### Customer Portal Modules (`/dashboard`)
- [x] My Shipments tab with live status, search, and detail links
- [x] Saved Addresses CRUD (Home/Office/Warehouse labels, default toggle)
- [x] KYC Verification Hub (Passport, Aadhaar, PAN, DL, GST/IEC with status badge & rejection notes)
- [x] Support & Helpdesk (Ticket creation with category/priority and interactive chat thread)
- [x] Shipment Detail Actions (AWB Label PDF download, Commercial Invoice PDF download, Tax Receipt)
- [x] Booking Wizard 1-click address autofill from saved addresses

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

## ✅ COMPLETED (Session 6 additions)

### Security & Middleware
- [x] Rate limiting on `/api/auth/*` endpoints (SlowAPI, 5–10/min per IP)
- [x] Account lockout after 5 failed logins (15-min cooldown, per-email, in-memory)
- [x] Security response headers (X-Frame-Options, X-Content-Type-Options, etc.)
- [x] Structured JSON audit log on every request (icms.audit logger, X-Request-ID)
- [x] CORS tightened — explicit `ALLOWED_ORIGINS` list (no more wildcard `"*"`)
- [x] JWT tokens now include `iat` + `jti` claims (for future revocation)
- [x] JWT expiry reduced 30 days → 8 hours
- [x] Password strength policy (min 8 chars, uppercase, digit) — configurable via .env
- [x] `validate_password_strength` enforced on register AND change-password
- [x] Login audit logs: `LOGIN_OK`, `LOGIN_FAIL`, `LOGIN_BLOCKED` with IP
- [x] `GET /api/health` endpoint for uptime monitors
- [x] `bcrypt>=4.0.0` pinned directly; `passlib` removed from requirements.txt
- [x] `slowapi` + `limits` added to requirements.txt

### Frontend (Session 6)
- [x] Login page — show/hide password toggle, input icons, animated spinner, lockout state
- [x] Login page — attempt counter warning (after 3 failures), forgot-password placeholder
- [x] Register page — password strength meter (4-level bar with labels/colours)
- [x] Register page — confirm password field with real-time match/mismatch indicator
- [x] Register page — terms & privacy checkbox (gates submit button)
- [x] Register page — show/hide toggles on both password fields
- [x] Both pages — green header strip, security notice footer, proper autoComplete attributes

---

## ✅ COMPLETED (Session 7 additions)

### Global Design System
- [x] CSS custom property design tokens (brand, bg, text, border)
- [x] Plus Jakarta Sans font (400/500/600/700/800) replacing Inter/Arial
- [x] Unified `.btn-primary` / `.btn-outline` / `.card` / `.skeleton` / `.hover-lift` utility classes
- [x] `:focus-visible` ring in brand green across all inputs
- [x] Custom scrollbar matching brand palette
- [x] Brand color unified: `#2C6E35` primary, `#1A4A22` hover, `#EAF5EB` tint across ALL pages

### New Shared Components
- [x] `Footer.tsx` — 5-column dark footer with services/company/support links + "All systems operational" status
- [x] `WhatsAppButton.tsx` — extracted floating WhatsApp button as reusable shared component (was duplicated 8x inline)

### Redesigned Pages (full rewrites)
- [x] `NavbarClient.tsx` — "Book Now" CTA, border-bottom active links, cleaner avatar controls
- [x] Home `/` — trust badge pill, trust stats strip, improved calculator, clickable plan cards with delivery chip, green CTA banner, `Footer`
- [x] Dashboard `/dashboard` — time-based greeting, hover-lift stat cards, shipment search bar, `MapPin` route column
- [x] Track `/track` — premium vertical timeline with green glow dot, redesigned progress bar with micro-labels, WhatsApp card
- [x] Book `/book` — `StepBar` 3-step indicator with ring + check, `SectionCard` icon headers, unified `INPUT`/`LABEL` constants, delivery assurance checklist

### Global Color Update (sed — all other pages)
- [x] `/profile` — brand color updated
- [x] `/about` — brand color updated
- [x] `/contact` — brand color updated
- [x] `/faq` — brand color updated
- [x] `/services` — brand color updated
- [x] `/confirmation` — brand color updated
- [x] `/customise` — brand color updated
- [x] `/receipt` — brand color updated
- [x] `/pricing` — brand color updated
- [x] `/admin` — brand color updated
- [x] `/dashboard/shipments/[id]` — brand color updated

### Build Verification
- [x] `npm run build` — ✅ clean after all Session 7 UI changes (20/20 routes, 0 TypeScript errors)

---

## 🔲 REMAINING

### Backend
- [ ] Email notifications (pickup confirmation, AWB assigned)
- [ ] Alembic migrations (currently auto-create via `Base.metadata.create_all`)
- [ ] Redis caching for pricing endpoint
- [ ] PostgreSQL migration (currently SQLite for dev)
- [ ] Redis-backed lockout store (current in-memory store resets on restart)
- [ ] Refresh token mechanism (re-login required after 8h)
- [ ] Forgot-password / email reset flow (placeholder in login UI exists)

### Deployment (SKIPPED per user request)
- [ ] Production `.env` (SECRET_KEY, DATABASE_URL, etc.)
- [ ] Docker / PM2 configuration
- [ ] Domain + SSL setup
