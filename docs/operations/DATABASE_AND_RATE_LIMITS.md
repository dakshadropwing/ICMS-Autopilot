# Database connection limits, statement timeout and API rate limits

Applies to `backend` (core API) and `superadmin-backend`. Both read the same setting names from their environment (`.env` files / compose `environment:`). Nothing here contains a secret.

## 1. PostgreSQL `statement_timeout`

| Setting | Default | Meaning |
|---|---|---|
| `DB_STATEMENT_TIMEOUT_MS` | `30000` | Maximum run time of any single SQL statement. `0` disables it. |

How it is applied: it is sent in the connection start-up packet (`options=-c statement_timeout=<ms>`), so it is in force on **every** connection the pool opens, including reconnects after `pool_recycle` or a failed pre-ping, and therefore for every query and transaction the application runs (API requests, middleware, the in-process scheduler). SQLite (local dev/tests) is untouched.

What is *not* bound by it:

* **Alembic migrations** use their own engine (`NullPool`, no timeout), so long DDL is unaffected.
* **`scripts/backup.sh`** / `pg_dump` use their own connections.

Legitimate long-running work (a bulk export, a backfill batch, a one-off script that imports the app's database module) has two options, neither of which needs a global exception:

```python
from app.database import set_statement_timeout
set_statement_timeout(db, 0)        # this transaction only; reverts at commit/rollback
```

or, for a one-off container, `docker compose run --rm -e DB_STATEMENT_TIMEOUT_MS=0 backend python <script>`.

When a statement hits the limit, the API answers **504** `{"detail": "The request took too long ..."}` (no SQL in the response) and logs `statement timeout: <METHOD> <path>` (`icms.database` / `superadmin.database`). Optional defence in depth on the server: `ALTER ROLE uniex SET statement_timeout = '60s'` (an application-level cap lower than the role default still wins).

## 2. Connection pools and the connection budget

Each uvicorn **worker process** has its own SQLAlchemy pool; connections are opened lazily up to `pool_size + max_overflow`.

| Setting | Core API | Superadmin API | Notes |
|---|---|---|---|
| `DB_POOL_SIZE` | 5 | 10 | persistent connections per worker |
| `DB_MAX_OVERFLOW` | 10 | 20 | extra, closed again when idle |
| `DB_POOL_TIMEOUT` | 30 s | 30 s | wait for a free connection; then **503** + `Retry-After: 5` (`connection pool exhausted` in the log) |
| `DB_POOL_RECYCLE` | 300 s | 300 s | |
| `DB_POOL_PRE_PING` | true | true | |
| uvicorn workers (`Dockerfile`) | 2 | 2 | set `DB_WORKERS` to match |

The core API defaults are SQLAlchemy's own (5 + 10), so introducing these settings changed nothing.

### Budget (PostgreSQL `max_connections` = 100, the image default; `superuser_reserved_connections` = 3)

Core database (`uniex_postgres`):

| Consumer | Worst case |
|---|---|
| `backend`: 2 workers x (5 + 10) | 30 (the scheduler and middleware share this pool) |
| one-off containers during a deploy (`alembic`, `seed_tenant_domains.py`) | 1 + up to 15 |
| old and new `backend` container overlapping during `up -d` | up to +30 for a moment |
| Celery worker (`docker-compose-celery.yml`, not in the Pi stack): `--concurrency` children x 15 | 30 at the default of 2 (**60 or more** if left at the CPU count) |
| administration: `psql`, `pg_dump` backup, monitoring | keep **10** free (`DB_RESERVED_CONNECTIONS`) |

Typical worst case without Celery: 30 + 16 + 30 overlap = 76 of 90 usable. With the Celery worker, set `DB_OTHER_CONNECTIONS=30` on the backend and keep the worker at `--concurrency=2`; then the steady state is 60 and the deploy overlap peaks at about 106, so **drain** or stop the worker during deploys or lower `DB_MAX_OVERFLOW`.

Superadmin database (`uniex_postgres_superadmin`, a separate instance): 2 workers x (10 + 20) = **60** + 1 for migrations = 61 of 90 usable. That is generous for a small control plane; if the host is short of memory, `DB_POOL_SIZE=5 DB_MAX_OVERFLOW=10` (30 total) is enough.

Each service logs `DB connection budget exceeded ...` at start-up if `DB_WORKERS x (pool + overflow)` exceeds `DB_POSTGRES_MAX_CONNECTIONS - DB_RESERVED_CONNECTIONS - DB_OTHER_CONNECTIONS` (settings above, defaults 2 / 100 / 10 / 0). Change them together with the Dockerfile `--workers`, a Celery concurrency, or PostgreSQL's `max_connections`. Raising `max_connections` costs memory per connection (several MB each): on the Pi prefer smaller pools.

Monitor: `SELECT usename, application_name, state, count(*) FROM pg_stat_activity GROUP BY 1,2,3 ORDER BY 4 DESC;` and `SHOW max_connections;`. Alert when total connections stay above ~80% of `max_connections`, or when `connection pool exhausted` appears in the logs.

## 3. API rate limits

### Per-IP (existing)

`slowapi` decorators on 22 routes across the two services (login/OTP/registration, pricing, tracking, webhooks, mutations). Important facts about the existing behaviour, unchanged here: `API_RATE_LIMIT` is a *default* that slowapi only applies to decorated routes (there is no global middleware), and in the core API the client IP is the left-most `X-Forwarded-For` value, which a direct client can set itself (the superadmin API uses the TCP peer address). Hardening the IP key is a separate piece of work.

What changed: with `REDIS_URL` set, the per-IP counters are shared by all workers (before, each worker counted separately, so the effective limit was `workers x limit`); if Redis fails, slowapi falls back to per-process counters instead of disabling the limit.

### Per-tenant (new)

| Setting | Default | Meaning |
|---|---|---|
| `TENANT_RATE_LIMITS_ENABLED` | `true` | Switch for the tenant limit (the global `RATE_LIMITS_ENABLED` also turns it off). |
| `TENANT_RATE_LIMIT` | `1200/minute` | Per tenant; several windows with `;`, e.g. `50/second;1200/minute`. |
| `TENANT_RATE_LIMIT_OVERRIDES` | empty | Server-side JSON, `{"12": "5000/minute"}`. Invalid JSON is ignored (default applies). |

The default (20 requests per second sustained) is deliberately far above interactive use (an admin panel polls notifications every 60 s; a busy tenant with 20 staff is a few hundred requests a minute), so it stops runaway clients and loops rather than normal work. Tune it from the log (section 4).

Rules:

* **Who is counted:** authenticated requests, against the tenant of the **verified** caller: the user row (or API key owner) in the core API, the signature-checked token claim in the superadmin API. `X-Tenant-ID`, `X-Tenant-Slug`, request bodies and the `domain` query parameter are never used (a test shows a header naming another tenant moves nothing).
* **Not counted:** super-admins; `/api/health`; `/internal/*`; webhooks and other routes that do not authenticate through the user dependency; **anonymous traffic** (a tenant guessed from `Origin`/`Host` could be spoofed by anyone to exhaust another tenant's budget, so anonymous traffic keeps only the per-IP limits); accounts or tokens with no tenant; requests that fail authentication (they stop at 401 first).
* **Together with per-IP:** a request must pass both. Many IPs cannot get around a tenant limit, and one noisy IP is still stopped by the per-IP limit.
* **Counting:** one count per request (several auth dependencies in a request count once), fixed windows (cheap: one Redis `INCR`); a client can burst up to twice the limit across a window boundary.
* **Storage:** Redis (`REDIS_URL`, keys `LIMITER/tenant/<id>/...`) so all workers and instances share one counter. If Redis is unset or fails, counting continues in per-process memory and Redis is retried after 30 s (log: `tenant rate limit: Redis unavailable`); limits never silently disappear, they become per-worker (looser) while Redis is down. **`superadmin-backend` needs the `redis` Python package** (added to its `requirements.txt`); until its image is rebuilt it uses per-process counters.

### The 429 response (per-IP and per-tenant)

```json
{"detail": "Too many requests. Please retry in 23 seconds.", "rate_limited": true, "scope": "tenant", "retry_after_seconds": 23}
```

with header `Retry-After: 23`. `scope` is `ip` or `tenant`. The browser apps show `detail`.

## 4. Monitoring and tuning

* **429s:** `RATE_LIMITED scope=tenant tenant_id=<id> retry_after=<s>` (WARNING, logger `icms.ratelimit` / `superadmin.ratelimit`; tenant id only, no IP or user data) and the request log line with `"status": 429`. A tenant that appears repeatedly is either misconfigured (a client loop) or needs an override.
* **Tuning:** find the busiest tenants' real rate from the request log (`tenant_id` field) before lowering a limit; raise one tenant with `TENANT_RATE_LIMIT_OVERRIDES`; raise the default only if several tenants are limited during normal work.
* **Redis:** `redis-cli --scan --pattern 'LIMITER/tenant*'` to see live tenant counters; `tenant rate limit: Redis unavailable` warnings mean limits are per-worker until it recovers.
* **Database:** `statement timeout:` and `connection pool exhausted` warnings; sustained 504/503 from them mean a slow query or an undersized pool, not a client problem.

## 5. Validation status

**Staging validation has not been performed: no staging environment is available to this work, and production was not touched.** What was done locally, against disposable resources only:

* Unit/integration tests for both services (engine/pool arguments, budget arithmetic, 504/503 handlers, tenant limits, tenant isolation, spoofed headers, exemptions, combined per-IP and per-tenant behaviour, overrides, Redis failure fallback).
* On a **throwaway database** in the existing PostgreSQL server: the timeout cancels `pg_sleep` with SQLSTATE 57014, `SHOW statement_timeout` reports the configured value on a pooled connection, and the per-transaction override works and reverts.
* On a **throwaway Redis container**: two independent limiter instances share one tenant counter.

Before enabling in a real environment (staging first): deploy with the defaults; watch `pg_stat_activity` peak connections, the 429/504/503 log lines and request latency for a few days of representative traffic; confirm the `superadmin-backend` image includes `redis`; only then tighten limits. Rollback: set `TENANT_RATE_LIMITS_ENABLED=false` and/or `DB_STATEMENT_TIMEOUT_MS=0` and restart; no schema or data is involved.
