# Current State of ICMS Project
Last updated: 2026-08-25

## What's Been Built

### Core Architecture
- **Frontend**: Next.js (latest), React 19, TypeScript, Tailwind CSS 4, `'use client'` components where needed
- **Backend**: FastAPI + SQLAlchemy + SQLite, JWT auth
- **Port setup**: Backend 8081, Frontend 3000
- **Environment**: NEXT_PUBLIC_API_URL=http://localhost:8081

### Navigation (NavbarClient.tsx)
Complete with:
- Green topbar: email + phone left, Get a Quote + Contact Us right
- Logo: SVG "UniEx Courier" with red country strip + green underline
- Nav: Home, About, Services, Track Shipment, Contact (+ Dashboard when logged in, + Admin for admin roles)
- Desktop: user avatar pill + logout button
- Mobile: hamburger menu toggling a full-width drawer with all nav links + login/register buttons

### Homepage (/)
Full rate calculator:
- Trust banner, hero headline, subtitle
- Tabs: International / Heavy Cargo / E-commerce / Student Docs / Business
- FROM 🇮🇳 India → TO dropdown (country list), Weight ±, Item Type dropdown, SEARCH button
- On search: calls POST /api/pricing/calculate → shows 3 plan cards (Basic/Standard/Premium)
- Plan cards have "Book Now →" linking to /customise?plan=...&courier=...&country=...&weight=...&total=...
- Feature boxes, trust strip, footer, WhatsApp floating button

### Booking Flow
1. **/customise** — weight slider, packaging, insurance, DHL time windows, courier comparison cards → Next → /book
2. **/book** — 3-step checkout wizard (Sender info → Receiver info → Payment)
   - Payment: UPI / Card / Net Banking tabs
   - Submits to POST /api/shipments (requires auth)
   - Redirects to /confirmation?booking=...&courier=...&country=...&total=...
3. **/confirmation** — ✅ Booking confirmed, booking number, order summary, WhatsApp link, track link, dashboard link

### Backend Admin Endpoints
All in /api/admin/* (requires superadmin role):
- GET /api/admin/stats — total_shipments, pending, in_transit, delivered, total_revenue
- GET /api/admin/shipments — all shipments paginated with user_email
- GET /api/admin/users — all users paginated

All in /api/shipments/* (requires operations/superadmin):
- PATCH /{id}/status — update status + auto-create tracking event
- POST /{id}/tracking — manual tracking event
- PATCH /{id}/awb — set AWB number

### Admin Panel (/admin)
Role-guarded (admin/superadmin only):
- Fixed sidebar: Overview / Shipments / Customers
- Overview: fetches /api/admin/stats, 5 stat cards
- Shipments: table with inline status update, Add Tracking modal, Set AWB modal
- Customers: all users table

### Dashboard (/dashboard)
Customer-facing, JWT-protected:
- 4 stats: Total / In Transit / Delivered / Pending
- Shipments table with booking#, route, courier, weight, total, status badge, date
- Links to /dashboard/shipments/{booking_number}

### Supporting Pages
- **/about** — Story, 18+ years / 500k shipments / 220 countries / 4.9 rating, values, teams
- **/services** — 4 service cards (International, University Express, E-Commerce, Heavy Cargo)
- **/contact** — Contact info, WhatsApp CTA, contact form (success state)
- **/track** — Public tracking page, 5-step progress bar, tracking events list

## Known Issues / Technical Notes
1. **bcrypt**: Using `bcrypt` directly (NOT passlib) due to bcrypt 4.x passlib incompatibility
2. **CORS**: `allow_credentials=False` with wildcard origin — cannot send credentials in fetch
3. **Auth**: JWT token stored in localStorage as `icms_token`; AuthContext reads on mount
4. **SQLite**: Development only — migrate to PostgreSQL for production
5. **Tracking URL fix**: api.ts trackingApi now calls `/api/shipments/track/{booking_number}` (not old `/api/tracking/` path)
6. **Admin role check**: Admin panel guards on `role === 'admin' || role === 'superadmin'`; backend requires superadmin for /admin/* endpoints
7. **book page**: After payment submit, passes courier/country/total as query params to /confirmation

## What's Still Remaining
- /faq page redesign
- /receipt invoice page
- Profile/account edit page
- Email notifications
- Production PostgreSQL migration
- npm run build verification
