"""
UniEx ICMS — 1-Click Master Launcher
Starts the FastAPI Core Backend, Super Admin Backend, and all 3 Next.js Frontend Portals simultaneously with RBAC credentials.

Usage:
  python start.py                 # Normal boot: migrations, core seeders, and all services
  python start.py --seed          # Boot and run comprehensive master demo data generator
  python start.py --backend-only  # Run only Core (8000) & Superadmin (8100) backend APIs
  python start.py --frontend-only # Run only Next.js frontend portals (3000, 3001, 3002)
  python start.py --no-seed       # Start services directly without running migrations/seeds
"""

import os
import sys
import time
import signal
import shutil
import argparse
import subprocess
import urllib.request
import re

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(ROOT_DIR, "backend")
SUPERADMIN_BACKEND_DIR = os.path.join(ROOT_DIR, "superadmin-backend")

# Python Virtual Environment Resolution
CANDIDATE_PYTHONS = [
    os.path.join(BACKEND_DIR, "venv", "Scripts", "python.exe"),
    os.path.join(BACKEND_DIR, ".venv", "Scripts", "python.exe"),
    os.path.join(ROOT_DIR, "venv", "Scripts", "python.exe"),
    os.path.join(ROOT_DIR, ".venv", "Scripts", "python.exe"),
    os.path.join(BACKEND_DIR, "venv", "bin", "python"),
    os.path.join(BACKEND_DIR, ".venv", "bin", "python"),
    os.path.join(ROOT_DIR, "venv", "bin", "python"),
    os.path.join(ROOT_DIR, ".venv", "bin", "python"),
]

PYTHON_EXE = sys.executable
for p in CANDIDATE_PYTHONS:
    if os.path.isfile(p):
        PYTHON_EXE = p
        break


def resolve_pnpm() -> str:
    """Find the pnpm executable on the host system."""
    for cand in ["pnpm.cmd", "pnpm", "pnpm.ps1"]:
        found = shutil.which(cand)
        if found:
            return found
    return "pnpm.cmd" if os.name == "nt" else "pnpm"


def print_banner():
    print("=" * 82)
    print("  *  UNIEX ICMS -- MULTI-TENANT LOGISTICS PLATFORM LAUNCHER")
    print("=" * 82)
    print("  [SERVICES & ENDPOINTS]")
    print("  * Core Backend API:          http://localhost:8000")
    print("  * Core Swagger Docs:         http://localhost:8000/docs")
    print("  * Super Admin Backend API:   http://localhost:8100")
    print("  * Super Admin Swagger Docs:  http://localhost:8100/docs")
    print("  * Customer Portal:           http://localhost:3000")
    print("  * Admin / Operations Portal: http://localhost:3001")
    print("  * Super Admin Portal:        http://localhost:3002")
    print("-" * 82)
    print("  [RBAC TEST CREDENTIALS - LOGIN AT http://localhost:3001 / 3002]")
    print("  * Super Admin:        superadmin@uniex.in   / SuperAdmin@2026   (Port 3002)")
    print("  * Operations Admin:   admin@uniex.in        / Admin@1234        (Full Admin)")
    print("  * Operations Staff:   ops@uniex.in          / Ops@123456        (Operations only)")
    print("  * Marketing & CRM:    marketing@uniex.in    / Marketing@123456  (Marketing & CRM only)")
    print("  * Finance Manager:    finance@uniex.in      / Finance@123456    (Finance & Ledgers only)")
    print("  * Hub Manager:        hubmanager@uniex.in   / Hub@123456        (Hub operations)")
    print("  * Field Pickup/Driver:pickup1@uniex.in      / admin123456       (Field deliveries)")
    print("  * Customer Portal:    jebakumar45@gmail.com / admin123456       (Port 3000)")
    print("=" * 82)
    print("  Press Ctrl+C at any time to stop all services.\n")


def ensure_alembic_version_width():
    """Ensure alembic_version.version_num is VARCHAR(128) in both databases
    so migrations with long names do not fail with StringDataRightTruncation."""
    widen_sql = "ALTER TABLE alembic_version ALTER COLUMN version_num TYPE VARCHAR(128);"
    
    # 1. Core Database
    try:
        subprocess.run(
            [PYTHON_EXE, "-c",
             f"from app.database import engine; from sqlalchemy import text; "
             f"conn = engine.connect(); "
             f"conn.execute(text('{widen_sql}')); "
             f"conn.commit(); conn.close()"],
            cwd=BACKEND_DIR,
            capture_output=True,
            timeout=10,
        )
    except Exception:
        pass

    # 2. Superadmin Database
    try:
        subprocess.run(
            [PYTHON_EXE, "-c",
             f"from app.database import engine; from sqlalchemy import text; "
             f"conn = engine.connect(); "
             f"conn.execute(text('{widen_sql}')); "
             f"conn.commit(); conn.close()"],
            cwd=SUPERADMIN_BACKEND_DIR,
            capture_output=True,
            timeout=10,
        )
    except Exception:
        pass


def run_migrations_and_seeds(seed_demo: bool = False):
    print("[1/4] Ensuring database schema compatibility & migrations...")
    ensure_alembic_version_width()

    # Core Alembic
    try:
        res = subprocess.run(
            [PYTHON_EXE, "-m", "alembic", "upgrade", "head"],
            cwd=BACKEND_DIR,
            capture_output=True,
            text=True
        )
        if res.returncode == 0:
            print("   [OK] Core Database schema is up to date.")
        else:
            err = res.stderr.strip() or res.stdout.strip()
            print(f"   [NOTE] Core Alembic: {err.splitlines()[-1] if err else 'OK'}")
    except Exception as e:
        print(f"   [WARN] Could not run core alembic: {e}")

    # Superadmin Alembic
    print("[2/4] Checking Superadmin database schema & migrations...")
    try:
        res_sa = subprocess.run(
            [PYTHON_EXE, "-m", "alembic", "upgrade", "head"],
            cwd=SUPERADMIN_BACKEND_DIR,
            capture_output=True,
            text=True
        )
        if res_sa.returncode == 0:
            print("   [OK] Superadmin Database schema is up to date.")
        else:
            err = res_sa.stderr.strip() or res_sa.stdout.strip()
            print(f"   [NOTE] Superadmin Alembic: {err.splitlines()[-1] if err else 'OK'}")
    except Exception as e:
        print(f"   [WARN] Could not run superadmin alembic: {e}")

    # Default Seeders
    print("[3/4] Ensuring Delivery Partners, Domain Mappings & RBAC Staff accounts...")
    try:
        subprocess.run([PYTHON_EXE, "seed_delivery_partners.py"], cwd=BACKEND_DIR, capture_output=True, timeout=30)
    except Exception:
        pass

    try:
        subprocess.run([PYTHON_EXE, "seed_tenant_domains.py"], cwd=BACKEND_DIR, capture_output=True, timeout=30)
    except Exception:
        pass

    try:
        seed_staff_res = subprocess.run(
            [PYTHON_EXE, "seed_staff_roles.py"],
            cwd=BACKEND_DIR,
            capture_output=True,
            text=True,
            timeout=30,
        )
        if seed_staff_res.returncode == 0:
            lines = [l.strip() for l in seed_staff_res.stdout.splitlines() if "Updated" in l or "Active" in l or "complete" in l.lower()]
            print(f"   [OK] {lines[-1] if lines else 'Staff accounts verified.'}")
        else:
            print(f"   [NOTE] Staff Seeding: {seed_staff_res.stderr.strip() or seed_staff_res.stdout.strip()}")
    except Exception as e:
        print(f"   [WARN] Could not seed staff accounts: {e}")

    # Comprehensive Master Demo Data (if requested or fresh DB)
    if seed_demo:
        print("   -> Running Master Demo Data generator (Hubs, Customers, Shipments, CRM)...")
        try:
            demo_res = subprocess.run(
                [PYTHON_EXE, "seed_demo_data.py"],
                cwd=BACKEND_DIR,
                capture_output=True,
                text=True,
                timeout=60,
            )
            if demo_res.returncode == 0:
                print("   [OK] Master Demo Data seeded successfully.")
            else:
                print(f"   [NOTE] Demo Seeder: {demo_res.stderr.strip() or demo_res.stdout.strip()}")
        except Exception as e:
            print(f"   [WARN] Could not seed demo data: {e}")


def kill_port_holders():
    ports = [8000, 8100, 3000, 3001, 3002]
    if os.name != "nt":
        for port in ports:
            try:
                subprocess.run(["fuser", "-k", f"{port}/tcp"], capture_output=True, timeout=2)
            except Exception:
                pass
    else:
        killed_pids = set()
        for port in ports:
            try:
                out = subprocess.check_output(
                    f'netstat -ano | findstr ":{port} "',
                    shell=True,
                    text=True,
                    stderr=subprocess.DEVNULL
                )
                for line in out.strip().splitlines():
                    parts = line.strip().split()
                    if len(parts) >= 5 and parts[-1].isdigit():
                        local_addr = parts[1]
                        if f":{port}" in local_addr:
                            pid = int(parts[-1])
                            if pid != os.getpid() and pid > 4 and pid not in killed_pids:
                                killed_pids.add(pid)
                                subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)], capture_output=True)
            except Exception:
                pass


def wait_for_readiness(endpoints, max_seconds=15):
    """Poll services until they respond or timeout."""
    start = time.time()
    pending = list(endpoints)
    while pending and (time.time() - start) < max_seconds:
        remaining = []
        for name, url in pending:
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "UniEx-Boot-Check"})
                with urllib.request.urlopen(req, timeout=1.0) as resp:
                    if resp.status in (200, 301, 302, 307, 308, 404):
                        print(f"   [READY] {name} is live.")
                        continue
            except Exception:
                pass
            remaining.append((name, url))
        pending = remaining
        if pending:
            time.sleep(1.0)


def main():
    parser = argparse.ArgumentParser(description="UniEx ICMS Platform Master Launcher")
    parser.add_argument("--seed", "--demo", "--seed-demo", dest="seed_demo", action="store_true",
                        help="Run comprehensive master demo data seeder (Hubs, Staff, Shipments, Rates)")
    parser.add_argument("--backend-only", action="store_true",
                        help="Start only Core (8000) & Superadmin (8100) backend APIs")
    parser.add_argument("--frontend-only", action="store_true",
                        help="Start only Next.js frontend portals (3000, 3001, 3002)")
    parser.add_argument("--no-seed", action="store_true",
                        help="Skip database migrations and seeding step")
    args = parser.parse_args()

    kill_port_holders()
    print_banner()

    if not args.no_seed and not args.frontend_only:
        run_migrations_and_seeds(seed_demo=args.seed_demo)

    services = []
    backend_endpoints = []

    try:
        print("[4/4] Starting Services...")

        if not args.frontend_only:
            print("  -> Starting FastAPI Core Backend (Port 8000)...")
            backend_proc = subprocess.Popen(
                [PYTHON_EXE, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"],
                cwd=BACKEND_DIR,
                shell=False
            )
            services.append(("Core Backend API (Port 8000)", backend_proc))
            backend_endpoints.append(("Core Backend API", "http://127.0.0.1:8000/docs"))

        # 2. Superadmin Backend (Port 8100)
        if not args.frontend_only:
            print("  -> Starting FastAPI Superadmin Backend (Port 8100)...")
            superadmin_proc = subprocess.Popen(
                [PYTHON_EXE, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100", "--reload"],
                cwd=SUPERADMIN_BACKEND_DIR,
                shell=False
            )
            services.append(("Superadmin Backend API (Port 8100)", superadmin_proc))
            backend_endpoints.append(("Superadmin Backend API", "http://127.0.0.1:8100/"))

        # Confirm backend readiness before starting frontend portals to avoid cold-start ECONNREFUSED
        if backend_endpoints:
            print("\n>> Waiting for Backend APIs to be live...")
            wait_for_readiness(backend_endpoints, max_seconds=15)

        # 3. Frontend Portals (Ports 3000, 3001, 3002)
        if not args.backend_only:
            pnpm_bin = resolve_pnpm()
            print(f"\n  -> Starting Frontend Portals via Turborepo ({pnpm_bin} dev)...")
            frontend_proc = subprocess.Popen(
                [pnpm_bin, "dev"],
                cwd=ROOT_DIR,
                shell=True if os.name == "nt" else False
            )
            services.append(("Frontend Portals (Turborepo)", frontend_proc))
            frontend_endpoints = [
                ("Customer Portal", "http://127.0.0.1:3000"),
                ("Admin Portal", "http://127.0.0.1:3001"),
                ("Super Admin Portal", "http://127.0.0.1:3002"),
            ]
            print(">> Checking Frontend Portals readiness...")
            wait_for_readiness(frontend_endpoints, max_seconds=20)


        print("\n" + "=" * 82)
        print("  UNIEX ICMS IS LIVE AND READY!")
        if not args.backend_only:
            print("  * Customer Portal:          http://localhost:3000")
            print("  * Admin Portal (RBAC):      http://localhost:3001")
            print("  * Super Admin Portal:       http://localhost:3002")
        if not args.frontend_only:
            print("  * Core API Docs:            http://localhost:8000/docs")
            print("  * Superadmin API Docs:      http://localhost:8100/docs")
        print("=" * 82 + "\n")

        reported_exits = set()

        # Keep parent alive and monitor child processes
        while True:
            alive_count = 0
            for name, p in services:
                poll = p.poll()
                if poll is None:
                    alive_count += 1
                elif name not in reported_exits:
                    reported_exits.add(name)
                    print(f"\n[INFO] {name} exited with code {poll}.")
            
            if alive_count == 0:
                print("\n[INFO] All services have terminated.")
                break

            time.sleep(1)

    except KeyboardInterrupt:
        print("\n>> Shutting down UniEx ICMS services...")
    finally:
        for name, p in services:
            try:
                if p.poll() is None:
                    if os.name == "nt":
                        subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], capture_output=True, timeout=5)
                    else:
                        p.terminate()
                        p.wait(timeout=3)
            except Exception:
                pass
        print(">> All services stopped gracefully.\n")


if __name__ == "__main__":
    main()
