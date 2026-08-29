# Session 10 — Client Requirements (Customer Portal, Admin KYC & Support Desk)
Date: 2026-08-26

---

## Overview

Session 10 implemented core client requirements from the PRD and 10-day Sprint Plan:
1. **Customer Portal Expansion** — 4 core tabs in `/dashboard`: My Shipments, Saved Addresses, KYC Verification Hub, and Support Helpdesk.
2. **Shipment Detail Document Downloads** — Streamed AWB Label PDF (`/api/shipments/{id}/awb`), Commercial Invoice PDF (`/api/shipments/{id}/invoice`), and Tax Receipt link.
3. **Booking Wizard Autofill** — 1-click sender address pre-fill from user's saved addresses on `/book`.
4. **Admin Panel Desk Extensions** — KYC Review Desk and Support Helpdesk for `superadmin`, `operations`, and `crm` staff roles.

---

## Changes

### 1. Customer Dashboard (`frontend/src/app/dashboard/page.tsx`)
- Tabbed interface:
  - **My Shipments**: Live status badges, search filter, KPI stats.
  - **Saved Addresses**: Address book CRUD (Home, Office, Warehouse tags, default toggle).
  - **KYC Verification**: Identity document upload (Passport, Aadhaar, PAN, Driving License, Commercial GST/IEC) with live approval status & rejection notes.
  - **Support Helpdesk**: Ticket creation with categories, priority levels, and interactive message thread with staff replies.

### 2. Shipment Detail View (`frontend/src/app/dashboard/shipments/[id]/page.tsx`)
- Direct download buttons for AWB Label PDF and Commercial Invoice PDF.
- View Tax Receipt link.
- Consignment status timeline with milestone logs.

### 3. Booking Wizard (`frontend/src/app/book/page.tsx`)
- Quick-fill from saved addresses pill selector in Step 1 (Sender Info).
- Automatically initializes with authenticated user's profile details.

### 4. Admin Panel (`frontend/src/app/admin/page.tsx`)
- Added **KYC Reviews Desk**:
  - Filter by Pending, Approved, Rejected, All.
  - Review modal with document details, Approve action, and Reject action with reason input.
- Added **Support Helpdesk**:
  - Filter by Open, In Progress, Resolved, Closed.
  - Ticket detail modal with complete customer inquiry & staff reply thread, response composer, and status updater.
- Updated `ROLE_SECTIONS` and navigation permissions.

### 5. Backend APIs & Client (`backend/app/api/`, `frontend/src/lib/api.ts`)
- `backend/app/api/kyc.py`: Added `GET /api/kyc/admin/all`, added user email and name in `KYCOut`.
- `backend/app/api/support.py`: Added `GET /api/support/admin/all`, `PATCH /api/support/admin/{ticket_id}/status`, added user details in `TicketOut`.
- `backend/app/database.py`: Handled SQLite `connect_args` and PostgreSQL pool pre-ping.
- `frontend/src/lib/api.ts`: Added `addressesApi`, `kycApi` admin methods, and `supportApi` admin methods.

---

## Build Verification

- **Frontend**: `npm run build` compiled successfully (Turbopack, 21/21 routes passed, 0 TypeScript errors).
- **Backend**: Python imports and API models verified without error.
