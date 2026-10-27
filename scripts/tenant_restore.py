#!/usr/bin/env python3
"""Per-tenant restore tool for the shared PostgreSQL databases (see docs/operations/BACKUP_AND_TENANT_RESTORE.md).

Moves ONE tenant's rows from a restored snapshot (a scratch database) into a recovery/target database, without
touching any other tenant and without overwriting anything that already exists in the target.

Sub-commands (connection strings are read from environment variables, never from the command line, so they do
not show up in `ps` or shell history; no command prints row contents, only table names and counts):

  discover     SRC_DSN     list the tenant's tables, row counts, shared references and outside references
  export       SRC_DSN     write the tenant's rows to a private directory (CSV + manifest.json with SHA-256s)
  plan         TARGET_DSN  compare an export with the target: missing / identical / changed / target-only rows,
                           unique-key conflicts, dangling references, schema compatibility. Writes nothing.
  import       TARGET_DSN  dry-run by default (full import inside a transaction that is rolled back);
                           --apply (+ --confirm-db, --confirm-tenant) inserts the MISSING rows only, in foreign-key
                           order, repairs sequences, commits atomically and records what it inserted.
  rollback     TARGET_DSN  removes exactly the rows a previous --apply inserted (dry-run unless --apply)
  validate     TARGET_DSN  orphan-reference, cross-tenant-reference, sequence and (with --export) completeness checks
  fingerprint  any DSN     per-table count + hash of the tenant's rows and of everyone else's rows
  compare      (no DB)     compare two fingerprints: other tenants must be identical

How tenant ownership is derived (generic, driven by the schema, so new tables are picked up automatically):
  1. `tenants` row with id = TENANT.                         kind "root"
  2. every table with a `tenant_id` column: rows = TENANT.   kind "direct"
  3. every other table with a foreign key to an owned table: rows referencing owned rows (repeat until stable).
                                                             kind "fk"
  4. SOFT_LINKS below: columns that reference a tenant or user without a database foreign key.   kind "soft"
Tables not reachable that way are shared/global reference data (plans, permissions, rate cards, ...): never
exported, only checked to exist in the target. EXCLUDED_DEFAULT (sessions, refresh/revoked tokens, one-time codes,
idempotency keys) are never restored on purpose: restoring them could revive revoked credentials.

Rule for existing data: rows are matched by primary key. A row already in the target is NEVER updated or deleted,
even if it differs (that is newer data, reported as "changed"). Only rows that are absent are inserted.
"""
import argparse
import datetime
import hashlib
import io
import json
import os
import re
import sys
import time
from collections import defaultdict

SCHEMA = "public"
FORMAT_VERSION = 1

# Tables never restored (credentials / ephemeral state). Override with --include-table.
EXCLUDED_DEFAULT = {
    "refresh_tokens", "revoked_tokens", "user_sessions", "superadmin_sessions", "email_otps", "idempotency_records",
    "alembic_version",
}

# (table, column, references) for ownership that has no foreign key. references: "tenant" or "user".
SOFT_LINKS = [
    ("system_announcements", "target_tenant_id", "tenant"),
    ("user_security_preferences", "user_id", "user"),
]


class RestoreError(Exception):
    pass


def _psycopg():
    try:
        import psycopg2
        from psycopg2 import sql
    except ImportError as exc:  # pragma: no cover
        raise RestoreError("psycopg2 is required: run this tool inside the backend image (see the runbook)") from exc
    return psycopg2, sql


def connect(env_name):
    psycopg2, _ = _psycopg()
    dsn = os.environ.get(env_name)
    if not dsn:
        raise RestoreError(f"environment variable {env_name} is not set")
    conn = psycopg2.connect(dsn, application_name="tenant_restore", connect_timeout=10)
    conn.autocommit = False
    return conn


# ── schema introspection ────────────────────────────────────────────────────

class Schema:
    def __init__(self, cur):
        self.tables = {}
        cur.execute("""
            SELECT c.relname, a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
            WHERE n.nspname = %s AND c.relkind = 'r' ORDER BY c.relname, a.attnum""", (SCHEMA,))
        for table, col, typ, notnull in cur.fetchall():
            self.tables.setdefault(table, {"columns": [], "types": {}, "notnull": {}, "pk": [], "fks": [], "uniques": [],
                                           "partial_uniques": 0, "serials": {}})
            t = self.tables[table]
            t["columns"].append(col)
            t["types"][col] = typ
            t["notnull"][col] = notnull
        cur.execute("""
            SELECT c.relname, i.indisprimary, i.indisunique, i.indpred IS NOT NULL, i.indexprs IS NOT NULL,
                   (SELECT array_agg(a.attname ORDER BY k.ord) FROM unnest(i.indkey::int2[]) WITH ORDINALITY k(attnum, ord)
                    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum WHERE k.attnum > 0)
            FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = %s AND c.relkind = 'r' AND i.indisunique""", (SCHEMA,))
        for table, is_pk, _uniq, partial, expr, cols in cur.fetchall():
            t = self.tables.get(table)
            if t is None or not cols:
                continue
            if is_pk:
                t["pk"] = list(cols)
            elif partial or expr:
                t["partial_uniques"] += 1
            else:
                t["uniques"].append(list(cols))
        cur.execute("""
            SELECT con.conname, cl.relname, pcl.relname,
              (SELECT array_agg(a.attname ORDER BY k.ord) FROM unnest(con.conkey) WITH ORDINALITY k(attnum, ord)
                 JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum),
              (SELECT array_agg(a.attname ORDER BY k.ord) FROM unnest(con.confkey) WITH ORDINALITY k(attnum, ord)
                 JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.attnum)
            FROM pg_constraint con JOIN pg_class cl ON cl.oid = con.conrelid JOIN pg_class pcl ON pcl.oid = con.confrelid
            WHERE con.contype = 'f' AND con.connamespace = %s::regnamespace""", (SCHEMA,))
        for name, child, parent, ccols, pcols in cur.fetchall():
            if child in self.tables and parent in self.tables:
                self.tables[child]["fks"].append({"name": name, "cols": list(ccols), "parent": parent, "pcols": list(pcols)})
        for table, t in self.tables.items():
            for col in t["columns"]:
                cur.execute("SELECT pg_get_serial_sequence(%s, %s)", (f'"{SCHEMA}"."{table}"', col))
                seq = cur.fetchone()[0]
                if seq:
                    t["serials"][col] = seq
        cur.execute("SELECT to_regclass('alembic_version')")
        self.alembic = None
        if cur.fetchone()[0]:
            cur.execute("SELECT string_agg(version_num, ',' ORDER BY version_num) FROM alembic_version")
            self.alembic = cur.fetchone()[0]

    def fingerprint(self):
        lines = sorted(f"{tb}.{c}:{t['types'][c]}:{t['notnull'][c]}" for tb, t in self.tables.items() for c in t["columns"])
        return hashlib.sha256("\n".join(lines).encode()).hexdigest()


# ── ownership ───────────────────────────────────────────────────────────────

class Ownership:
    """Which tables hold the tenant's rows, and in what order they can be inserted (parents first)."""

    def __init__(self, schema, excluded):
        self.schema, self.excluded = schema, set(excluded)
        self.kind, self.links = {}, {}
        t = schema.tables
        if "tenants" not in t:
            raise RestoreError("no `tenants` table: this does not look like a UniEx database")
        self.kind["tenants"] = "root"
        for name, info in t.items():
            if name != "tenants" and "tenant_id" in info["columns"] and name not in self.excluded:
                self.kind[name] = "direct"
        for table, col, ref in SOFT_LINKS:
            if table in t and col in t[table]["columns"] and table not in self.kind and table not in self.excluded:
                self.kind[table] = "soft"
                self.links[table] = [(col, ref)]
        changed = True
        while changed:
            changed = False
            for name, info in t.items():
                if name in self.kind or name in self.excluded:
                    continue
                parents = [fk for fk in info["fks"] if fk["parent"] in self.kind and fk["parent"] != name]
                if parents:
                    self.kind[name] = "fk"
                    self.links[name] = parents
                    changed = True
        for name, kind in self.kind.items():
            if not t[name]["pk"]:
                raise RestoreError(f"table {name} has no primary key; cannot be matched safely")
        self.order = self._order()
        self.shared = sorted(n for n in t if n not in self.kind and n not in self.excluded)

    def _order(self):
        deps = {n: set() for n in self.kind}
        for name in self.kind:
            for fk in self.schema.tables[name]["fks"]:
                if fk["parent"] in self.kind and fk["parent"] != name:
                    deps[name].add(fk["parent"])
            if self.kind[name] == "soft" and self.links[name][0][1] == "user":
                deps[name].add("users")
            for fk in self.schema.tables[name]["fks"]:
                if fk["parent"] == name:
                    raise RestoreError(f"self-referencing foreign key on {name}: not supported (restore it by hand)")
        order, done = [], set()
        while len(order) < len(deps):
            ready = sorted(n for n in deps if n not in done and deps[n] <= done)
            if not ready:
                raise RestoreError("circular foreign keys between owned tables: " + ", ".join(sorted(set(deps) - done)))
            order.extend(ready)
            done.update(ready)
        return order

    def shared_refs(self):
        """Foreign keys from owned tables to shared (non-owned) tables: these parents must exist in the target."""
        out = defaultdict(list)
        for name in self.order:
            for fk in self.schema.tables[name]["fks"]:
                if fk["parent"] not in self.kind:
                    out[fk["parent"]].append(f"{name}.{','.join(fk['cols'])}")
        return dict(out)


def q(name):
    _, sql = _psycopg()
    return sql.Identifier(SCHEMA, name)


def qi(name):
    _, sql = _psycopg()
    return sql.Identifier(name)


def cols_sql(cols, alias=None):
    _, sql = _psycopg()
    parts = [sql.Identifier(alias, c) if alias else sql.Identifier(c) for c in cols]
    return sql.SQL(", ").join(parts)


def materialize_owned(cur, own, tenant_id):
    """Create one TEMP table per owned table holding the primary keys of the tenant's rows. Returns {table: tempname}."""
    _, sql = _psycopg()
    temps = {}
    t = own.schema.tables
    for i, name in enumerate(own.order):
        temp = f"_own_{i}"
        temps[name] = temp
        pk = t[name]["pk"]
        kind = own.kind[name]
        if kind == "root":
            where = sql.SQL("{} = %s").format(sql.Identifier("id"))
            params = [tenant_id]
        elif kind == "direct":
            where = sql.SQL("{} = %s").format(sql.Identifier("tenant_id"))
            params = [tenant_id]
        elif kind == "soft":
            col, ref = own.links[name][0]
            if ref == "tenant":
                where = sql.SQL("{} = %s").format(sql.Identifier(col))
                params = [tenant_id]
            else:
                if "users" not in temps:
                    raise RestoreError("soft link to users but users is not an owned table")
                where = sql.SQL("{} IN (SELECT id FROM {})").format(sql.Identifier(col), sql.Identifier(temps["users"]))
                params = []
        else:
            clauses = []
            for fk in own.links[name]:
                clauses.append(sql.SQL("({cols}) IN (SELECT {pcols} FROM {temp})").format(
                    cols=cols_sql(fk["cols"]), pcols=cols_sql(fk["pcols"]), temp=sql.Identifier(temps[fk["parent"]])))
            where = sql.SQL(" OR ").join(clauses)
            params = []
        cur.execute("SELECT to_regclass(%s)", (f"pg_temp.{temp}",))
        if cur.fetchone()[0] is not None:  # a previous call in this session (a read-only export has none to drop)
            cur.execute(sql.SQL("DROP TABLE pg_temp.{}").format(sql.Identifier(temp)))
        cur.execute(sql.SQL("CREATE TEMP TABLE {} AS SELECT {} FROM {} WHERE {}").format(
            sql.Identifier(temp), cols_sql(pk), q(name), where), params)
        cur.execute(sql.SQL("CREATE INDEX ON {} ({})").format(sql.Identifier(temp), cols_sql(pk)))
    return temps


def pk_join(pk, left, right):
    _, sql = _psycopg()
    return sql.SQL(" AND ").join(sql.SQL("{} = {}").format(sql.Identifier(left, c), sql.Identifier(right, c)) for c in pk)


def tenant_exists(cur, tenant_id):
    _, sql = _psycopg()
    cur.execute(sql.SQL("SELECT count(*) FROM {} WHERE id = %s").format(q("tenants")), (tenant_id,))
    return cur.fetchone()[0] == 1


def inbound_external(cur, own, temps):
    """Rows OUTSIDE the tenant that reference the tenant's rows (what a wipe of the tenant would have broken)."""
    _, sql = _psycopg()
    result = {}
    t = own.schema.tables
    for name, info in t.items():
        for fk in info["fks"]:
            parent = fk["parent"]
            if parent not in own.kind or parent == name and name in own.kind:
                continue
            owned_child = name in own.kind
            child_filter = sql.SQL("")
            if owned_child:
                child_filter = sql.SQL("AND NOT EXISTS (SELECT 1 FROM {tmp} c WHERE {j})").format(
                    tmp=sql.Identifier(temps[name]),
                    j=sql.SQL(" AND ").join(sql.SQL("c.{} = ch.{}").format(sql.Identifier(c), sql.Identifier(c)) for c in info["pk"]))
            cur.execute(sql.SQL(
                "SELECT count(*) FROM {child} ch WHERE ({cols}) IN (SELECT {pcols} FROM {ptemp}) {cf}").format(
                child=q(name), cols=cols_sql(fk["cols"], "ch"), pcols=cols_sql(fk["pcols"]),
                ptemp=sql.Identifier(temps[parent]), cf=child_filter))
            n = cur.fetchone()[0]
            if n:
                result[f"{name}.{','.join(fk['cols'])} -> {parent}"] = n
    return result


# ── discover / export ───────────────────────────────────────────────────────

def owned_counts(cur, own, temps):
    _, sql = _psycopg()
    out = {}
    for name in own.order:
        cur.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(temps[name])))
        out[name] = cur.fetchone()[0]
    return out


def build_report(cur, own, temps, tenant_id):
    counts = owned_counts(cur, own, temps)
    return {
        "tenant_id": tenant_id,
        "alembic_version": own.schema.alembic,
        "schema_fingerprint": own.schema.fingerprint(),
        "tables": [{"name": n, "kind": own.kind[n], "pk": own.schema.tables[n]["pk"], "rows": counts[n]} for n in own.order],
        "total_rows": sum(counts.values()),
        "excluded_tables": sorted(own.excluded & set(own.schema.tables)),
        "shared_references": own.shared_refs(),
        "outside_references_to_tenant": inbound_external(cur, own, temps),
        "uncheckable_unique_indexes": {n: t["partial_uniques"] for n, t in own.schema.tables.items() if n in own.kind and t["partial_uniques"]},
    }


def cmd_discover(args):
    conn = connect(args.db_env)
    try:
        cur = conn.cursor()
        own = Ownership(Schema(cur), excluded_set(args))
        if not tenant_exists(cur, args.tenant):
            raise RestoreError(f"tenant {args.tenant} does not exist in this database")
        report = build_report(cur, own, materialize_owned(cur, own, args.tenant), args.tenant)
        print(json.dumps(report, indent=2))
    finally:
        conn.rollback()
        conn.close()


def excluded_set(args):
    return set(EXCLUDED_DEFAULT) - set(args.include_table or [])


def private_dir(path):
    os.makedirs(path, mode=0o700, exist_ok=True)
    os.chmod(path, 0o700)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def cmd_export(args):
    _, sql = _psycopg()
    started = time.monotonic()
    conn = connect(args.db_env)
    try:
        # One consistent view of the snapshot. (Not READ ONLY: PostgreSQL refuses even TEMP tables there. This command
        # writes nothing but its own temp tables and a local directory, and always ends with ROLLBACK.)
        conn.set_session(isolation_level="REPEATABLE READ")
        cur = conn.cursor()
        own = Ownership(Schema(cur), excluded_set(args))
        if not tenant_exists(cur, args.tenant):
            raise RestoreError(f"tenant {args.tenant} does not exist in this database")
        temps = materialize_owned(cur, own, args.tenant)
        report = build_report(cur, own, temps, args.tenant)
        private_dir(args.out)
        if os.listdir(args.out):
            raise RestoreError(f"{args.out} is not empty; refusing to mix exports")
        files = {}
        for name in own.order:
            info = own.schema.tables[name]
            path = os.path.join(args.out, f"{name}.csv")
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            query = sql.SQL("COPY (SELECT {cols} FROM {t} x JOIN {tmp} o ON {j} ORDER BY {order}) TO STDOUT WITH (FORMAT csv, HEADER true)").format(
                cols=cols_sql(info["columns"], "x"), t=q(name), tmp=sql.Identifier(temps[name]), j=pk_join(info["pk"], "x", "o"),
                order=cols_sql(info["pk"], "x"))
            with os.fdopen(fd, "w", newline="") as fh:
                cur.copy_expert(query.as_string(conn), fh)
            files[name] = {"file": f"{name}.csv", "sha256": sha256_file(path), "columns": info["columns"],
                           "types": {c: info["types"][c] for c in info["columns"]}}
        report["format_version"] = FORMAT_VERSION
        report["created_at"] = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()
        cur.execute("SELECT current_database()")
        report["source_database"] = cur.fetchone()[0]
        for table in report["tables"]:
            table.update(files[table["name"]])
        manifest = os.path.join(args.out, "manifest.json")
        fd = os.open(manifest, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as fh:
            json.dump(report, fh, indent=2)
        print(json.dumps({"exported_tables": len(files), "total_rows": report["total_rows"],
                          "seconds": round(time.monotonic() - started, 2), "out": args.out}))
    finally:
        conn.rollback()
        conn.close()


# ── plan / import ───────────────────────────────────────────────────────────

def load_manifest(directory):
    path = os.path.join(directory, "manifest.json")
    if not os.path.exists(path):
        raise RestoreError(f"{directory} has no manifest.json")
    with open(path) as fh:
        manifest = json.load(fh)
    if manifest.get("format_version") != FORMAT_VERSION:
        raise RestoreError("unsupported export format version")
    for table in manifest["tables"]:
        if sha256_file(os.path.join(directory, table["file"])) != table["sha256"]:
            raise RestoreError(f"checksum mismatch for {table['file']}: the export is corrupted or was modified")
    return manifest


def stage_and_classify(cur, conn, own, manifest, directory, temps, allow_version_diff, only_tables=None, skip_conflicts=False):
    """Load each exported table into a TEMP table and classify it against the target. Returns (tables, blockers)."""
    _, sql = _psycopg()
    blockers, warnings, result = [], [], {}
    schema = own.schema
    if schema.alembic != manifest["alembic_version"]:
        msg = f"schema version differs: export {manifest['alembic_version']} vs target {schema.alembic}"
        (warnings if allow_version_diff else blockers).append(msg + ("" if allow_version_diff else " (use --allow-version-diff only after reading the runbook)"))
    for table in manifest["tables"]:
        name = table["name"]
        if name not in schema.tables:
            blockers.append(f"{name}: table does not exist in the target")
            continue
        tcols = schema.tables[name]
        for c in table["columns"]:
            if c not in tcols["columns"]:
                blockers.append(f"{name}.{c}: column missing in the target")
            elif tcols["types"][c] != table["types"][c]:
                blockers.append(f"{name}.{c}: type differs ({table['types'][c]} vs {tcols['types'][c]})")
        for c in tcols["columns"]:
            if c not in table["columns"] and tcols["notnull"][c]:
                warnings.append(f"{name}.{c}: NOT NULL column absent from the export (relies on a default)")
    if blockers:
        return result, blockers, warnings
    for i, table in enumerate(manifest["tables"]):
        name = table["name"]
        if only_tables and name not in only_tables:
            continue
        info = schema.tables[name]
        pk = info["pk"]
        cols = table["columns"]
        imp, miss = f"_imp_{i}", f"_miss_{i}"
        cur.execute(sql.SQL("CREATE TEMP TABLE {} AS SELECT {} FROM {} WITH NO DATA").format(sql.Identifier(imp), cols_sql(cols), q(name)))
        with open(os.path.join(directory, table["file"]), newline="") as fh:
            cur.copy_expert(sql.SQL("COPY {} ({}) FROM STDIN WITH (FORMAT csv, HEADER true)").format(
                sql.Identifier(imp), cols_sql(cols)).as_string(conn), fh)
        cur.execute(sql.SQL("CREATE INDEX ON {} ({})").format(sql.Identifier(imp), cols_sql(pk)))
        row_i = sql.SQL("md5(ROW({})::text)").format(cols_sql(cols, "i"))
        row_t = sql.SQL("md5(ROW({})::text)").format(cols_sql(cols, "t"))
        j = pk_join(pk, "i", "t")
        cur.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(imp)))
        total = cur.fetchone()[0]
        cur.execute(sql.SQL("SELECT count(*) FILTER (WHERE {ri} = {rt}), count(*) FILTER (WHERE {ri} <> {rt}) FROM {imp} i JOIN {t} t ON {j}").format(
            ri=row_i, rt=row_t, imp=sql.Identifier(imp), t=q(name), j=j))
        identical, changed = cur.fetchone()
        cur.execute(sql.SQL("CREATE TEMP TABLE {} AS SELECT {} FROM {} i WHERE NOT EXISTS (SELECT 1 FROM {} t WHERE {})").format(
            sql.Identifier(miss), cols_sql(pk, "i"), sql.Identifier(imp), q(name), pk_join(pk, "i", "t")))
        cur.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(miss)))
        missing = cur.fetchone()[0]
        target_only = None
        if name in temps:
            cur.execute(sql.SQL("SELECT count(*) FROM {o} o WHERE NOT EXISTS (SELECT 1 FROM {imp} i WHERE {j})").format(
                o=sql.Identifier(temps[name]), imp=sql.Identifier(imp), j=pk_join(pk, "i", "o")))
            target_only = cur.fetchone()[0]
        conflicts = {}
        for ucols in info["uniques"]:
            if not all(c in cols for c in ucols):
                continue
            cur.execute(sql.SQL(
                "SELECT count(*) FROM {imp} i JOIN {miss} m ON {jm} WHERE ({nn}) AND EXISTS (SELECT 1 FROM {t} t WHERE {uj})").format(
                imp=sql.Identifier(imp), miss=sql.Identifier(miss), jm=pk_join(pk, "i", "m"),
                nn=sql.SQL(" AND ").join(sql.SQL("i.{} IS NOT NULL").format(sql.Identifier(c)) for c in ucols),
                t=q(name), uj=sql.SQL(" AND ").join(sql.SQL("t.{} = i.{}").format(sql.Identifier(c), sql.Identifier(c)) for c in ucols)))
            n = cur.fetchone()[0]
            if n and skip_conflicts:
                # The target already holds a (newer) row with this unique key: keep it, do not restore the older one.
                cur.execute(sql.SQL(
                    "DELETE FROM {miss} m USING {imp} i WHERE {jm} AND ({nn}) AND EXISTS (SELECT 1 FROM {t} t WHERE {uj})").format(
                    miss=sql.Identifier(miss), imp=sql.Identifier(imp), jm=pk_join(pk, "i", "m"),
                    nn=sql.SQL(" AND ").join(sql.SQL("i.{} IS NOT NULL").format(sql.Identifier(c)) for c in ucols),
                    t=q(name), uj=sql.SQL(" AND ").join(sql.SQL("t.{} = i.{}").format(sql.Identifier(c), sql.Identifier(c)) for c in ucols)))
                conflicts[",".join(ucols)] = n
                warnings.append(f"{name}: skipped {n} row(s) whose unique key ({','.join(ucols)}) already exists in the target (kept the target's row)")
            elif n:
                conflicts[",".join(ucols)] = n
                blockers.append(f"{name}: {n} missing row(s) would violate unique key ({','.join(ucols)}) held by a different row in the target "
                                "(plan with --skip-conflicts to keep the target's rows and skip these)")
        result[name] = {"kind": own.kind.get(name), "exported": total, "identical": identical, "changed_in_target": changed,
                        "missing_in_target": missing, "target_only": target_only, "unique_conflicts": conflicts,
                        "skipped_dependents": 0, "imp": imp, "miss": miss}
    # references of the rows that would be inserted must resolve (to the target or to rows inserted before them)
    for table in manifest["tables"]:
        name = table["name"]
        if name not in result or not result[name]["missing_in_target"]:
            continue
        info = schema.tables[name]
        for fk in info["fks"]:
            if not all(c in table["columns"] for c in fk["cols"]):
                continue
            parent = fk["parent"]
            alt = sql.SQL("")
            if parent in result:
                # parent rows that WILL be inserted (still in the parent's missing set); fall back to the whole
                # import set when the reference is not to the primary key
                via = "miss" if fk["pcols"] == schema.tables[parent]["pk"] else "imp"
                alt = sql.SQL(" OR ({cols}) IN (SELECT {pcols} FROM {pm})").format(
                    cols=cols_sql(fk["cols"], "i"), pcols=cols_sql(fk["pcols"]), pm=sql.Identifier(result[parent][via]))
            cur.execute(sql.SQL(
                "SELECT count(*) FROM {imp} i JOIN {miss} m ON {jm} WHERE ({nn}) AND NOT (({cols}) IN (SELECT {pcols} FROM {p}){alt})").format(
                imp=sql.Identifier(result[name]["imp"]), miss=sql.Identifier(result[name]["miss"]), jm=pk_join(info["pk"], "i", "m"),
                nn=sql.SQL(" AND ").join(sql.SQL("i.{} IS NOT NULL").format(sql.Identifier(c)) for c in fk["cols"]),
                cols=cols_sql(fk["cols"], "i"), pcols=cols_sql(fk["pcols"]), p=q(parent), alt=alt))
            n = cur.fetchone()[0]
            if n and skip_conflicts and parent in own.kind and parent in result:
                # the parent row was skipped (conflict) or is not restorable: do not restore children that would dangle
                cur.execute(sql.SQL(
                    "DELETE FROM {miss} m USING {imp} i WHERE {jm} AND ({nn}) AND NOT (({cols}) IN (SELECT {pcols} FROM {p}){alt})").format(
                    miss=sql.Identifier(result[name]["miss"]), imp=sql.Identifier(result[name]["imp"]), jm=pk_join(info["pk"], "i", "m"),
                    nn=sql.SQL(" AND ").join(sql.SQL("i.{} IS NOT NULL").format(sql.Identifier(c)) for c in fk["cols"]),
                    cols=cols_sql(fk["cols"], "i"), pcols=cols_sql(fk["pcols"]), p=q(parent), alt=alt))
                result[name]["skipped_dependents"] += n
                warnings.append(f"{name}.{','.join(fk['cols'])}: skipped {n} row(s) that depend on {parent} rows which were not restored (review by hand)")
            elif n:
                where = "an excluded table" if parent in own.excluded else ("a shared table" if parent not in own.kind else "an owned table")
                blockers.append(f"{name}.{','.join(fk['cols'])}: {n} row(s) reference {parent} rows that are not in the target ({where})")
    for name, r in result.items():
        cur.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(r["miss"])))
        r["missing_in_target"] = cur.fetchone()[0]
    return result, blockers, warnings


def prepare_target(cur, args):
    schema = Schema(cur)
    own = Ownership(schema, excluded_set(args))
    manifest = load_manifest(args.export)
    if manifest["tenant_id"] != args.tenant:
        raise RestoreError(f"the export is for tenant {manifest['tenant_id']}, not {args.tenant}")
    temps = materialize_owned(cur, own, args.tenant) if tenant_exists(cur, args.tenant) else {}
    return schema, own, manifest, temps


def summarize(result):
    return {n: {k: v for k, v in r.items() if k not in ("imp", "miss")} for n, r in result.items()}


def cmd_plan(args):
    conn = connect(args.db_env)
    try:
        cur = conn.cursor()
        cur.execute("SET LOCAL statement_timeout = '120s'")
        schema, own, manifest, temps = prepare_target(cur, args)
        result, blockers, warnings = stage_and_classify(cur, conn, own, manifest, args.export, temps, args.allow_version_diff,
                                                        set(args.tables) if args.tables else None, args.skip_conflicts)
        cur.execute("SELECT current_database()")
        out = {"target_database": cur.fetchone()[0], "tenant_exists_in_target": bool(temps), "tables": summarize(result),
               "totals": {k: sum((r[k] or 0) for r in result.values())
                          for k in ("exported", "identical", "changed_in_target", "missing_in_target", "target_only", "skipped_dependents")},
               "shared_references_to_verify": manifest["shared_references"], "warnings": warnings, "blockers": blockers}
        print(json.dumps(out, indent=2))
        sys.exit(2 if blockers else 0)
    finally:
        conn.rollback()
        conn.close()


def repair_sequences(cur, own, names):
    _, sql = _psycopg()
    done = []
    for name in names:
        for col, seq in own.schema.tables[name]["serials"].items():
            cur.execute(sql.SQL("SELECT max({}) FROM {}").format(sql.Identifier(col), q(name)))
            mx = cur.fetchone()[0]
            if mx is None:
                continue
            cur.execute("SELECT last_value, is_called FROM " + seq)
            last, called = cur.fetchone()
            if mx > last or (mx == last and not called):
                cur.execute("SELECT setval(%s, %s, true)", (seq, mx))
                done.append(f"{name}.{col}")
    return done


def cmd_import(args):
    _, sql = _psycopg()
    started = time.monotonic()
    conn = connect(args.db_env)
    try:
        cur = conn.cursor()
        cur.execute("SET LOCAL statement_timeout = '300s'")
        cur.execute("SET LOCAL lock_timeout = '5s'")
        cur.execute("SELECT current_database()")
        dbname = cur.fetchone()[0]
        if args.apply and (args.confirm_db != dbname or args.confirm_tenant != args.tenant):
            raise RestoreError(f"--apply needs --confirm-db {dbname} --confirm-tenant {args.tenant}; nothing was changed")
        schema, own, manifest, temps = prepare_target(cur, args)
        result, blockers, warnings = stage_and_classify(cur, conn, own, manifest, args.export, temps, args.allow_version_diff,
                                                        set(args.tables) if args.tables else None, args.skip_conflicts)
        if blockers:
            print(json.dumps({"blockers": blockers, "warnings": warnings}, indent=2))
            raise RestoreError("blockers found; nothing was changed (run `plan` and resolve them)")
        inserted = {}
        for table in manifest["tables"]:
            name = table["name"]
            if name not in result:
                continue
            info = schema.tables[name]
            cols = table["columns"]
            cur.execute(sql.SQL(
                "INSERT INTO {t} ({cols}) OVERRIDING SYSTEM VALUE SELECT {icols} FROM {imp} i JOIN {miss} m ON {jm} "
                "ON CONFLICT DO NOTHING").format(
                t=q(name), cols=cols_sql(cols), icols=cols_sql(cols, "i"), imp=sql.Identifier(result[name]["imp"]),
                miss=sql.Identifier(result[name]["miss"]), jm=pk_join(info["pk"], "i", "m")))
            inserted[name] = cur.rowcount
            if inserted[name] != result[name]["missing_in_target"]:
                raise RestoreError(f"{name}: inserted {inserted[name]} rows but {result[name]['missing_in_target']} were planned "
                                   "(a concurrent write?); rolled back, nothing was changed")
        sequences = repair_sequences(cur, own, [t["name"] for t in manifest["tables"] if t["name"] in result])
        skipped_rows = {}
        for table in manifest["tables"]:
            name = table["name"]
            if name not in result:
                continue
            info = schema.tables[name]
            cur.execute(sql.SQL("SELECT {pk} FROM {imp} i WHERE NOT EXISTS (SELECT 1 FROM {t} t WHERE {j})").format(
                pk=cols_sql(info["pk"], "i"), imp=sql.Identifier(result[name]["imp"]), t=q(name), j=pk_join(info["pk"], "i", "t")))
            rows = [[str(v) for v in r] for r in cur.fetchall()]
            if rows:
                skipped_rows[name] = rows
        inserted_rows = {}
        for table in manifest["tables"]:
            name = table["name"]
            if name in result and inserted.get(name):
                cur.execute(sql.SQL("SELECT {pk} FROM {m}").format(pk=cols_sql(schema.tables[name]["pk"]), m=sql.Identifier(result[name]["miss"])))
                inserted_rows[name] = [[str(v) for v in r] for r in cur.fetchall()]
        if args.apply:
            fd = os.open(os.path.join(args.export, "inserted_rows.json"), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w") as fh:
                json.dump({"database": dbname, "tenant_id": args.tenant, "applied_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                           "note": "primary keys of the rows this import inserted; used by `rollback`", "tables": inserted_rows}, fh)
            fd = os.open(os.path.join(args.export, "skipped_rows.json"), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w") as fh:
                json.dump({"note": "rows of the export that were deliberately NOT restored (primary keys only); review by hand",
                           "tables": skipped_rows}, fh, indent=1)
            conn.commit()
            mode = "applied"
        else:
            conn.rollback()
            mode = "dry-run (rolled back)"
        print(json.dumps({"mode": mode, "database": dbname, "tenant_id": args.tenant, "inserted": inserted,
                          "total_inserted": sum(inserted.values()), "sequences_advanced": sequences,
                          "skipped_not_restored": sum(len(v) for v in skipped_rows.values()), "warnings": warnings,
                          "seconds": round(time.monotonic() - started, 2)}, indent=2))
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def cmd_rollback(args):
    """Delete exactly the rows a previous `import --apply` inserted (primary keys from inserted_rows.json)."""
    import csv
    _, sql = _psycopg()
    conn = connect(args.db_env)
    try:
        cur = conn.cursor()
        cur.execute("SET LOCAL lock_timeout = '5s'")
        cur.execute("SELECT current_database()")
        dbname = cur.fetchone()[0]
        path = os.path.join(args.export, "inserted_rows.json")
        if not os.path.exists(path):
            raise RestoreError(f"{path} not found: nothing to roll back (was the import applied from this export?)")
        with open(path) as fh:
            record = json.load(fh)
        if record["database"] != dbname or record["tenant_id"] != args.tenant:
            raise RestoreError(f"the import record is for database {record['database']} tenant {record['tenant_id']}, not {dbname} tenant {args.tenant}")
        if args.apply and (args.confirm_db != dbname or args.confirm_tenant != args.tenant):
            raise RestoreError(f"--apply needs --confirm-db {dbname} --confirm-tenant {args.tenant}; nothing was changed")
        schema = Schema(cur)
        own = Ownership(schema, excluded_set(args))
        deleted = {}
        for name in reversed(own.order):
            rows = record["tables"].get(name)
            if not rows:
                continue
            info = schema.tables[name]
            tmp = f"_rb_{len(deleted)}"
            cur.execute(sql.SQL("CREATE TEMP TABLE {} AS SELECT {} FROM {} WITH NO DATA").format(sql.Identifier(tmp), cols_sql(info["pk"]), q(name)))
            buf = io.StringIO()
            csv.writer(buf).writerows(rows)
            buf.seek(0)
            cur.copy_expert(sql.SQL("COPY {} ({}) FROM STDIN WITH (FORMAT csv)").format(sql.Identifier(tmp), cols_sql(info["pk"])).as_string(conn), buf)
            cur.execute("SAVEPOINT rb")
            try:
                cur.execute(sql.SQL("DELETE FROM {t} t USING {tmp} r WHERE {j}").format(t=q(name), tmp=sql.Identifier(tmp), j=pk_join(info["pk"], "r", "t")))
            except Exception as exc:
                raise RestoreError(f"cannot remove restored rows from {name}: newer rows depend on them ({type(exc).__name__}); "
                                   "nothing was changed. Resolve by hand (see the runbook).") from None
            deleted[name] = cur.rowcount
            if deleted[name] > len(rows):
                raise RestoreError(f"{name}: would delete more rows than were inserted; nothing was changed")
        if args.apply:
            conn.commit()
            mode = "rolled back (rows removed)"
        else:
            conn.rollback()
            mode = "dry-run (nothing removed)"
        print(json.dumps({"mode": mode, "database": dbname, "tenant_id": args.tenant, "removed": deleted,
                          "total_removed": sum(deleted.values()),
                          "note": "sequences are not lowered (harmless: gaps only)"}, indent=2))
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


# ── validate / fingerprint ──────────────────────────────────────────────────

def cmd_validate(args):
    _, sql = _psycopg()
    conn = connect(args.db_env)
    failures, checks = [], []
    skipped_by_design = 0
    try:
        cur = conn.cursor()
        cur.execute("SET LOCAL statement_timeout = '300s'")
        schema = Schema(cur)
        own = Ownership(schema, excluded_set(args))
        if not tenant_exists(cur, args.tenant):
            raise RestoreError(f"tenant {args.tenant} does not exist in the target")
        temps = materialize_owned(cur, own, args.tenant)

        def check(label, bad):
            checks.append({"check": label, "violations": bad})
            if bad:
                failures.append(f"{label}: {bad}")

        for name in own.order:  # 1. every owned row's references resolve
            for fk in schema.tables[name]["fks"]:
                cur.execute(sql.SQL(
                    "SELECT count(*) FROM {t} x JOIN {o} o ON {j} WHERE ({nn}) AND NOT (({cols}) IN (SELECT {pcols} FROM {p}))").format(
                    t=q(name), o=sql.Identifier(temps[name]), j=pk_join(schema.tables[name]["pk"], "x", "o"),
                    nn=sql.SQL(" AND ").join(sql.SQL("x.{} IS NOT NULL").format(sql.Identifier(c)) for c in fk["cols"]),
                    cols=cols_sql(fk["cols"], "x"), pcols=cols_sql(fk["pcols"]), p=q(fk["parent"])))
                check(f"orphan references {name}.{','.join(fk['cols'])} -> {fk['parent']}", cur.fetchone()[0])
        for name in own.order:  # 2. no owned row points at another tenant's row
            if own.kind[name] != "direct":
                continue
            for fk in schema.tables[name]["fks"]:
                if own.kind.get(fk["parent"]) == "direct":
                    cur.execute(sql.SQL(
                        "SELECT count(*) FROM {t} x JOIN {p} p ON ({pc}) = ({xc}) WHERE x.tenant_id = %s AND p.tenant_id IS NOT NULL AND p.tenant_id <> x.tenant_id").format(
                        t=q(name), p=q(fk["parent"]), pc=cols_sql(fk["pcols"], "p"), xc=cols_sql(fk["cols"], "x")), (args.tenant,))
                    check(f"cross-tenant reference {name}.{','.join(fk['cols'])} -> {fk['parent']}", cur.fetchone()[0])
        for name in own.order:  # 3. sequences are ahead of the data
            for col, seq in schema.tables[name]["serials"].items():
                cur.execute(sql.SQL("SELECT max({}) FROM {}").format(sql.Identifier(col), q(name)))
                mx = cur.fetchone()[0]
                if mx is None:
                    continue
                cur.execute("SELECT last_value, is_called FROM " + seq)
                last, called = cur.fetchone()
                check(f"sequence behind data {name}.{col}", 0 if (last > mx or (last == mx and called)) else 1)
        if args.export:  # 4. everything that was exported is present
            manifest = load_manifest(args.export)
            skipped = {}
            skipped_path = os.path.join(args.export, "skipped_rows.json")
            if os.path.exists(skipped_path):
                with open(skipped_path) as fh:
                    skipped = json.load(fh)["tables"]
            for i, table in enumerate(manifest["tables"]):
                name = table["name"]
                if name not in schema.tables:
                    check(f"exported table exists {name}", 1)
                    continue
                info = schema.tables[name]
                imp = f"_vimp_{i}"
                cur.execute(sql.SQL("CREATE TEMP TABLE {} AS SELECT {} FROM {} WITH NO DATA").format(
                    sql.Identifier(imp), cols_sql(info["pk"]), q(name)))
                _load_pks(cur, conn, sql, imp, info, table, os.path.join(args.export, table["file"]))
                cur.execute(sql.SQL("SELECT {pk} FROM {i} i WHERE NOT EXISTS (SELECT 1 FROM {t} t WHERE {j})").format(
                    pk=cols_sql(info["pk"], "i"), i=sql.Identifier(imp), t=q(name), j=pk_join(info["pk"], "i", "t")))
                absent = [[str(v) for v in r] for r in cur.fetchall()]
                unexplained = [r for r in absent if r not in skipped.get(name, [])]
                check(f"exported rows missing from target {name}", len(unexplained))
                if absent and not unexplained:
                    skipped_by_design += len(absent)
        report = {"tenant_id": args.tenant, "checks": len(checks), "failed": len(failures), "failures": failures,
                  "exported_rows_skipped_by_design_review_by_hand": skipped_by_design}
        print(json.dumps(report, indent=2))
        sys.exit(1 if failures else 0)
    finally:
        conn.rollback()
        conn.close()


def _load_pks(cur, conn, sql, imp, info, table, path):
    """Load only the primary-key columns of an export file into a temp table."""
    import csv
    pk_idx = [table["columns"].index(c) for c in info["pk"]]
    buf = io.StringIO()
    writer = csv.writer(buf)
    with open(path, newline="") as fh:
        reader = csv.reader(fh)
        next(reader)
        for row in reader:
            writer.writerow([row[i] for i in pk_idx])
    buf.seek(0)
    cur.copy_expert(sql.SQL("COPY {} ({}) FROM STDIN WITH (FORMAT csv)").format(
        sql.Identifier(imp), cols_sql(info["pk"])).as_string(conn), buf)


def cmd_fingerprint(args):
    _, sql = _psycopg()
    conn = connect(args.db_env)
    try:
        cur = conn.cursor()
        cur.execute("SET LOCAL statement_timeout = '300s'")
        schema = Schema(cur)
        own = Ownership(schema, excluded_set(args))
        temps = materialize_owned(cur, own, args.tenant) if tenant_exists(cur, args.tenant) else {}
        out = {"tenant_id": args.tenant, "tables": {}}
        for name, info in sorted(schema.tables.items()):
            if name == "alembic_version":
                continue
            pk = info["pk"] or info["columns"][:1]
            agg = sql.SQL("count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY {})), '')").format(cols_sql(pk, "x"))
            if name in temps:
                cur.execute(sql.SQL("SELECT {agg} FROM {t} x JOIN {o} o ON {j}").format(agg=agg, t=q(name), o=sql.Identifier(temps[name]), j=pk_join(pk, "x", "o")))
                tenant_rows = cur.fetchone()
                cur.execute(sql.SQL("SELECT {agg} FROM {t} x WHERE NOT EXISTS (SELECT 1 FROM {o} o WHERE {j})").format(agg=agg, t=q(name), o=sql.Identifier(temps[name]), j=pk_join(pk, "x", "o")))
                others = cur.fetchone()
            else:
                tenant_rows = (0, "")
                cur.execute(sql.SQL("SELECT {agg} FROM {t} x").format(agg=agg, t=q(name)))
                others = cur.fetchone()
            out["tables"][name] = {"tenant": {"rows": tenant_rows[0], "hash": tenant_rows[1]}, "others": {"rows": others[0], "hash": others[1]}}
        text = json.dumps(out, indent=1, sort_keys=True)
        if args.out:
            fd = os.open(args.out, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w") as fh:
                fh.write(text)
            print(json.dumps({"written": args.out, "tables": len(out["tables"])}))
        else:
            print(text)
    finally:
        conn.rollback()
        conn.close()


def cmd_compare(args):
    with open(args.before) as fh:
        before = json.load(fh)
    with open(args.after) as fh:
        after = json.load(fh)
    others_changed, tenant_changed = [], []
    for name in sorted(set(before["tables"]) | set(after["tables"])):
        b, a = before["tables"].get(name), after["tables"].get(name)
        if b is None or a is None or b["others"] != a["others"]:
            others_changed.append(name)
        if b is not None and a is not None and b["tenant"] != a["tenant"]:
            tenant_changed.append(name)
    out = {"tables_compared": len(after["tables"]), "other_tenants_changed": others_changed, "tenant_tables_changed": tenant_changed,
           "result": "PASS: nothing outside the tenant changed" if not others_changed else "FAIL: rows outside the tenant changed"}
    print(json.dumps(out, indent=2))
    sys.exit(1 if others_changed else 0)


# ── CLI ─────────────────────────────────────────────────────────────────────

def build_parser():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="command", required=True)

    def common(sp, env, tenant=True):
        sp.add_argument("--db-env", default=env, help=f"environment variable holding the connection string (default {env})")
        if tenant:
            sp.add_argument("--tenant", type=int, required=True, help="tenant id")
        sp.add_argument("--include-table", action="append", help="restore a table that is excluded by default (credentials/sessions): think first")

    sp = sub.add_parser("discover", help="describe the tenant's data (read-only)")
    common(sp, "SRC_DSN")
    sp.set_defaults(func=cmd_discover)
    sp = sub.add_parser("export", help="export the tenant's rows from a restored snapshot (read-only)")
    common(sp, "SRC_DSN")
    sp.add_argument("--out", required=True, help="new, empty, private directory for the export")
    sp.set_defaults(func=cmd_export)
    for name, fn, helptext in (("plan", cmd_plan, "classify an export against the target (writes nothing)"),
                               ("import", cmd_import, "insert the missing rows (dry-run unless --apply)")):
        sp = sub.add_parser(name, help=helptext)
        common(sp, "TARGET_DSN")
        sp.add_argument("--export", required=True)
        sp.add_argument("--allow-version-diff", action="store_true", help="accept a different alembic version when all columns match")
        sp.add_argument("--tables", nargs="+", help="restrict to these tables (default: all exported tables)")
        sp.add_argument("--skip-conflicts", action="store_true",
                        help="keep the target's row when a missing row would collide on a unique key, and skip rows that depend on skipped rows")
        if name == "import":
            sp.add_argument("--apply", action="store_true", help="commit; without it everything is rolled back")
            sp.add_argument("--confirm-db", help="name of the target database (required with --apply)")
            sp.add_argument("--confirm-tenant", type=int, help="tenant id again (required with --apply)")
        sp.set_defaults(func=fn)
    sp = sub.add_parser("rollback", help="remove exactly the rows a previous import --apply inserted (dry-run unless --apply)")
    common(sp, "TARGET_DSN")
    sp.add_argument("--export", required=True, help="the export directory that holds inserted_rows.json")
    sp.add_argument("--apply", action="store_true")
    sp.add_argument("--confirm-db")
    sp.add_argument("--confirm-tenant", type=int)
    sp.set_defaults(func=cmd_rollback)
    sp = sub.add_parser("validate", help="integrity checks on the tenant in the target (read-only)")
    common(sp, "TARGET_DSN")
    sp.add_argument("--export", help="also check that every exported row is present")
    sp.set_defaults(func=cmd_validate)
    sp = sub.add_parser("fingerprint", help="hash the tenant's rows and everyone else's rows per table (read-only)")
    common(sp, "TARGET_DSN")
    sp.add_argument("--out", help="write JSON to this private file instead of stdout")
    sp.set_defaults(func=cmd_fingerprint)
    sp = sub.add_parser("compare", help="compare two fingerprints")
    sp.add_argument("before")
    sp.add_argument("after")
    sp.set_defaults(func=cmd_compare)
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    try:
        args.func(args)
    except RestoreError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
