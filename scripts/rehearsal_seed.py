#!/usr/bin/env python3
"""Fill a THROWAWAY database with synthetic multi-tenant data, for restore rehearsals only.

Never run this against a real database: it refuses unless the target database is named `uniex_scratch`
(the name restore_to_scratch.sh gives its databases). All values are generated placeholders ("rehearsal.example"
addresses, counters, fixed words); nothing is copied from any real database.

It is driven by the schema, like tenant_restore.py: every table gets rows for every synthetic tenant, foreign keys
point at rows of the same tenant (or at shared reference rows), so the data exercises the same ownership paths a
real tenant has. Tables whose constraints it cannot satisfy are reported by name and skipped.

  TARGET_DSN=... python rehearsal_seed.py --phase seed     --tenants 101 102 103 --rows 4
  TARGET_DSN=... python rehearsal_seed.py --phase activity --tenants 101 102 103   # writes AFTER the snapshot
  TARGET_DSN=... python rehearsal_seed.py --phase incident --tenants 101           # the data loss to recover from
"""
import argparse
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tenant_restore as tr  # noqa: E402

counter = 1000


def nxt():
    global counter
    counter += 1
    return counter


def enum_labels(cur, type_name):
    cur.execute("SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = %s ORDER BY e.enumsortorder",
                (type_name.strip('"'),))
    return [r[0] for r in cur.fetchall()]


def value_for(cur, table, col, typ):
    n = nxt()
    t = typ.lower()
    if t.endswith("[]"):
        return "{}"
    if t in ("integer", "bigint", "smallint"):
        return n % 30000 if t == "smallint" else n
    if t.startswith("numeric") or t in ("double precision", "real"):
        return 1.5
    if t == "boolean":
        return False
    if t.startswith("timestamp"):
        return "2026-01-15 10:00:00"
    if t == "date":
        return "2026-01-15"
    if t.startswith("time"):
        return "10:00:00"
    if t in ("json", "jsonb"):
        return "{}"
    if t == "uuid":
        return f"00000000-0000-4000-8000-{n:012d}"
    if t == "bytea":
        return b"\x00"
    if t == "inet":
        return "10.0.0.1"
    if t == "interval":
        return "1 day"
    m = None
    import re
    m = re.match(r"character varying\((\d+)\)", t) or re.match(r"character\((\d+)\)", t)
    limit = int(m.group(1)) if m else 60
    if t in ("text", "character varying") or m:
        lc = col.lower()
        if "email" in lc:
            text = f"user{n}@rehearsal.example"
        elif lc == "role":
            text = "customer"
        elif lc in ("status", "payment_status"):
            text = "active"
        elif lc == "slug":
            text = f"rehearsal-{n}"
        elif "phone" in lc:
            text = f"+9100{n:08d}"
        else:
            text = f"{table}_{col}_{n}"
        return text[:limit]
    labels = enum_labels(cur, typ)
    if labels:
        return labels[0]
    return f"x{n}"[:limit]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tenants", type=int, nargs="+", default=[101, 102, 103])
    ap.add_argument("--rows", type=int, default=4, help="rows per owned table per tenant")
    ap.add_argument("--db-env", default="TARGET_DSN")
    ap.add_argument("--phase", choices=["seed", "activity", "incident"], default="seed")
    ap.add_argument("--keep", nargs="*", default=["tenants", "users"], help="incident: tables that survive (their rows stay)")
    args = ap.parse_args()
    conn = tr.connect(args.db_env)
    cur = conn.cursor()
    cur.execute("SELECT current_database()")
    if cur.fetchone()[0] != "uniex_scratch":
        raise SystemExit("refusing: this seeder only runs against a database named uniex_scratch")
    started = time.monotonic()
    schema = tr.Schema(cur)
    own = tr.Ownership(schema, set())  # nothing excluded: sessions etc. get rows too
    psycopg2, sql = tr._psycopg()

    cur.execute("""SELECT table_name, column_name, column_default IS NOT NULL OR is_identity = 'YES' OR is_generated = 'ALWAYS'
                   FROM information_schema.columns WHERE table_schema = 'public'""")
    has_default = {(t, c): d for t, c, d in cur.fetchall()}

    created = {}   # (table, tenant) -> [pk tuples];  tenant None = shared
    skipped = {}
    rr = {}        # round-robin counters so child rows spread over the parent rows

    def make_rows(name, tenant, how_many):
        info = schema.tables[name]
        fkcols = {c: fk for fk in info["fks"] for c in fk["cols"]}
        for _ in range(how_many):
            cols, vals = [], []
            fk_ok = True
            for col in info["columns"]:
                typ = info["types"][col]
                if col in info["serials"]:
                    continue
                if col == "tenant_id":
                    cols.append(col); vals.append(tenant); continue
                if col in fkcols:
                    fk = fkcols[col]
                    if len(fk["cols"]) != 1:
                        if info["notnull"][col]:
                            fk_ok = False
                        continue
                    pool = created.get((fk["parent"], tenant)) or created.get((fk["parent"], None)) or []
                    if fk["parent"] == "tenants":
                        cols.append(col); vals.append(tenant); continue
                    if not pool:
                        if info["notnull"][col]:
                            fk_ok = False
                        continue
                    rr[(name, col)] = rr.get((name, col), -1) + 1
                    pick = pool[rr[(name, col)] % len(pool)]
                    parent_pk = schema.tables[fk["parent"]]["pk"]
                    cols.append(col); vals.append(pick[parent_pk.index(fk["pcols"][0])] if fk["pcols"][0] in parent_pk else pick[0]); continue
                if has_default[(name, col)] and not info["notnull"][col]:
                    continue
                if not info["notnull"][col] and col not in info["pk"]:
                    continue
                if has_default[(name, col)]:
                    continue
                cols.append(col); vals.append(value_for(cur, name, col, typ))
            if not fk_ok:
                skipped[name] = skipped.get(name, "needs a parent row that does not exist")
                return
            cur.execute("SAVEPOINT s")
            try:
                ret = ", ".join(f'"{c}"' for c in info["pk"])
                stmt = sql.SQL("INSERT INTO {t} ({c}) VALUES ({v}) RETURNING " + ret).format(
                    t=tr.q(name), c=sql.SQL(", ").join(sql.Identifier(c) for c in cols), v=sql.SQL(", ").join(sql.Placeholder() * len(cols))) \
                    if cols else sql.SQL("INSERT INTO {t} DEFAULT VALUES RETURNING " + ret).format(t=tr.q(name))
                cur.execute(stmt, vals)
                created.setdefault((name, tenant), []).append(cur.fetchone())
                cur.execute("RELEASE SAVEPOINT s")
            except psycopg2.Error as exc:
                cur.execute("ROLLBACK TO SAVEPOINT s")
                skipped[name] = skipped.get(name, exc.pgerror.splitlines()[0][:90] if exc.pgerror else "insert failed")
                return

    if args.phase == "incident":
        deleted, kept_by_fk = {}, []
        for tid in args.tenants:
            temps = tr.materialize_owned(cur, own, tid)
            for name in reversed(own.order):
                if name in args.keep:
                    continue
                cur.execute("SAVEPOINT d")
                try:
                    pk = schema.tables[name]["pk"]
                    cur.execute(sql.SQL("DELETE FROM {t} WHERE ({pk}) IN (SELECT {pk} FROM {o})").format(
                        t=tr.q(name), pk=tr.cols_sql(pk), o=sql.Identifier(temps[name])))
                    deleted[name] = deleted.get(name, 0) + cur.rowcount
                    cur.execute("RELEASE SAVEPOINT d")
                except psycopg2.Error:
                    cur.execute("ROLLBACK TO SAVEPOINT d")
                    kept_by_fk.append(name)
        conn.commit()
        print(f"incident: deleted {sum(deleted.values())} rows from {len(deleted)} tables of tenant(s) {args.tenants}; "
              f"{len(kept_by_fk)} tables kept (still referenced)")
        return
    if args.phase == "activity":
        for tid in args.tenants:
            temps = tr.materialize_owned(cur, own, tid)
            for name in own.order:
                if own.kind[name] == "root":
                    continue
                cur.execute(sql.SQL("SELECT {pk} FROM {t} WHERE ({pk}) IN (SELECT {pk} FROM {o})").format(
                    pk=tr.cols_sql(schema.tables[name]["pk"]), t=tr.q(name), o=sql.Identifier(temps[name])))
                created[(name, tid)] = cur.fetchall()
        for name in own.order:
            if own.kind[name] == "root":
                continue
            for tid in args.tenants:
                make_rows(name, tid, 1)  # new rows, new ids: created after the snapshot
        cur.execute("UPDATE users SET full_name = 'edited after snapshot' WHERE tenant_id = ANY(%s)", (args.tenants,))
        conn.commit()
        print(f"activity: {sum(len(v) for k, v in created.items() if len(k) == 2 and k[0] != 'tenants')} rows now tracked; "
              f"new rows and user edits written for tenants {args.tenants}")
        return
    # tenants first, with chosen ids
    for tid in args.tenants:
        cur.execute("INSERT INTO tenants (id, company_name, slug, status, is_active) VALUES (%s, %s, %s, 'active', true)",
                    (tid, f"Rehearsal Tenant {tid}", f"rehearsal-{tid}"))
        created[("tenants", tid)] = [(tid,)]
    # dependency order over ALL tables (shared + owned)
    deps = {n: {fk["parent"] for fk in schema.tables[n]["fks"] if fk["parent"] != n} for n in schema.tables}
    order, done = [], set()
    while len(order) < len(deps):
        ready = sorted(n for n in deps if n not in done and deps[n] <= (done | {"tenants"}))
        if not ready:  # circular FKs between remaining tables: take them as they come
            ready = sorted(n for n in deps if n not in done)
        order.extend(ready)
        done.update(ready)
    seq_pk = {}
    for name in order:
        if name in ("tenants", "alembic_version"):
            continue
        if own.kind.get(name) is None:
            make_rows(name, None, 2)  # shared reference rows
        else:
            for tid in args.tenants:
                make_rows(name, tid, args.rows)
    import bcrypt
    pw = bcrypt.hashpw(b"Rehearsal#2026", bcrypt.gensalt()).decode()
    for tid in args.tenants:
        cur.execute("""UPDATE users SET email = %s, hashed_password = %s, role = 'admin', is_active = true, is_verified = true
                       WHERE id = (SELECT min(id) FROM users WHERE tenant_id = %s)""", (f"admin{tid}@rehearsal.example", pw, tid))
    conn.commit()
    per_table = {}
    for (name, tid), rows in created.items():
        if tid is not None and name != "tenants":
            per_table[name] = per_table.get(name, 0) + len(rows)
    print(f"seeded {len(args.tenants)} tenants; {len(per_table)} tables received tenant rows, "
          f"{sum(per_table.values())} tenant rows total, in {time.monotonic() - started:.1f}s")
    if skipped:
        print("tables skipped (constraints the generic seeder cannot satisfy): " + ", ".join(sorted(skipped)))
    conn.close()


if __name__ == "__main__":
    main()
