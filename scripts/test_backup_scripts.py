"""Tests for scripts/backup.sh and scripts/verify_backup.sh using a fake `docker` (no database, no real data).

Run: python -m unittest scripts/test_backup_scripts.py
"""
import os
import stat
import subprocess
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
FAKE_DOCKER = """#!/usr/bin/env bash
# fake docker: `docker exec <container> pg_dump ...` prints a tiny dump according to FAKE_MODE
case "$FAKE_MODE" in
  ok)        printf -- '-- PostgreSQL database dump\\nCREATE TABLE t (id int);\\n-- PostgreSQL database dump complete\\n' ;;
  truncated) printf -- '-- PostgreSQL database dump\\nCREATE TABLE t (id int);\\n' ;;
  fail)      echo 'pg_dump: error: connection failed' >&2; exit 1 ;;
esac
"""


class BackupScriptTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(lambda: __import__("shutil").rmtree(self.tmp, ignore_errors=True))
        self.bin = os.path.join(self.tmp, "bin")
        os.makedirs(self.bin)
        path = os.path.join(self.bin, "docker")
        with open(path, "w") as fh:
            fh.write(FAKE_DOCKER)
        os.chmod(path, 0o755)
        self.backups = os.path.join(self.tmp, "backups")

    def backup(self, mode, **env):
        e = dict(os.environ, PATH=f"{self.bin}:{os.environ['PATH']}", BACKUP_DIR=self.backups, FAKE_MODE=mode, **env)
        return subprocess.run(["bash", os.path.join(HERE, "backup.sh")], env=e, capture_output=True, text=True)

    def files(self, suffix=""):
        return sorted(f for f in os.listdir(self.backups) if f.endswith(suffix) and not f.startswith("."))

    def test_script_has_unix_line_endings(self):
        for name in ("backup.sh", "verify_backup.sh", "restore_to_scratch.sh", "tenant_restore.sh", "tenant_restore_stages.sh"):
            with open(os.path.join(HERE, name), "rb") as fh:
                self.assertNotIn(b"\r", fh.read(), f"{name} has CRLF line endings: bash cannot run it")

    def test_successful_backup_is_private_checksummed_and_reported(self):
        r = self.backup("ok")
        self.assertEqual(r.returncode, 0, r.stderr)
        dumps = self.files(".sql.gz")
        self.assertEqual(len(dumps), 2)  # core + superadmin
        for name in dumps:
            self.assertEqual(stat.S_IMODE(os.stat(os.path.join(self.backups, name)).st_mode), 0o600)
        self.assertEqual(len(self.files(".sha256")), 2)
        self.assertEqual(stat.S_IMODE(os.stat(self.backups).st_mode), 0o700)
        self.assertTrue(open(os.path.join(self.backups, "LAST_STATUS")).read().startswith("ok "))
        self.assertEqual([f for f in os.listdir(self.backups) if f.startswith(".")], [])

    def test_failed_dump_keeps_old_backups_and_reports_failure(self):
        self.assertEqual(self.backup("ok").returncode, 0)
        before = self.files()
        old = os.path.join(self.backups, self.files(".sql.gz")[0])
        os.utime(old, (time.time() - 30 * 86400,) * 2)       # old enough to be pruned after a clean run
        time.sleep(1.1)                                       # next run gets a different timestamp
        r = self.backup("fail")
        self.assertEqual(r.returncode, 1)
        self.assertTrue(open(os.path.join(self.backups, "LAST_STATUS")).read().startswith("FAILED "))
        self.assertTrue(set(before) <= set(self.files()), "a failed run must not delete older backups")
        self.assertEqual([f for f in os.listdir(self.backups) if f.startswith(".")], [])

    def test_truncated_dump_is_rejected(self):
        r = self.backup("truncated")
        self.assertEqual(r.returncode, 1)
        self.assertEqual(self.files(".sql.gz"), [])
        self.assertIn("incomplete", r.stderr)

    def test_retention_prunes_only_after_a_clean_run(self):
        self.assertEqual(self.backup("ok").returncode, 0)
        old = os.path.join(self.backups, self.files(".sql.gz")[0])
        os.utime(old, (time.time() - 30 * 86400,) * 2)
        time.sleep(1.1)
        self.assertEqual(self.backup("ok").returncode, 0)
        self.assertNotIn(os.path.basename(old), self.files())

    def verify(self, path, *extra):
        return subprocess.run(["bash", os.path.join(HERE, "verify_backup.sh"), path, *extra], capture_output=True, text=True)

    def test_verify_passes_a_good_backup_and_catches_problems(self):
        self.assertEqual(self.backup("ok", BACKUP_SKIP_SUPERADMIN="1").returncode, 0)
        good = os.path.join(self.backups, self.files(".sql.gz")[0])
        r = self.verify(good)
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn("RESULT: PASS", r.stdout)

        os.chmod(good, 0o644)                                 # readable by everyone: not acceptable
        self.assertEqual(self.verify(good).returncode, 1)
        os.chmod(good, 0o600)

        with open(good, "r+b") as fh:                         # flip a byte: checksum and gzip both notice
            fh.seek(12)
            byte = fh.read(1)
            fh.seek(12)
            fh.write(bytes([byte[0] ^ 0xFF]))
        r = self.verify(good)
        self.assertEqual(r.returncode, 1)
        self.assertIn("SHA-256 mismatch", r.stdout)

        os.unlink(good + ".sha256")
        self.assertEqual(self.verify(good).returncode, 1)     # no checksum file: fail


if __name__ == "__main__":
    unittest.main()
