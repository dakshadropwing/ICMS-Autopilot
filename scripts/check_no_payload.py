#!/usr/bin/env python3
"""Fail if tracked source looks like the 2026-11 supply-chain loader.

Checks tracked files only (git ls-files):
  1. a file named `init` with no extension
  2. `node init` / `node ./init` in any package.json
  3. any source-style file with a line over MAX_LINE characters
  4. known loader markers (.npm-ws, the C2 address)
Generated/vendored output is skipped for check 3.
"""
import re
import subprocess
import sys

MAX_LINE = 2000
SOURCE = re.compile(r"\.(m?js|cjs|jsx?|tsx?|py|sh|ya?ml|toml|cfg|ini|mjs)$")
SKIP_LONG = re.compile(
    r"((^|/)(out|dist|build|\.next|node_modules|public|docs?)/|\.min\.|"
    r"\.d\.ts$|package-lock|pnpm-lock|/migrations?/)"
)
MARKERS = (b".npm-ws", b"95.135.181.151")


def main() -> int:
    files = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")
    bad = []
    for f in filter(None, files):
        if f == "init" or f.endswith("/init"):
            bad.append(f"{f}: file named 'init'")
            continue
        try:
            data = open(f, "rb").read()
        except OSError:
            continue
        if f.endswith("package.json") and re.search(rb"node\s+(\./)?init\b", data):
            bad.append(f"{f}: runs 'node init'")
        if f.startswith("scripts/check_no_payload.py"):
            continue
        for m in MARKERS:
            if m in data:
                bad.append(f"{f}: loader marker {m.decode()}")
        if SOURCE.search(f) and not SKIP_LONG.search(f):
            longest = max((len(l) for l in data.split(b"\n")), default=0)
            if longest > MAX_LINE:
                bad.append(f"{f}: line of {longest} chars (limit {MAX_LINE})")
    for b in bad:
        print("PAYLOAD-CHECK FAIL:", b)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
