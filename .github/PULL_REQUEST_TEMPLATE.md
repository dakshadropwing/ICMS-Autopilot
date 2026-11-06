## Summary

<!-- What changes and why. Link the Jira issue key. -->

## Testing

<!-- What you ran and what you saw. -->

## Database migration checklist

<!--
Required when this PR adds or changes a file in backend/alembic/versions/ or superadmin-backend/alembic/versions/.
Tick every item. If one genuinely does not apply, tick it and write "N/A: reason" after it.
Not touching migrations? Delete this section.
Guide: docs/DATABASE_MIGRATIONS.md. The "Migration review" check fails until all six are ticked.
-->

- [ ] **Backward compatibility:** this is an expand-only change (additive; no drop, rename, type change, or new NOT NULL on existing data). The new column is nullable or has a server default, and the code in this PR does not require it to be populated.
- [ ] **Overlapping application versions:** the previous release works against the new schema, and this release works against the old schema (migrations run while old containers are still serving; superadmin migrations run after its new container starts).
- [ ] **Backfill batching:** any data backfill is a separate, idempotent, resumable job that works in committed batches (not one long transaction inside the migration).
- [ ] **Data validation:** the checks that prove the backfill/constraint is correct are listed here and their results recorded (counts only, no personal data).
- [ ] **Rollback safety:** the application can be rolled back without a schema rollback; `downgrade()` only drops what this revision created; a backup exists before any contract step.
- [ ] **Contract-phase timing:** drops, renames and NOT NULL are not in this PR (or this PR is the later contract release and states which versions are retired and when the backfill was validated).
