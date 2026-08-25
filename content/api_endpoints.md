# API Endpoints Reference — UniEx ICMS
Last updated: 2026-08-25

Base URL: `http://localhost:8081`
Interactive docs: `http://localhost:8081/docs`
All endpoints prefixed with `/api/`

---

## Authentication

All protected endpoints require:
```
Authorization: Bearer <jwt_token>
```
Token stored in `localStorage` as `icms_token`. Expires after **30 days** (`HS256`).

---

## Auth — `/api/auth`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Register (role defaults to `customer`) |
| POST | `/api/auth/login` | — | Get JWT token |
| GET | `/api/auth/me` | Bearer | Get current user profile |
| POST | `/api/auth/change-password` | Bearer | Change own password |

**Register / Login request:**
```json
{ "email": "user@example.com", "password": "secret123", "full_name": "John Doe" }
```
**Token response:**
```json
{ "access_token": "eyJ...", "token_type": "bearer", "user_id": 1, "email": "user@example.com", "role": "customer" }
```
**Change password request:**
```json
{ "current_password": "oldpass", "new_password": "newpass123" }
```
Returns `204 No Content` on success. Returns `400` if current password is wrong.

---

## Pricing — `/api/pricing`

### POST `/api/pricing/calculate` — No auth

**Request:**
```json
{ "from_country": "India", "to_country": "USA", "actual_weight": 2.5, "length": 30, "width": 20, "height": 15, "item_type": "documents" }
```
**Response:** Array of courier options with `base_price`, `fuel_surcharge`, `gst`, `total`, `estimated_days`.

---

## Shipments — `/api/shipments`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/shipments` | Bearer (customer) | Create booking → returns `booking_number` |
| GET | `/api/shipments` | Bearer | Own shipments list |
| GET | `/api/shipments/{id}` | Bearer | Single shipment (owner or staff) |
| PATCH | `/api/shipments/{id}/status` | ops/superadmin | Update status (auto tracking event) |
| POST | `/api/shipments/{id}/tracking` | ops/superadmin | Add manual tracking event |
| PATCH | `/api/shipments/{id}/awb` | ops/superadmin | Set AWB number |

**Status update:** `{ "status": "picked_up" }`

**Add tracking:** `{ "status": "in_transit", "location": "Mumbai Hub", "description": "Cleared customs" }`

**Set AWB:** `{ "awb_number": "1234567890", "courier_name": "DHL" }`

---

## Tracking — `/api/tracking` (PUBLIC)

### GET `/api/tracking/{booking_number}` ⭐ ALWAYS USE THIS

No auth required. Returns full `ShipmentOut` with `tracking_events` array sorted newest-first.

**Response:**
```json
{
  "id": 1, "booking_number": "ICMS-20250825-4731",
  "sender_name": "Raj Kumar", "sender_city": "Chennai",
  "receiver_name": "John Doe", "receiver_country": "USA",
  "actual_weight": 2.5, "chargeable_weight": 2.5,
  "courier_name": "DHL", "awb_number": "1234567890",
  "total_price": 1671.96, "currency": "INR",
  "status": "in_transit",
  "tracking_events": [
    { "id": 2, "status": "in_transit", "location": "Mumbai Hub", "description": "Cleared customs", "timestamp": "2025-08-26T08:30:00" },
    { "id": 1, "status": "booked", "location": null, "description": "Booking confirmed", "timestamp": "2025-08-25T10:00:00" }
  ]
}
```

> ⚠️ DO NOT use `/api/shipments/track/{booking_number}` — it was added later and requires backend restart.

---

## Users — `/api/users`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/users/me` | Bearer | Own profile |
| PATCH | `/api/users/me` | Bearer (any role) | Update own name/phone |
| GET | `/api/users/addresses` | Bearer | Saved addresses |
| POST | `/api/users/addresses` | Bearer | Save new address |

**Profile update:** `{ "full_name": "New Name", "phone": "+91 98765 43210" }`

---

## Admin — `/api/admin`

All require Bearer. Role requirements noted per endpoint.

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/api/admin/stats` | superadmin, ops, finance | Basic KPIs |
| GET | `/api/admin/shipments` | superadmin | All shipments (paginated) |
| GET | `/api/admin/shipments/pending-pickups` | superadmin, ops | Booked/pending shipments |
| PATCH | `/api/admin/shipments/{id}/assign-pickup` | superadmin, ops | Assign executive → status=confirmed |
| GET | `/api/admin/users` | superadmin | All users (paginated) |
| POST | `/api/admin/users` | superadmin | Create staff account |
| PATCH | `/api/admin/users/{id}` | superadmin | Update role/name/phone/active |
| GET | `/api/admin/reports/overview` | superadmin, finance | Full KPIs + top countries |
| GET | `/api/admin/reports/shipments` | superadmin, finance | Aggregates by country/courier/status |

**Assign pickup:** `{ "executive_name": "Rajesh Kumar", "notes": "Call before arrival" }`

**Create staff:** `{ "email": "ops@uniex.in", "password": "secure123", "full_name": "Ops Manager", "role": "operations" }`

Valid roles: `superadmin`, `operations`, `finance`, `crm`, `pickup_executive`, `driver`, `vendor`

**Update user:** `{ "full_name": "Name", "phone": "...", "role": "finance", "is_active": false }`

**Reports overview response:**
```json
{
  "total_revenue": 150000.00, "monthly_revenue": 42000.00,
  "total_shipments": 200, "monthly_shipments": 55,
  "pending_count": 12, "in_transit_count": 30, "delivered_count": 145, "cancelled_count": 5,
  "top_countries": [{ "country": "USA", "count": 45 }, { "country": "UK", "count": 38 }],
  "revenue_by_status": [{ "status": "delivered", "revenue": 120000.00 }]
}
```

**Reports shipments** query: `?period=30d` (options: `7d`, `30d`, `90d`, `all`)

---

## Operations — `/api/operations`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/api/operations/shipments` | superadmin, ops | All shipments with optional `?status=` filter |

---

## Status Values

| Value | Step | Meaning |
|---|---|---|
| `booked` / `pending` | 0 | Booking confirmed, awaiting pickup |
| `confirmed` / `assigned` | 1 | Pickup executive assigned |
| `picked_up` | 2 | Package collected from sender |
| `in_transit` / `dispatched` / `out_for_delivery` | 3 | En route to destination |
| `delivered` | 4 | Successfully delivered |
| `returned` | — | Returned to sender |
| `cancelled` | — | Booking cancelled |

---

## Error Responses

| Status | When |
|---|---|
| `400` | Validation failed, email exists, wrong password |
| `401` | Missing / invalid / expired JWT |
| `403` | Valid token but insufficient role (`Insufficient permissions`) |
| `404` | Resource not found |
| `422` | Pydantic validation error — check request body |

---

## Frontend API Client (`src/lib/api.ts`)

```typescript
import { authApi, pricingApi, shipmentsApi, trackingApi, adminApi } from '@/lib/api';

// Auth
await authApi.login({ email, password })
await authApi.register({ email, password, full_name })
await authApi.me()

// Pricing
await pricingApi.calculate({ from_country, to_country, actual_weight, length, width, height })

// Shipments
await shipmentsApi.create(shipmentData)
await shipmentsApi.list()
await shipmentsApi.getByBooking(bookingNumber)

// Tracking — ALWAYS use this, not /api/shipments/track/
await trackingApi.get(bookingNumber)   // GET /api/tracking/{bookingNumber}

// Admin
await adminApi.getStats()
await adminApi.getShipments(skip, limit)
await adminApi.updateStatus(id, { status })
await adminApi.addTracking(id, { status, location, description })
await adminApi.setAWB(id, { awb_number, courier_name })
await adminApi.getUsers(skip, limit)
```

---

## Booking Number Format
```
ICMS-YYYYMMDD-XXXX   e.g. ICMS-20250825-4731
```
Generated by `app/services/shipment_service.py → generate_booking_number()`.
Uniqueness enforced with DB loop check.
