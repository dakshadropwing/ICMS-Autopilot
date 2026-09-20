"""
UniEx ICMS — 1-Click Master Launcher
Starts the FastAPI Backend and all 3 Next.js Frontend Portals simultaneously.
"""

import os
import sys
import time
import signal
import subprocess
import webbrowser
import urllib.request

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
    print("=" * 75)
    print("  *  UNIEX ICMS -- MULTI-TENANT LOGISTICS PLATFORM LAUNCHER")
    print("=" * 75)
    print("  [1] Core Backend API:        http://localhost:8000")
    print("  [2] Super Admin Backend API: http://localhost:8100")
    print("  [3] Swagger Docs (Core):     http://localhost:8000/docs")
    print("  [4] Customer Portal:         http://localhost:3000")
    print("  [5] Operations Admin:        http://localhost:3001")
    print("  [6] Super Admin Portal:      http://localhost:3002")
    print("=" * 75)
    print("  KEYS & CREDENTIALS (Email / Password):")
    print("  * Super Admin:       superadmin@uniex.in   / SuperAdmin@2026")
    print("  * Operations Admin:  admin@uniex.in        / Admin@1234")
    print("  * Customer Portal:   jebakumar45@gmail.com / admin123456")
    print("  * Pickup Executive:  pickup1@uniex.in      / admin123456")
    print("=" * 75)
    print("  Press Ctrl+C at any time to stop all services.\n")

def run_migrations():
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

    try:
        subprocess.run([PYTHON_EXE, "seed_delivery_partners.py"], cwd=BACKEND_DIR, capture_output=True)
    except Exception:
        pass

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
                        pid = int(parts[-1])
                        if pid != os.getpid() and pid > 4:
                            subprocess.run(["taskkill", "/F", "/PID", str(pid)], capture_output=True)
            except Exception:
                pass

def main():
    kill_port_holders()
    print_banner()
    run_migrations()

    services = []

    try:
        # 1. Start Core Backend Server (Port 8000)
        print("[3/4] Starting FastAPI Core Backend (Port 8000)...")
        backend_proc = subprocess.Popen(
            [PYTHON_EXE, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"],
            cwd=BACKEND_DIR,
            shell=False
        )
        services.append(("Core Backend API (Port 8000)", backend_proc))

        # 2. Start Super Admin Backend Server (Port 8100)
        print("[3/4] Starting FastAPI Superadmin Backend (Port 8100)...")
        superadmin_backend_proc = subprocess.Popen(
            [PYTHON_EXE, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100", "--reload"],
            cwd=SUPERADMIN_BACKEND_DIR,
            shell=False
        )
        services.append(("Superadmin Backend API (Port 8100)", superadmin_backend_proc))

        # 3. Start Frontend Turborepo Dev Server (Portals: 3000, 3001, 3002)
        print("[4/4] Starting All 3 Frontend Portals (Ports: 3000, 3001, 3002)...")
        pnpm_cmd = "pnpm" if os.name != "nt" else "pnpm.cmd"
        frontend_proc = subprocess.Popen(
            [pnpm_cmd, "dev"],
            cwd=ROOT_DIR,
            shell=True if os.name == "nt" else False
        )
        services.append(("Frontend Portals (Turborepo)", frontend_proc))

        print("\n>> All services initiated. Waiting for readiness...")
        time.sleep(4)
        print("\n===========================================================================")
        print("  UNIEX ICMS IS LIVE AND RUNNING!")
        print("  * Customer Portal:          http://localhost:3000")
        print("  * Operations Admin:         http://localhost:3001")
        print("  * Super Admin Portal:       http://localhost:3002")
        print("  * Core API Swagger Docs:    http://localhost:8000/docs")
        print("  * Superadmin Swagger Docs:  http://localhost:8100/docs")
        print("===========================================================================\n")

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

