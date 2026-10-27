# Database migrations: expand, migrate, contract

Applies to both Alembic projects: `backend/alembic/versions` (core database) and `superadmin-backend/alembic/versions` (superadmin database).

## 1. The release rule (mandatory)

> **Whenever an old and a new version of the application can run at the same time, a schema change ships in three separate releases: expand, then migrate/backfill, then contract. A single release must never both change the schema incompatibly and require that change.**

Old and new versions *can* run at the same time in this project, so the rule applies to every migration (section 2). The only exception is a migration reviewed and approved as a planned maintenance-window change (the platform stops all application containers first); say so in the PR and name the approver.

| Phase | What ships | What the application may assume |
|---|---|---|
| **Expand** (release N) | Additive schema only: new nullable column, new column with a server default, new table, new index. The new code works whether or not the new object is populated. | The new column may be empty or NULL. Nothing reads it as required. |
| **Migrate / backfill** (during or after N) | Data is copied or computed into the new object in batches and validated. New code dual-writes (old and new) if the data is still being written. | Backfill progress is unknown until validation passes. |
| **Contract** (release N+1 or later, never the same PR as expand) | The old column/table/index is dropped, or the new column is made NOT NULL / required, and old read paths are removed. | Every running application version already uses only the new shape. |

**Corollary (new columns):** a column introduced in release N is *not* required by the code in release N. It is added nullable (or with a server default), the code tolerates NULL, and it only becomes required (code path or `NOT NULL`) in a later release, after the backfill is validated.

## 2. Why this repository needs it

How a deploy runs today (`.github/workflows/deploy.yml`):

1. The database containers are started and `alembic upgrade heads` runs for the **core** database from a one-off container **while the previous application containers are still serving traffic**. The old code therefore runs against the new schema.
2. Then `docker compose up -d` recreates the containers. During that window old and new backend containers overlap, and the browser apps (portal, admin, super-admin) can be served from cached bundles that still call the old API shape.
3. The **superadmin** database migration runs *after* the new `superadmin-backend` container is already up, and its failure is ignored (`|| true`). The new superadmin code can therefore start against an un-migrated schema, so superadmin changes must be expand-only and the code must tolerate the new object being missing or empty.
4. Rolling the application back (previous image) does **not** roll the schema back.

So: the schema must work for the previous release **and** the next one at every moment.

## 3. Backward-compatible (expand) changes

Safe in an expand release:

* Add a table. Add a column that is nullable, or has a `server_default`.
* Add an index or a non-validated check. On large tables create indexes without blocking writes (`postgresql_concurrently=True` inside `op.get_context().autocommit_block()`).
* Widen a column (for example `VARCHAR(50)` to `VARCHAR(255)`), add a value to an enum-like text column that old code ignores.
* Add a foreign key as `NOT VALID`, then validate it in a later step.

Not safe in an expand release (these are contract operations, see section 7):

* Drop or rename a column, table or index. Change a column's type. Add `NOT NULL` or a stricter check/unique constraint to existing data.
* Add a `NOT NULL` column without a default. Old code does not know about it, so every old `INSERT` fails.

Application rules for the expand release:

* Do not read the new column as required (`user.new_field.strip()` raises on NULL). Provide a fallback.
* If both representations must stay in sync (renames, splits), **write both** the old and the new column until the contract phase.
* Code that depends on a new table must survive its absence for the duration of the rollout (catch the error and take the old behaviour), because of the ordering in section 2 point 3 and because a rollback or retry can leave the code and schema out of step.
* Migrations in this repository are written to be re-runnable (inspect, then create), keep that style.

## 4. Safe deployment sequencing

1. **PR 1, expand:** migration plus code that works with and without the new object. Merge, deploy. Confirm `alembic current` shows the new revision on every database.
2. **Backfill** (section 5) as a separate, observable step. Validate (section 6). Deploy the code that reads the new object as the source of truth only after validation passes (this can be a follow-up PR, *not* the expand PR).
3. **Wait** until no previous version can still be running (section 7).
4. **PR 3, contract:** drop/rename/`NOT NULL`, remove dual-writes and old read paths. Back up first (`scripts/backup.sh`).

Each step is its own PR and its own deploy, so any one of them can be reverted without touching the others. Multiple Alembic heads are merged with a merge revision before deploy (`alembic upgrade heads` is what runs in the workflow, and the revision id must fit in the 128-character `alembic_version` column).

## 5. Batched backfills

Do not backfill inside the schema migration when the table can be large: one giant `UPDATE` holds locks and a long transaction for the whole table while the old version is serving traffic.

* Run it as a separate, re-runnable job (a script under `scripts/` or a management command), started on its own, for example `docker compose run --rm backend python scripts/backfill_<name>.py`.
* **Batch by primary-key range**, commit after every batch, sleep briefly between batches, and log progress (counts only, not row contents).
* **Idempotent and resumable:** only touch rows that still need work (`WHERE new_col IS NULL`), so it can be stopped and restarted safely.
* Set a short `lock_timeout` for the job so it fails fast instead of queueing behind other work.
* Run on a copy or the test database first; never point test or rehearsal runs at production data.

```python
BATCH = 1000
last_id = 0
while True:
    rows = db.execute(text(
        "UPDATE t SET new_col = old_col "
        "WHERE id IN (SELECT id FROM t WHERE id > :last AND new_col IS NULL ORDER BY id LIMIT :n) "
        "RETURNING id"), {"last": last_id, "n": BATCH}).fetchall()
    db.commit()
    if not rows:
        break
    last_id = max(r[0] for r in rows)
    logger.info("backfilled up to id=%s", last_id)
    time.sleep(0.1)
```

## 6. Data validation

Backfill is not done until it is checked. Before any contract step, record the results in the PR:

* **Completeness:** `SELECT COUNT(*) FROM t WHERE new_col IS NULL AND old_col IS NOT NULL` is `0`.
* **Equivalence:** a count of rows where `new_col` differs from what the old column implies is `0`; spot-check a sample.
* **Uniqueness / referential checks** that the contract will enforce (`GROUP BY ... HAVING COUNT(*) > 1`, orphan foreign keys) return no rows.
* **New writes:** rows created after the expand deploy have the new column populated (dual-write works).
* Keep queries free of personal data in the output (counts and ids only).

## 7. When obsolete schema can be removed (contract)

All of the following must be true, and stated in the contract PR:

* Every application version that reads or writes the old object is retired: backend and superadmin-backend containers, background workers/scheduler, and the portal, admin and super-admin frontends (including cached bundles and any integration clients).
* At least one full release has run on the new shape with the backfill validated (section 6).
* Nothing reads the old object any more (code search, and logs or query statistics where available).
* A current database backup exists (`scripts/backup.sh`, verified).
* The contract ships alone, not in the same PR or release as the expand or the code change that stopped using the old object.

For `NOT NULL` or new constraints on big tables, add the constraint as `NOT VALID`, validate it separately, then set it, rather than taking one long exclusive lock.

Mark contract operations in the migration with a `# contract-phase:` comment that says why it is now safe (the CI check below looks for it).

## 8. Rollback strategies

| Situation | Strategy |
|---|---|
| Expand deployed, new code misbehaves | Roll the **application** back. The additive schema is harmless to the old code, leave it in place. |
| Expand migration itself failed | Fix forward or run the migration's `downgrade()`; it only drops what that revision created. The `downgrade()` of an expand migration must be written and tested. |
| Backfill went wrong | Stop the job, fix it, re-run (it is idempotent). Clear the new column only if needed; the old column is still authoritative. |
| Contract deployed, problem found | There is no cheap rollback; data in dropped objects is gone. Restore from the pre-contract backup into a copy, then forward-fix. This is why contract waits, is separate, and follows a backup. |
| Any phase | Prefer **forward fixes**. Do not run `alembic downgrade` on production after users have written data against the new schema without reviewing what the downgrade drops. |

Every migration PR states, in the checklist, which of these applies.

## 9. Review and enforcement

* The PR template (`.github/PULL_REQUEST_TEMPLATE.md`) contains the **Database migration checklist**. Fill it in whenever a PR touches `backend/alembic/versions/` or `superadmin-backend/alembic/versions/`.
* The `Migration review` workflow (`.github/workflows/migration-review.yml`, script `scripts/check_migrations.py`) runs on every pull request. If migration files changed it:
  * **fails** unless every checklist item in the PR description is ticked (write `N/A: reason` after the item text if it genuinely does not apply);
  * **fails** if a changed migration's `upgrade()` adds a `NOT NULL` column without a default, makes an existing column `NOT NULL`, or drops/renames a column, table or index without a `# contract-phase:` comment;
  * prints the checklist and the findings in the job summary.
* The release process (`UNIEX_RELEASE_CHECKLIST.md`) has a **Database migrations** section to run before and after every deploy.

The check cannot know whether the application code requires the new column; that is what the reviewer confirms with the "Backward compatibility" and "Overlapping application versions" items.

## 10. Example in this repository

`y0073_tenant_maintenance` (per-tenant maintenance windows) is expand-only: it adds a new table, its `downgrade()` drops only that table, and the middleware treats a missing or unreadable table as "no tenant is in maintenance", so a code/schema mismatch during rollout cannot take the site down.
