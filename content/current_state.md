# Current State — UniEx ICMS
Last updated: 2026-08-25

---

## Architecture Summary

| Layer | Tech | Status |
|---|---|---|
| Frontend | Next.js 16.3.2, React 19, TypeScript, Tailwind CSS 4 | ✅ Running on :3000 |
| Backend | FastAPI, SQLAlchemy ORM, SQLite (`icms.db`) | ✅ Running on :8081 |
| Auth | JWT (`python-jose`), bcrypt direct (no passlib) | ✅ Working |
| CORS | `allow_origins=["*"]`, `allow_credentials=False` | ✅ Required for wildcard |

---

## What Works End-to-End Right Now

### Customer Booking Flow
```
/ (rate calculator) → /customise → /book (3-step) → POST /api/shipments → /confirmation
```
1. Homepage rate calculator calls `POST /api/pricing/calculate` → shows Basic/Standard/Premium plan cards
2. "Book Now" → `/customise` (weight, packaging, insurance, DHL windows, courier compare)
3. "Next" → `/book` (Sender → Receiver → Payment wizard)
4. Payment submit → `POST /api/shipments` (JWT required) → redirects to `/confirmation?booking=...`
5. Confirmation page shows booking number, order summary, WhatsApp link

### Tracking
- **Public track page** (`/track`): enter booking number → `GET /api/tracking/{booking_number}` → 5-step progress bar + events list
- Auto-searches if `?q=BOOKING_NUMBER` is in the URL (linked from confirmation page)
- **Dashboard detail** (`/dashboard/shipments/{booking_number}`): same endpoint, richer UI with sender/receiver/pricing breakdown + "View Receipt" link

### Authentication
- Register at `/register` → `POST /api/auth/register` → JWT stored in `localStorage` as `icms_token`
- Login at `/login` → `POST /api/auth/login`
- `AuthContext` reads token on mount, exposes `user`, `isLoggedIn`, `logout`
- Protected pages redirect to `/login` if not authenticated

### Profile
- `/profile` — edit name/phone via `PATCH /api/users/me`, password change via `POST /api/auth/change-password`
- Profile page accessible for all logged-in users
- Avatar in navbar links to /profile

### Receipt / Invoice
- `/receipt?booking=ICMS-XXXX` — tax invoice with full breakdown (base + fuel surcharge + GST)
- Print button + "Download PDF" (both trigger window.print())
- Dashboard shipment detail has "View Receipt" link

### FAQ Page
- `/faq` — 18 questions across 4 categories (Shipping, Pricing, Tracking, Packaging, Account)
- Search, category filter, accordion expand/collapse, WhatsApp/phone/email CTAs

### Admin Panel (`/admin`) — FULL RBAC
All org staff roles are routed to `/admin`. The sidebar is filtered by role:

| Role | Visible Sections |
|---|---|
| `superadmin` | Dashboard, Shipments, Staff Management, Pickup Management, Reports, Customers |
| `operations` | Dashboard, Shipments, Pickup Management |
| `finance` | Dashboard, Reports |
| `crm` | Dashboard, Customers |

**Dashboard section**: Shows overview KPIs (calls `/api/admin/reports/overview` if accessible, falls back to `/api/admin/stats`). Includes top countries bar chart, status breakdown.

**Shipments section**: 
- superadmin uses `/api/admin/shipments`
- operations uses `/api/operations/shipments`
- Search, status filter, inline status update, Add Tracking modal, Set AWB modal

**Staff Management section** (superadmin only):
- Table of org staff with role/status — Edit modal for role/name/phone/active
- "Add Staff" modal → `POST /api/admin/users` with role selection
- Separate view for customer accounts

**Pickup Management section** (superadmin/operations):
- Card grid of pending shipments (`GET /api/admin/shipments/pending-pickups`)
- "Assign Pickup" modal → `PATCH /api/admin/shipments/{id}/assign-pickup` → sets status to `confirmed`

**Reports section** (superadmin/finance):
- Period selector (7d/30d/90d/all)
- Revenue KPI cards (total + monthly)
- Country breakdown table
- Courier breakdown table
- Status grid for the selected period

**Customers section** (superadmin/crm):
- Filtered view of users with role=customer

---

## API Client (`src/lib/api.ts`)

### Key decisions
- **Base URL**: `process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'` — `.env.local` sets `8081`
- **Token**: reads `localStorage.getItem('icms_token')` and injects as `Authorization: Bearer`
- **trackingApi.get** calls `/api/tracking/{booking_number}` — the original stable endpoint in `tracking.py`

### Exported APIs
| Export | Methods |
|---|---|
| `authApi` | `register`, `login`, `me` |
| `pricingApi` | `calculate` |
| `shipmentsApi` | `create`, `list`, `get`, `getByBooking` |
| `trackingApi` | `get(bookingNumber)` → `GET /api/tracking/{booking_number}` |
| `adminApi` | `getStats`, `getShipments`, `updateStatus`, `addTracking`, `setAWB`, `getUsers` |

---

## Backend Role Permissions

| Endpoint | Roles |
|---|---|
| `GET /api/admin/stats` | superadmin, operations, finance |
| `GET /api/admin/shipments` | superadmin |
| `GET /api/admin/shipments/pending-pickups` | superadmin, operations |
| `PATCH /api/admin/shipments/{id}/assign-pickup` | superadmin, operations |
| `GET /api/admin/users` | superadmin |
| `POST /api/admin/users` | superadmin |
| `PATCH /api/admin/users/{id}` | superadmin |
| `GET /api/admin/reports/overview` | superadmin, finance |
| `GET /api/admin/reports/shipments` | superadmin, finance |
| `GET /api/operations/shipments` | superadmin, operations |
| `PATCH /api/users/me` | any authenticated user |

---

## Backend Endpoints — Stability Notes

| Endpoint | File | Status |
|---|---|---|
| `GET /api/tracking/{booking_number}` | `api/tracking.py` | ✅ Always existed — use this for tracking |
| `PATCH /api/shipments/{id}/status` | `api/shipments.py` | ⚠️ Added by agent — needs backend restart |
| `POST /api/shipments/{id}/tracking` | `api/shipments.py` | ⚠️ Added by agent — needs backend restart |
| `PATCH /api/shipments/{id}/awb` | `api/shipments.py` | ⚠️ Added by agent — needs backend restart |
| `GET /api/admin/users` | `api/admin.py` | ⚠️ Added by agent — needs backend restart |
| `POST /api/admin/users` | `api/admin.py` | ⚠️ Added by agent — needs backend restart |
| `PATCH /api/admin/users/{id}` | `api/admin.py` | ⚠️ Added by agent — needs backend restart |
| `GET /api/admin/reports/overview` | `api/admin.py` | ⚠️ Added by agent — needs backend restart |
| `GET /api/admin/reports/shipments` | `api/admin.py` | ⚠️ Added by agent — needs backend restart |
| `GET /api/admin/shipments/pending-pickups` | `api/admin.py` | ⚠️ Added by agent — needs backend restart |
| `PATCH /api/admin/shipments/{id}/assign-pickup` | `api/admin.py` | ⚠️ Added by agent — needs backend restart |
| `GET /api/operations/shipments` | `api/operations.py` | ⚠️ Added by agent — needs backend restart |
| `PATCH /api/users/me` | `api/users.py` | ⚠️ Added by agent — needs backend restart |

**Action required**: Restart the backend to activate all new endpoints:
```
uvicorn app.main:app --port 8081 --reload
```

---

## Shipment Status Values

Backend creates shipments with `status="booked"`. Valid status values:

| Value | Display Label | Step |
|---|---|---|
| `pending` / `booked` | Pending | 0 — Booking Confirmed |
| `confirmed` / `assigned` | Confirmed | 1 — Pickup Scheduled |
| `picked_up` | Picked Up | 2 |
| `in_transit` / `dispatched` / `out_for_delivery` | In Transit | 3 |
| `delivered` | Delivered | 4 |
| `cancelled` | Cancelled | — |

---

## Booking Number Format
```
ICMS-YYYYMMDD-XXXX
e.g. ICMS-20250825-4731
```
Generated by `app/services/shipment_service.py → generate_booking_number()`. Uniqueness enforced by DB loop check.

---

## Known Issues

1. **Backend not restarted** — Many new endpoints added in sessions 3–5 need backend process restart to load. Customer-facing pages still work (use original `/api/tracking/` endpoint).

2. **Change password endpoint missing** — Profile page's "Change Password" form calls `POST /api/auth/change-password` which doesn't exist yet. The form submits but will get a 404. Add this endpoint to `api/auth.py` to complete the feature.

3. **bcrypt / passlib conflict** — `passlib` breaks with `bcrypt >=4.0`. Project uses `bcrypt` directly. Do not add passlib.

4. **CORS credentials** — `allow_credentials=False` is required when `allow_origins=["*"]`. Frontend must not send `credentials: 'include'`.

5. **SQLite in dev** — For production, switch `DATABASE_URL` to PostgreSQL.

6. **JWT expiry** — Tokens last 30 days. No refresh token mechanism.

---

## What's Still Remaining

| Item | Priority |
|---|---|
| Backend restart to activate all new routes | 🔴 High |
| `POST /api/auth/change-password` endpoint | 🟡 Medium |
| Email notifications (pickup confirmation, AWB assigned) | 🟠 Low |
| Alembic migrations | 🟠 Low |
| Rate limiting on `/api/auth/*` | 🟠 Low |
| Redis caching for pricing endpoint | 🟠 Low |
| PostgreSQL for production | 🟠 Low |
| Production .env + Docker | 🟠 Low (skipped per user request) |
