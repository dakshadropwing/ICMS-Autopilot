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

## White-label SaaS capabilities

All of the following were added in the upgrade pass (Alembic migration `0005_white_label_saas_upgrades`).

### Security
- **Credential encryption** — `app/core/security.py` provides `encrypt_credentials` / `decrypt_credentials` / `mask_credentials`. All `GlobalIntegration.credentials_json` and `TenantIntegrationOverride.credentials_json` values are now Fernet-encrypted (AES-128-CBC) at rest. Key is derived from the `ENCRYPTION_KEY` env var. Legacy plaintext rows are transparently migrated on first read.
- **RBAC enforcement** — every one of the 55 superadmin routes uses `require_permission("<code>")`. No route is reachable with just a valid JWT unless the operator role carries the matching permission code (see `app/core/rbac.py`).

### Public API (`app/api/public.py`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/public/branding/{slug}` | Tenant theme (logo, colours, portal name) by slug — no auth |
| `GET` | `/api/public/branding/{slug}/css` | CSS custom-properties stylesheet for link-based theme injection |
| `GET` | `/api/public/tenant-by-domain` | Resolve a verified custom domain to tenant info |
| `GET` | `/api/public/domain-verification-token` | HMAC-SHA256 DNS TXT challenge for a domain |
| `POST` | `/api/public/domain-verification` | Live DNS lookup + mark `TenantDomain.verified_at` |
| `POST` | `/api/public/signup/trial` | Self-service trial signup — creates tenant in `trial` status (controlled by `PUBLIC_SIGNUP_ENABLED`) |
| `POST` | `/api/public/webhooks/razorpay` | Razorpay payment webhook (HMAC-verified) |
| `GET` | `/api/public/quota/{slug}` | Plan quota info for tenant apps |

### Usage metering (`app/api/usage.py`, `app/models/usage.py`)

| Method | Path | Caller | Notes |
|---|---|---|---|
| `POST` | `/internal/usage/increment` | Monolith | Increment shipments / customers / users counter for current month |
| `GET` | `/internal/usage/check` | Monolith | Pre-action quota check (returns `allowed: bool`) |
| `GET` | `/api/superadmin/usage` | Superadmin UI | All tenants' usage vs plan limits, filterable by month |

Monthly counters are stored in `TenantUsage` (unique on `tenant_id + month_key + metric`). The monolith authenticates these calls with `X-Internal-Secret`.

### Transactional email (`app/services/email_service.py`)

MSG91 is the primary delivery channel; SMTP is the fallback. Functions:

- `send_welcome_email` — fired on trial signup
- `send_renewal_reminder` — fired by `trigger_expiration_scan`
- `send_kyc_status_email` — fired on KYC approve/reject relay
- `send_tenant_suspended_email` — fired on tenant suspension

Config vars: `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID_INVITE/REMINDER/KYC`, `SMTP_HOST/PORT/USER/PASSWORD/FROM`.

### Outbound lifecycle webhooks (`app/services/webhook_service.py`)

HMAC-SHA256 signed `POST` to `Tenant.webhook_url` (header `X-Uniex-Signature: sha256=<hex>`). 3-retry delivery with exponential back-off. Fires on:

`tenant.created` · `tenant.activated` · `tenant.suspended` · `tenant.cancelled` · `tenant.plan_changed` · `subscription.extended` · `subscription.expired` · `payment.captured` · `domain.verified` · `kyc.approved` · `kyc.rejected`

Config var: `WEBHOOK_SIGNING_SECRET`.

### New environment variables

Add to `.env` alongside the existing vars:

```
ENCRYPTION_KEY=<any 32+ character random string>

# Email (MSG91 primary)
MSG91_AUTH_KEY=
MSG91_TEMPLATE_ID_INVITE=
MSG91_TEMPLATE_ID_REMINDER=
MSG91_TEMPLATE_ID_KYC=

# Email (SMTP fallback)
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=noreply@yourplatform.com

# Razorpay
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=

# Outbound webhooks
WEBHOOK_SIGNING_SECRET=<random string>

# Self-service signup
PUBLIC_SIGNUP_ENABLED=true
TRIAL_PLAN_CODE=starter
TRIAL_DURATION_MONTHS=1
```

### Known stubs / remaining gaps

- **Session management routes** (`GET/DELETE /superadmin/sessions*`) — superadmin session tracking (`SuperAdminSession`) is tied to the monolith's login flow and `User` table. No internal-endpoint proxy was defined; those routes are not exposed here.
- **Cross-service aggregation fields** — dashboard fields `total_users`, `total_customers`, `total_shipments` are stubbed to `0`. A batch aggregation endpoint on the monolith would close this without N+1 HTTP calls per tenant. See comments in `app/services/superadmin_service.py` (`get_superadmin_dashboard`, `_tenant_to_dict`).
- **Webhook delivery retries** are in-process (no persistent queue). A transient crash during delivery loses retries. A durable queue (Celery, ARQ, or a `webhook_delivery_log` table) would make this production-grade.
- **Usage quota enforcement** is advisory — the monolith calls `GET /internal/usage/check` and should block the action, but the superadmin service cannot force the monolith to honour the response. Integration-test coverage across services is recommended before enabling hard limits.
