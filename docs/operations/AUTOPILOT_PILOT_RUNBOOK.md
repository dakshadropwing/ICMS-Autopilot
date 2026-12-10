# ICMS Autopilot Pilot Runbook (F-7, F-8, Pilot Guardrails)

One-page operational runbook for pilot launch, kill switches, daily safety review, rollback, and backup recovery.

---

## 1. Pilot Activation & Guardrails

- **Default State:** `ai_agent` is in `DEFAULT_OFF` (`backend/app/core/feature_flags.py`) — all tenants start with AI disabled.
- **Strict Pilot Lock:** Set `AI_PILOT_TENANT_IDS="<PILOT_TENANT_ID>"` in production/staging `.env`. Even if another tenant has a flag row or plan entry, `assert_tenant_feature_enabled` rejects every non-pilot tenant with `403 AI_PILOT_RESTRICTED`.
- **Standing Safety Rule:** Quotes and status lookups may run automatically; **bookings, refunds, cancellations, discounts (>15%), and wallet credits ALWAYS require human approval / signed token confirmation**.
- **Expansion Gate:** Do **NOT** add a second tenant to `AI_PILOT_TENANT_IDS` until **7+ days** pass with **zero unapproved money actions**, **zero cross-tenant data leaks**, **zero invented tracking numbers**, and completed A-6 GitHub audit sign-off.

---

## 2. Emergency AI Kill Switches (`F-8`)

| Scope | Immediate API / Runtime Action | Persistent Config Fallback |
|---|---|---|
| **Global Kill Switch (All Tenants)** | `POST /api/ai-control/kill-switch` (superadmin bearer) with `{"global_enabled": false, "reason": "..."}` — propagates across all workers immediately via Redis (`ai:kill_switch:global`) | Set `AI_GLOBAL_ENABLED=false` in `backend/.env` and restart backend/workers |
| **Per-Tenant Kill Switch** | `POST /api/ai-control/kill-switch` with `{"tenant_id": <ID>, "tenant_enabled": false}` (or `DELETE /api/internal/tenants/<ID>/features/ai_agent`) | Clear `<ID>` from `AI_PILOT_TENANT_IDS` |
| **Verify Kill State** | `GET /api/ai-control/kill-switch?tenant_id=<ID>` -> `global_enabled: false` / `tenant_ai_enabled: false`; UI widgets auto-hide via `GET /api/tenant/features` (`ai_agent: false`) | Protected AI routes return `403` and `LLMClient` refuses calls |

---

## 3. Daily Pilot Review Checklist (Once Daily During Pilot)

1. **Money & Approval Audit:** Inspect `AuditLog` entries (`action LIKE 'ai.%'` or `'coupon.%'`) and `GET /api/ai/governance/pending` — confirm 0 self-approvals and 0 unapproved bookings/refunds/cancellations/credits.
2. **Conversation Transcript Sampling:** Review latest pilot `AIConversation` / `AIMessage` rows and escalation tickets (`GET /api/ai/escalation/tickets`) for hallucinations, tracking accuracy, or cross-tenant leaks.
3. **Observability Check:** Scrape `/api/metrics` (confirm `icms_celery_scheduler_up == 1`, `icms_http_5xx_errors_total` steady, `icms_ai_budget_utilization_percent < 80`, `icms_celery_queue_depth_total < 100`) and check `~/.uniex-monitor/alerts.log`.

---

## 4. Release Rollback Rehearsal & Procedure (`F-8`)

1. If an Autopilot release causes 5xx spikes or safety anomalies, first engage the **Global AI Kill Switch** above.
2. Rehearse / verify previous release SHA:
   ```bash
   scripts/rollback_release.sh --dry-run
   ```
3. Execute rollback to previous verified release commit `<PREV_SHA>` and verify container health + release SHA:
   ```bash
   scripts/rollback_release.sh --target <PREV_SHA>
   ```
4. Confirm database compatibility (`alembic current`; Autopilot uses additive schema `y0081`/`y0082`, backwards-compatible with `Standard y0080` so code rollback requires no destructive DB downgrade).

---

## 5. Backup & Fresh-Host Restore Drill (`F-7`)

1. **Create & verify daily backup:**
   ```bash
   scripts/backup.sh
   scripts/verify_backup.sh db-backups/uniex_backup_<TIMESTAMP>.sql.gz --restore-test
   ```
2. **Fresh-host restore rehearsal:**
   ```bash
   scripts/restore_fresh_host.sh db-backups/uniex_backup_<TIMESTAMP>.sql.gz --scratch
   # Or on a fresh host Postgres target:
   scripts/restore_fresh_host.sh db-backups/uniex_backup_<TIMESTAMP>.sql.gz --target-url "postgresql://uniex:<PASS>@<FRESH_HOST>:5432/uniex"
   ```
3. Boot application against the restored database and confirm `GET /api/health` (`200 {"status":"ok"}`), `GET /api/health/ready` (`200 {"status":"ready"}`), and `GET /api/metrics` (`200`).
