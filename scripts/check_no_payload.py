#!/usr/bin/env python3
"""Fail if tracked source looks like a supply-chain loader or auto-run task.

Checks tracked files only (git ls-files):
  1. a file named `init` (or `init.js`/`init.mjs`/`init.cjs`)
  2. `node init` / `node ./init` or `.orc` references in any package.json
  3. VS Code folder-open auto-run tasks or allowAutomaticTasks enabled
  4. non-font files inside font/fonts directories
  5. `.orc` disguised loader files anywhere
  6. oversized or loader-bearing `postcss.config.*` / `babel.config.*`
  7. obfuscation patterns (>100 hex lookups), known markers, or lines > MAX_LINE
"""
import os
import re
import subprocess
import sys
from typing import Iterable, List, Tuple

MAX_LINE = 2000
CONFIG_MAX_LINE = 1000
SOURCE = re.compile(r"\.(m?js|cjs|jsx?|tsx?|py|sh|ya?ml|toml|cfg|ini|mjs)$")
SKIP_LONG = re.compile(
    r"((^|/)(out|dist|build|\.next|node_modules|public|docs?)/|\.min\.|"
    r"\.d\.ts$|package-lock|pnpm-lock|/migrations?/)"
)
MARKERS = (b".npm-ws", b"95.135.181.151")
DENY_EXT = re.compile(r"\.(orc)$", re.I)
INIT_LOADER = re.compile(r"(^|/)init(\.(m?js|cjs))?$", re.I)
FONT_DIR = re.compile(r"(^|/)fonts?/", re.I)
FONT_ALLOWED_EXT = re.compile(r"\.(woff2?|ttf|otf|eot|svg)$", re.I)
BUILD_CFG = re.compile(r"(^|/)(postcss|babel)\.config\.(m?js|cjs|js|ts)$", re.I)
BUILD_CFG_SUSPECT = re.compile(rb"(\beval\s*\(|\bnew\s+Function\b|child_process|\bexecSync\b|\bspawnSync\b)")
VSCODE_TASK_AUTORUN = re.compile(rb'"runOn"\s*:\s*"folderOpen"|folderOpen', re.I)
VSCODE_AUTO_TASKS = re.compile(rb'"task\.allowAutomaticTasks"\s*:\s*(true|"(on|always)")', re.I)
GENERATED = re.compile(r"((^|/)(out|dist|build|\.next|node_modules)/|\.min\.(js|css)$|\.map$|\.d\.ts$)")
BINARY = re.compile(
    r"\.(png|jpe?g|gif|ico|webp|svg|woff2?|ttf|otf|eot|mp4|webm|glb|zip|gz|pdf|xlsx?|docx?|pptx?|db|pem|lock)$",
    re.I,
)


def check_blob(path: str, data: bytes) -> List[str]:
    """Inspect a single repo-relative file path and its bytes; return violation strings."""
    bad: List[str] = []
    norm = path.replace("\\", "/")

    if INIT_LOADER.search(norm):
        bad.append(f"{norm}: forbidden init loader filename")
        return bad
    if DENY_EXT.search(norm):
        bad.append(f"{norm}: forbidden file type (loader disguise)")
        return bad
    if FONT_DIR.search(norm) and not FONT_ALLOWED_EXT.search(norm):
        bad.append(f"{norm}: non-font file inside font directory")
        return bad

    if norm.startswith("scripts/check_no_payload.py") or norm.startswith("scripts/test_check_no_payload.py"):
        return bad

    if norm.endswith("package.json"):
        if re.search(rb"node\s+(\./)?init\b", data):
            bad.append(f"{norm}: runs 'node init'")
        if re.search(rb"\.orc\b", data):
            bad.append(f"{norm}: references .orc payload")

    if norm.endswith(".vscode/tasks.json") or norm == "tasks.json" or norm.endswith("/tasks.json"):
        if VSCODE_TASK_AUTORUN.search(data):
            bad.append(f"{norm}: task configured to run automatically on folder open")
    if norm.endswith(".vscode/settings.json") and VSCODE_AUTO_TASKS.search(data):
        bad.append(f"{norm}: task.allowAutomaticTasks enabled")

    if BUILD_CFG.search(norm):
        longest_cfg = max((len(line) for line in data.split(b"\n")), default=0)
        if longest_cfg > CONFIG_MAX_LINE:
            bad.append(f"{norm}: build config line of {longest_cfg} chars (limit {CONFIG_MAX_LINE})")
        if BUILD_CFG_SUSPECT.search(data):
            bad.append(f"{norm}: suspicious dynamic execution in build config")

    if not BINARY.search(norm) and not GENERATED.search(norm) and b"\0" not in data[:4096]:
        hexn = len(re.findall(rb"0x[0-9a-f]{2,4}\b", data))
        if hexn > 100:
            bad.append(f"{norm}: obfuscation pattern ({hexn} hex lookups)")

    for marker in MARKERS:
        if marker in data:
            bad.append(f"{norm}: loader marker {marker.decode()}")

    if SOURCE.search(norm) and not SKIP_LONG.search(norm):
        longest = max((len(line) for line in data.split(b"\n")), default=0)
        if longest > MAX_LINE:
            bad.append(f"{norm}: line of {longest} chars (limit {MAX_LINE})")

    return bad


def check_entries(entries: Iterable[Tuple[str, bytes]]) -> List[str]:
    bad: List[str] = []
    for path, data in entries:
        bad.extend(check_blob(path, data))
    return bad


def main(argv: List[str] | None = None) -> int:
    files = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")
    entries: List[Tuple[str, bytes]] = []
    for f in filter(None, files):
        if not os.path.isfile(f):
            continue
        try:
            with open(f, "rb") as fh:
                entries.append((f, fh.read()))
        except OSError:
            continue
    bad = check_entries(entries)
    for b in bad:
        print("PAYLOAD-CHECK FAIL:", b)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
