# API Endpoints Reference
Last updated: 2026-08-25

Base URL (dev): `http://localhost:8081`
All endpoints are prefixed with `/api` via the FastAPI router.

---

## Authentication

All protected endpoints require:
```
Authorization: Bearer <jwt_token>
```

JWT is returned on login/register and stored in `localStorage` as `icms_token`.  
Token lifetime: **30 days** (`HS256`).

Role hierarchy: `customer` → `operations` → `superadmin`

---

## 1. Auth — `/api/auth`

### POST `/api/auth/register`
Create a new customer account and return a JWT.

**Auth required:** No

**Request body:**
```json
{
  "email": "user@example.com",       // required
  "password": "secret123",           // required
  "full_name": "John Doe",           // optional
  "phone": "+91 98765 43210"         // optional
}
```

**Response `201`:**
```json
{
  "access_token": "<jwt>",
  "token_type": "bearer",
  "user_id": 1,
  "email": "user@example.com",
  "full_name": "John Doe",
  "role": "customer"
}
```

**Frontend usage:** `/login` page, `/register` page via `authApi.register()`

---

### POST `/api/auth/login`
Authenticate and return a JWT.

**Auth required:** No

**Request body:**
```json
{
  "email": "user@example.com",
  "password": "secret123"
}
```

**Response `200`:**
```json
{
  "access_token": "<jwt>",
  "token_type": "bearer",
  "user_id": 1,
  "email": "user@example.com",
  "full_name": "John Doe",
  "role": "customer"
}
```

**Frontend usage:** `/login` page via `authApi.login()`

---

### GET `/api/auth/me`
Return the currently authenticated user.

**Auth required:** Yes (any role)

**Response `200`:**
```json
{
  "id": 1,
  "email": "user@example.com",
  "full_name": "John Doe",
  "phone": "+91 98765 43210",
  "role": "customer",
  "is_active": true,
  "is_verified": false,
  "created_at": "2026-08-25T10:00:00"
}
```

**Frontend usage:** `authApi.me()` — called by AuthContext on mount

---

## 2. Pricing — `/api/pricing`

### POST `/api/pricing/calculate`
Calculate shipping rates for 3 plan tiers (Basic / Standard / Premium).

**Auth required:** No

**Request body:**
```json
{
  "destination_country": "United States",   // required
  "actual_weight": 2.5,                     // required, in kg
  "length": 30,                             // optional, cm (for volumetric)
  "width": 20,                              // optional, cm
  "height": 15,                             // optional, cm
  "category": "documents"                   // optional
}
```

**Pricing formula:**
```
chargeable_weight = max(actual_weight, length×width×height/5000)
base_rate         = per_kg_rate × chargeable_weight × zone_multiplier
fuel_surcharge    = base_rate × 0.18
total_before_gst  = base_rate + fuel_surcharge
gst               = total_before_gst × 0.18
total             = total_before_gst + gst
```

**Response `200`:**
```json
{
  "destination_country": "United States",
  "actual_weight": 2.5,
  "volumetric_weight": 1.8,
  "chargeable_weight": 2.5,
  "plans": [
    {
      "plan_name": "basic",
      "plan_label": "Basic",
      "courier_name": "UPS",
      "service_name": "UPS Worldwide Expedited",
      "estimated_days": "5–7 Business Days",
      "actual_weight": 2.5,
      "volumetric_weight": 1.8,
      "chargeable_weight": 2.5,
      "base_rate": 2100.0,
      "fuel_surcharge": 378.0,
      "total_before_gst": 2478.0,
      "gst": 446.04,
      "total": 2924.04,
      "currency": "INR",
      "features": [{ "text": "Door-to-door", "included": true }, ...],
      "is_popular": false,
      "badge_color": "#6b7280"
    },
    { "plan_name": "standard", ... "is_popular": true },
    { "plan_name": "premium", ... }
  ]
}
```

**Frontend usage:** Homepage rate calculator via `pricingApi.calculate()`

---

## 3. Shipments — `/api/shipments`

### POST `/api/shipments`
Book a new shipment. Creates a booking number and an initial tracking event.

**Auth required:** Yes (`customer` or above)

**Booking number format:** `ICMS-YYYYMMDD-XXXX` (e.g. `ICMS-20250825-4731`)

**Request body:**
```json
{
  "sender_name": "Rahul Sharma",           // required
  "sender_phone": "+91 98765 43210",
  "sender_email": "rahul@example.com",
  "sender_address": "12 Anna Nagar",
  "sender_pincode": "600040",
  "sender_city": "Chennai",
  "sender_state": "Tamil Nadu",
  "receiver_name": "John Smith",           // required
  "receiver_phone": "+1 555 0123",
  "receiver_address": "456 Oak Avenue, New York, NY 10001",
  "receiver_city": "New York",
  "receiver_country": "United States",     // required
  "actual_weight": 2.5,                    // required
  "length": 30,
  "width": 20,
  "height": 15,
  "category": "documents",
  "courier_name": "DHL",
  "service_name": "DHL Express",
  "total_price": 4260.0,
  "pickup_date": "2026-08-26",
  "pickup_slot": "9AM–12PM"
}
```

**Response `201`:** Full `ShipmentOut` object (see schema below)

**Frontend usage:** `/book` page step 3 (Payment) via `shipmentsApi.create()`

---

### GET `/api/shipments`
List all shipments belonging to the authenticated user.

**Auth required:** Yes (`customer` or above)

**Response `200`:** Array of `ShipmentOut`

**Frontend usage:** `/dashboard` page via `shipmentsApi.list()`

---

### GET `/api/shipments/{id}`
Get a single shipment by numeric ID (owner only).

**Auth required:** Yes — returns 404 if the shipment belongs to a different user

**Path param:** `id` — integer shipment ID

**Response `200`:** `ShipmentOut`

**Frontend usage:** `shipmentsApi.get(id)`

---

### PATCH `/api/shipments/{id}/status`
Update shipment status. Automatically creates a tracking event with a standard description.

**Auth required:** Yes (`operations` or `superadmin`)

**Request body:**
```json
{
  "status": "picked_up"
}
```

**Valid status values:** `pending` | `confirmed` | `picked_up` | `in_transit` | `out_for_delivery` | `delivered` | `cancelled`

**Response `200`:** Updated `ShipmentOut`

**Frontend usage:** Admin panel — inline status dropdown via `adminApi.updateStatus(id, data)`

---

### POST `/api/shipments/{id}/tracking`
Manually add a tracking event to a shipment.

**Auth required:** Yes (`operations` or `superadmin`)

**Request body:**
```json
{
  "status": "in_transit",
  "location": "Dubai Hub",                  // optional
  "description": "Shipment cleared customs" // optional
}
```

**Response `201`:** `TrackingEventOut`
```json
{
  "id": 5,
  "status": "in_transit",
  "location": "Dubai Hub",
  "description": "Shipment cleared customs",
  "timestamp": "2026-08-25T14:30:00"
}
```

**Frontend usage:** Admin panel — "Add Tracking" modal via `adminApi.addTracking(id, data)`

---

### PATCH `/api/shipments/{id}/awb`
Set the AWB (Air Waybill) number for a shipment, optionally update courier name.

**Auth required:** Yes (`operations` or `superadmin`)

**Request body:**
```json
{
  "awb_number": "1234567890",    // required
  "courier_name": "DHL"          // optional — overrides courier_name on the shipment
}
```

**Response `200`:** Updated `ShipmentOut`

**Frontend usage:** Admin panel — "Set AWB" modal via `adminApi.setAWB(id, data)`

---

## 4. Tracking — `/api/tracking`

### GET `/api/tracking/{booking_number}`
Public endpoint — no authentication needed. Returns full shipment + tracking history.

**Auth required:** No

**Path param:** `booking_number` — e.g. `ICMS-20250825-4731`

**Response `200`:** `ShipmentOut` (includes `tracking_events` array, sorted oldest-first by DB insertion order)

**Error `404`:**
```json
{ "detail": "Shipment not found" }
```

**Frontend usage:**
- `/track` page — direct fetch to this endpoint
- `/dashboard/shipments/[id]` — via `trackingApi.get(bookingNumber)`

> ⚠️ **Do not switch this to `/api/shipments/track/`** without restarting the backend. This endpoint (`tracking.py`) has existed from day 1 and is always reliable.

---

## 5. Users — `/api/users`

### GET `/api/users/me`
Return the authenticated user's profile (alias of `/api/auth/me`).

**Auth required:** Yes

**Response `200`:** `UserOut`

---

### GET `/api/users/addresses`
List saved pickup addresses for the authenticated user.

**Auth required:** Yes

**Response `200`:**
```json
[
  {
    "id": 1,
    "user_id": 1,
    "label": "Home",
    "address_line1": "12 Anna Nagar",
    "address_line2": null,
    "city": "Chennai",
    "state": "Tamil Nadu",
    "pincode": "600040",
    "country": "India",
    "is_default": true
  }
]
```

---

### POST `/api/users/addresses`
Save a new pickup address. If `is_default: true`, all other addresses are set to non-default.

**Auth required:** Yes

**Request body:**
```json
{
  "label": "Office",
  "address_line1": "5th Floor, Tech Park",
  "address_line2": "OMR Road",
  "city": "Chennai",
  "state": "Tamil Nadu",
  "pincode": "600097",
  "country": "India",
  "is_default": false
}
```

**Response `201`:** `AddressOut`

---

## 6. Admin — `/api/admin`

All admin endpoints require role: **`superadmin`**

### GET `/api/admin/stats`
Aggregate operational statistics.

**Auth required:** Yes (`superadmin`)

**Response `200`:**
```json
{
  "total_shipments": 142,
  "pending_count": 18,
  "in_transit_count": 54,
  "delivered_count": 61,
  "total_revenue": 604218.50
}
```

**Notes:**
- `pending_count` includes statuses: `pending`, `booked`
- `in_transit_count` includes: `confirmed`, `picked_up`, `in_transit`, `out_for_delivery`
- `total_revenue` is sum of `total_price` across all non-null shipments

**Frontend usage:** Admin panel → Overview tab via `adminApi.getStats()`

---

### GET `/api/admin/shipments`
All shipments across all customers (paginated), with the customer's email included.

**Auth required:** Yes (`superadmin`)

**Query params:**
- `skip` (int, default 0) — pagination offset
- `limit` (int, default 50, max 200) — page size

**Response `200`:** Array of `ShipmentAdminOut`
```json
[
  {
    "id": 1,
    "booking_number": "ICMS-20250825-4731",
    "user_email": "customer@example.com",
    "status": "in_transit",
    "receiver_country": "United States",
    "courier_name": "DHL",
    "total_price": 4260.0,
    ...
  }
]
```

**Frontend usage:** Admin panel → Shipments tab via `adminApi.getShipments(skip, limit)`

---

### GET `/api/admin/users`
All registered users (paginated).

**Auth required:** Yes (`superadmin`)

**Query params:**
- `skip` (int, default 0)
- `limit` (int, default 50, max 200)

**Response `200`:** Array of `UserOut`
```json
[
  {
    "id": 1,
    "email": "customer@example.com",
    "full_name": "John Doe",
    "phone": "+91 98765 43210",
    "role": "customer",
    "is_active": true,
    "is_verified": false,
    "created_at": "2026-08-25T10:00:00"
  }
]
```

**Frontend usage:** Admin panel → Customers tab via `adminApi.getUsers(skip, limit)`

---

## Shared Schemas

### `ShipmentOut`
Returned by most shipment endpoints.
```
id                  int
booking_number      str       e.g. "ICMS-20250825-4731"
customer_id         int
sender_name         str
sender_phone        str | null
sender_email        str | null
sender_address      str | null
sender_pincode      str | null
sender_city         str | null
sender_state        str | null
receiver_name       str
receiver_phone      str | null
receiver_address    str | null
receiver_city       str | null
receiver_country    str
actual_weight       float
volumetric_weight   float | null
chargeable_weight   float | null
length/width/height float | null
category            str | null
courier_name        str | null
service_name        str | null
base_price          float | null
fuel_surcharge      float | null
gst                 float | null
total_price         float | null
currency            str       default "INR"
status              str       see status values below
awb_number          str | null
pickup_date         str | null
pickup_slot         str | null
created_at          datetime
updated_at          datetime
tracking_events     TrackingEventOut[]
```

### `ShipmentAdminOut`
Extends `ShipmentOut` with:
```
user_email          str | null
```

### `TrackingEventOut`
```
id          int
status      str
location    str | null
description str | null
timestamp   datetime
```

---

## Shipment Status Values

| Value | Meaning | Step Index |
|---|---|---|
| `pending` | Awaiting confirmation | 0 |
| `booked` | Shipment booked (initial state from `create_shipment`) | 0 |
| `confirmed` | Confirmed by ops team | 1 |
| `picked_up` | Package collected from sender | 2 |
| `in_transit` | En route internationally | 3 |
| `out_for_delivery` | Final-mile delivery in progress | 3 |
| `delivered` | Successfully delivered | 4 |
| `cancelled` | Shipment cancelled | — |

---

## Error Responses

All errors follow FastAPI's standard format:
```json
{ "detail": "Human-readable error message" }
```

| HTTP Code | Meaning |
|---|---|
| 400 | Bad request / validation error |
| 401 | Missing or invalid JWT |
| 403 | Authenticated but insufficient role |
| 404 | Resource not found |
| 422 | Request body validation failed (Pydantic) |
| 500 | Internal server error |

---

## Frontend API Client Reference (`src/lib/api.ts`)

```typescript
authApi.register(data)               // POST /api/auth/register
authApi.login(data)                  // POST /api/auth/login
authApi.me()                         // GET  /api/auth/me

pricingApi.calculate(data)           // POST /api/pricing/calculate

shipmentsApi.create(data)            // POST /api/shipments
shipmentsApi.list()                  // GET  /api/shipments
shipmentsApi.get(id)                 // GET  /api/shipments/{id}
shipmentsApi.getByBooking(bookingNo) // GET  /api/shipments/by-booking/{booking_number}

trackingApi.get(bookingNumber)       // GET  /api/tracking/{booking_number}  ← stable

adminApi.getStats()                  // GET  /api/admin/stats
adminApi.getShipments(skip, limit)   // GET  /api/admin/shipments
adminApi.getUsers(skip, limit)       // GET  /api/admin/users
adminApi.updateStatus(id, data)      // PATCH /api/shipments/{id}/status
adminApi.addTracking(id, data)       // POST  /api/shipments/{id}/tracking
adminApi.setAWB(id, data)            // PATCH /api/shipments/{id}/awb
```

---

## Endpoint Stability

| Endpoint | File | Needs restart? |
|---|---|---|
| `POST /api/auth/*` | `auth.py` | No — always existed |
| `POST /api/pricing/calculate` | `pricing.py` | No — always existed |
| `POST /api/shipments` | `shipments.py` | No — always existed |
| `GET /api/shipments` | `shipments.py` | No — always existed |
| `GET /api/shipments/{id}` | `shipments.py` | No — always existed |
| `GET /api/tracking/{booking_number}` | `tracking.py` | No — always existed ✅ |
| `GET /api/users/*` | `users.py` | No — always existed |
| `PATCH /api/shipments/{id}/status` | `shipments.py` | ⚠️ Added by agent |
| `POST /api/shipments/{id}/tracking` | `shipments.py` | ⚠️ Added by agent |
| `PATCH /api/shipments/{id}/awb` | `shipments.py` | ⚠️ Added by agent |
| `GET /api/shipments/track/{booking_number}` | `shipments.py` | ⚠️ Added by agent |
| `GET /api/admin/stats` | `admin.py` | ⚠️ Added by agent |
| `GET /api/admin/shipments` | `admin.py` | ⚠️ Added by agent |
| `GET /api/admin/users` | `admin.py` | ⚠️ Added by agent |

**To activate all ⚠️ endpoints, restart the backend:**
```bash
cd backend
uvicorn app.main:app --host 0.0.0.0 --port 8081 --reload
```
