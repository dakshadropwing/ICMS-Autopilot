# ICMS Build Checklist
Last updated: 2026-08-25

## COMPLETED ✅

### Backend Infrastructure
- [x] FastAPI app with proper package structure (app/)
- [x] SQLAlchemy models: User, Shipment, TrackingEvent, Address
- [x] Pydantic v2 schemas for all entities
- [x] JWT authentication (python-jose, 30-day tokens)
- [x] Password hashing (bcrypt direct, NOT passlib)
- [x] CORS configured: allow_origins=["*"], allow_credentials=False
- [x] Settings via pydantic-settings (.env file)
- [x] Dependency injection: get_db, get_current_user, require_role
- [x] SQLite database (icms.db auto-created on first run)

### Backend API Endpoints
- [x] POST /api/auth/register
- [x] POST /api/auth/login
- [x] GET /api/auth/me
- [x] POST /api/pricing/calculate (4 couriers, volumetric weight, GST 18%, fuel surcharge)
- [x] POST /api/shipments (creates with booking number ICMS-YYYYMMDD-XXXX)
- [x] GET /api/shipments (user's shipments)
- [x] GET /api/shipments/{id}
- [x] GET /api/shipments/track/{booking_number} (PUBLIC — for track page)
- [x] PATCH /api/shipments/{id}/status (ops/superadmin — auto-creates tracking event)
- [x] POST /api/shipments/{id}/tracking (ops/superadmin — manual tracking event)
- [x] PATCH /api/shipments/{id}/awb (ops/superadmin — set AWB number)
- [x] GET /api/users/addresses
- [x] POST /api/users/addresses
- [x] GET /api/admin/stats (superadmin — aggregate stats)
- [x] GET /api/admin/shipments (superadmin — all shipments paginated with user_email)
- [x] GET /api/admin/users (superadmin — all users paginated)

### Frontend Architecture
- [x] API client (src/lib/api.ts) — authApi, pricingApi, shipmentsApi, trackingApi, adminApi
- [x] AuthContext (src/contexts/AuthContext.tsx) — login/logout/register/persist
- [x] NavbarClient.tsx — topbar, logo SVG, nav links, mobile hamburger menu
- [x] .env.local with NEXT_PUBLIC_API_URL=http://localhost:8081

### Frontend Pages (all matching video frames)
- [x] / (home) — Rate calculator → 3 plan cards (Basic/Standard/Premium) → Book Now
- [x] /customise — Fine-tune weight, packaging, insurance, DHL windows, courier comparison
- [x] /book — 3-step checkout: Sender → Receiver → Payment (UPI/Card/Net)
- [x] /confirmation — Booking confirmed, WhatsApp link, track link, dashboard link
- [x] /track — Public track page, booking number search, 5-step progress bar
- [x] /login — Working auth form
- [x] /register — Working registration form
- [x] /dashboard — Protected, lists shipments with stats, links to detail
- [x] /dashboard/shipments/[id] — Shipment detail with tracking history
- [x] /admin — Admin panel (Overview/Shipments/Customers), status update, AWB, tracking events
- [x] /about — Story, stats, values, teams, CTA
- [x] /services — 4 service cards, How It Works, CTA
- [x] /contact — Contact info, WhatsApp CTA, contact form
- [x] NavbarClient — Mobile hamburger menu ✅

### UI/UX Polish
- [x] Fixed WhatsApp floating button on all pages (bottom-right, #25D366)
- [x] Responsive: works on mobile, tablet, desktop
- [x] Active nav link highlighting (green)
- [x] Loading / empty / error states on dashboard
- [x] Success states on contact form

---

## IN PROGRESS / REMAINING

### Frontend
- [ ] /faq — FAQ page (exists as stub, needs redesign to match site)
- [ ] /receipt — Receipt/invoice download page
- [ ] Profile page (edit name, phone)
- [ ] Register page design polish (match site style)

### Backend
- [ ] Email notifications (pickup confirm, AWB assigned)
- [ ] Alembic migrations (currently auto-create on startup)
- [ ] Rate limiting on auth endpoints
- [ ] PostgreSQL migration (currently SQLite)

### Build & Deployment
- [ ] npm run build — verify no TypeScript errors
- [ ] Backend restart to pick up new admin endpoints
- [ ] Production environment variables
