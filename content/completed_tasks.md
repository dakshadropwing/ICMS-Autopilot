# Completed Tasks — Chronological Log

---

## Session 1 — Foundation (2026-08-25)

- Analysed PRD and Sprint Plan; defined technology stack and monorepo structure
- Created `content/` persistent memory folder with all sub-documents
- Scaffolded Next.js frontend and FastAPI backend
- Set up SQLite fallback database; defined core SQLAlchemy models (User, Shipment, TrackingEvent, Address)
- Wired Pydantic v2 schemas for all entities
- Implemented JWT auth (`python-jose`), bcrypt password hashing (direct, no passlib)
- Built auth endpoints: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- Built pricing endpoint `POST /api/pricing/calculate` — 4 couriers, volumetric weight, 18% GST, fuel surcharge
- Built shipments endpoints: `POST /api/shipments`, `GET /api/shipments`, `GET /api/shipments/{id}`
- Built public tracking endpoint `GET /api/tracking/{booking_number}` (`tracking.py`)
- Built `AuthContext`, API client (`src/lib/api.ts`), NavbarClient
- Built `/login` and `/register` pages wired to API
- Set `.env.local` with `NEXT_PUBLIC_API_URL=http://localhost:8081`

---

## Session 2 — UI Redesign to Match Video Frames (2026-08-25)

- Analysed 240 video frames from `Sample_images/` to extract exact target layout
- **Completely rewrote `NavbarClient.tsx`**: green topbar (email/phone/CTA), SVG logo with "UniEx Courier" + red country strip + green underline, nav links
- **Completely rewrote `page.tsx` (homepage)**: trust banner, hero, rate calculator with tabs (International/Heavy Cargo/E-commerce/Student Docs/Business), FROM→TO dropdown + weight ± + item type, `POST /api/pricing/calculate` → 3 plan cards (Basic/Standard/Premium), feature boxes, footer, WhatsApp floating button
- **Created `/customise`**: weight slider, packaging options, insurance, DHL delivery windows, courier comparison cards (UPS/DHL/FedEx/OBC with price multipliers)
- **Rewrote `/book`** as 3-step checkout wizard: Sender info → Receiver info → Payment (UPI/Card/Net Banking tabs) — submits to `POST /api/shipments`
- **Created `/track`**: public booking number search, `GET /api/tracking/`, 5-step progress bar, tracking events timeline
- **Created `/about`**: hero, stats (18+ yrs / 500k+ shipments / 220+ countries / 4.9 rating), Our Story, Why Choose UniEx, Our Teams, CTA
- **Created `/services`**: 4 service cards (International, University Express, E-Commerce, Heavy Cargo), How It Works, CTA
- **Created `/contact`**: contact info, WhatsApp CTA card, contact form with success state

---

## Session 3 — Admin, Dashboard, Backend Admin Endpoints (2026-08-25)

- **Backend**: added to `shipments.py`: `PATCH /{id}/status`, `POST /{id}/tracking`, `PATCH /{id}/awb`
- **Backend**: added `ShipmentStatus` enum, `TrackingEventCreate`, `StatusUpdate`, `AWBUpdate`, `ShipmentAdminOut` schemas
- **Backend**: created `admin.py`: `GET /api/admin/stats`, `GET /api/admin/shipments`
- **Backend**: updated `router.py` to include admin router
- **Created `/admin`**: role-guarded panel, sidebar (Overview/Shipments/Customers), stats cards, shipments table with inline status update + Add Tracking modal + Set AWB modal, customers table
- **Created `/dashboard`**: protected, 4 stat cards (Total/In Transit/Delivered/Pending), shipments table with status badges, links to detail
- **Created `/dashboard/shipments/[id]`**: shipment detail — header with booking/AWB/route/courier, sender card, receiver card, package & pricing card, 5-step tracking progress bar, tracking events timeline
- **Rewrote `/confirmation`**: booking number display, order summary (courier/country/total), "What happens next?" steps, WhatsApp button with pre-filled message, footer
- **Updated `src/lib/api.ts`**: added `adminApi` (getStats/getShipments/updateStatus/addTracking/setAWB/getUsers)

---

## Session 4 — Mobile Nav, Bug Fixes, Tracking Fix (2026-08-25)

- **`NavbarClient.tsx`**: added mobile hamburger menu — `<Menu>`/`<X>` toggle, full-width drawer, login/register/logout
- **`api.ts` trackingApi**: stabilised to use `/api/tracking/` (original always-existing endpoint)
- **`/track` page**: fixed to read `?q=` param (sent by confirmation page), auto-searches on load
- **`/dashboard/shipments/[id]`**: full rewrite — single API call, correct `ShipmentOut` field mapping (`status` not `current_status`, `tracking_events` not `events`)
- **`dashboard/page.tsx`**: added all missing statuses to `STATUS_CONFIG`; fixed stat counters
- **`customise/page.tsx`**: fixed 3× TypeScript error `multiplier possibly undefined` using `?? 1`
- **`admin.py`**: added `GET /api/admin/users` endpoint
- **`npm run build`**: ✅ passes cleanly — 19 routes, zero TypeScript errors

---

## Session 5 — Full RBAC, Complete Admin Panel, Remaining Pages (2026-08-25)

### Backend — Full RBAC + Reports

**`app/schemas/user.py`** — Added:
- `StaffCreate` — email, password, full_name, phone, role
- `StaffUpdate` — full_name, phone, role, is_active (all optional)

**`app/api/admin.py`** — Expanded with:
- `POST /api/admin/users` — create staff account (bcrypt direct), role set by superadmin
- `PATCH /api/admin/users/{user_id}` — update role/name/phone/is_active
- `GET /api/admin/shipments/pending-pickups` — booked/pending shipments (ops/superadmin)
- `PATCH /api/admin/shipments/{id}/assign-pickup` — assign pickup executive, set status to `confirmed`
- `GET /api/admin/reports/overview` — full KPIs: total/monthly revenue + shipments, top 5 countries, status breakdown (superadmin + finance)
- `GET /api/admin/reports/shipments` — per-country/courier/status aggregates with period filter 7d/30d/90d/all (superadmin + finance)
- Role constants: `ADMIN_ROLES`, `OPS_ROLES`, `FINANCE_ROLES`, `STATS_ROLES`
- `GET /api/admin/stats` — opened to operations + finance roles (was superadmin only)

**`app/api/operations.py`** — New router:
- `GET /api/operations/shipments` — all shipments with status filter (operations/superadmin)

**`app/api/users.py`** — Added:
- `PATCH /api/users/me` — any authenticated user can update own name/phone

**`app/api/auth.py`** — Added:
- `POST /api/auth/change-password` — verify current password, hash new one with bcrypt

**`app/api/router.py`** — Added operations router

### Frontend — Complete Admin Panel Rewrite (`/admin`)

Full RBAC-aware sidebar, role-filtered sections:
- **DashboardSection** — calls `reports/overview` (with `stats` fallback), KPI cards, top countries bar chart, status breakdown pie-style
- **ShipmentsSection** — search + status filter, inline update, Track/AWB modals; uses `/api/admin/shipments` for superadmin, `/api/operations/shipments` for operations
- **StaffSection** (superadmin) — org staff table + customer table, Edit modal, "Add Staff" modal → `POST /api/admin/users`
- **PickupSection** (ops/superadmin) — card grid of pending pickups, "Assign Pickup" modal → `PATCH /api/admin/shipments/{id}/assign-pickup`
- **ReportsSection** (finance/superadmin) — period selector, revenue KPIs, country table, courier table, status grid
- **CustomersSection** (crm/superadmin) — filtered customer-only user list

### Frontend — New Pages

**`/faq`** — Complete rebuild:
- 18 questions across 4 categories (Shipping & Delivery, Pricing & Payments, Tracking & Shipment Status, Packaging & Restrictions, Account & Support)
- Search bar with clear button, category filter tabs, accordion expand/collapse
- WhatsApp + phone + email CTA section at bottom
- Floating WhatsApp button

**`/profile`** — New page:
- Profile header card (avatar, email, role, member since)
- Edit name/phone form → `PATCH /api/users/me`
- Change password form → `POST /api/auth/change-password`
- Account details card (ID, role, status, joined date)

**`/receipt`** — New page:
- Full tax invoice: sender/receiver, shipment details, base/fuel/GST breakdown, total
- Print button + "Download PDF" (both trigger `window.print()`)
- Driven by `?booking=ICMS-XXXX` query param → `GET /api/tracking/{booking_number}`
- Print CSS (`print:hidden` on controls)

### Navbar updates
- "Admin Panel" link now visible for: `superadmin`, `admin`, `operations`, `finance`, `crm`
- User avatar now links to `/profile` instead of `/dashboard`
- Mobile menu also shows Admin Panel link for staff roles

### Dashboard shipment detail
- "View Receipt" button added → links to `/receipt?booking={booking_number}`

### Cleanup
- Removed 3,900+ PHP/CodeIgniter files: `application/`, `system/`, `old/`, `php/`, `webnew/`, `public/`, `index.php`, `.htaccess`, `convert.py`, `fix.py`, `fix2.py`, `install_php.py`, `php.zip`, `sitemap.xml`, `sitemapold.xml`
- Added `README.md` — full project documentation

### Build result
- `npm run build` ✅ — **20 routes, zero TypeScript errors, zero warnings**

---

## New route list (as of Session 5)

| Route | Type |
|---|---|
| `/` | Static |
| `/about` | Static |
| `/admin` | Static (client-side auth guard) |
| `/book` | Static |
| `/confirmation` | Static |
| `/contact` | Static |
| `/customise` | Static |
| `/dashboard` | Static |
| `/dashboard/shipments/[id]` | Dynamic |
| `/faq` | Static |
| `/login` | Static |
| `/pricing` | Static |
| `/profile` | Static |
| `/receipt` | Static |
| `/register` | Static |
| `/service` | Static |
| `/services` | Static |
| `/track` | Static |
