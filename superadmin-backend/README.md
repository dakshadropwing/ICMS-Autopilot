# UniEx Super Admin Service

A standalone FastAPI service, sibling to the monolith at `../backend/`. It owns
the platform/tenant-lifecycle tables (`tenants`, `plans`,
`tenant_subscriptions`, `tenant_features`, `global_integrations`,
`tenant_integration_overrides`, `global_master_data`, `audit_logs`) in its own
Postgres database, and serves the `apps/super-admin` frontend at the same
`/api/superadmin/*` paths the monolith used to serve them at.

## How it relates to the monolith

- **No `User` table, no login endpoint.** The monolith mints JWTs at login
  (`{"sub": user_id, "role": ..., ...}`, HS256, shared secret). This service
  only *verifies the signature* of that JWT and reads `role`/`sub` straight
  off the claims (`app/core/deps.py::get_current_superadmin_claims`) -- no
  database query, no network call, on every ordinary request.
- **Some data still lives in the monolith.** User accounts and KYC documents
  are not this service's tables. For those operations this service calls the
  monolith's internal API (`app/services/monolith_client.py`) instead of
  querying locally. See the contract below.
- **Tenant-sync push.** Any mutation that changes a tenant's
  `status`/`is_active`/`subscription_ends_at`/`grace_period_days`/`plan_id`
  fires a best-effort `POST /internal/tenant-sync` to the monolith afterwards,
  so its hot-path gating (login/request checks) doesn't read stale data. This
  is fire-and-forget: a monolith hiccup logs a warning but never fails the
  tenant mutation. If the push fails, the monolith's view goes stale until the
  next successful mutation -- a periodic reconciliation job would close that
  gap but is out of scope for this pass.
- **Audit logs stay local.** Every superadmin-initiated action (tenant
  create/status/plan/subscription changes, feature flag edits, KYC review
  relays, etc.) is written to THIS service's own `audit_logs` table.

## Running locally

```bash
cd superadmin-backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # then edit JWT_SECRET to match the monolith's, and point DATABASE_URL at a real Postgres db
alembic upgrade head
uvicorn app.main:app --reload --port 8100
```

Health check: `GET http://localhost:8100/api/health`

The service listens on port **8100** (the monolith uses 8000) so both can run
side by side.

## Internal-endpoint contract expected from the monolith

This service calls these endpoints on `MONOLITH_INTERNAL_URL`, authenticated
via header `X-Internal-Secret: <INTERNAL_SERVICE_SECRET>` (same shared secret
value must be configured in both services' `.env`). They are built on the
monolith side; this service assumes they exist at these exact paths/payloads:

| Method | Path | Called by | Notes |
|---|---|---|---|
| `GET` | `/internal/tenants/{tenant_id}/users` | `list_tenant_users` | Returns a list shaped like `TenantUserOut` |
| `POST` | `/internal/tenants/{tenant_id}/users` | `invite_tenant_user` (and `create_tenant`, to provision the tenant's first admin) | Body: `TenantUserInvite` fields (`email`, `full_name`, `role`, `phone`, `password?`) |
| `PATCH` | `/internal/tenants/{tenant_id}/users/{user_id}` | `update_tenant_user` | Body: `TenantUserUpdate` fields (partial) |
| `DELETE` | `/internal/tenants/{tenant_id}/users/{user_id}` | `deactivate_tenant_user` | No body |
| `GET` | `/internal/operators` | `list_operators` | Returns a list shaped like `OperatorOut` |
| `POST` | `/internal/operators/invite` | `invite_operator` | Body: `OperatorInvite` fields |
| `PATCH` | `/internal/operators/{operator_id}` | `update_operator` | Body: `OperatorRoleUpdate` fields (partial) |
| `GET` | `/internal/tenants/{tenant_id}/kyc` | `list_tenant_kyc` | Returns a list shaped like `KYCDocOut` |
| `POST` | `/internal/kyc/{doc_id}/review` | `review_kyc_document` | Body: `KYCReviewIn` fields + `reviewed_by_email` (from the acting superadmin's JWT claims, since there's no local `User` row to pull it from) |
| `POST` | `/internal/impersonate` | `impersonate_tenant_admin` | Body: `{"tenant_id": int, "tenant_name": str, "superadmin_email": str}`. Response: `{"exchange_code": str, "expires_in": int, "audit_ref"?: str}`. The monolith mints the JWT and owns `ImpersonationCode` -- this service never sees the token itself. |
| `POST` | `/internal/tenant-sync` | every tenant-mutating function (see below) | Body: `{"tenant_id", "status", "is_active", "subscription_ends_at" (ISO or null), "grace_period_days", "plan_id"}`. Best-effort; failures are logged, never propagated. |

Functions that fire the `tenant-sync` push: `create_tenant`, `update_tenant`,
`update_tenant_status`, `extend_subscription`, `change_subscription_plan`,
`cancel_subscription`, `check_and_lock_expired_tenants`.

## Not implemented in this pass

- `GET/DELETE /superadmin/sessions*` -- superadmin session tracking
  (`SuperAdminSession`) is tied to the monolith's own login flow and `User`
  table. No internal-endpoint proxy was defined for it, so those routes are
  simply not exposed here.
- Dashboard/tenant-list fields that require cross-service aggregation
  (`total_users`, `total_customers`, `total_shipments`, per-tenant
  `users_count`/`shipments_count`) are stubbed to `0`. Filling them in would
  need a batch aggregation endpoint on the monolith (to avoid an N+1 HTTP
  call per tenant in a list endpoint); out of scope for this pass. See the
  comments in `app/services/superadmin_service.py` (`get_superadmin_dashboard`,
  `_tenant_to_dict`).
