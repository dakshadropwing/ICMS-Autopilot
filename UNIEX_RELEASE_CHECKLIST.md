# UniEx Release Checklist — Post-Audit Deployment

Generated: 2026-10-09  
Use this checklist when deploying the security and reliability fixes recorded in UNIEX_REMEDIATION_LOG.md.  
Work through sections in order. Do not proceed past a BLOCKER item.

---

## Pre-Deployment (Before Any Container Restart)

- [ ] Confirm git diff matches expected 10 modified files + 1 new file
- [ ] Confirm no secrets in diff output
- [ ] Backup both databases: run `scripts/backup.sh` and verify exit 0
- [ ] Confirm backup files written to `db-backups/` with today's date
- [ ] **NOTE:** POSTGRES_PASSWORD is weak (`[removed exposed credential]`) — rotate before go-live (requires DB password migration)
- [ ] Confirm `superadmin@uniex.in` password has been rotated (credential was in seed scripts and frontend — treat as compromised)

---

## Database Migrations (When the Release Contains Alembic Changes)

Rule: schema changes follow expand -> migrate/backfill -> contract whenever old and new application versions can run together. See `docs/DATABASE_MIGRATIONS.md`.

- [ ] Every migration PR in this release has its PR "Database migration checklist" fully ticked and the "Migration review" check green
- [ ] The release contains only expand-phase changes, OR the contract change is the later, separate release (old versions retired, backfill validated)
- [ ] No new column is required by the application code in the same release that creates it
- [ ] Backup taken and verified before deploy (`scripts/backup.sh`)
- [ ] After deploy: `alembic current` shows the expected head on the core database, and the superadmin migration actually applied (its failure is ignored by the deploy workflow)
- [ ] Backfill job (if any) finished and its validation queries are recorded in the PR
- [ ] Rollback plan is "roll the application back, keep the additive schema"; do not run `alembic downgrade` on production without review

---

## Environment Validation (Before ENV=production Change)

- [ ] JWT_SECRET length >= 32 chars — **PASSES** (len=64)
- [ ] JWT_SECRET not the committed placeholder — **PASSES**
- [ ] INTERNAL_SERVICE_SECRET not default — **PASSES** (len=43)
- [ ] DATABASE_URL contains no "changeme" — **PASSES**
- [ ] PAYMENT_MOCK_MODE absent or false — **PASSES**
- [ ] POSTGRES_PASSWORD rotated from `[removed exposed credential]` — **PENDING** ⛔ BLOCKER
- [ ] All health endpoints return 200 before restart

---

## Deployment Steps

1. `git pull` (or confirm working-tree changes are intentional)
2. Run database backup:
   ```
   cd /home/sibhi/Uniex && bash scripts/backup.sh
   ```
3. Change ENV: `development` → `production` in `docker-compose.pi.yml` (or confirm `ENV=production` is set in the environment)
4. Restart backends only:
   ```
   docker compose -f docker-compose.pi.yml up -d backend superadmin-backend
   ```
5. Verify both containers started:
   ```
   docker compose -f docker-compose.pi.yml ps backend superadmin-backend
   ```
6. Check startup logs for any "Refusing to start in production" errors:
   ```
   docker compose -f docker-compose.pi.yml logs --tail=50 backend superadmin-backend
   ```

---

## Health Checks

- [ ] `GET /api/health` returns 200 on backend (`:8000`)
- [ ] `GET /health` returns 200 on superadmin-backend (`:8100`)
- [ ] Super-admin login page loads without errors (no browser console errors)
- [ ] Confirm `/api/docs` returns 404 or 403 (`ENABLE_DOCS=False` now active)

---

## Smoke Tests

- [ ] Superadmin login works with rotated credentials
- [ ] Tenant portal login works for at least one tenant
- [ ] Shipment status endpoint returns data
- [ ] Verify wallet balance endpoint returns data (not mock payment bypass)

---

## Rollback

If a deployment step fails, roll back as follows:

**Backend security fixes only:**
```
git checkout backend/app/core/deps.py backend/app/services/payment_service.py backend/app/core/config.py
docker compose -f docker-compose.pi.yml up -d backend superadmin-backend
```

**Note:** Credential-related changes (password removal from frontend login page — P1-DEMOCREDS-001) should **NOT** be rolled back. The credential `superadmin@uniex.in` with the hardcoded password must be treated as fully compromised regardless of rollback; reverting the frontend change only re-exposes it to new visitors.

---

## Post-Deployment

- [ ] Schedule backup cron:
  ```
  crontab -e
  ```
  Add line:
  ```
  0 2 * * * /home/sibhi/Uniex/scripts/backup.sh >> /home/sibhi/Uniex/db-backups/backup.log 2>&1
  ```
- [ ] Rotate POSTGRES_PASSWORD for core DB
- [ ] Rotate `superadmin@uniex.in` password
- [ ] Remove HTTP origin variants from CORS allowlist (P1-CORS-001 — not yet fixed; tracked separately)
- [ ] Store JWT_SECRET and INTERNAL_SERVICE_SECRET in a proper `.env` file managed outside of the compose file
