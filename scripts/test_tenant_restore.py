"""Tests for scripts/tenant_restore.py.

Run (pure tests only):            python -m unittest scripts/test_tenant_restore.py
Run with PostgreSQL integration:  TEST_POSTGRES_ADMIN_DSN=postgresql://user:pw@host:5432/postgres \\
                                      python -m unittest scripts/test_tenant_restore.py
The integration tests create and drop two throwaway databases (tr_test_src, tr_test_tgt) on that server: point the
variable at a disposable PostgreSQL only (the runbook uses restore_to_scratch.sh). They need psycopg2, so inside the
backend image:  scripts/tenant_restore.sh does not apply here; use `docker run ... uniex-backend:latest python -m unittest`.
No test touches a real tenant database or prints row data.
"""
import contextlib
import io
import json
import os
import re
import stat
import sys
import tempfile
import unittest
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tenant_restore as tr  # noqa: E402

ADMIN_DSN = os.environ.get("TEST_POSTGRES_ADMIN_DSN")


def fake_schema(tables, alembic="rev1"):
    """Build a Schema-like object from {name: {"cols": [...], "pk": [...], "fks": [(cols, parent, pcols)]}}."""
    schema = SimpleNamespace(alembic=alembic, tables={})
    for name, t in tables.items():
        schema.tables[name] = {
            "columns": t["cols"], "types": {c: "integer" for c in t["cols"]}, "notnull": {c: False for c in t["cols"]},
            "pk": t.get("pk", ["id"]), "uniques": [], "partial_uniques": 0, "serials": {},
            "fks": [{"name": f"fk_{name}_{i}", "cols": c, "parent": p, "pcols": pc} for i, (c, p, pc) in enumerate(t.get("fks", []))],
        }
    schema.fingerprint = lambda: "x"
    return schema


class OwnershipTests(unittest.TestCase):
    def schema(self):
        return fake_schema({
            "tenants": {"cols": ["id"]},
            "plans": {"cols": ["id"]},
            "users": {"cols": ["id", "tenant_id"], "fks": [(["tenant_id"], "tenants", ["id"])]},
            "shipments": {"cols": ["id", "tenant_id", "user_id"], "fks": [(["user_id"], "users", ["id"])]},
            "tracking_events": {"cols": ["id", "shipment_id"], "fks": [(["shipment_id"], "shipments", ["id"])]},
            "event_notes": {"cols": ["id", "event_id"], "fks": [(["event_id"], "tracking_events", ["id"])]},
            "refresh_tokens": {"cols": ["id", "user_id"], "fks": [(["user_id"], "users", ["id"])]},
            "rate_cards": {"cols": ["id", "plan_id"], "fks": [(["plan_id"], "plans", ["id"])]},
            "user_security_preferences": {"cols": ["user_id"], "pk": ["user_id"]},
            "system_announcements": {"cols": ["id", "target_tenant_id"]},
        })

    def test_kinds_order_and_shared_data(self):
        own = tr.Ownership(self.schema(), tr.EXCLUDED_DEFAULT)
        self.assertEqual(own.kind["tenants"], "root")
        self.assertEqual({n for n, k in own.kind.items() if k == "direct"}, {"users", "shipments"})
        self.assertEqual({n for n, k in own.kind.items() if k == "fk"}, {"tracking_events", "event_notes"})  # two levels deep
        self.assertEqual({n for n, k in own.kind.items() if k == "soft"}, {"user_security_preferences", "system_announcements"})
        self.assertEqual(own.shared, ["plans", "rate_cards"])           # reachable only from shared data: never exported
        self.assertNotIn("refresh_tokens", own.kind)                    # credentials are excluded by default
        order = own.order
        for parent, child in (("tenants", "users"), ("users", "shipments"), ("shipments", "tracking_events"),
                              ("tracking_events", "event_notes"), ("users", "user_security_preferences")):
            self.assertLess(order.index(parent), order.index(child))

    def test_included_table_follows_foreign_key(self):
        own = tr.Ownership(self.schema(), set())
        self.assertEqual(own.kind["refresh_tokens"], "fk")

    def test_shared_references_listed(self):
        schema = self.schema()
        schema.tables["shipments"]["fks"].append({"name": "f", "cols": ["plan_id"], "parent": "plans", "pcols": ["id"]})
        schema.tables["shipments"]["columns"].append("plan_id")
        own = tr.Ownership(schema, tr.EXCLUDED_DEFAULT)
        self.assertEqual(own.shared_refs(), {"plans": ["shipments.plan_id"]})

    def test_table_without_primary_key_is_refused(self):
        schema = self.schema()
        schema.tables["shipments"]["pk"] = []
        with self.assertRaises(tr.RestoreError):
            tr.Ownership(schema, tr.EXCLUDED_DEFAULT)

    def test_cycles_and_self_references_are_refused(self):
        schema = self.schema()
        schema.tables["users"]["fks"].append({"name": "f", "cols": ["id"], "parent": "shipments", "pcols": ["id"]})
        with self.assertRaises(tr.RestoreError):
            tr.Ownership(schema, tr.EXCLUDED_DEFAULT)
        schema = self.schema()
        schema.tables["users"]["fks"].append({"name": "f", "cols": ["id"], "parent": "users", "pcols": ["id"]})
        with self.assertRaises(tr.RestoreError):
            tr.Ownership(schema, tr.EXCLUDED_DEFAULT)

    def test_not_a_uniex_database(self):
        with self.assertRaises(tr.RestoreError):
            tr.Ownership(fake_schema({"users": {"cols": ["id"]}}), set())


class CompareTests(unittest.TestCase):
    def write(self, data):
        fd, path = tempfile.mkstemp(suffix=".json")
        with os.fdopen(fd, "w") as fh:
            json.dump(data, fh)
        self.addCleanup(os.unlink, path)
        return path

    def run_compare(self, before, after):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), self.assertRaises(SystemExit) as cm:
            tr.cmd_compare(SimpleNamespace(before=self.write(before), after=self.write(after)))
        return cm.exception.code, json.loads(out.getvalue())

    def test_other_tenants_unchanged_passes_and_changes_fail(self):
        base = {"tables": {"a": {"tenant": {"rows": 1, "hash": "h"}, "others": {"rows": 5, "hash": "o"}}}}
        changed_tenant = {"tables": {"a": {"tenant": {"rows": 9, "hash": "z"}, "others": {"rows": 5, "hash": "o"}}}}
        changed_others = {"tables": {"a": {"tenant": {"rows": 1, "hash": "h"}, "others": {"rows": 6, "hash": "p"}}}}
        code, out = self.run_compare(base, changed_tenant)
        self.assertEqual((code, out["other_tenants_changed"], out["tenant_tables_changed"]), (0, [], ["a"]))
        code, out = self.run_compare(base, changed_others)
        self.assertEqual((code, out["other_tenants_changed"]), (1, ["a"]))


MINI_SCHEMA = """
CREATE TABLE alembic_version (version_num varchar(32) PRIMARY KEY);
CREATE TABLE plans (id serial PRIMARY KEY, name text UNIQUE);
CREATE TABLE tenants (id serial PRIMARY KEY, name text, plan_id int REFERENCES plans(id));
CREATE TABLE users (id serial PRIMARY KEY, tenant_id int NOT NULL REFERENCES tenants(id), email text UNIQUE, full_name text);
CREATE TABLE shipments (id serial PRIMARY KEY, tenant_id int NOT NULL REFERENCES tenants(id),
                        user_id int REFERENCES users(id), ref text, UNIQUE (tenant_id, ref));
CREATE TABLE tracking_events (id serial PRIMARY KEY, shipment_id int NOT NULL REFERENCES shipments(id), note text);
CREATE TABLE refresh_tokens (id serial PRIMARY KEY, user_id int REFERENCES users(id), token text);
CREATE TABLE user_security_preferences (user_id int PRIMARY KEY, strict boolean);
CREATE TABLE system_announcements (id serial PRIMARY KEY, target_tenant_id int, title text);
"""

SEED = """
INSERT INTO alembic_version VALUES ('rev1');
INSERT INTO plans (name) VALUES ('basic');
INSERT INTO tenants (id, name, plan_id) VALUES (1, 'tenant one', 1), (2, 'tenant two', 1);
INSERT INTO users (id, tenant_id, email, full_name) VALUES (10, 1, 'a1@x.test', 'A1'), (11, 1, 'a2@x.test', 'A2'), (20, 2, 'b1@x.test', 'B1');
INSERT INTO shipments (id, tenant_id, user_id, ref) VALUES (100, 1, 10, 'S-1'), (101, 1, 11, 'S-2'), (200, 2, 20, 'S-9');
INSERT INTO tracking_events (id, shipment_id, note) VALUES (1000, 100, 'e1'), (1001, 100, 'e2'), (1002, 101, 'e3'), (2000, 200, 'x1');
INSERT INTO refresh_tokens (user_id, token) VALUES (10, 'secret-token'), (20, 'other-secret');
INSERT INTO user_security_preferences VALUES (10, true), (20, false);
INSERT INTO system_announcements (target_tenant_id, title) VALUES (1, 'for one'), (2, 'for two'), (NULL, 'global');
SELECT setval('users_id_seq', 20); SELECT setval('shipments_id_seq', 200); SELECT setval('tracking_events_id_seq', 2000);
SELECT setval('system_announcements_id_seq', 3);
"""


@unittest.skipUnless(ADMIN_DSN, "needs a disposable PostgreSQL: set TEST_POSTGRES_ADMIN_DSN")
class IntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import psycopg2
        cls.psycopg2 = psycopg2
        cls.admin = psycopg2.connect(ADMIN_DSN)
        cls.admin.autocommit = True
        for db in ("tr_test_src", "tr_test_tgt"):
            with cls.admin.cursor() as cur:
                cur.execute(f"DROP DATABASE IF EXISTS {db}")
                cur.execute(f"CREATE DATABASE {db}")
        cls.dsn = {db: re.sub(r"/[^/?]+(\?|$)", rf"/{db}\1", ADMIN_DSN, count=1) for db in ("tr_test_src", "tr_test_tgt")}

    @classmethod
    def tearDownClass(cls):
        for db in ("tr_test_src", "tr_test_tgt"):
            with cls.admin.cursor() as cur:
                cur.execute(f"DROP DATABASE IF EXISTS {db} WITH (FORCE)")
        cls.admin.close()

    def setUp(self):
        for db in ("tr_test_src", "tr_test_tgt"):
            conn = self.psycopg2.connect(self.dsn[db])
            conn.autocommit = True
            with conn.cursor() as cur:
                cur.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
                cur.execute(MINI_SCHEMA)
                cur.execute(SEED)
            conn.close()
        os.environ["SRC_DSN"], os.environ["TARGET_DSN"] = self.dsn["tr_test_src"], self.dsn["tr_test_tgt"]
        self.tmp = tempfile.mkdtemp()
        self.export = os.path.join(self.tmp, "export")
        self.addCleanup(lambda: __import__("shutil").rmtree(self.tmp, ignore_errors=True))

    # -- helpers ---------------------------------------------------------
    def sql(self, target, text, params=None, fetch=False):
        conn = self.psycopg2.connect(self.dsn[target])
        try:
            with conn.cursor() as cur:
                cur.execute(text, params)
                rows = cur.fetchall() if fetch else None
            conn.commit()
            return rows
        finally:
            conn.close()

    def run_tool(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                code = tr.main(list(argv))
            except SystemExit as exc:
                code = exc.code
        text = out.getvalue()
        try:
            data = json.loads(text) if text.strip() else None
        except ValueError:
            data = None
        return code or 0, data, err.getvalue()

    def export_tenant(self, tenant=1):
        code, data, err = self.run_tool("export", "--tenant", str(tenant), "--out", self.export)
        self.assertEqual(code, 0, err)
        return data

    def tenant1_incident(self):
        """Tenant 1 loses its shipments and events; tenant 2 is untouched."""
        self.sql("tr_test_tgt", "DELETE FROM tracking_events WHERE shipment_id IN (100, 101); DELETE FROM shipments WHERE tenant_id = 1;"
                                "DELETE FROM user_security_preferences WHERE user_id = 10; DELETE FROM system_announcements WHERE target_tenant_id = 1")

    def counts(self, target, tenant):
        return {
            "users": self.sql(target, "SELECT count(*) FROM users WHERE tenant_id=%s", (tenant,), True)[0][0],
            "shipments": self.sql(target, "SELECT count(*) FROM shipments WHERE tenant_id=%s", (tenant,), True)[0][0],
            "events": self.sql(target, "SELECT count(*) FROM tracking_events e JOIN shipments s ON s.id=e.shipment_id WHERE s.tenant_id=%s", (tenant,), True)[0][0],
        }

    def fingerprint(self, tenant, name):
        path = os.path.join(self.tmp, name)
        code, _, err = self.run_tool("fingerprint", "--tenant", str(tenant), "--out", path)
        self.assertEqual(code, 0, err)
        return path

    # -- export ----------------------------------------------------------
    def test_export_is_private_complete_and_excludes_credentials_and_other_tenants(self):
        data = self.export_tenant()
        self.assertEqual(stat.S_IMODE(os.stat(self.export).st_mode), 0o700)
        names = os.listdir(self.export)
        for f in names:
            self.assertEqual(stat.S_IMODE(os.stat(os.path.join(self.export, f)).st_mode), 0o600, f)
        manifest = json.load(open(os.path.join(self.export, "manifest.json")))
        tables = {t["name"]: t for t in manifest["tables"]}
        self.assertEqual(set(tables), {"tenants", "users", "shipments", "tracking_events", "user_security_preferences", "system_announcements"})
        self.assertEqual({n: t["rows"] for n, t in tables.items()},
                         {"tenants": 1, "users": 2, "shipments": 2, "tracking_events": 3, "user_security_preferences": 1, "system_announcements": 1})
        blob = "".join(open(os.path.join(self.export, f)).read() for f in names)
        self.assertNotIn("secret-token", blob)       # refresh_tokens are never exported
        self.assertNotIn("b1@x.test", blob)          # nothing of tenant 2
        self.assertNotIn("global", blob)             # the NULL-target announcement is shared, not the tenant's
        self.assertEqual(data["total_rows"], 10)
        self.assertEqual(manifest["shared_references"], {"plans": ["tenants.plan_id"]})
        code, _, err = self.run_tool("export", "--tenant", "1", "--out", self.export)   # never mix exports
        self.assertEqual(code, 1)

    def test_unknown_tenant_is_an_error(self):
        code, _, err = self.run_tool("export", "--tenant", "999", "--out", self.export)
        self.assertEqual(code, 1)
        self.assertIn("does not exist", err)

    # -- plan / import ---------------------------------------------------
    def test_restore_after_incident_inserts_only_missing_rows_and_leaves_other_tenants_alone(self):
        self.export_tenant()
        self.tenant1_incident()
        self.sql("tr_test_tgt", "UPDATE users SET full_name = 'edited later' WHERE id = 10")           # changed after the backup
        self.sql("tr_test_tgt", "INSERT INTO shipments (id, tenant_id, user_id, ref) VALUES (300, 1, 10, 'S-NEW')")  # created after
        self.sql("tr_test_tgt", "UPDATE users SET full_name = 'tenant two moved on' WHERE id = 20")      # other tenant's own writes
        before = self.fingerprint(1, "before.json")

        code, plan, err = self.run_tool("plan", "--tenant", "1", "--export", self.export)
        self.assertEqual(code, 0, err)
        t = plan["tables"]
        self.assertEqual((t["users"]["changed_in_target"], t["users"]["identical"], t["users"]["missing_in_target"]), (1, 1, 0))
        self.assertEqual((t["shipments"]["missing_in_target"], t["shipments"]["target_only"]), (2, 1))
        self.assertEqual(t["tracking_events"]["missing_in_target"], 3)
        self.assertEqual(self.counts("tr_test_tgt", 1)["shipments"], 1)                                   # plan changed nothing

        code, dry, err = self.run_tool("import", "--tenant", "1", "--export", self.export)
        self.assertEqual(code, 0, err)
        self.assertEqual((dry["mode"], dry["total_inserted"]), ("dry-run (rolled back)", 7))
        self.assertEqual(self.counts("tr_test_tgt", 1)["shipments"], 1)                                   # dry-run changed nothing

        code, _, err = self.run_tool("import", "--tenant", "1", "--export", self.export, "--apply")
        self.assertEqual(code, 1)                                                                          # confirmations required
        code, applied, err = self.run_tool("import", "--tenant", "1", "--export", self.export, "--apply",
                                           "--confirm-db", "tr_test_tgt", "--confirm-tenant", "1")
        self.assertEqual(code, 0, err)
        self.assertEqual(applied["total_inserted"], 7)
        self.assertEqual(self.counts("tr_test_tgt", 1), {"users": 2, "shipments": 3, "events": 3})
        self.assertEqual(self.sql("tr_test_tgt", "SELECT full_name FROM users WHERE id = 10", fetch=True)[0][0], "edited later")  # not overwritten
        self.assertEqual(self.sql("tr_test_tgt", "SELECT count(*) FROM shipments WHERE id = 300", fetch=True)[0][0], 1)           # kept
        after = self.fingerprint(1, "after.json")
        code, cmp_out, _ = self.run_tool("compare", before, after)
        self.assertEqual((code, cmp_out["other_tenants_changed"]), (0, []))
        self.assertEqual(self.sql("tr_test_tgt", "SELECT full_name FROM users WHERE id = 20", fetch=True)[0][0], "tenant two moved on")

        code, report, err = self.run_tool("validate", "--tenant", "1", "--export", self.export)
        self.assertEqual((code, report["failed"]), (0, 0), report)
        code, again, _ = self.run_tool("import", "--tenant", "1", "--export", self.export, "--apply",
                                       "--confirm-db", "tr_test_tgt", "--confirm-tenant", "1")
        self.assertEqual((code, again["total_inserted"]), (0, 0))                                          # idempotent

    def test_sequences_are_advanced_past_restored_ids(self):
        self.export_tenant()
        self.sql("tr_test_tgt", "DELETE FROM refresh_tokens; DELETE FROM tracking_events; DELETE FROM shipments; DELETE FROM user_security_preferences;"
                                "DELETE FROM system_announcements; DELETE FROM users; DELETE FROM tenants; DELETE FROM plans;"
                                "SELECT setval('plans_id_seq', 1, false); INSERT INTO plans (name) VALUES ('basic'); SELECT setval('shipments_id_seq', 1, false);"
                                "SELECT setval('tracking_events_id_seq', 1, false); SELECT setval('users_id_seq', 1, false)")
        code, out, err = self.run_tool("import", "--tenant", "1", "--export", self.export, "--apply", "--confirm-db", "tr_test_tgt", "--confirm-tenant", "1")
        self.assertEqual(code, 0, err)
        self.assertEqual(self.sql("tr_test_tgt", "SELECT nextval('shipments_id_seq')", fetch=True)[0][0], 102)   # max restored id was 101
        self.assertEqual(self.sql("tr_test_tgt", "SELECT nextval('users_id_seq')", fetch=True)[0][0], 12)
        self.assertGreaterEqual(len(out["sequences_advanced"]), 3)
        code, report, _ = self.run_tool("validate", "--tenant", "1", "--export", self.export)
        self.assertEqual(code, 0, report)

    def test_rollback_removes_exactly_the_inserted_rows(self):
        self.export_tenant()
        self.tenant1_incident()
        self.sql("tr_test_tgt", "INSERT INTO shipments (id, tenant_id, user_id, ref) VALUES (300, 1, 10, 'S-NEW')")
        before = self.fingerprint(1, "pre_import.json")
        code, _, err = self.run_tool("import", "--tenant", "1", "--export", self.export, "--apply", "--confirm-db", "tr_test_tgt", "--confirm-tenant", "1")
        self.assertEqual(code, 0, err)
        self.assertEqual(self.counts("tr_test_tgt", 1)["shipments"], 3)
        code, dry, err = self.run_tool("rollback", "--tenant", "1", "--export", self.export)
        self.assertEqual((code, dry["total_removed"]), (0, 7), err)
        self.assertEqual(self.counts("tr_test_tgt", 1)["shipments"], 3)                       # dry-run removed nothing
        code, _, err = self.run_tool("rollback", "--tenant", "1", "--export", self.export, "--apply")
        self.assertEqual(code, 1)                                                              # needs the confirmations
        code, out, err = self.run_tool("rollback", "--tenant", "1", "--export", self.export, "--apply",
                                       "--confirm-db", "tr_test_tgt", "--confirm-tenant", "1")
        self.assertEqual((code, out["total_removed"]), (0, 7), err)
        after = self.fingerprint(1, "post_rollback.json")
        code, cmp_out, _ = self.run_tool("compare", before, after)
        self.assertEqual((code, cmp_out["other_tenants_changed"], cmp_out["tenant_tables_changed"]), (0, [], []))  # back to the pre-import state
        self.assertEqual(self.sql("tr_test_tgt", "SELECT count(*) FROM shipments WHERE id = 300", fetch=True)[0][0], 1)  # newer row untouched

    def test_rollback_refuses_when_newer_rows_depend_on_restored_rows(self):
        self.export_tenant()
        self.tenant1_incident()
        code, _, err = self.run_tool("import", "--tenant", "1", "--export", self.export, "--apply", "--confirm-db", "tr_test_tgt", "--confirm-tenant", "1")
        self.assertEqual(code, 0, err)
        self.sql("tr_test_tgt", "INSERT INTO tracking_events (shipment_id, note) VALUES (100, 'written after the restore')")
        code, _, err = self.run_tool("rollback", "--tenant", "1", "--export", self.export, "--apply", "--confirm-db", "tr_test_tgt", "--confirm-tenant", "1")
        self.assertEqual(code, 1)
        self.assertIn("newer rows depend", err)
        self.assertEqual(self.counts("tr_test_tgt", 1)["shipments"], 2)                       # nothing was changed

    def test_rollback_needs_a_matching_import_record(self):
        self.export_tenant()
        code, _, err = self.run_tool("rollback", "--tenant", "1", "--export", self.export)
        self.assertEqual(code, 1)
        self.assertIn("nothing to roll back", err)

    def test_unique_conflict_blocks_by_default_and_is_skipped_with_flag(self):
        self.export_tenant()
        self.tenant1_incident()
        self.sql("tr_test_tgt", "INSERT INTO shipments (id, tenant_id, user_id, ref) VALUES (300, 1, 10, 'S-1')")  # same ref, new id
        code, plan, _ = self.run_tool("plan", "--tenant", "1", "--export", self.export)
        self.assertEqual(code, 2)
        self.assertTrue(any("unique key" in b for b in plan["blockers"]))
        code, out, err = self.run_tool("import", "--tenant", "1", "--export", self.export, "--apply", "--confirm-db", "tr_test_tgt", "--confirm-tenant", "1")
        self.assertEqual(code, 1)
        self.assertEqual(self.counts("tr_test_tgt", 1)["shipments"], 1)                                    # nothing was applied

        code, plan, err = self.run_tool("plan", "--tenant", "1", "--export", self.export, "--skip-conflicts")
        self.assertEqual(code, 0, err)
        self.assertEqual(plan["tables"]["shipments"]["missing_in_target"], 1)                              # only S-2 comes back
        self.assertEqual(plan["tables"]["tracking_events"]["skipped_dependents"], 2)                       # events of the skipped shipment
        code, out, err = self.run_tool("import", "--tenant", "1", "--export", self.export, "--skip-conflicts", "--apply",
                                       "--confirm-db", "tr_test_tgt", "--confirm-tenant", "1")
        self.assertEqual(code, 0, err)
        skipped = json.load(open(os.path.join(self.export, "skipped_rows.json")))["tables"]
        self.assertEqual(skipped["shipments"], [["100"]])
        self.assertEqual(len(skipped["tracking_events"]), 2)
        code, report, _ = self.run_tool("validate", "--tenant", "1", "--export", self.export)
        self.assertEqual((code, report["failed"], report["exported_rows_skipped_by_design_review_by_hand"]), (0, 0, 3), report)
        self.assertEqual(self.sql("tr_test_tgt", "SELECT id FROM shipments WHERE ref='S-1'", fetch=True), [(300,)])  # the target's row won

    def test_missing_shared_reference_blocks(self):
        self.export_tenant()
        self.sql("tr_test_tgt", "DELETE FROM refresh_tokens; DELETE FROM tracking_events; DELETE FROM shipments; DELETE FROM user_security_preferences;"
                                "DELETE FROM system_announcements; DELETE FROM users; DELETE FROM tenants; DELETE FROM plans")
        code, plan, _ = self.run_tool("plan", "--tenant", "1", "--export", self.export)
        self.assertEqual(code, 2)
        self.assertTrue(any("plans" in b and "shared table" in b for b in plan["blockers"]), plan["blockers"])

    def test_schema_and_version_mismatch_block(self):
        self.export_tenant()
        self.sql("tr_test_tgt", "UPDATE alembic_version SET version_num = 'rev2'")
        code, plan, _ = self.run_tool("plan", "--tenant", "1", "--export", self.export)
        self.assertEqual(code, 2)
        self.assertTrue(any("schema version differs" in b for b in plan["blockers"]))
        code, plan, _ = self.run_tool("plan", "--tenant", "1", "--export", self.export, "--allow-version-diff")
        self.assertEqual(code, 0)
        self.assertTrue(any("schema version differs" in w for w in plan["warnings"]))
        self.sql("tr_test_tgt", "ALTER TABLE shipments DROP COLUMN ref CASCADE")
        code, plan, _ = self.run_tool("plan", "--tenant", "1", "--export", self.export, "--allow-version-diff")
        self.assertEqual(code, 2)
        self.assertTrue(any("shipments.ref" in b for b in plan["blockers"]))

    def test_tampered_export_is_rejected(self):
        self.export_tenant()
        with open(os.path.join(self.export, "users.csv"), "a") as fh:
            fh.write("999,1,evil@x.test,Evil\n")
        code, _, err = self.run_tool("plan", "--tenant", "1", "--export", self.export)
        self.assertEqual(code, 1)
        self.assertIn("checksum mismatch", err)

    def test_export_for_another_tenant_is_refused(self):
        self.export_tenant(1)
        code, _, err = self.run_tool("plan", "--tenant", "2", "--export", self.export)
        self.assertEqual(code, 1)
        self.assertIn("not 2", err)

    def test_concurrent_write_between_plan_and_insert_rolls_everything_back(self):
        self.export_tenant()
        self.tenant1_incident()
        original = tr.stage_and_classify

        def racing(*a, **kw):
            result = original(*a, **kw)
            # another session recreates shipment 100 after the plan was computed but before the INSERT
            self.sql("tr_test_tgt", "INSERT INTO shipments (id, tenant_id, user_id, ref) VALUES (100, 1, 10, 'RACE')")
            return result

        tr.stage_and_classify = racing
        try:
            code, _, err = self.run_tool("import", "--tenant", "1", "--export", self.export, "--apply",
                                         "--confirm-db", "tr_test_tgt", "--confirm-tenant", "1")
        finally:
            tr.stage_and_classify = original
        self.assertEqual(code, 1)
        self.assertIn("rolled back", err)
        self.assertEqual(self.sql("tr_test_tgt", "SELECT ref FROM shipments WHERE id = 100", fetch=True), [("RACE",)])   # newer data kept
        self.assertEqual(self.sql("tr_test_tgt", "SELECT count(*) FROM tracking_events WHERE shipment_id IN (100,101)", fetch=True)[0][0], 0)

    # -- validate --------------------------------------------------------
    def test_validate_detects_cross_tenant_reference(self):
        self.sql("tr_test_tgt", "UPDATE shipments SET user_id = 20 WHERE id = 100")      # tenant 1 shipment points at tenant 2's user
        code, report, _ = self.run_tool("validate", "--tenant", "1")
        self.assertEqual(code, 1)
        self.assertTrue(any("cross-tenant reference shipments.user_id" in f for f in report["failures"]), report["failures"])

    def test_validate_detects_sequence_behind_data(self):
        self.sql("tr_test_tgt", "SELECT setval('shipments_id_seq', 5)")
        code, report, _ = self.run_tool("validate", "--tenant", "1")
        self.assertEqual(code, 1)
        self.assertTrue(any("sequence behind data shipments.id" in f for f in report["failures"]))

    def test_validate_detects_missing_exported_rows(self):
        self.export_tenant()
        self.tenant1_incident()
        code, report, _ = self.run_tool("validate", "--tenant", "1", "--export", self.export)
        self.assertEqual(code, 1)
        self.assertTrue(any("exported rows missing from target shipments" in f for f in report["failures"]))

    def test_discover_reports_counts_only(self):
        code, report, err = self.run_tool("discover", "--tenant", "1")
        self.assertEqual(code, 0, err)
        self.assertEqual(report["total_rows"], 10)
        self.assertNotIn("a1@x.test", json.dumps(report))


if __name__ == "__main__":
    unittest.main()
