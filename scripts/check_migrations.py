#!/usr/bin/env python3
"""Migration review gate (see docs/DATABASE_MIGRATIONS.md).

When a pull request adds or changes an Alembic migration it must:
  1. have every item of the "Database migration checklist" ticked in the PR description, and
  2. not contain an unsafe operation in `upgrade()` (NOT NULL column without a default, making an existing
     column NOT NULL, dropping/renaming columns/tables/indexes) unless the file carries a
     `# contract-phase: <why this is now safe>` comment.
With no migration change it does nothing and exits 0. Output is Markdown (also written to the job summary).

Usage: check_migrations.py --base <sha> --head <sha>   (PR description in env PR_BODY)
"""
import argparse
import ast
import os
import re
import subprocess
import sys

MIGRATION_DIRS = ("backend/alembic/versions/", "superadmin-backend/alembic/versions/")

CHECKLIST = (
    "Backward compatibility",
    "Overlapping application versions",
    "Backfill batching",
    "Data validation",
    "Rollback safety",
    "Contract-phase timing",
)

CONTRACT_MARKER = re.compile(r"#[ \t]*contract-phase:[ \t]*\S+")
_RAW_UNSAFE = re.compile(r"\b(DROP\s+(COLUMN|TABLE|INDEX)|RENAME\s+(COLUMN|TO)|SET\s+NOT\s+NULL)\b", re.IGNORECASE)
_CONTRACT_OPS = {"drop_column", "drop_table", "drop_index", "rename_table", "drop_constraint"}


def changed_migration_files(base, head):
    out = subprocess.run(
        ["git", "diff", "--name-only", "--diff-filter=AMR", f"{base}...{head}"],
        check=True, capture_output=True, text=True,
    ).stdout.split()
    return [f for f in out if f.startswith(MIGRATION_DIRS) and f.endswith(".py")]


def checklist_problems(body):
    """Names of required checklist items that are missing or not ticked in the PR description."""
    ticked, seen = set(), set()
    for line in (body or "").splitlines():
        m = re.match(r"\s*[-*]\s*\[( |x|X)\]\s*(?:\*\*)?([^*:]+)", line)
        if not m:
            continue
        name = m.group(2).strip().lower()
        for item in CHECKLIST:
            if name.startswith(item.lower()):
                seen.add(item)
                if m.group(1) in ("x", "X"):
                    ticked.add(item)
    return [item for item in CHECKLIST if item not in ticked]


def _kw(call, name):
    return next((k for k in call.keywords if k.arg == name), None)


def _call_name(call):
    f = call.func
    return f.attr if isinstance(f, ast.Attribute) else getattr(f, "id", "")


def lint_source(source, filename="migration"):
    """Findings (strings) for unsafe operations in upgrade(); empty when safe or marked contract-phase."""
    tree = ast.parse(source, filename)
    upgrade = next((n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "upgrade"), None)
    if upgrade is None or CONTRACT_MARKER.search(source):
        return []
    findings = []
    for node in ast.walk(upgrade):
        if not isinstance(node, ast.Call):
            continue
        name = _call_name(node)
        line = f"{filename}:{node.lineno}"
        if name == "add_column":
            col = next((a for a in node.args if isinstance(a, ast.Call) and _call_name(a) == "Column"), None)
            if col is not None:
                nullable, default = _kw(col, "nullable"), _kw(col, "server_default")
                if nullable is not None and isinstance(nullable.value, ast.Constant) and nullable.value.value is False \
                        and default is None:
                    findings.append(f"{line}: add_column NOT NULL without server_default breaks old application versions")
        elif name == "alter_column":
            nullable = _kw(node, "nullable")
            if nullable is not None and isinstance(nullable.value, ast.Constant) and nullable.value.value is False:
                findings.append(f"{line}: alter_column(nullable=False) on existing data is a contract-phase change")
            if _kw(node, "new_column_name") is not None:
                findings.append(f"{line}: column rename is a contract-phase change")
        elif name in _CONTRACT_OPS:
            findings.append(f"{line}: {name} is a contract-phase change")
        elif name == "execute":
            for sub in ast.walk(node):
                if isinstance(sub, ast.Constant) and isinstance(sub.value, str) and _RAW_UNSAFE.search(sub.value):
                    findings.append(f"{line}: raw SQL drop/rename/SET NOT NULL is a contract-phase change")
                    break
    return findings


def _summary(text):
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a", encoding="utf-8") as fh:
            fh.write(text + "\n")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--head", required=True)
    args = ap.parse_args(argv)

    files = changed_migration_files(args.base, args.head)
    if not files:
        print("No migration files changed; nothing to check.")
        return 0

    lines = ["## Migration review", "", "Changed migrations:", *[f"- `{f}`" for f in files], ""]
    failed = False

    missing = checklist_problems(os.environ.get("PR_BODY", ""))
    if missing:
        failed = True
        lines += ["**Checklist incomplete.** Tick these items in the PR description "
                  "(`N/A: reason` if one does not apply); see docs/DATABASE_MIGRATIONS.md:", ""]
        lines += [f"- [ ] {m}" for m in missing] + [""]
    else:
        lines += ["Checklist: all items ticked.", ""]

    findings = []
    for f in files:
        with open(f, encoding="utf-8") as fh:
            findings += lint_source(fh.read(), f)
    if findings:
        failed = True
        lines += ["**Unsafe operations in `upgrade()`** (split into expand / backfill / contract, or add "
                  "`# contract-phase: <why safe now>` for a deliberate contract release):", ""]
        lines += [f"- {x}" for x in findings] + [""]

    report = "\n".join(lines)
    print(report)
    _summary(report)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
