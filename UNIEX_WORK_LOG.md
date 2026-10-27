# UniEx Work Log

Session: **2026-10-09** Branch: `main` Commit: `a92a265` Pushed to: `github.com:ashwindropwing-cyber/Uniex.git`

## Container Status (as of restart)

| Container | Port | Status |
| --- | --- | --- |
| uniex_backend | :8000 | Healthy |
| uniex_superadmin_backend | :8100 | Healthy |
| uniex_portal | :3000 | Up |
| uniex_admin | :3001 | Up |
| uniex_superadmin | :3002 | Up |
| uniex_postgres | :5432 | Healthy |
| uniex_postgres_superadmin | :5432 | Healthy |
| uniex_redis | :6379 | Healthy |
| uniex_docker_log_proxy | 2375 | Up |

## Credential Verification

| Credential | Result | Note |
| --- | --- | --- |
| `superadmin@uniex.in` / SuperAdmin@2026 | HTTP 200 | Works — but password is in git history, must rotate |
| `admin@uniex.in` / Admin@1234 | HTTP 200 | Works |
| `customer.demo@uniex.in` / admin123456 | HTTP 401 | User does not exist in database — create via customer portal |

## Security Fixes Applied (committed + pushed)

- **5** P0 Critical fixes
- **9** P1 High fixes
- **18** Total changes
- **18/18** Tests pass

| # | File | What changed | Severity |
| --- | --- | --- | --- |
| 1 | `backend/app/core/deps.py` | Cross-tenant bypass fixed: `get_tenant_id()` now only honours `X-Tenant-ID` when role == superadmin | P0 |
| 2 | `backend/app/services/payment_service.py:257` | Wallet top-up mock bypass: added `not settings.is_production` guard on `mock_` prefix check | P0 |
| 3 | `backend/app/services/payment_service.py:314` | Same guard on shipment payment verify-and-capture | P0 |
| 4 | `backend/app/services/crm_service.py` | Replaced hardcoded `"Customer@123"` with `secrets.token_urlsafe(16)` | P0 |
| 5 | `backend/app/api/riders.py` | Replaced hardcoded `"RiderAppTemp123!"` with `secrets.token_urlsafe(16)` | P0 |
| 6 | `backend/app/core/config.py` | Re-enabled PAYMENT_MOCK_MODE production guard; changed ENABLE_DOCS default to False | P0 |
| 7 | `backend/app/services/notification_service.py` | Added `except Exception` catch for Celery broker failures — falls back to sync with warning | P1 |
| 8 | `backend/app/carriers/aftership.py:338` | Removed insecure fallback from webhook secret to API key | P1 |
| 9 | `packages/api-client/src/vendor-bills.ts` | Replaced undefined `window.__API_BASE_URL__` with `getApiBaseUrl()` | P1 |
| 10 | `scripts/backup.sh` | Fixed container name, added superadmin DB backup, fixed backup directory path | P1 |
| 11 | `superadmin-backend/.dockerignore` | Created — prevents .env from being baked into Docker image | P1 |
| 12 | `apps/super-admin/src/app/login/page.tsx` | Removed DEMO_CREDENTIALS constant and plaintext password display panel (28 lines) | P1 |
| 13 | `superadmin-backend/app/core/config.py` | Changed ENABLE_DOCS default to False | P2 |
| 14 | `backend/tests/test_tenant_isolation.py` | 6 regression tests for cross-tenant fix — 6/6 PASS | — |
| 15 | `backend/tests/test_payment_bypass.py` | 12 regression tests for payment bypass fix — 12/12 PASS | — |

## UX Improvements (from client feedback 2026-10-08)

| # | File | What changed |
| --- | --- | --- |
| 16 | `apps/admin/src/app/(portal)/support/page.tsx` | Added "Open Ticket" primary button + create-ticket modal (subject, category, priority, message). Wires to `supportApi.createTicket()`. |
| 17 | `apps/admin/src/app/(portal)/components/crm/FollowupsWorkspace.tsx` | Added Cancel button (amber, Ban icon) for follow-up items not already cancelled/completed. |
| 18 | `apps/admin/src/app/(portal)/components/crm/FollowupsSection.tsx` | Added `handleCancel` handler — sets status "cancelled" via API with optimistic update and rollback. |
| 19 | `apps/admin/src/app/login/page.tsx` | Fixed visual inconsistencies: rounded Google SSO button, logo box, bullet dots, banners, code elements. |

## Issues Requiring Your Action

- **Superadmin password in git history** — `superadmin@uniex.in / SuperAdmin@2026` is exposed in seed scripts and git history. Rotate immediately via admin panel or direct DB update.
- **POSTGRES_PASSWORD is weak** — `[removed exposed credential]` is a known default. Rotate: backup DB → update `docker-compose.pi.yml` and `DATABASE_URL` → restart postgres + backends.
- **ENV=development in production** — Both backends run with development guards disabled. Once postgres password is rotated, change to `ENV: production` in `docker-compose.pi.yml` and restart.
- **customer.demo@uniex.in doesn't exist** — HTTP 401 on login. Create via customer portal sign-up.
- **Backup cron not scheduled** — Last backup was 2026-09-16. Run:
  ```bash
  (crontab -l 2>/dev/null; echo "0 2 * * * /home/sibhi/Uniex/scripts/backup.sh >> /home/sibhi/Uniex/db-backups/backup.log 2>&1") | crontab -
  ```

## Deferred Items (not fixed this session)

| ID | Issue | Severity |
| --- | --- | --- |
| P1-CORS-001 | CORS allowlist includes `http://` variants of production domains | P1 |
| P1-IMPERSONATION-001 | Live JWTs stored plaintext in `impersonation_codes` table | P1 |
| P2-JWT-001 | Default JWT_SECRET in config.py is a known weak value | P2 |
| P2-CORS-002 | Production CORS origin list hardcoded, not env-overridable | P2 |
| P2-INTERNAL-001 | Internal API routes may appear in OpenAPI schema if docs re-enabled | P2 |

## Audit Deliverables (in repo root)

| File | Contents |
| --- | --- |
| `UNIEX_PRODUCTION_AUDIT.md` | Full 700+ line audit report — executive summary, all P0–P3 findings, ENV preflight, test results, production-readiness verdict |
| `UNIEX_REMEDIATION_LOG.md` | Per-issue remediation records — root cause, files changed, fix applied, test results, rollback notes |
| `UNIEX_RELEASE_CHECKLIST.md` | Pre-deployment checklist — environment validation, deployment steps, health checks, smoke tests, rollback procedures |
| `UNIEX_ISSUE_REGISTER.csv` | Machine-readable issue register — 25 rows covering P0–P3 findings with severity, status, test results, release-blocker flag |
| `UNIEX_WORK_LOG.md` | This document |
