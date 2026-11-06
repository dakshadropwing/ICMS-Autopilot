"""Tests for scripts/check_migrations.py. Run: python -m unittest scripts/test_check_migrations.py"""
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_migrations as cm  # noqa: E402

FULL = "\n".join(f"- [x] **{i}:** done" for i in cm.CHECKLIST)


class Checklist(unittest.TestCase):
    def test_complete(self):
        self.assertEqual(cm.checklist_problems(FULL), [])

    def test_na_with_reason_counts(self):
        body = FULL.replace("**Backfill batching:** done", "Backfill batching: N/A: no data change")
        self.assertEqual(cm.checklist_problems(body), [])

    def test_unticked_and_missing(self):
        body = FULL.replace("- [x] **Rollback safety", "- [ ] **Rollback safety")
        body = "\n".join(l for l in body.splitlines() if "Data validation" not in l)
        self.assertEqual(cm.checklist_problems(body), ["Data validation", "Rollback safety"])

    def test_empty_body(self):
        self.assertEqual(cm.checklist_problems(None), list(cm.CHECKLIST))


class Lint(unittest.TestCase):
    def lint(self, upgrade_body, header=""):
        return cm.lint_source(f"{header}\nimport sqlalchemy as sa\nfrom alembic import op\n"
                              f"def upgrade():\n{upgrade_body}\ndef downgrade():\n    op.drop_column('t', 'c')\n")

    def test_safe_expand(self):
        self.assertEqual(self.lint("    op.add_column('t', sa.Column('c', sa.String(), nullable=True))\n"
                                   "    op.add_column('t', sa.Column('d', sa.Integer(), nullable=False, server_default='0'))\n"
                                   "    op.create_table('n', sa.Column('id', sa.Integer()))"), [])

    def test_not_null_without_default(self):
        self.assertEqual(len(self.lint("    op.add_column('t', sa.Column('c', sa.String(), nullable=False))")), 1)

    def test_contract_operations_flagged_only_in_upgrade(self):
        for stmt in ("op.drop_column('t','c')", "op.drop_table('t')", "op.rename_table('a','b')",
                     "op.alter_column('t','c',nullable=False)", "op.alter_column('t','c',new_column_name='d')",
                     "op.execute('ALTER TABLE t DROP COLUMN c')", "op.execute('ALTER TABLE t ALTER c SET NOT NULL')"):
            self.assertEqual(len(self.lint(f"    {stmt}")), 1, stmt)

    def test_contract_marker_allows(self):
        self.assertEqual(self.lint("    op.drop_column('t','c')", header="# contract-phase: unused since 1.4, backfill validated"), [])
        self.assertEqual(len(self.lint("    op.drop_column('t','c')", header="# contract-phase:")), 1)

    def test_repo_expand_migration_is_clean(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        path = os.path.join(root, "backend/alembic/versions/y0073_tenant_maintenance.py")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                self.assertEqual(cm.lint_source(fh.read(), path), [])


class Detection(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.cwd = os.getcwd()
        os.chdir(self.dir.name)
        self.addCleanup(os.chdir, self.cwd)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "t@example.test")
        self.git("config", "user.name", "t")
        self.write("README.md", "x")
        self.commit("base")
        self.base = self.git("rev-parse", "HEAD").strip()

    def git(self, *args):
        return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout

    def write(self, path, text):
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        with open(path, "w") as fh:
            fh.write(text)

    def commit(self, msg):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", msg)

    def run_main(self, body):
        head = self.git("rev-parse", "HEAD").strip()
        os.environ["PR_BODY"] = body
        os.environ.pop("GITHUB_STEP_SUMMARY", None)
        return cm.main(["--base", self.base, "--head", head])

    def test_no_migration_change_is_ignored(self):
        self.write("docs/a.md", "x")
        self.commit("docs")
        self.assertEqual(cm.changed_migration_files(self.base, "HEAD"), [])
        self.assertEqual(self.run_main(""), 0)

    def test_migration_change_requires_checklist(self):
        self.write("backend/alembic/versions/y1_x.py", "def upgrade():\n    pass\n")
        self.write("superadmin-backend/alembic/versions/y2_x.py", "def upgrade():\n    pass\n")
        self.write("backend/app/other.py", "x = 1\n")
        self.commit("migrations")
        self.assertEqual(sorted(cm.changed_migration_files(self.base, "HEAD")),
                         ["backend/alembic/versions/y1_x.py", "superadmin-backend/alembic/versions/y2_x.py"])
        self.assertEqual(self.run_main(""), 1)
        self.assertEqual(self.run_main(FULL), 0)

    def test_unsafe_migration_fails_even_with_checklist(self):
        self.write("backend/alembic/versions/y1_x.py", "import sqlalchemy as sa\nfrom alembic import op\n"
                   "def upgrade():\n    op.add_column('t', sa.Column('c', sa.String(), nullable=False))\n")
        self.commit("unsafe")
        self.assertEqual(self.run_main(FULL), 1)


if __name__ == "__main__":
    unittest.main()
