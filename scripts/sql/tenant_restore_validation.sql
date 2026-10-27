-- Validation queries for a per-tenant restore (docs/operations/BACKUP_AND_TENANT_RESTORE.md, section 8).
-- READ-ONLY. Run against the recovery/target database:
--     psql "$TARGET_URL" -v tenant=101 -f scripts/sql/tenant_restore_validation.sql
-- Output is counts only. A check that prints no rows under its heading PASSED. Save the output of V1 and V5 before
-- and after the import (psql -o) and diff them: the only differences allowed are rows of the restored tenant.
\set ON_ERROR_STOP on
\pset footer off
BEGIN READ ONLY;

\echo '== V1 rows per table that carries tenant_id (this tenant and everyone else, counts only)'
SELECT string_agg(
  format('SELECT %L AS tbl, count(*) FILTER (WHERE tenant_id = %s) AS this_tenant, count(*) FILTER (WHERE tenant_id IS DISTINCT FROM %s) AS others FROM %I',
         table_name, :tenant, :tenant, table_name), E'\nUNION ALL ' ORDER BY table_name) || E'\nORDER BY 1'
FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'tenant_id'
\gexec

\echo '== V2 foreign keys with orphan rows anywhere in the database (expected: no rows)'
SELECT 'SELECT * FROM (' || string_agg(
  format('SELECT %L AS foreign_key, count(*) AS orphans FROM %s c WHERE %s AND NOT EXISTS (SELECT 1 FROM %s p WHERE %s)',
    con.conname, con.conrelid::regclass,
    (SELECT string_agg(format('c.%I IS NOT NULL', a.attname), ' AND ') FROM unnest(con.conkey) k(n) JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.n),
    con.confrelid::regclass,
    (SELECT string_agg(format('p.%I = c.%I', pa.attname, ca.attname), ' AND ')
       FROM unnest(con.conkey, con.confkey) AS k(cn, pn)
       JOIN pg_attribute ca ON ca.attrelid = con.conrelid AND ca.attnum = k.cn
       JOIN pg_attribute pa ON pa.attrelid = con.confrelid AND pa.attnum = k.pn)),
  E'\nUNION ALL ') || ') x WHERE orphans > 0'
FROM pg_constraint con WHERE con.contype = 'f' AND con.connamespace = 'public'::regnamespace
\gexec

\echo '== V3 rows of this tenant that reference a row of ANOTHER tenant (expected: no rows; parents with no tenant, e.g. super-admin users, are ignored)'
SELECT 'SELECT * FROM (' || string_agg(
  format('SELECT %L AS foreign_key, count(*) AS cross_tenant_rows FROM %s c JOIN %s p ON p.%I = c.%I WHERE c.tenant_id = %s AND p.tenant_id IS NOT NULL AND p.tenant_id <> c.tenant_id',
    con.conname, con.conrelid::regclass, con.confrelid::regclass, pa.attname, ca.attname, :tenant),
  E'\nUNION ALL ') || ') x WHERE cross_tenant_rows > 0'
FROM pg_constraint con
JOIN pg_attribute ca ON ca.attrelid = con.conrelid AND ca.attnum = con.conkey[1]
JOIN pg_attribute pa ON pa.attrelid = con.confrelid AND pa.attnum = con.confkey[1]
WHERE con.contype = 'f' AND con.connamespace = 'public'::regnamespace AND array_length(con.conkey, 1) = 1
  AND EXISTS (SELECT 1 FROM pg_attribute x WHERE x.attrelid = con.conrelid AND x.attname = 'tenant_id' AND NOT x.attisdropped)
  AND EXISTS (SELECT 1 FROM pg_attribute x WHERE x.attrelid = con.confrelid AND x.attname = 'tenant_id' AND NOT x.attisdropped)
\gexec

\echo '== V4 sequences that are behind the data in their column (expected: no rows)'
SELECT 'SELECT * FROM (' || string_agg(
  format('SELECT %L AS sequence, max(%I) AS max_in_table, (SELECT last_value FROM %s) AS sequence_value FROM %s',
         s.oid::regclass, a.attname, s.oid::regclass, t.oid::regclass), E'\nUNION ALL ')
  || ') x WHERE max_in_table > sequence_value'
FROM pg_class s
JOIN pg_depend d ON d.objid = s.oid AND d.deptype IN ('a', 'i')
JOIN pg_class t ON t.oid = d.refobjid
JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
WHERE s.relkind = 'S' AND s.relnamespace = 'public'::regnamespace
\gexec

\echo '== V5 the tenant row itself (existence, status, plan; no personal data)'
SELECT id, status, is_active, plan_id IS NOT NULL AS has_plan FROM tenants WHERE id = :tenant;

\echo '== V6 shared reference rows the tenant points at must exist (expected: no rows)'
SELECT 'tenants.plan_id -> plans' AS missing_reference, count(*) FROM tenants t WHERE t.id = :tenant AND t.plan_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM plans p WHERE p.id = t.plan_id) HAVING count(*) > 0;

\echo '== V7 users of the tenant without a usable login state (counts)'
SELECT count(*) AS users, count(*) FILTER (WHERE is_active) AS active, count(*) FILTER (WHERE hashed_password IS NULL OR hashed_password = '') AS without_password
FROM users WHERE tenant_id = :tenant;

ROLLBACK;
