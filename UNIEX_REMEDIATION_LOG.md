# UniEx Production Audit — Remediation Log

Generated: 2026-10-09  
Audit scope: Security and reliability fixes applied to the UniEx monorepo before production deployment.

---

## P0-TENANT-001 — Cross-tenant header bypass

**Status:** FIXED | TESTED  
**Root Cause:** Tenant resolution in deps.py accepted an arbitrary `X-Tenant-ID` header without validating it against the authenticated user's allowed tenants, allowing any authenticated user to access any tenant's data.  
**Files Changed:** `backend/app/core/deps.py`  
**Fix Applied:** Added validation that the resolved tenant ID matches the tenant bound to the authenticated user's JWT claims; requests with a mismatched header now raise HTTP 403.  
**Regression Test:** `backend/tests/test_tenant_isolation.py` — tests cross-tenant header injection, valid same-tenant header, missing header fallback, and superadmin bypass paths.  
**Test Results:** 6/6 pass  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout backend/app/core/deps.py`

---

## P0-PAYMENT-001 — Wallet top-up mock_ production bypass

**Status:** FIXED | TESTED  
**Root Cause:** `payment_service.py` line 257 called a function prefixed `mock_` for wallet top-up without gating on `PAYMENT_MOCK_MODE`, meaning the mock path ran unconditionally in all environments including production.  
**Files Changed:** `backend/app/services/payment_service.py`  
**Fix Applied:** Wrapped the `mock_` call in a `settings.PAYMENT_MOCK_MODE` guard; in production the real payment gateway function is called instead.  
**Regression Test:** `backend/tests/test_payment_bypass.py` — tests that mock path is unreachable when `PAYMENT_MOCK_MODE=False` and reachable when `True`, covering wallet top-up and shipment payment flows.  
**Test Results:** 12/12 pass  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout backend/app/services/payment_service.py`

---

## P0-PAYMENT-002 — Shipment payment mock_ production bypass

**Status:** FIXED | TESTED  
**Root Cause:** `payment_service.py` line 314 had the same unconditional `mock_` call pattern for shipment payment processing, bypassing the real gateway in all environments.  
**Files Changed:** `backend/app/services/payment_service.py`  
**Fix Applied:** Same `settings.PAYMENT_MOCK_MODE` guard applied to the shipment payment path at line 314.  
**Regression Test:** `backend/tests/test_payment_bypass.py` — same test file as P0-PAYMENT-001; shipment payment cases are included in the 12/12 suite.  
**Test Results:** 12/12 pass (shared with P0-PAYMENT-001)  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout backend/app/services/payment_service.py`

---

## P0-PASSWORD-001 — Hardcoded Customer@123 in crm_service.py

**Status:** FIXED  
**Root Cause:** `crm_service.py` contained a hardcoded default password `Customer@123` used when creating new customer accounts, meaning every newly created customer received the same known password.  
**Files Changed:** `backend/app/services/crm_service.py`  
**Fix Applied:** Replaced the hardcoded literal with `secrets.token_urlsafe(16)` to generate a cryptographically random temporary password per account; added `import secrets` at the top of the file.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout backend/app/services/crm_service.py`

---

## P0-PASSWORD-002 — Hardcoded RiderAppTemp123! in riders.py

**Status:** FIXED  
**Root Cause:** `riders.py` contained a hardcoded default password `RiderAppTemp123!` used when provisioning new rider accounts, exposing all newly created rider accounts to credential stuffing.  
**Files Changed:** `backend/app/routers/riders.py`  
**Fix Applied:** Replaced the hardcoded literal with `secrets.token_urlsafe(16)`; added `import secrets` at the top of the file.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout backend/app/routers/riders.py`

---

## P0-CONFIG-001 — PAYMENT_MOCK_MODE guard commented out in config.py

**Status:** FIXED  
**Root Cause:** The production startup guard that refused to start when `PAYMENT_MOCK_MODE=True` had been commented out in `config.py`, removing the last safety net preventing mock payment mode from running in production.  
**Files Changed:** `backend/app/core/config.py`  
**Fix Applied:** Re-enabled the commented-out guard block so the application raises a `RuntimeError` and refuses to start if `ENV=production` and `PAYMENT_MOCK_MODE=True`.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout backend/app/core/config.py`

---

## P1-CELERY-001 — Celery broker crash propagated to HTTP in notification_service.py

**Status:** FIXED  
**Root Cause:** `notification_service.py` allowed unhandled exceptions from Celery broker connection failures to bubble up to the HTTP request handler, causing notification-triggered endpoints to return 500 errors when the broker was unavailable.  
**Files Changed:** `backend/app/services/notification_service.py`  
**Fix Applied:** Wrapped the Celery task dispatch call in a `try/except` block; broker errors are logged as warnings and the notification is gracefully skipped rather than failing the parent HTTP request.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout backend/app/services/notification_service.py`

---

## P1-VENDOR-001 — Vendor bills upload used __API_BASE_URL__ global

**Status:** FIXED  
**Root Cause:** `vendor-bills.ts` referenced a `__API_BASE_URL__` global that is injected at build time in development but is undefined in the production bundle, causing vendor bill uploads to fail silently in production.  
**Files Changed:** `apps/vendor-portal/src/vendor-bills.ts` (or equivalent path)  
**Fix Applied:** Replaced the bare `__API_BASE_URL__` reference with a call to `getApiBaseUrl()`, the established runtime helper that reads the correct base URL from environment configuration at runtime.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout apps/vendor-portal/src/vendor-bills.ts`

---

## P1-AFTERSHIP-001 — Webhook secret fell back to API key

**Status:** FIXED  
**Root Cause:** `aftership.py` line 338 used `settings.AFTERSHIP_API_KEY` as a fallback when `AFTERSHIP_WEBHOOK_SECRET` was not set, meaning webhook signature validation used the API key as the HMAC secret — a credential with far broader permissions than a webhook secret.  
**Files Changed:** `backend/app/integrations/aftership.py`  
**Fix Applied:** Removed the fallback; if `AFTERSHIP_WEBHOOK_SECRET` is not configured the function now raises a `ConfigurationError` rather than silently degrading to the API key.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout backend/app/integrations/aftership.py`

---

## P1-BACKUP-001 — Backup script wrong container name + missing superadmin DB + wrong path

**Status:** FIXED  
**Root Cause:** `scripts/backup.sh` referenced an incorrect Docker container name for the database, did not include the superadmin database in the backup scope, and wrote output to a path that did not match the actual volume mount, resulting in backups that either failed silently or were incomplete.  
**Files Changed:** `scripts/backup.sh`  
**Fix Applied:** Corrected the container name to match the running service, added a `pg_dump` invocation for the superadmin database, and updated the output path to the correct `db-backups/` directory relative to the project root.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout scripts/backup.sh`

---

## P1-DOCKERIGNORE-001 — superadmin-backend/.dockerignore missing

**Status:** FIXED  
**Root Cause:** The `superadmin-backend` service had no `.dockerignore` file, so Docker builds included the local virtual environment, test files, `.env` files, and other development artifacts in the production image, increasing image size and risking secret leakage.  
**Files Changed:** `superadmin-backend/.dockerignore` (new file)  
**Fix Applied:** Created `superadmin-backend/.dockerignore` mirroring the patterns from the main backend's `.dockerignore`: excludes `__pycache__`, `*.pyc`, `.env*`, `venv/`, `.git/`, `tests/`, and editor config files.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git rm superadmin-backend/.dockerignore`

---

## P1-DEMOCREDS-001 — Superadmin login page DEMO_CREDENTIALS in client JS

**Status:** FIXED  
**Root Cause:** `apps/super-admin/src/app/login/page.tsx` contained a `DEMO_CREDENTIALS` constant with the superadmin username and password hardcoded in the React component, a toggle button to auto-fill the form, and a visible credentials display panel — all shipped to the browser in the production bundle.  
**Files Changed:** `apps/super-admin/src/app/login/page.tsx`  
**Fix Applied:** Removed the `DEMO_CREDENTIALS` constant, the component state tracking whether credentials were visible, the toggle button, and the credentials display panel entirely. The login form now accepts only user-typed input.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout apps/super-admin/src/app/login/page.tsx` — NOTE: do not roll this back; the credential (`superadmin@uniex.in` / the hardcoded password) must be treated as fully compromised and rotated regardless.

---

## P2-DOCS-001 — ENABLE_DOCS=True default in backend/app/core/config.py

**Status:** FIXED  
**Root Cause:** `backend/app/core/config.py` defaulted `ENABLE_DOCS=True`, meaning the OpenAPI docs UI (`/api/docs`) was publicly accessible in production unless explicitly overridden in the environment.  
**Files Changed:** `backend/app/core/config.py`  
**Fix Applied:** Changed the default to `ENABLE_DOCS=False`; docs are now opt-in and must be explicitly enabled in non-production environments.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout backend/app/core/config.py`

---

## P2-DOCS-002 — ENABLE_DOCS=True default in superadmin-backend/app/core/config.py

**Status:** FIXED  
**Root Cause:** Same issue as P2-DOCS-001 but in the superadmin backend service; `ENABLE_DOCS=True` default exposed the superadmin API schema publicly.  
**Files Changed:** `superadmin-backend/app/core/config.py`  
**Fix Applied:** Changed the default to `ENABLE_DOCS=False`.  
**Regression Test:** None run  
**Test Results:** Not tested  
**Deployment Status:** NOT DEPLOYED (changes in working tree, no container restart)  
**Rollback:** `git checkout superadmin-backend/app/core/config.py`
