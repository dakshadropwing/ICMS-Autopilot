#!/usr/bin/env bash
# UniEx ICMS - Linux / macOS / WSL 1-Click Launcher
set -e
cd "$(dirname "$0")"

echo "======================================================================="
echo "  UNIEX ICMS - 1-CLICK LAUNCHER (Bash)"
echo "======================================================================="
echo ""

python3 start.py || python start.py
