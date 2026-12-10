"""Tests for scripts/check_no_payload.py. Run: python3 -m unittest scripts/test_check_no_payload.py"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_no_payload as cnp  # noqa: E402


class PayloadGuardTests(unittest.TestCase):
    def test_allows_clean_files(self):
        entries = [
            ("apps/admin/postcss.config.mjs", b'export default { plugins: { "@tailwindcss/postcss": {} } };\n'),
            ("apps/unified-portal/public/admin/fonts/FontAwesome.woff2", b"\x00\x01fontbytes"),
            ("apps/admin/package.json", b'{"scripts":{"dev":"next dev -p 3001"}}'),
            (".vscode/settings.json", b'{"editor.tabSize": 2}'),
        ]
        self.assertEqual(cnp.check_entries(entries), [])

    def test_rejects_vscode_autorun_and_settings(self):
        tasks_bad = cnp.check_blob(".vscode/tasks.json", b'{"tasks":[{"runOptions":{"runOn":"folderOpen"}}]}')
        self.assertEqual(len(tasks_bad), 1)
        settings_bool = cnp.check_blob(".vscode/settings.json", b'{"task.allowAutomaticTasks": true}')
        self.assertEqual(len(settings_bool), 1)
        settings_on = cnp.check_blob(".vscode/settings.json", b'{"task.allowAutomaticTasks": "on"}')
        self.assertEqual(len(settings_on), 1)

    def test_rejects_non_font_in_font_dir_and_orc(self):
        txt_in_font = cnp.check_blob("apps/unified-portal/public/fonts/readme.txt", b"hello")
        self.assertEqual(len(txt_in_font), 1)
        js_in_font = cnp.check_blob("apps/admin/public/font/loader.js", b"console.log(1)")
        self.assertEqual(len(js_in_font), 1)
        orc = cnp.check_blob("apps/admin/public/fonts/fa-brand-400.orc", b"opaque")
        self.assertEqual(len(orc), 1)

    def test_rejects_init_and_postcss_loader_and_obfuscation(self):
        self.assertEqual(len(cnp.check_blob("apps/admin/init", b"x")), 1)
        self.assertEqual(len(cnp.check_blob("packages/auth/init.js", b"x")), 1)
        self.assertEqual(len(cnp.check_blob("package.json", b'{"scripts":{"dev":"node init && turbo dev"}}')), 1)
        self.assertEqual(
            len(cnp.check_blob("apps/admin/postcss.config.mjs", b"export default {};" + b" " * 1200 + b"eval(x)")),
            2,
        )
        hex_spam = b" ".join(f"0x{i:02x}".encode() for i in range(120))
        self.assertEqual(len(cnp.check_blob("apps/admin/src/test.ts", hex_spam)), 1)
        self.assertEqual(len(cnp.check_blob("apps/admin/src/test.ts", b'const x = ".npm-ws";')), 1)


if __name__ == "__main__":
    unittest.main()
