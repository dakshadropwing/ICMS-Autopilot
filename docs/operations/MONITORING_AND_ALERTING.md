# Monitoring, error tracking and alerting

Scope: the five UniEx services (core API, super-admin API, customer portal, tenant admin panel, super-admin console), their databases and cache, the deployment pipeline and the Raspberry Pi host. Companion files: `monitoring/monitor.json` (every check and threshold, as code), `scripts/monitor/` (monitor, post-deploy check, tenant incident summary and their tests), `.github/workflows/deploy.yml` (release and deployment verification). Nothing here contains a secret: the alert webhook is supplied through the `ALERT_WEBHOOK_URL` environment variable only.

> **What is true today (2026-10-28):** the code, configuration and tests are in the repository, and the monitor's checks were run once, read-only, against the live containers (section 9). **The monitor is NOT scheduled: installing the cron entry was not permitted in this session, so nothing is watching the stack continuously yet.** **No alert destination (Slack/Teams/e-mail/pager) is configured**, so even a running monitor only writes a local log file. The new health/error code is **not deployed** to the running containers. There is **no external vantage point**. Sections 8 and 9 separate verified from unverified.

## 1. Existing infrastructure that was reused

There was no monitoring product, error tracker or alert integration in the repository or on the host (no Sentry, Prometheus, Grafana, UptimeRobot, pager or chat webhook). What existed and is reused: `GET /api/health` on both APIs and Docker health checks for the databases and both APIs; the structured JSON request log (`icms.audit`, with request id, status, and since the tenant work, `tenant_id`); the `X-Request-ID` response header; `docker logs`; cron; the super-admin API's authenticated `/api/superadmin/system-health` page. **No new third-party dependency or SDK was added**: error tracking is a small module (`app/core/observability.py`) writing sanitized JSON events to the existing log stream, and alerts are a standard-library monitor posting to a generic incoming webhook. A hosted tracker (Sentry and similar) remains a possible later step; the event format was kept compatible with that idea (fingerprints, release, environment).

## 2. Coverage matrix (service by service)

Legend: **Covered** = defined in `monitoring/monitor.json` and verified by a one-time live pass on the Pi (it only *runs continuously* once the cron entry in section 9 is installed); **Ready** = implemented and tested, becomes active on the next deploy; **Gap** = not covered.

| Service (host) | Uptime, public | Uptime, local | Readiness (DB) | Container state / crash loop | Error events | Error-rate alert | Release in telemetry | Tenant in telemetry | Owner | Severity if down |
|---|---|---|---|---|---|---|---|---|---|---|
| Core API `backend` (`mainapi.`) | **Covered** `/api/health` | **Covered** :8000 | **Ready** `/api/health/ready` | **Covered** | **Ready** (server + browser intake) | **Covered** from request log (unhandled 500s counted after deploy) | **Ready** (`RELEASE`) | **Ready** (verified user / registered domain only) | platform | SEV1 |
| Super-admin API `superadmin-backend` (`superapi.`) | **Covered** | **Covered** :8101 | **Ready** | **Covered** | **Ready** (server) | **Covered** | **Ready** | **Ready** (verified token claim only) | platform | SEV1 |
| Customer portal `portal` (`customer.`) | **Ready** `/api/health` (404 until deployed: not counted as down) | **Ready** :3000 | n/a (static) | **Covered**; Docker health check **Ready** | **Ready** (browser errors, error boundary) | via the API intake | **Ready** (`NEXT_PUBLIC_RELEASE`) | via session only | frontend | SEV2 |
| Tenant admin `admin` (`admins.`) | **Ready** | **Ready** :3001 | n/a | **Covered**; health check **Ready** | **Ready** | via the API intake | **Ready** | via session only | frontend | SEV2 |
| Super-admin console `super-admin` (`superadmins.`) | **Ready** | **Ready** :3002 | n/a | **Covered**; health check **Ready** | **Ready** | via the API intake | **Ready** | via session only | platform | SEV2 |
| PostgreSQL core / superadmin | indirect (readiness) | n/a | **Ready** (readiness fails when unreachable) | **Covered** (`uniex_postgres`, `uniex_postgres_superadmin`) | statement timeout / pool events **Ready** | n/a | n/a | n/a | platform | SEV1 |
| Redis | n/a | n/a | optional: readiness reports `degraded` | **Covered** | n/a | n/a | n/a | n/a | platform | SEV3 |
| Cloudflare tunnel / DNS / TLS | **Covered** indirectly: public probe fails while the local probe passes, and the alert says "edge, tunnel or DNS" | n/a | n/a | **Gap**: the `cloudflared` systemd service itself is not checked | n/a | n/a | n/a | n/a | platform | SEV1 |
| Host (disk, backups) | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | platform | disk SEV3 (SEV2 at 95%), backups SEV3 |
| Deployment pipeline | n/a | n/a | n/a | post-deploy check **Ready** | n/a | n/a | `RELEASE` set from the commit | n/a | platform | failed deploy SEV2 |
| **External uptime vantage point** | **Gap**: all checks run on the host they watch; a host, power or network outage produces no alert | | | | | | | | owner to choose a provider | |
| `docker-log-proxy`, uploads volume, Celery worker (not deployed) | **Gap**: not monitored | | | | | | | | platform | |

## 3. Health endpoints: liveness vs readiness

| Endpoint | Meaning | Answers | Used by |
|---|---|---|---|
| `GET /api/health` (both APIs, unchanged) | **Liveness**: the process is up. Cheap; no database access. | `200 {"status":"ok"}` | Docker health check, uptime checks |
| `GET /api/health/ready` (both APIs, new) | **Readiness**: the database answers within 3 s. | `200 {"status":"ready"}`; core API also `200 {"status":"degraded"}` when only the optional Redis cache is down; `503 {"status":"not_ready"}` + `Retry-After: 5` when the database is unreachable or too slow | readiness monitor, post-deploy check |
| `GET /api/health` on each Next.js app (new) | frontend server up | `200 {"status":"ok"}` | Docker health check, uptime checks |

Responses never contain versions, hostnames, component names, SQL or error text; failure details go to the server log (`logger icms.health`, exception type only). The Docker health check deliberately stays on liveness: a database outage must not make Docker mark the API unhealthy and restart it in a loop. Two defects found while verifying this were fixed: the maintenance middleware queried the database on every request (including `/api/health`) and turned a database outage or missing table into a 500 on every route, and unhandled exceptions skipped the request log, hiding the failures that matter most.

## 4. Error tracking

* **Server:** every unhandled exception (and every 5xx `HTTPException`, statement timeout, pool exhaustion) produces one JSON event on logger `uniex.errors` (stdout, so `docker logs` and the monitor read it), and the request log now records the 500 too.
* **Browser:** `window` `error` and `unhandledrejection` handlers and each app's `error.tsx` / `global-error.tsx` call `POST /api/client-errors` (sanitized, de-duplicated per page, at most 10 per page view; the endpoint is rate limited per IP and globally, size-capped by schema, answers `204` and reflects nothing).
* **Event fields:** `service`, `environment`, `release` (git SHA; `unknown` until deployed with the new workflow), `source` (`backend`/`frontend`), `level`, `request_id` (the response's `X-Request-ID`; present on 500 responses too), `tenant_id` (or null), `method`, `route` (template such as `/api/shipments/{id}`, never a URL or query), `status`, `error_type`, a redacted `message`, redacted stack frames (file, function, line: no source lines, no variables), `fingerprint` (hash of type, route and code location). Browser events add `frontend_app`, `frontend_release`.
* **Tenant context rules:** the tenant id comes only from the server's trusted context (the verified user or API key, the verified token claim in the super-admin API, or, for anonymous traffic, a registered tenant domain); `X-Tenant-ID`, `X-Tenant-Slug`, request bodies and the browser payload are never used (tests prove a spoofed header changes nothing). It is a number, shown only to operators in logs and alerts, never returned to any client, so one tenant never sees another's identifier.
* **Never captured:** request or response bodies, headers (Authorization, Cookie, CSRF, API keys), query strings (the uvicorn access log now masks credential-like query values too), cookies, session ids, tokens (JWT, Bearer, API keys), passwords and secrets, connection strings, e-mail addresses, phone-like numbers, long hex secrets. `redact()` (server) and `sanitizeClientText()` (browser) are covered by tests, and the end-to-end check below confirmed no planted secret reached the logs or the webhook.
* **Notification de-duplication:** one webhook per fingerprint per `ERROR_ALERT_COOLDOWN_SECONDS` (default 600 s), with the number of occurrences suppressed. De-duplication is per worker process (the API runs two), so one error can notify up to twice.

## 5. Alert rules, thresholds and recovery

All thresholds live in `monitoring/monitor.json` and are validated by `uniex_monitor.py --check-config` and the tests. The monitor runs every minute.

| Rule id | Condition | Fires after | Severity | Recovers | Notes |
|---|---|---|---|---|---|
| `backend-liveness`, `superadmin-backend-liveness` | health answers anything but `200 {"status":"ok"}` (timeout, connection error, 5xx) | 3 consecutive failures (about 3 min) | SEV1 | 2 consecutive passes | public and local both probed: public failing but local healthy = "edge, tunnel or DNS"; both failing = "service problem" |
| `backend-readiness`, `superadmin-backend-readiness` | `/api/health/ready` is 503 or unexpected | 3 | SEV2 | 2 | HTTP 404 (endpoint not deployed yet) is neither failure nor recovery |
| `portal/admin/super-admin-liveness` | frontend health fails | 3 | SEV2 | 2 | same 404 rule until the frontends are redeployed |
| `container-*` | container missing, stopped, restarting, health `unhealthy`, or `starting` for over 5 min | 3 | SEV1 databases and APIs, SEV2 frontends, SEV3 Redis | 2 | Docker's normal `starting` is ignored (start-up and deploys do not page) |
| `crash-loop-container-*` | 3 or more restarts within 10 min | immediately | SEV2 | when restarts stop | catches a service that "recovers" but keeps dying |
| `errors-backend`, `errors-superadmin-backend` | at least 10 (5 for super-admin) 5xx responses AND at least 5 % of requests in the last 5 min | immediately (the window is the smoothing) | SEV2 | when the rate drops | alert lists the most affected tenants by id and count |
| `host-disk` | disk `/` at or above 85 % (SEV2 at 95 %) | immediately | SEV3 / SEV2 | below 85 % | the Pi is at 91 % today |
| `host-backup` | no backup status file, last backup FAILED, or older than 26 h | immediately | SEV3 | after a good backup | no backup exists today (see `BACKUP_AND_TENANT_RESTORE.md`) |
| deployment | the post-deploy check fails, or any workflow step fails | n/a | SEV2 | next green deploy | message names the services and reasons |

Genuine failure vs transient: a check must fail three runs in a row before it pages; a single failure or a flapping check never does; recovery needs two passes (no flapping resolved messages); reminders repeat while firing (SEV1 hourly, SEV2 every 4 h, SEV3 daily); a deploy restart lasts less than the three-minute window, and Docker's `starting` state is not a failure. The post-deploy check applies the same idea (waits through `starting`, ignores an `unhealthy` that recovers, fails on persistent unhealthy, wrong release, not-ready backend, or restarts during a settle period).

Alert content: `[SEV1] FIRING backend (production, release abc1234): uptime check failing (timeout; local endpoint failing too: service problem).` and the JSON fields `state, severity, service, environment, release, owner, check, tenants[{tenant_id, errors}], summary, ts`. Recovery: `[SEV1] RESOLVED ... Down for about N min.` Alert text never includes log lines, URLs with tokens, or error messages from the services.

## 6. Ownership, severity levels and escalation

The company has not yet named people; the table gives roles. **Until named owners and on-call contacts are filled in below, the repository owner (the committer of record, Santhosh-zeta) is the default owner of every alert.**

| Service / alert group | Responsible role | Backup | Named owner / contact |
|---|---|---|---|
| Core API, super-admin API, databases, Redis, host, backups, deployment, tunnel | Platform on-call | Engineering lead | ____ (fill in) |
| Customer portal, tenant admin panel | Frontend on-call | Platform on-call | ____ (fill in) |
| Super-admin console | Platform on-call | Frontend on-call | ____ (fill in) |
| A single tenant's incident | Support lead (customer contact) with Platform on-call (investigation) | Engineering lead | ____ (fill in) |

| Level | Meaning | Acknowledge (proposed) | Escalate if not resolved |
|---|---|---|---|
| SEV1 | customer-facing API or a database is down | 15 min | engineering lead at 30 min; leadership and affected tenants' account owners at 1 h |
| SEV2 | degraded: readiness failing, elevated errors, a frontend down, failed deployment | 1 h (business hours) | engineering lead at 4 h |
| SEV3 | warning: disk, backups, cache | next business day | owner reviews weekly |

These response times are proposals, not measured commitments.

## 7. Responding

### 7.1 First five minutes (any alert)

1. Acknowledge in the team channel (once one exists); note the alert id, service, release, severity and time.
2. On the host: `tail -n 20 ~/.uniex-monitor/alerts.log`; `docker ps --format '{{.Names}} {{.Status}}'`.
3. Public vs local: the alert text says "edge, tunnel or DNS" (check `systemctl status cloudflared`, Cloudflare dashboard) or "service problem" (below).
4. Decide: is it a recent deploy? (`release` in the alert, `git log`, Actions run). If yes and the service is down, **roll back first**: redeploy the previous commit (the release SHA is in the previous successful run), then investigate.

### 7.2 By alert

| Alert | Look at | Typical causes and actions |
|---|---|---|
| Liveness (service problem) | `docker logs --tail 100 <container>`; `docker inspect -f '{{.State.Status}} {{.RestartCount}}' <container>` | crashed or out of memory (`docker stats`, host `free -m`): restart `docker compose up -d <service>`; bad config after a deploy: roll back |
| Readiness `not_ready` | `docker ps` for `uniex_postgres*`; `docker logs uniex_postgres`; disk space | database down or full disk: free space, restart the database container, then confirm readiness; pool exhaustion shows `connection pool exhausted` in the API log (`DATABASE_AND_RATE_LIMITS.md`) |
| Container unhealthy / crash loop | `docker logs <container>`; last deploy time | start-up error (missing secret: the compose file names it), dependency not ready |
| Elevated error rate | request-log counts, then the sanitized events: `docker logs --since 10m <container> \| grep '"event": "error"'` and look at `route`, `error_type`, `fingerprint`, `release` | one bad release: roll back; one route or fingerprint: fix forward; a timeout storm: statement timeout / pool settings |
| Disk | `df -h /`, `docker system df`, `du` of `db-backups` | prune images (`docker image prune`), old logs; **do not** delete database volumes |
| Backup stale/failed | `cat db-backups/LAST_STATUS`, `db-backups/backup.log` | run `scripts/backup.sh`, then `scripts/verify_backup.sh` |
| Failed deployment | the Actions run link in the alert; `post_deploy_check.py` output in the log | see "Failed deployment" below |

**Failed deployment:** the workflow already stopped. Find the failing service and reason in the step output (`FAIL backend: not ready (database unreachable)`), check whether the previous release is still serving (`docker ps`), fix or revert and re-run; a failed post-deploy check does not roll back by itself.

### 7.3 Investigating one tenant without exposing customer data

Work from the **tenant id** in the alert or the support ticket; never search by name, e-mail or phone.

```bash
python3 scripts/monitor/tenant_errors.py --container uniex_backend --tenant <id> --since 30m
```

It prints counts only: requests by status class, the route *templates* failing most, error fingerprints and first/last time. Use the `request_id` the user sees in the failing response header (`X-Request-ID`, also on 500s) to find the one request: `docker logs --since 1h uniex_backend | grep <request_id>` returns the structured request line (method, route, status, duration, tenant) and the sanitized event. Do not paste log lines containing user data into tickets or chat; share counts, route templates, fingerprints, request ids and tenant ids. If an investigation needs a tenant's records, follow the restore runbook's privacy rules and get the tenant owner's approval. Other tenants' identifiers appear only when they are named in the same alert (for example the top affected tenants of an error spike); never forward an alert listing several tenants to a customer.

### 7.4 Recovery, resolving and silencing

* **Resolve** when the `RESOLVED` message arrives (two consecutive passes) *and* the cause is understood, a follow-up is recorded for any root cause not fixed, and, after a deploy rollback, the release in telemetry matches what is intended.
* **Silence** only for planned work or a known, ticketed condition: write `~/.uniex-monitor/silence.json` as `{"until": <epoch seconds>, "ids": ["backend-liveness"], "reason": "..."}` (`"*"` silences everything). It suppresses delivery, not logging, expires by itself, and must be removed when the work ends. Never silence a SEV1 for more than the planned window, and never to make a noisy rule quiet: change the threshold in `monitoring/monitor.json` through a reviewed change instead.
* **Known permanent findings today** (not silenced, deliberately): `host-disk` (91 %) and `host-backup` (no backup exists).

## 8. Deployment integration

* `.github/workflows/deploy.yml` now writes `RELEASE=<commit sha>` into the compose `.env` (not a secret) before the frontend images are built, so the APIs report it in events and the browser bundles carry `NEXT_PUBLIC_RELEASE`.
* After `docker compose up -d` the step **"Build, Restart, and Verify Production Containers"** runs `scripts/monitor/post_deploy_check.py` for all five application containers (it already existed only for the core API's health status). A failure fails the workflow.
* The step announces the result through `ALERT_WEBHOOK_URL` when that GitHub secret exists (optional; unset = no announcement, the run still fails). A final `if: failure()` step announces a failed deployment even if the server was never reached.
* Secrets needed: **none required**; `ALERT_WEBHOOK_URL` (optional) and, on the Pi, `~/.uniex-monitor/env` containing `ALERT_WEBHOOK_URL=...` (mode 600).
* **Limits:** the workflow itself cannot be run locally; its YAML and the order of steps are tested, the check script is tested against simulated container states, and neither has run in GitHub Actions. The EC2 host is assumed to have `python3` and passwordless `sudo docker`.

## 9. Activation record and validation evidence

Verified means observed, not assumed.

| Item | Status | Evidence |
|---|---|---|
| Monitor configuration valid; coverage and thresholds | **Verified** | `uniex_monitor.py --check-config`; 40 tests in `scripts/monitor/test_monitoring.py` (config validation, alert state machine, thresholds, severities, public/local diagnosis, 404 handling, error-rate rules, tenant ids only, silence, webhook rules, post-deploy scenarios, tenant summary, compose/Dockerfile/workflow checks) |
| Backend tests | **Verified** | core API `tests/test_observability.py` (redaction, health/readiness incl. a hanging database and an unreadable maintenance state, error events and tenant context, spoofed headers, CORS on errors, de-duplication, browser intake limits, request log, access-log masking) and the super-admin API's `tests/test_observability.py`; the related existing suites are unchanged |
| Browser reporter | **Verified** (unit) | `packages/api-client/src/__tests__/error_reporting.test.ts`; three Next.js builds (section 10) |
| Uptime probing of the live stack | **Verified** | one read-only pass against the running containers: liveness of both APIs through the public hostnames and the local ports passed; the 404s of not-yet-deployed endpoints were correctly ignored; the only findings were real: disk 91 % and no backup |
| Alert delivery, firing and recovery | **Verified against a local test receiver only** | simulated outage of a stub service: nothing for two failures, one `FIRING SEV1` after the third, one `RESOLVED` after two passes, both received by the webhook receiver, local log mode 600 |
| Error tracking end to end | **Verified on a throwaway backend container with the new code (not the live one)** | a real unhandled 500 produced one event with service, environment, release, request id (also in the response header), route template and status; the webhook message was received; a browser error was accepted and sanitized; planted secrets (token in the query string, cookie, e-mail) were absent from the logs and the webhook payload after the access-log filter was added; the monitor's parser counted the failures |
| Cron-driven monitor on the Pi | **NOT activated** | the sandbox refused to install a crontab entry (persistent host change); the entry is below for the owner to install |
| **A real alert destination** | **NOT configured / NOT verified** | no webhook, chat or e-mail destination or credential was available |
| New health/error code on the live containers | **NOT deployed** | running image predates it; deploy to activate readiness, frontend health, error events, release tags |
| Frontend health routes and error reporting in production | **NOT deployed** | builds verified only |
| GitHub Actions run of the new workflow steps | **NOT verified** | cannot run locally |
| External uptime monitoring, `cloudflared` service check | **Not covered** | gaps |

### Activation on the Pi

**Not activated.** Installing the scheduled job (a crontab entry) was refused in this session as an unauthorised persistent change, so no continuous monitoring is running. To activate it, as the `omega` user on the Pi:

```bash
mkdir -p ~/.uniex-monitor && chmod 700 ~/.uniex-monitor
printf '# export ALERT_WEBHOOK_URL=https://...   (a secret; mode 600; never commit)\n' > ~/.uniex-monitor/env && chmod 600 ~/.uniex-monitor/env
( crontab -l 2>/dev/null | grep -v '# uniex_monitor'
  echo '* * * * * cd /home/omega/UNIEX && [ -f $HOME/.uniex-monitor/env ] && . $HOME/.uniex-monitor/env; /usr/bin/python3 scripts/monitor/uniex_monitor.py --config monitoring/monitor.json --quiet >> $HOME/.uniex-monitor/monitor.log 2>&1 # uniex_monitor' ) | crontab -
```

Then confirm it runs: `cat ~/.uniex-monitor/last_run` (updated each minute) and `tail ~/.uniex-monitor/alerts.log`. Remove with `crontab -l | grep -v '# uniex_monitor' | crontab -`. Expect two alerts to appear immediately and stay as reminders: `host-disk` (91 %) and `host-backup` (no backup exists): both are real. State, alert log and heartbeat live in `~/.uniex-monitor/` (mode 700/600). The monitor cannot detect its own host going down: add an external check (section 10).

## 10. Remaining gaps and completion criteria

Completion criteria (all must be true for "monitoring is complete"); current state in brackets:

0. The monitor runs on a schedule [**not met**: cron entry not installed].
1. Every service in the matrix has an uptime check [APIs: active; frontends: ready, needs deploy].
2. Readiness distinguishes "up" from "able to work" for both APIs [ready, needs deploy].
3. Production errors are captured with service, environment, release, request id and trusted tenant context, without sensitive data [ready, needs deploy; verified on a throwaway container].
4. Alerts exist for outage, failed health checks, elevated error rate, failed deployment, with thresholds and recovery notices [configured and tested; destination missing].
5. **A real notification destination receives a test alert, a firing alert and a recovery** [**not met**].
6. A check runs from **outside** the host [**not met**].
7. A deployment has run through the new workflow and the post-deploy check [**not met**].
8. Named owners and on-call contacts are filled into section 6 [**not met**].
9. The 404-tolerant rules are tightened (remove `skip_if_status`) after the first deploy [pending].
10. A tabletop exercise of 7.1 to 7.4 by the on-call owners [pending].

Next actions for the owner: install the cron entry (section 9), create an incoming webhook (or choose an alerting service), put it in `~/.uniex-monitor/env` and the `ALERT_WEBHOOK_URL` GitHub secret, run `python3 scripts/monitor/uniex_monitor.py --config monitoring/monitor.json --send-test`, deploy, rerun the live pass, add an external check (any hosted uptime service pointed at the five public `/api/health` URLs), fill in section 6, and handle the two standing findings (disk space, backups).
