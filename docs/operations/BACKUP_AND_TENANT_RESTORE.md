# Database backups and per-tenant restore runbook

Scope: the shared PostgreSQL database `uniex` (core API; all tenants in one schema) and, with the notes in section 2.4, the `uniex_superadmin` database. Companion document: [`TENANT_RESTORE_REHEARSAL_2026-10-28.md`](TENANT_RESTORE_REHEARSAL_2026-10-28.md) (the evidence). Nothing here contains a credential, a backup or tenant data; every command prints counts and timings only.

> **Status on 2026-10-28: no automated backup is running on this host and no backup file exists.** Section 1 lists the evidence. Until the actions in 1.4 are done, the per-tenant restore below has nothing real to restore from. The procedure itself was rehearsed on a throwaway environment (not production, not staging: none exists).

## 1. What the backup configuration actually is (verified, not assumed)

### 1.1 Evidence gathered on the Raspberry Pi stack (2026-10-28)

| Question | Finding | How it was checked |
|---|---|---|
| Is a backup scheduled? | **No.** No crontab for the `omega` or `root` users, nothing in `/etc/cron.d` or `/etc/cron.daily` that is UniEx related, no systemd timer (only the OS `dpkg-db-backup.timer`). The release checklist and the script header ask for a cron line that was never installed. | `crontab -l`, `sudo crontab -l -u root`, `ls /etc/cron.*`, `systemctl list-timers` |
| Do any backup files exist? | **No.** No `db-backups/` directory, no `uniex_backup_*` / `*.sql.gz` / `*.dump` anywhere on the filesystem. The only dump-like files are unrelated code backups under `~/uniex-backups`. | `find / -xdev -name ...` |
| Are there backup logs or job status? | **No** (no log file, nothing in the journal for `backup.sh` or `pg_dump` in 30 days). | `journalctl`, `grep -r` |
| Could the committed script have worked? | **No, not as committed.** `scripts/backup.sh` had Windows (CRLF) line endings, so bash rejects it: `set: pipefail: invalid option name` and a syntax error at the first `\| gzip`. Even with LF endings it would have failed on the superadmin database: its default role `uniex_superadmin` does not exist (the only role in both PostgreSQL instances is `uniex`). | `bash -n`, running a copy in `/tmp`; `\du` in both containers |
| Were backups ever verified (integrity / restore)? | **Never.** The script had no checks, and no restore test is recorded anywhere. | review of the script, `docs/`, release checklist |
| Where would backups go? | Next to the repository on the **same SD card** as the database (`/dev/mmcblk0p2`, 58 GB, 91 % used, about 5.5 GB free; the data volume is `/var/lib/docker/volumes/uniex_uniex_pgdata`). A disk loss loses both. No off-host copy. | `df`, `docker inspect` |
| Retention | 7 days, by file modification time, deleted *before* knowing whether today's backup succeeded (old design). | script |
| Encryption / permissions | None: plain `gzip` files created with the default umask (readable by the group/others), containing every tenant's data and password hashes. | script, `umask` |
| Point-in-time recovery | **Not possible**: `archive_mode = off`, `wal_level = replica`. Recovery granularity is "the last dump". | `SHOW archive_mode` |
| What is not covered | The `uniex_uniex_uploads` volume (KYC and shipment documents), Redis (cache only), the `.env` files and compose files (in git or in the secret manager). | `docker volume ls`, script |
| Stray databases | The superadmin PostgreSQL instance contains two leftover databases, `sa_probe_tmp` and `uniex_superadmin_test`. They were not touched; the owner should confirm they can be dropped. | `\l` |

Core database facts used below: PostgreSQL 16.15, database `uniex` about 21 MB, Alembic revision `y0072_manifest_hub_uniqueness` (the live revision differs from the repository's head: **a restore must be matched to the schema version of the target**, section 6), 86 tables, 124 foreign keys, 80 sequences, 21 unique constraints, no triggers, 2 tenants and 25 users at the time of writing.

### 1.2 What changed in this repository

| Change | Why |
|---|---|
| `scripts/backup.sh` rewritten (LF endings, valid under bash) | it could not run |
| every dump is checked: pipeline exit code, `gzip -t`, "dump complete" trailer; written to a temp file and renamed only when good | silent truncated/partial backups |
| SHA-256 file per backup, mode 600 files in a 700 directory (`umask 077`) | integrity and confidentiality |
| optional `BACKUP_GPG_RECIPIENT` (public-key encryption, no private key on the host) | encryption at rest |
| `LAST_STATUS` file (`ok <time>` / `FAILED <time>`), failed run never deletes older backups, retention only after a clean run | monitoring, and no loss of the last good backup |
| superadmin default role fixed to `uniex`; `BACKUP_DIR`, container-name overrides | works on this deployment; destination can be another disk |
| second-resolution file names | two runs in one minute overwrote each other |
| `scripts/verify_backup.sh` (`--restore-test` loads the dump into a throwaway PostgreSQL and counts tables/tenants/users) | proof of recoverability |
| `.gitignore`: `*.sql.gz`, `*.sql.gz.gpg`, `*.sql.gz.sha256`, `.uniex-restore/`, export directories | no backups or exports in git |
| tests: `scripts/test_backup_scripts.py` (fake `docker`, no data) | the failure paths above stay fixed |

### 1.3 What is still NOT verified or NOT in place

* The new script has been run against a **throwaway** database only, never against the live containers (a production dump was deliberately not taken as part of this work).
* No schedule is installed; no off-host copy; no encryption key exists; no alert reads `LAST_STATUS`; uploads are not backed up; no WAL archiving.
* No restore of a *production* backup has ever been done.

### 1.4 Actions for the owner (in this order)

1. Run `scripts/backup.sh` once by hand, then `scripts/verify_backup.sh <file> --restore-test`. Record the result below.
2. Install the schedule: `0 2 * * * /home/<user>/UNIEX/scripts/backup.sh >> /home/<user>/UNIEX/db-backups/backup.log 2>&1` (note the log is in the 700 directory).
3. Put `BACKUP_DIR` on a different disk or mount, and copy backups off the host daily (object storage or another machine). Generate a GPG key pair elsewhere, put only the **public** key on the Pi, set `BACKUP_GPG_RECIPIENT`.
4. Alert when `LAST_STATUS` does not start with `ok` or is older than 26 hours. Run `verify_backup.sh --restore-test` weekly, and a full tenant rehearsal (section 7) each quarter and after every schema-changing release.
5. Back up the uploads volume with the same schedule (not covered by this runbook).
6. Decide whether a 24 h recovery point is acceptable; if not, enable WAL archiving (`archive_mode`, `archive_command`) and plan point-in-time recovery.

Last verified production backup: **none** (fill in: backup id ____, taken ____, verified ____ by ____).

## 2. How tenant data is organised

### 2.1 Isolation model

One shared schema. Ownership of a row is by one of four paths, which the tool derives from the live schema (so new tables are picked up automatically):

| Kind | Rule | Count (live schema) | Examples |
|---|---|---|---|
| root | `tenants.id = T` | 1 | `tenants` |
| direct | the table has a `tenant_id` column | 37 | `users`, `shipments`, `hubs`, `audit_logs`, `tenant_domains`, `wallet_*`... |
| fk | no `tenant_id`, but a foreign key (any depth) to an owned table | 26 | `tracking_events`, `manifest_items`, `kyc_documents`, `wallet_transactions`, `support_messages` |
| soft | references a tenant or user without a database foreign key (configured in the tool) | 2 | `system_announcements.target_tenant_id`, `user_security_preferences.user_id` |

Everything else is **shared reference data** (never exported, only checked to exist in the target): `plans` (referenced by `tenants.plan_id` and `tenant_subscriptions.plan_id`), `permissions` (referenced by `role_permissions`), the rate cards and lane tables (`delivery_partners`, `partner_*`, `destination_lanes`, `lane_*`), `global_integrations`, `global_master_data`, `carrier_integration_configs`, `maintenance_state`.

**Excluded on purpose** (restoring them could revive revoked credentials): `refresh_tokens`, `revoked_tokens`, `user_sessions`, `superadmin_sessions`, `email_otps`, `idempotency_records`. After a restore, the tenant's users sign in again. Override only with `--include-table` and an incident-commander decision.

Use `discover` to see the exact list, row counts, the shared references and the *outside references* (rows of other tenants or of excluded tables that point at this tenant's rows) for a given tenant. Primary keys are integers except one UUID/string key; the tool matches rows by primary key whatever its type.

### 2.2 Foreign keys and ordering

Inserts run parents first (topological order). Self-referencing or circular foreign keys between owned tables abort with an error (none exist today). `ON DELETE` rules are `CASCADE`, `SET NULL` or `NO ACTION` in the schema, which matters for *rollback* and for deleting a tenant, not for insert-only restores.

### 2.3 Sequences, unique constraints, triggers

Sequences (80) are advanced to the maximum restored id, never lowered. There are no triggers, so inserts have no hidden side effects. Unique constraints (21) are checked **before** inserting; partial and expression unique indexes cannot be pre-checked and are listed in `discover` (`uncheckable_unique_indexes`): the insert itself still enforces them.

### 2.4 The superadmin database

`uniex_superadmin` (separate PostgreSQL instance) holds the control-plane copy of `tenants`, plans, subscriptions, billing and its own audit log. The tool is generic: point `SRC_DSN`/`TARGET_DSN` at it. It was **not rehearsed**; treat the first use as a rehearsal. Restore it with the core database for the same tenant so both agree on plan and status.

## 3. Rules that make the restore safe (read before starting)

1. **Never restore a backup directly over production.** Always: snapshot → *new* scratch database → export the tenant → import into the recovery environment.
2. **Insert-only.** Rows are matched by primary key. A row that already exists in the target is never updated or deleted, even if it differs (it is newer). Only missing rows are inserted. Rows of other tenants are never read from the export and never written.
3. **Block on anything surprising.** Schema/version mismatch, a missing shared reference, a unique-key collision, a dangling reference: the plan stops with a blocker and nothing is changed. `--skip-conflicts` is an explicit decision, recorded in the incident notes.
4. **Dry-run first, then `--apply` with two confirmations** (database name and tenant id). The apply is one transaction; a concurrent write that invalidates the plan rolls everything back.
5. **Exports and snapshots are personal data.** Directories are mode 700, files 600; they never go into git, tickets or chat; logs print counts only; delete them when finished (section 10).
6. **Take a fresh backup of the target immediately before `--apply`.** That, plus `rollback`, is the way back.

## 4. Prerequisites and permissions

* A shell on the host with Docker (the user must be in the `docker` group; no root needed). The tool runs inside the `uniex-backend` image (it has `psycopg2`); `uniex-backend:latest` must exist.
* Read access to the backup directory and, for encrypted backups, the GPG private key **on an operator workstation** (decrypt there, copy the decrypted dump over a private channel, never leave it lying around).
* Database access: the scratch database is created by the tooling (random credentials in `~/.uniex-restore/<name>.env`, mode 600, never printed). For the recovery environment you need an application role with INSERT on the tenant tables, which is the application's own role (`uniex`). **No superuser is needed**; the tool does not use `session_replication_role`.
* Approvals: the tenant owner (or support lead) approves restoring this tenant; a second person reviews the plan output before `--apply` on anything that serves traffic.
* A free-disk check: `df -h` must show at least 3x the dump size free on the scratch volume's disk (this Pi is at 91 %).

## 5. Decision points

| # | Question | If yes | If no |
|---|---|---|---|
| D1 | Is the whole database lost or corrupted (not just one tenant)? | Not this runbook: restore the full dump into a new instance and cut over (needs its own plan; see 1.4 item 6). | continue |
| D2 | Which tenant(s)? Confirm the id from the *customer's* identity (section 6.1), never from a free-text name alone. | one runbook run per tenant | stop, identify |
| D3 | Which snapshot? Newest verified backup **before** the damage started; the damage time comes from the audit log / request log, not from memory. | choose it, record its id | if no verified backup predates the damage: escalate (section 11) |
| D4 | Is the tenant still serving writes? | put it in maintenance first (6.2: `POST /internal/maintenance/tenants/{id}`), so no new writes race the import | proceed |
| D5 | Plan shows blockers? | resolve (usually: version mismatch, missing plan) or consciously use `--skip-conflicts` | proceed to dry-run |
| D6 | Plan shows `changed_in_target` or `target_only` rows? | These are newer and are **kept**. Review by table; if the business needs the *old* values, that is a manual data decision, not an overwrite. | proceed |
| D7 | Plan shows `missing_in_target` for rows that were **deliberately deleted** after the backup (not the incident)? | restore only the affected tables with `--tables`, or accept re-creating them; do not blind-apply | proceed |
| D8 | Did validate fail after apply? | `rollback` (section 9), investigate, repeat | close with the acceptance checklist |

## 6. The procedure

### 6.1 Identify the tenant and the damage

```sql
-- in the live database, read-only
SELECT id, slug, status, is_active FROM tenants WHERE slug = '<slug>' OR id = <id>;
SELECT domain FROM tenant_domains WHERE tenant_id = <id>;          -- confirm with the customer's domain
```

Run `discover` against a restored snapshot (6.3) to see what the tenant owns: tables, row counts, shared references, outside references. Estimate the damage window from `audit_logs`/request logs (`tenant_id` is in every request log line).

### 6.2 Contain

* Put the tenant in maintenance so writes stop: `POST /internal/maintenance/tenants/<id>` with `{"enabled": true, "message": "...", "expires_at": "<ISO>"}` and the internal secret (other tenants are unaffected). That endpoint is in this repository's branch; if the running backend image predates it, use the global switch `POST /internal/maintenance/toggle` only if a short full outage is acceptable, or stop the tenant's traffic another way.
* Take a **fresh backup of the target** now (`scripts/backup.sh`; verify it).

### 6.3 One command, or the stages by hand

All stages in one go (prints counts and timings only; dry-run unless `--apply`):

```bash
scripts/restore_to_scratch.sh create recovery          # only if you need a separate recovery database
scripts/tenant_restore_stages.sh <verified-backup.sql.gz> <tenant-id> <target-scratch> [--apply] [--skip-conflicts]
```

By hand (the same stages the script runs):

```bash
export EXPORT_DIR=$HOME/.uniex-restore/exports            # created with mode 700

# S1  restore the snapshot into a NEW scratch database (isolated docker network, no published port)
scripts/verify_backup.sh <backup.sql.gz>                  # integrity first
scripts/restore_to_scratch.sh create snap
scripts/restore_to_scratch.sh load snap <backup.sql.gz>

# S2  export the tenant (read-only; one consistent view of the snapshot)
SRC_SCRATCH=snap scripts/tenant_restore.sh discover --tenant <id>
SRC_SCRATCH=snap scripts/tenant_restore.sh export   --tenant <id> --out /exports/t<id>

# S3  fingerprint the target (before), then plan: writes nothing
TARGET_SCRATCH=<target> scripts/tenant_restore.sh fingerprint --tenant <id> --out /exports/before.json
TARGET_SCRATCH=<target> scripts/tenant_restore.sh plan --tenant <id> --export /exports/t<id> [--skip-conflicts]

# S4  dry-run: the whole import inside a transaction that is rolled back
TARGET_SCRATCH=<target> scripts/tenant_restore.sh import --tenant <id> --export /exports/t<id> [--skip-conflicts]

# S5  apply (after the pre-apply backup of the target)
TARGET_SCRATCH=<target> scripts/tenant_restore.sh import --tenant <id> --export /exports/t<id> [--skip-conflicts] \
     --apply --confirm-db <target database name> --confirm-tenant <id>

# S6/S7  validate, then prove nothing outside the tenant moved
TARGET_SCRATCH=<target> scripts/tenant_restore.sh validate --tenant <id> --export /exports/t<id>
TARGET_SCRATCH=<target> scripts/tenant_restore.sh fingerprint --tenant <id> --out /exports/after.json
scripts/tenant_restore.sh compare /exports/before.json /exports/after.json     # (EXPORT_DIR set)
psql ... -v tenant=<id> -f scripts/sql/tenant_restore_validation.sql           # section 8
```

For a real (non-scratch) target the same commands apply with `TARGET_DSN` set in the environment of `docker run ... uniex-backend python /scripts/tenant_restore.py <command>`; the wrapper `tenant_restore.sh` is written for scratch databases. Until a real recovery environment exists, treat the live database as the target only after a rehearsal against a copy of it.

### 6.4 What the plan tells you

`plan` returns, per table: `exported` (rows in the snapshot), `identical` (already in the target, unchanged), `changed_in_target` (same key, different content: newer, **kept**), `missing_in_target` (will be inserted), `target_only` (tenant rows created after the snapshot: kept), `unique_conflicts`, `skipped_dependents`; plus `warnings` and `blockers`. Exit code 2 means blockers.

### 6.5 Records created, updated or deleted after the backup

| After the backup the record was... | Tool behaviour | Operator action |
|---|---|---|
| **created** (exists in target, not in snapshot) | untouched (`target_only`) | none; check sequences (V4) |
| **updated** (exists in both, differs) | untouched, reported as `changed_in_target`; the snapshot's older values are **not** applied | if the old values are wanted, a human decision with the tenant; never overwrite in bulk |
| **deleted** by the incident | re-inserted (`missing_in_target`) | expected |
| **deleted deliberately** by the tenant after the backup | indistinguishable from the incident: re-inserted | D7: restrict with `--tables`, or review the primary-key list, or accept |
| **replaced** (same unique key, new id, e.g. a wallet or a `(tenant, reference)` pair created again after the incident) | **blocker** by default; with `--skip-conflicts` the older row is skipped (the target's row wins) and rows that depend on it are skipped too, all listed in `warnings` and `skipped_rows.json` | review every skipped row with the tenant; the dependents may need re-pointing by hand |
| belongs to **another tenant** | never read, never written | none; compare fingerprints to prove it |
| references a **shared row** that no longer exists in the target | blocker (`plans`, `permissions`) | restore the shared row first from the same snapshot, deliberately |
| a **session / token / one-time code** | not restored | users sign in again |

Concurrent writes: the tenant is in maintenance (D4); the import is one transaction and verifies it inserted exactly what it planned, so a write that sneaks in between plan and insert aborts everything (nothing is changed, run again). Writes by *other* tenants continue; they are why the fingerprint comparison is exact only in a quiet window (section 8, V8).

## 7. Rehearsal and measured recovery time

Rehearse every quarter and after schema-changing releases. The latest rehearsal and its timings are in [`TENANT_RESTORE_REHEARSAL_2026-10-28.md`](TENANT_RESTORE_REHEARSAL_2026-10-28.md).

### Expected recovery time (initial estimate, stated honestly)

* **Measured** (rehearsal, 40 KB snapshot with the live schema, 251 tenant rows, 66 tables): technical stages S1-S7 took **44.5 s and 49.1 s** in two clean runs; see the rehearsal document for the per-stage table.
* **Estimated, not measured**: the live core database is about 21 MB. Loading it is bound by container start-up (about 12 s) plus load time; expect 1 to 2 minutes for S1-S7 at today's size. Time grows with data volume (the load stage), not with the tenant's size (export/plan/import were 1 to 4 s each here); re-measure when the database is 10x larger.
* **Not measured**: detection, decision, approvals, review of the plan, application checks with the tenant. Allow **30 to 60 minutes** of people time.
* **Initial targets (assumptions to be confirmed by the owner):** RTO for a single-tenant restore **2 hours from approval**; RPO **24 hours** (one daily dump, no WAL archiving). These only apply once a verified backup exists (section 1).

## 8. Validation queries and acceptance criteria

### 8.1 Queries

`scripts/sql/tenant_restore_validation.sql` is read-only and prints counts only. Run it against the target before and after (`psql -o before.txt`, `-o after.txt`, `diff`):

| ID | Query | Passes when |
|---|---|---|
| V1 | rows per table with `tenant_id`, this tenant vs everyone else | diff before/after: only this tenant's counts grew; "others" identical |
| V2 | every foreign key: rows whose parent is missing (generated for all 124 constraints) | no rows |
| V3 | this tenant's rows that point at another tenant's row (tenant-less parents such as super-admin users are ignored) | no rows |
| V4 | every sequence vs the maximum in its column | no rows |
| V5 | the tenant row (`id`, `status`, `is_active`, has a plan) | one row, status as expected |
| V6 | the shared `plans` row the tenant points at exists | no rows |
| V7 | users of the tenant: total, active, without password | totals equal the pre-incident counts you recorded |
| V8 | `tenant_restore.sh compare before.json after.json` (hash of every table's tenant rows and other rows) | `other_tenants_changed` is empty (exact in a quiet window; with live traffic, only differences explained by other tenants' own writes are acceptable) |
| V9 | `tenant_restore.sh validate --export ...` | 0 failed; "deliberately not restored" equals the reviewed `skipped_rows.json` |
| V10 | `scripts/tenant_restore_smoke.py` against the application (sign in as a tenant admin; dashboard totals, hub and category counts equal the database; no other tenant's hub visible; wallet and subscription load) | all PASS |

### 8.2 Acceptance criteria (all must hold before the incident is closed)

1. The snapshot used passed `verify_backup.sh` including `--restore-test`, and its id and timestamp are recorded.
2. The snapshot was restored into a **new** scratch database; production was never the restore target.
3. `plan` ended with **no blockers** (or every blocker was resolved or `--skip-conflicts` was approved and recorded).
4. A dry-run preceded `--apply`; `--apply` used both confirmations; a fresh backup of the target preceded it.
5. Inserted rows equal the planned `missing_in_target` (the tool enforces this).
6. V2, V3, V4, V6 return no rows; V5 returns the tenant; V9 reports 0 failed.
7. V1/V8: no row of any other tenant changed (V8 `result` PASS in a quiet window).
8. Every row listed in `skipped_rows.json` was reviewed with the tenant and either re-created by hand or accepted.
9. V10 passes, and the tenant's own admin confirmed their data and ability to work.
10. Newer data was preserved: `changed_in_target` and `target_only` rows were not altered (count unchanged).
11. The tenant was taken out of maintenance only after 6 to 10.
12. Cleanup (section 10) is done and recorded; the incident notes contain counts and ids only.

## 9. Rollback

* **Before `--apply`:** nothing to undo (plan and dry-run change nothing).
* **During `--apply`:** automatic: any error rolls the whole transaction back.
* **After `--apply`, validation failed or the tenant objects:** `rollback` removes exactly the rows the import inserted (their primary keys are in `<export>/inserted_rows.json`), in reverse order; dry-run unless `--apply`:

```bash
TARGET_SCRATCH=<target> scripts/tenant_restore.sh rollback --tenant <id> --export /exports/t<id>             # dry-run
TARGET_SCRATCH=<target> scripts/tenant_restore.sh rollback --tenant <id> --export /exports/t<id> --apply \
     --confirm-db <target database name> --confirm-tenant <id>
```

It refuses (and changes nothing) if newer rows already depend on the restored rows (it names the table). Then either remove the dependants by hand with the tenant's agreement, or restore the pre-apply backup of the target into a scratch database and compare. Sequences are not lowered (gaps are harmless). The rollback drill restored the exact pre-import fingerprint (rehearsal document).
* **Last resort:** the pre-apply backup of the target (point 6 of section 3).

## 10. Cleanup (always, even on failure)

```bash
scripts/restore_to_scratch.sh drop snap                 # container, volume, network and credentials of each scratch database
scripts/restore_to_scratch.sh list                      # must show nothing left
shred -u $EXPORT_DIR/t<id>/*.csv 2>/dev/null; rm -rf $EXPORT_DIR/t<id>*   # exports, plans, fingerprints, skipped/inserted records
docker ps -a --filter label=uniex.scratch=1 ; docker volume ls | grep uniex_scratch   # confirm empty
```

Delete decrypted copies of backups on workstations. The original backup files stay under normal retention. `git status` must show no backup, export or credential file. Plan/validate JSON files hold table names and counts only, but `inserted_rows.json` and `skipped_rows.json` hold primary keys: treat them as sensitive and delete them with the export.

## 11. Escalation

| Situation | Escalate to | When |
|---|---|---|
| no verified backup older than the damage | platform owner / DBA | immediately: recovery may be impossible; stop changing the database |
| verification of the chosen snapshot fails | platform owner | choose the next older snapshot only with approval (more data loss) |
| blockers you cannot explain, schema version difference, circular key error | engineering lead on call | before any `--apply` |
| `validate` fails after apply, or V8 shows another tenant changed | incident commander | immediately: `rollback`, freeze, investigate |
| the tenant disputes the restored data, or the incident involved unauthorised access | security / legal contact per the company process | do not contact the tenant's customers directly |
| exports or backups copied to an unapproved place | security | immediately: treat as a data exposure |

## 12. Privacy rules for operators

Never paste rows, exports, `inserted_rows.json` contents or DSNs into tickets or chat; share counts, table names and ids only. Do not use real production data for rehearsals except in a locked-down environment with the same controls as production; the rehearsal here used synthetic data only. Connection strings are read from environment variables, not the command line.
