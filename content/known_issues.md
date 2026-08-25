# Known Issues & Technical Notes — UniEx ICMS
Last updated: 2026-08-25

---

## Active Issues

### 1. Backend restart required
**Status:** ⚠️ Action needed before testing new features

Many endpoints were added to code across sessions 3–5 but the backend process needs a restart to load them into memory.

```bash
cd backend
uvicorn app.main:app --port 8081 --reload
```

Endpoints needing restart:
- `PATCH /api/shipments/{id}/status`
- `POST /api/shipments/{id}/tracking`
- `PATCH /api/shipments/{id}/awb`
- `GET /api/admin/users`
- `POST /api/admin/users`
- `PATCH /api/admin/users/{id}`
- `GET /api/admin/reports/overview`
- `GET /api/admin/reports/shipments`
- `GET /api/admin/shipments/pending-pickups`
- `PATCH /api/admin/shipments/{id}/assign-pickup`
- `GET /api/operations/shipments`
- `PATCH /api/users/me`
- `POST /api/auth/change-password`

Customer-facing tracking still works without restart (uses the original `/api/tracking/` endpoint).

---

## Permanent Architectural Notes (Never Change)

### bcrypt — do NOT add passlib
`passlib` is incompatible with `bcrypt >= 4.0` (raises `AttributeError: module 'bcrypt' has no attribute '__about__'`).
The project uses `bcrypt` directly everywhere:
```python
import bcrypt
hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
verified = bcrypt.checkpw(password.encode(), hashed.encode())
```

### CORS — credentials must be False when origins is wildcard
```python
allow_origins=["*"]
allow_credentials=False   # MUST be False with wildcard origin
```
Frontend must NOT send `credentials: 'include'` in fetch calls. JWT goes in the `Authorization` header.

### Tracking endpoint — use `/api/tracking/` only
- ✅ `/api/tracking/{booking_number}` — always existed in `tracking.py`, works without restart
- ⚠️ `/api/shipments/track/{booking_number}` — added later, requires restart, not used by frontend

### Port 8081
Port 8000 was previously occupied by the old PHP server. Backend runs on 8081.
Old PHP/CodeIgniter files have been deleted (3,900+ files removed in session 5).

### JWT in localStorage
Token key: `icms_token`. Stored in `localStorage`, not cookies (no httpOnly, simpler for SPA).
Expiry: 30 days. No refresh token mechanism — users must log in again after expiry.

---

## Missing Features (Not Yet Built)

| Feature | Notes |
|---|---|
| Email notifications | Pickup confirmation, AWB assigned, delivery notification |
| Alembic migrations | Currently using `Base.metadata.create_all` (auto-create) |
| ~~Rate limiting~~ | ✅ **DONE (session 6)** — SlowAPI, 5–10/min per IP on auth endpoints |
| Redis caching | Pricing endpoint hits DB on every call |
| PostgreSQL | Dev uses SQLite; prod should use PostgreSQL via `docker-compose.yml` |
| Refresh tokens | JWT now 8h (was 30 days); no refresh mechanism yet |
| Password reset | Placeholder link in login UI; backend not yet built |
| Shipment cancellation | No cancel endpoint (status `cancelled` can be set manually via admin) |
| Redis-backed lockout | In-memory lockout store resets on restart; use Redis for HA |

---

## Status Values — Source of Truth

Backend creates shipments with `status="booked"` (set in `shipment_service.py`).

All pages handle these values:
```
booked, pending, confirmed, assigned, picked_up,
dispatched, in_transit, out_for_delivery, delivered,
returned, cancelled
```

Step mapping used in frontend:
```typescript
{ booked: 0, pending: 0, confirmed: 1, assigned: 1,
  picked_up: 2, in_transit: 3, dispatched: 3,
  out_for_delivery: 3, delivered: 4 }
```

---

## Admin Role Mismatch (Historical)

The navbar originally checked `role === 'admin' || 'superadmin'` but the backend only has `superadmin` (no plain `admin` role exists in the user model). This was fixed in session 5:
- Navbar now checks: `['superadmin', 'admin', 'operations', 'finance', 'crm'].includes(role)`
- Admin page now allows: `['superadmin', 'operations', 'finance', 'crm']`
- Ensure seeded accounts use `superadmin` not `admin`

---

## Resolved Issues

| Issue | Fix Applied |
|---|---|
| Track page showing no results | Read `?q=` param (not `?id=`), use `/api/tracking/` endpoint |
| Shipment detail "Not Found" | Single fetch, correct field mapping (`status` not `current_status`) |
| TypeScript build error in customise | `multiplier ?? 1` in 3 places |
| Admin showed 403 for operations | Expanded `STATS_ROLES` and endpoint role guards |
| Profile page had no save endpoint | Added `PATCH /api/users/me` |
