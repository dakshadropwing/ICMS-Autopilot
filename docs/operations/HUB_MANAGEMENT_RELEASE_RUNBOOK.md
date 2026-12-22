# Hub Management Production Deployment & Release Runbook

Covers deployment architecture, migration validation, environment configuration, feature gating, rollback/forward-fix recovery, and operational runbooks for Hub Management (`y0083_hub_management_complete` + `y0084_hub_perf_indexes`).

---

## 1. Deployment Architecture

- **Backend API (`backend/`):** FastAPI + Uvicorn (`--workers 2 --timeout-graceful-shutdown 30` via `backend/Dockerfile`, port `8000`, healthcheck `/api/health`, readiness `/api/health/ready`, Prometheus `/api/metrics`).
- **Background Workers:** Celery worker (`celery -A app.core.celery_app worker --loglevel=info -c 2`) + Celery Beat scheduler (`monitoring/alert_rules.yml` monitors `icms_celery_scheduler_up` & `icms_celery_queue_depth_total`).
- **Primary Database:** PostgreSQL 16 (`postgres:16-alpine` or managed RDS PostgreSQL), schema managed exclusively via Alembic (`alembic upgrade heads`). `ALLOW_SQLITE_FALLBACK=false` mandatory in production.
- **Cache & Counters:** Redis 7 (`redis://redis:6379/0` or managed Redis) for caching, session rate-limits, Celery broker, and multi-worker Hub SRE counters (`metrics:hub:*`). Degrades cleanly to `InMemoryRedisFallback` / no-op cache when unavailable.
- **Frontend (`apps/admin`):** Next.js 16.3.2 standalone build (`Dockerfile`, port `3001`), gated by `layout.tsx` (`ops_hubs` feature + role checks `operations`, `hub_manager`, `sorting_staff`, `dispatch_staff`, `admin`, `superadmin`).
- **CI/CD Pipelines (`.github/workflows/`):**
  - `ci.yml`: Payload guards (`scripts/check_no_payload.py`), migration lint (`scripts/check_migrations.py`), linear `alembic heads` check, pytest suites, admin model tests.
  - `deploy.yml`: Secret presence check -> `.env` materialization -> runner build of Next.js images (`portal`, `admin`, `super-admin`) -> SCP -> `postgres` + `redis` startup -> `alembic upgrade heads` -> container swap -> `scripts/monitor/post_deploy_check.py`.

---

## 2. Database Migration Strategy (`y0083` -> `y0084`)

- **Linear Head:** `y0084_hub_perf_indexes` (parent `y0083_hub_management_complete`).
- **Revisions Added:**
  - `y0083_hub_management_complete`: Extends `hubs` (`hub_type` default `'spoke'`, `manager_id`, `merged_into_hub_id`, `merged_at`, partial unique `(tenant_id, code) WHERE code IS NOT NULL`) and creates `hub_merge_logs`, `hub_bags`, `hub_inventory_records`, `hub_inventory_scans`, `hub_handovers`, `hub_handover_items`, `hub_dispatch_halls`, `hub_dispatch_lanes`, `hub_staff_shifts`. Fails safely upfront if duplicate `(tenant_id, code)` rows exist.
  - `y0084_hub_perf_indexes`: Adds 7 non-destructive composite indexes across inventory, scans, handovers, dispatch lanes, and shifts.
- **Downgrade & Forward-Fix Strategy:**
  - `y0084 -> y0083`: Safe non-destructive index drop; preserves all tables, FKs, and rows.
  - `y0083 -> y0082`: **Destructive** (`DROP TABLE` on all 9 `hub_*` tables and drops `hubs` columns). Never downgrade `y0083` in production once live custody/handover/merge data exists — disable the `ops_hubs` feature flag instead and apply a forward-fix migration.

---

## 3. Environment Configuration Matrix

| Variable | Purpose | Required / Optional | Default / Fallback | Classification |
|---|---|---|---|---|
| `ENV` | Selects `development` \| `staging` \| `production` startup guards | Required | `development` | Config |
| `DATABASE_URL` | Primary PostgreSQL DSN (`postgresql://...`) | Required (Prod) | Dev placeholder (fails startup in prod) | **Secret** |
| `ALLOW_SQLITE_FALLBACK` | Permits local SQLite fallback when PG unreachable | Required (`false` in prod) | `false` | Config |
| `REDIS_URL` | Redis URL for cache, Celery broker, and Hub SRE counters | Required for multi-worker / Celery | `""` (in-process fallback) | **Secret** (if auth in URL) |
| `JWT_SECRET` | HS256 JWT signing key | Required | Dev-only default (blocked in prod) | **Secret** |
| `INTERNAL_SERVICE_SECRET` | Inter-service shared HMAC secret | Required | Dev-only default (blocked in prod) | **Secret** |
| `INTEGRATION_ENCRYPTION_KEY` | Encrypts tenant carrier integration secrets | Required (`ENCRYPTION_KEY` in CI) | `""` | **Secret** |
| `DB_POOL_SIZE` / `DB_MAX_OVERFLOW` / `DB_STATEMENT_TIMEOUT_MS` | Per-worker SQLAlchemy pool & PG query timeout | Optional | `5` / `10` / `30000` | Tuning |
| `RATE_LIMITS_ENABLED` | Enables API/mutation/tracking rate limits | Required (`true` in prod) | `true` | Config |
| `AI_GLOBAL_ENABLED` | Global AI kill switch for `/api/ai/hub/*` & all AI agents | Optional (`false` fail-closed in `deploy.yml`) | `true` (`false` in CI deploy) | Feature Switch |
| `AI_PILOT_TENANT_IDS` | Comma-separated tenant IDs allowed for AI features | Optional | `""` | Feature Switch |
| `LLM_PROVIDER` / `OPENAI_API_KEY` / `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` | LLM provider & key for AI Hub agent when enabled | Conditional (if AI enabled) | `mock` / `""` | **Secret** (API keys) |
| `ALERT_WEBHOOK_URL` | Slack/Teams webhook for deployment & error alerts | Optional | `""` | **Secret** |
| `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_ADMIN_URL` / `NEXT_PUBLIC_SUPERADMIN_URL` | Public origin URLs baked into Next.js builds | Required (Docker build args) | Localhost defaults | Config |

---

## 4. Feature Gating Contract

- **Core Hub Module (`ops_hubs`, parent `operations`):**
  - Sidebar & direct route blocking in `apps/admin/src/app/(portal)/layout.tsx`.
  - Backend enforcement at router level on both `/api/hubs/*` (`backend/app/api/hubs.py`) and `/api/ai/hub/*` (`backend/app/api/ai_hub.py`) via `Depends(require_tenant_feature("ops_hubs"))`. Disabled tenants receive `403 FEATURE_DISABLED`.
- **Add-On Bag Sortation (`hub_sortation`):** `DEFAULT_OFF`; enforced on `POST /api/hubs/{hub_id}/bags` and `GET /api/hubs/{hub_id}/bags`.
- **AI Hub Copilot (`ai_agent` + `ops_hubs` + `AI_GLOBAL_ENABLED`):** Enforced on `/api/ai/hub/*` without impacting deterministic `/api/hubs/*` workflows.

---

## 5. Checklists & Incident Recovery Procedures

### Pre-Deploy & Migration Checklist
1. Obtain explicit production release approval (do not run `deploy.yml` / `./deploy.sh` unapproved).
2. Take PostgreSQL snapshot/backup (`pg_dump`) and verify restore checksum per `BACKUP_AND_TENANT_RESTORE.md`.
3. Confirm pre-upgrade duplicate check passes on `hubs`:
   `SELECT tenant_id, code, COUNT(*) FROM hubs WHERE code IS NOT NULL GROUP BY tenant_id, code HAVING COUNT(*) > 1;`
4. Widen `alembic_version.version_num` to `VARCHAR(128)` if not already widened, then run `alembic upgrade heads`.
5. Confirm `alembic current` reports `y0084_hub_perf_indexes (head)`.
6. Smoke-check `/api/health/ready`, `/api/hubs/observability/health` (auth), and `/api/metrics`.

### Emergency Feature-Disable & Rollback Plan
1. **Immediate Feature Disable (Zero-Downtime Kill Switch):** Set `TenantFeature(feature_key='ops_hubs', is_enabled=False)` (for specific tenant) or `operations=False`, and `AI_GLOBAL_ENABLED=false` for AI hub copilot. All `/api/hubs/*` and `/api/ai/hub/*` routes immediately return `403` and sidebar hides navigation cleanly.
2. **Application Rollback:** Redeploy previous backend/admin image tags while **keeping schema at `y0084`** (`y0083` is strictly additive on `hubs` with defaults; downgrading `y0084` -> `y0083` is safe if an index causes lock contention, whereas **never downgrade `y0083` -> `y0082` in production** once data exists).

### Merge Recovery Procedure
1. Inspect `AuditLog` (`action IN ('hub.merge', 'hub.merge.failed', 'hub.merge.resume')`) and `HubMergeLog` (`GET /api/hubs/{hub_id}/merge/history`) using `correlation_id` / `merge_operation_id`.
2. If source hub failed cleanly via rollback (`merged_into_hub_id IS NULL`), resolve the logged blocker (`HubMergeFailed` alert) and run a fresh merge preview + confirmation.
3. If source hub shows `merged_into_hub_id` set with lingering open shipments/inventory/staff, call `POST /api/hubs/{source_hub_id}/merge/resume` (idempotent 500-row batch recovery).

### Inventory Reconciliation Recovery Procedure
1. Review `HubInventoryDiscrepancyHigh` alert & `GET /api/hubs/{hub_id}/inventory` (separating `unscanned_attributed_count` from physically verified records).
2. Re-run physical cycle-count scan (`POST /api/hubs/{hub_id}/inventory/reconcile` with `mark_unseen_missing=false`) first to avoid false missing flags.
3. For misplaced/missing parcels erroneously flagged, perform an inward/putaway rescan (`POST /api/hubs/{hub_id}/inventory/scan`) or clear `Exception_` once physical parcel custody is re-verified.

### Monitoring & Incident Response
- Watch `monitoring/alert_rules.yml` (`uniex_hub_sre_alerts`: `HubInventoryDiscrepancyHigh`, `HubDelayedHandoversHigh`, `HubRepeatedDispatchFailures`, `HubCapacityExceeded`, `HubMergeFailed`, `HubDuplicateScansSpike`, `HubUnauthorizedAccessSpike`, `HubReportLatencyHigh`).
- Trace any failed request via response `X-Request-ID` in `icms.hub.ops` and `icms.audit` logs.
