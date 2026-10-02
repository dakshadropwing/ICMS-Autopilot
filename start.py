"""
UniEx ICMS — 1-Click Master Launcher
Starts the FastAPI Core Backend, Super Admin Backend, and all 3 Next.js Frontend Portals simultaneously with RBAC credentials.
"""

import os
import sys
import time
import signal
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

VENV_PYTHON_LINUX = os.path.join(ROOT_DIR, "venv", "bin", "python")
VENV_PYTHON_WIN = os.path.join(ROOT_DIR, "venv", "Scripts", "python.exe")
BACKEND_VENV_WIN = os.path.join(BACKEND_DIR, ".venv", "Scripts", "python.exe")
BACKEND_VENV2_WIN = os.path.join(BACKEND_DIR, "venv", "Scripts", "python.exe")
BACKEND_VENV_LINUX = os.path.join(BACKEND_DIR, ".venv", "bin", "python")
BACKEND_VENV2_LINUX = os.path.join(BACKEND_DIR, "venv", "bin", "python")

if os.path.exists(VENV_PYTHON_WIN):
    PYTHON_EXE = VENV_PYTHON_WIN
elif os.path.exists(BACKEND_VENV2_WIN):
    PYTHON_EXE = BACKEND_VENV2_WIN
elif os.path.exists(BACKEND_VENV_WIN):
    PYTHON_EXE = BACKEND_VENV_WIN
elif os.path.exists(VENV_PYTHON_LINUX):
    PYTHON_EXE = VENV_PYTHON_LINUX
elif os.path.exists(BACKEND_VENV2_LINUX):
    PYTHON_EXE = BACKEND_VENV2_LINUX
elif os.path.exists(BACKEND_VENV_LINUX):
    PYTHON_EXE = BACKEND_VENV_LINUX
else:
    PYTHON_EXE = sys.executable

def print_banner():
    print("=" * 80)
    print("  *  UNIEX ICMS -- MULTI-TENANT LOGISTICS PLATFORM LAUNCHER")
    print("=" * 80)
    print("  [SERVICES & ENDPOINTS]")
    print("  * Core Backend API:          http://localhost:8000")
    print("  * Core Swagger Docs:         http://localhost:8000/docs")
    print("  * Super Admin Backend API:   http://localhost:8100")
    print("  * Super Admin Swagger Docs:  http://localhost:8100/docs")
    print("  * Customer Portal:           http://localhost:3000")
    print("  * Admin / Operations Portal: http://localhost:3001")
    print("  * Super Admin Portal:        http://localhost:3002")
    print("-" * 80)
    print("  [RBAC TEST CREDENTIALS - LOGIN AT http://localhost:3001 / 3002]")
    print("  * Super Admin:        superadmin@uniex.in   / SuperAdmin@2026   (Port 3002)")
    print("  * Operations Admin:   admin@uniex.in        / Admin@1234        (Full Admin)")
    print("  * Operations Staff:   ops@uniex.in          / Ops@123456        (Operations only)")
    print("  * Marketing & CRM:    marketing@uniex.in    / Marketing@123456  (Marketing & CRM only)")
    print("  * Finance Manager:    finance@uniex.in      / Finance@123456    (Finance & Ledgers only)")
    print("  * Hub Manager:        hubmanager@uniex.in   / Hub@123456        (Hub operations)")
    print("  * Field Pickup/Driver:pickup1@uniex.in      / admin123456       (Field deliveries)")
    print("  * Customer Portal:    jebakumar45@gmail.com / admin123456       (Port 3000)")
    print("=" * 80)
    print("  Press Ctrl+C at any time to stop all services.\n")

def run_migrations_and_seeds():
    print("[1/4] Checking Core database schema & migrations...")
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
            print(f"   [NOTE] Core Alembic: {res.stderr.strip() or res.stdout.strip()}")
    except Exception as e:
        print(f"   [WARN] Could not run core alembic: {e}")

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
            print(f"   [NOTE] Superadmin Alembic: {res_sa.stderr.strip() or res_sa.stdout.strip()}")
    except Exception as e:
        print(f"   [WARN] Could not run superadmin alembic: {e}")

    print("[3/4] Ensuring default Delivery Partners & RBAC Staff accounts...")
    try:
        subprocess.run([PYTHON_EXE, "seed_delivery_partners.py"], cwd=BACKEND_DIR, capture_output=True)
    except Exception:
        pass

    try:
        seed_staff_res = subprocess.run(
            [PYTHON_EXE, "seed_staff_roles.py"],
            cwd=BACKEND_DIR,
            capture_output=True,
            text=True
        )
        if seed_staff_res.returncode == 0:
            print(seed_staff_res.stdout.strip())
        else:
            print(f"   [NOTE] Staff Seeding: {seed_staff_res.stderr.strip() or seed_staff_res.stdout.strip()}")
    except Exception as e:
        print(f"   [WARN] Could not seed staff accounts: {e}")

def kill_port_holders():
    ports = [8000, 8100, 3000, 3001, 3002]
    if os.name != "nt":
        for port in ports:
            try:
                subprocess.run(["fuser", "-k", f"{port}/tcp"], capture_output=True, timeout=2)
            except Exception:
                pass
    else:
        for port in ports:
            try:
                out = subprocess.check_output(f'netstat -ano | findstr ":{port} "', shell=True, text=True, stderr=subprocess.DEVNULL)
                for line in out.strip().splitlines():
                    parts = line.strip().split()
                    if len(parts) >= 5 and parts[-1].isdigit():
                        local_addr = parts[1]
                        if f":{port}" in local_addr:
                            pid = int(parts[-1])
                            if pid != os.getpid() and pid > 4:
                                subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)], capture_output=True)
            except Exception:
                pass

def main():
    kill_port_holders()
    print_banner()
    run_migrations_and_seeds()

    services = []

    try:
        # 1. Start Core Backend Server (Port 8000)
        print("[4/4] Starting Services...")
        print("  -> Starting FastAPI Core Backend (Port 8000)...")
        backend_proc = subprocess.Popen(
            [PYTHON_EXE, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"],
            cwd=BACKEND_DIR,
            shell=False
        )
        services.append(("Core Backend API (Port 8000)", backend_proc))

        # 2. Start Super Admin Backend Server (Port 8100)
        print("  -> Starting FastAPI Superadmin Backend (Port 8100)...")
        superadmin_backend_proc = subprocess.Popen(
            [PYTHON_EXE, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100", "--reload"],
            cwd=SUPERADMIN_BACKEND_DIR,
            shell=False
        )
        services.append(("Superadmin Backend API (Port 8100)", superadmin_backend_proc))

        # 3. Start Frontend Turborepo Dev Server (Portals: 3000, 3001, 3002)
        print("  -> Starting Frontend Portals via Turborepo (Ports 3000, 3001, 3002)...")
        pnpm_cmd = "pnpm" if os.name != "nt" else "pnpm.cmd"
        frontend_proc = subprocess.Popen(
            [pnpm_cmd, "dev"],
            cwd=ROOT_DIR,
            shell=True if os.name == "nt" else False
        )
        services.append(("Frontend Portals (Turborepo)", frontend_proc))

        print("\n>> All services initiated. Waiting for readiness...")
        time.sleep(4)
        print("\n" + "=" * 80)
        print("  UNIEX ICMS IS LIVE AND READY!")
        print("  * Customer Portal:          http://localhost:3000")
        print("  * Admin Portal (RBAC):      http://localhost:3001")
        print("  * Super Admin Portal:       http://localhost:3002")
        print("  * Core API Docs:            http://localhost:8000/docs")
        print("  * Superadmin API Docs:      http://localhost:8100/docs")
        print("=" * 80 + "\n")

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
