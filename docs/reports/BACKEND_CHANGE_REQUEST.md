# Backend Change Request — UNIEX Delivery App Integration

**Status:** Awaiting approval. No changes have been made to `UniEx_Prince/backend` or `customer app`.
**Raised by:** delivery_app integration work, 2026-08-29
**Backend reviewed at:** `UniEx_Prince/backend` (FastAPI, global prefix `/api`, `version="1.1.0"`)

The rider app is now wired to the live backend for everything the current API
supports. This document lists the gaps that could **not** be closed from the
app side, each with the concrete change proposed.

Items are ordered by operational impact. P0 items mean a headline feature in
the rider app cannot work correctly today.

---

## Summary

| # | Gap                                       | Impact                                 | Priority     |
| - | ----------------------------------------- | -------------------------------------- | ------------ |
| 1 | Riders are`403` on both cash endpoints  | Cash management screen cannot function | **P0** |
| 2 | No endpoint accepts a verified weight     | Measured weight is lost                | **P0** |
| 3 | No idempotency on any endpoint            | Offline retries duplicate NDRs         | **P0** |
| 4 | No rider assignment on shipments          | "My pickups" cannot be expressed       | P1           |
| 5 | `status` filter accepts one value only  | 5 HTTP calls per queue refresh         | P1           |
| 6 | `GET /api/shipments/{id}` is owner-only | Riders`404` on shipment detail       | P1           |
| 7 | No POD asset upload path                  | Signature/photo cannot be stored       | P2           |
| 8 | No delivery OTP                           | UI collects an OTP nothing verifies    | P2           |
| 9 | Bare-array list responses                 | Cannot detect end of pagination        | P3           |

---

## P0-1 — Riders cannot access cash endpoints

### Current behaviour

```python
# app/api/fulfilment.py
GET  /api/cash/transactions   require_role("superadmin", "finance", "operations")
POST /api/cash/reconcile      require_role("superadmin", "finance")
```

A `driver` or `pickup_executive` receives `403 "Insufficient permissions"` from
both. `GET /api/cash/transactions` additionally has **no collector filter and
no date filter** (only `reconciled: Optional[bool]`, hard-capped at 500 rows),
so even with access a rider could not ask *"what did I collect today"*.

### Why it blocks the app

The Daily Cash Summary and Hub Handover screens are core rider features. Today
the app falls back to a device-local ledger built from the collections that
device performed. That figure is unverifiable against the hub, and the rider
cannot complete a handover at all — `POST /api/cash/reconcile` is refused.

The app deliberately **does not** mark cash as handed over when the server
refused the call. Reporting a successful handover for money the server never
recorded would create a reconciliation gap against physical cash.

### Proposed change

Add a rider-scoped read endpoint and a rider-initiated handover:

```python
GET /api/cash/my-transactions
    role: ("driver", "pickup_executive") + existing finance/ops roles
    query: collected_on: date | None   (defaults to today, server timezone)
           reconciled: bool | None
    returns: List[CashTxnOut]
    filter: CashTransaction.collector_id == current_user.id
```

`CashTransaction.collector_id` already exists on the model and is already
populated by `cash_service` — it is simply never queried or exposed.

```python
POST /api/cash/handover
    role: ("driver", "pickup_executive")
    body: { "transaction_ids": [int], "hub_manager_name": str, "note": str | None }
    returns: { "handed_over": int, "pending_reconciliation": int }
    effect: marks the rider's own transactions as handed-over//pending finance
            reconciliation. Does NOT set is_reconciled — finance keeps that.
```

This keeps final reconciliation with finance (unchanged authority) while
letting a rider close out their own cash at end of shift.

**Also useful:** expose `awb_number`, `booking_number` and `receipt_number` on
`CashTxnOut`. They exist on the model but are not serialised, so the app cannot
show a rider which parcel a cash line belongs to without a second lookup.

---

## P0-2 — No endpoint accepts a verified weight or dimensions

### Current behaviour

`PATCH /api/shipments/{id}/status` takes `StatusUpdate`:

```python
status: ShipmentStatus   # required
title / description / location / source: Optional[str]
```

There are **no weight, dimension, or box fields** anywhere in the request. A
grep across `app/api/` confirms nothing outside `shipment_service.create_shipment`
ever assigns `actual_weight`, `length`, `width`, `height`, `volumetric_weight`
or `chargeable_weight`.

So a rider can set the shipment to `weight_verified`, but the weight they
verified it against cannot be sent. The release gate's `is_weight_verified`
reads `shipment.chargeable_weight > 0`, which is only ever the booking-time
estimate from the pricing engine.

### Why it blocks the app

Weight-mismatch detection is the rider app's highest-value feature — it is what
recovers revenue on under-declared parcels. The app computes the mismatch and
the surcharge locally and correctly, and then has nowhere to put it.

**Current workaround in the app:** the measurement is serialised into the
`description` free-text field, e.g.

> `Measured at pickup — actual 6.00 kg, volumetric 6.00 kg, chargeable 6.00 kg (booked 3.20 kg) across 1 box(es). WEIGHT MISMATCH flagged. Additional charge INR 1450.00. Boxes: 40.0x30.0x25.0cm@6.00kg.`

This lands on a tracking event. It is human-readable and preserves the audit
trail, but it is not queryable, not billable, and will not update pricing.

### Proposed change

```python
PATCH /api/shipments/{shipment_id}/measurements
    role: ("superadmin", "operations", "pickup_executive", "driver")
    body: {
      "actual_weight": float,                 # required, > 0
      "volumetric_weight": float | None,
      "chargeable_weight": float | None,      # server recomputes if omitted
      "boxes": [ { "length": float, "width": float,
                   "height": float, "actual_weight": float } ] | None,
      "measured_at": datetime | None,
      "notes": str | None
    }
    returns: ShipmentOut
    effect: persists the measurement, recomputes chargeable weight using the
            configured volumetric divisor, flags a mismatch against the booked
            figure, and writes a tracking event.
```

Two follow-on questions for the backend team:

1. Should a mismatch beyond the threshold (the app uses 10%) automatically
   raise an `Exception_` row, the way NDR attempt ≥ 2 does?
2. Should it trigger re-pricing / a supplementary invoice, or is that a
   finance-side manual step?

The app already computes and transmits everything either behaviour would need.

---

## P0-3 — No idempotency support on any endpoint

### Current behaviour

`grep -rni "idempotenc"` across the backend returns exactly one hit — a
docstring in `carrier_sync_service.py` about hashing inbound carrier
checkpoints. No endpoint reads an `Idempotency-Key` header or an idempotency
field in any body.

### Why it matters

The rider app is offline-first by requirement. Every field action is queued
locally with a client-generated UUID and replayed when connectivity returns.
Without server-side idempotency, a replay after an ambiguous failure (request
sent, response lost) produces:

| Endpoint                                 | Effect of a duplicate replay                                                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `POST /shipments/{id}/ndr`             | **Creates a second NDR row**, increments `attempt_number`, duplicates the customer notification and the `Exception_` row |
| `PATCH /shipments/{id}/status`         | Duplicate tracking events and notifications                                                                                        |
| `POST /shipments/{id}/tracking`        | Duplicate tracking events                                                                                                          |
| `POST /shipments/{id}/pod`             | `409` — accidentally safe, via the unique FK                                                                                    |
| `POST /shipments/{id}/verify-cash-otp` | `400 "already settled"` — safe-ish, but the client cannot distinguish "my retry landed" from "someone else collected"           |

The NDR case is genuine data corruption: a rider who logs one failed delivery
attempt from a basement with no signal can end up with attempt 3 on record.

### Mitigation already in the app

The app sends `Idempotency-Key: <uuid v4>` on every field action, so the
protection activates the moment the backend honours it. Until then, the app
compensates by **never replaying an action that already reached the server**,
and by parking permanently-rejected actions instead of looping them. This
narrows the window to genuinely ambiguous failures — it does not close it.

### Proposed change

Accept an `Idempotency-Key` header on all mutating field endpoints:

```
POST   /api/shipments/{id}/ndr
POST   /api/shipments/{id}/pod
POST   /api/shipments/{id}/verify-cash-otp
POST   /api/shipments/{id}/tracking
PATCH  /api/shipments/{id}/status
PATCH  /api/shipments/{id}/measurements     (proposed above)
```

Suggested implementation — a small table plus a dependency:

```python
class IdempotencyRecord(Base):
    key: str            # PK, the client UUID
    user_id: int
    endpoint: str
    request_hash: str   # guards against key reuse with a different body
    response_status: int
    response_body: JSON
    created_at: datetime   # TTL sweep at 7 days
```

Semantics: replay with the same key and same body ⇒ return the stored response.
Same key with a *different* body ⇒ `409 Conflict`.

This is the single highest-leverage backend change for field reliability.

---

## P1-4 — Shipments have no rider assignment

`Shipment` has no `assigned_rider_id` / `driver_id` / `pickup_executive_id`
column, and there is no "my tasks" endpoint. The only assignment artefact is
`PATCH /api/admin/shipments/{id}/assign-pickup`, which takes a free-text
`executive_name` and writes it into a tracking-event description — it is not
stored as a relation and cannot be queried.

**Consequence:** `getAssignedPickups()` is a misnomer against this backend.
Every rider currently sees the entire operational queue for the relevant
statuses. This does not scale past a single hub, and it exposes each rider to
every customer's address and phone number.

**Proposed change:**

```python
# model
Shipment.assigned_rider_id: int | None  = FK(users.id, index=True)
Shipment.assigned_at: datetime | None

# assignment (replace the free-text executive_name path)
PATCH /api/admin/shipments/{id}/assign-pickup
    body: { "rider_id": int, "pickup_date": date | None, "slot": str | None }

# rider-facing
GET /api/operations/my-shipments
    role: ("driver", "pickup_executive")
    query: status: list[str] | None, date: date | None
    filter: Shipment.assigned_rider_id == current_user.id
```

Please confirm whether assignment should be per-shipment or per-route/trip —
the app models it per-shipment today, and a route abstraction would change the
sync design.

---

## P1-5 — `status` filter accepts a single value

```python
# app/api/operations.py
status: Optional[str] = None
...
q.filter(Shipment.status == status)      # exact equality, single value
```

Neither `?status=a,b` nor a repeated `?status=` works (`Optional[str]` takes
the last value). A rider's pickup queue spans five states
(`booked`, `confirmed`, `pickup_assigned`, `weight_verified`, `picked_up`) and
the delivery queue spans five more.

**Current workaround in the app:** `OperationsApi.fetchByStatuses()` issues one
request per status in parallel and merges by id. It tolerates partial failure.
That is **10 HTTP requests per full queue refresh**, against a per-IP default
limit of `120/minute` — and riders on carrier-grade NAT share that bucket.

**Proposed change:**

```python
status: Optional[str] = Query(None, description="Comma-separated statuses")
...
if status:
    values = [s.strip() for s in status.split(",") if s.strip()]
    q = q.filter(Shipment.status.in_(values))
```

Backward compatible: a single value behaves exactly as today.

---

## P1-6 — `GET /api/shipments/{id}` is owner-scoped

```python
# app/services/shipment_service.py:307
get_shipment_by_id(db, shipment_id, current_user.id)
    -> filters Shipment.customer_id == current_user.id
```

A driver calling it gets `404 "Shipment not found"` for every shipment that is
not their own booking, regardless of role. There is no ops-scoped single-fetch.

**Consequence:** the app can only get shipment detail from the
`GET /api/operations/shipments` list, so it cannot refresh a single job after
acting on it, and cannot open a shipment scanned by AWB that is outside the
currently loaded page.

**Proposed change:**

```python
GET /api/operations/shipments/{shipment_id}
    role: ("superadmin", "operations", "pickup_executive", "driver")
    returns: ShipmentAdminOut
```

A lookup by AWB or booking number on the same route would also remove the need
for the barcode scanner to fall back to the public tracking endpoint:

```python
GET /api/operations/shipments/lookup?awb=...&booking_number=...
```

---

## P2-7 — No POD asset upload path

`PodIn.signature_url` and `PodIn.photo_url` are plain JSON **strings**. The
endpoint is not multipart and does not accept base64. The only uploader in the
system is `POST /api/shipments/{id}/documents/upload`, which creates a
`ShipmentDocument` row with a `doc_type` the caller invents.

**Consequence:** the rider app captures a vector signature and (optionally) a
parcel photo, and currently has nowhere to put them. It sends neither field
rather than sending a placeholder string — the previous code posted the literal
`"data:vector_svg_points"`, which stored a meaningless value that looked like a
real asset reference.

**Proposed change** — either:

**(a)** accept inline assets on the POD endpoint:

```python
PodIn.signature_svg: str | None      # inline SVG path data, ~2-8 KB
PodIn.photo_base64: str | None       # or keep photo as a separate upload
```

**(b)** or add a POD-scoped uploader returning a URL to pass back:

```python
POST /api/shipments/{id}/pod/assets    multipart
     form: kind = "signature" | "photo", file
     returns: { "url": "/uploads/pod/{id}/<uuid>.png" }
```

(a) is simpler for an offline queue — one atomic request per POD, no
two-phase upload to replay. A vector signature is small enough to inline.

Please also confirm the retention/PII policy for delivery photos before we
enable photo capture.

---

## P2-8 — No delivery OTP

`ProofOfDelivery.otp_code_hash` and `is_otp_verified` exist on the model but
are **never written and never exposed**. There is no delivery-OTP issue or
verify endpoint. The only OTP flows are email verification and cash-on-pickup.

**Consequence:** the POD screen collects a 4-digit "customer delivery
confirmation OTP" and marks it mandatory, but nothing verifies it. The app
records it in the local POD audit trail and does not transmit it (there is no
field on `PodIn` to carry it).

**This needs a product decision, not just an API change:**

- **If delivery OTP is required** — add issue/verify endpoints mirroring the
  cash OTP flow (`cash_service` is a working template), plus a
  `PodIn.otp` field wired to `otp_code_hash` / `is_otp_verified`.
- **If it is not required** — we should remove the field from the POD screen.
  A mandatory input that validates nothing trains riders to type `1234`, and it
  currently implies a verification guarantee to the business that does not exist.

Please advise which way to go.

---

## P3-9 — List endpoints return bare arrays

`GET /api/operations/shipments` returns a bare `List[ShipmentAdminOut]` with no
total count and no next-page cursor, so a client cannot tell a full last page
from a truncated one except by requesting `limit + 1`.

**Proposed change** (breaking — coordinate with the customer app and admin UI):

```jsonc
{ "items": [...], "total": 128, "skip": 0, "limit": 50 }
```

Low priority; the app works without it.

---

## Appendix — verified as already correct

These were checked against backend source and need **no** change. Listed so the
reviewer knows they were not overlooked:

- All 18 `ShipmentStatus` wire values match the app's domain enum one-to-one,
  including the `pending` / `confirmed` legacy aliases.
- All 8 `NdrReason` and all 6 `NdrAction` values map exactly under the app's
  camelCase → snake_case transform. Both backend enums are strict (no lenient
  `_missing_`), so this is now covered by a test.
- `PodIn`, `NdrIn`, `CashOtpVerifyIn` and `StatusUpdate` field names are all
  correct in the app.
- `FIELD_ROLES` on POD / NDR / cash-OTP verify correctly includes `driver` and
  `pickup_executive`.
- `boxes_detail` being a JSON-encoded *string* rather than an array is handled.
- `TrackingEventOut` maps cleanly to the domain `TrackingEvent`.
- Login (`POST /api/auth/login`) returns `access_token`, `refresh_token`,
  `user_id`, `email`, `full_name`, `role` — all consumed correctly.

## Appendix — app-side notes for the reviewer

Two behaviours changed during this integration that a reviewer should be aware
of, because they alter what the rider sees:

1. **Errors are no longer swallowed.** Every repository previously wrapped its
   API call in `catch (_) {}` and reported success regardless. A wrong cash OTP,
   an expired session, or a validation error all rendered as a completed
   action. Server rejections now surface to the rider; only genuine
   connectivity failures fall through to the offline queue.
2. **Placeholder data was removed from the parser.** Missing addresses now
   render blank instead of `"10 Downing Street, London"`, unknown box
   dimensions are `0` instead of a nominal `30x25x20` carton (which was
   inventing 3 kg of volumetric weight), and `cashOtpCode` is `null` instead of
   `"1234"`. A rider must never be routed to a fabricated address or shown a
   fabricated weight.
