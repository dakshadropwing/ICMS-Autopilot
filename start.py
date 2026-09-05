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

def print_banner():
    print("=" * 75)
    print("  *  UNIEX ICMS -- MULTI-TENANT LOGISTICS PLATFORM LAUNCHER")
    print("=" * 75)
    print("  [1] Backend API:           http://localhost:8000")
    print("  [2] Swagger Docs:          http://localhost:8000/docs")
    print("  [3] Customer Portal:       http://localhost:3000")
    print("  [4] Operations Admin:      http://localhost:3001")
    print("  [5] Super Admin Portal:    http://localhost:3002")
    print("=" * 75)
    print("  KEYS & CREDENTIALS (Email / Password):")
    print("  * Super Admin:       superadmin@uniex.in   / SuperAdmin@2026")
    print("  * Operations Admin:  admin@uniex.in        / Admin@1234")
    print("  * Customer Portal:   jebakumar45@gmail.com / admin123456")
    print("  * Pickup Executive:  pickup1@uniex.in      / admin123456")
    print("=" * 75)
    print("  Press Ctrl+C at any time to stop all services.\n")

def run_migrations():
    print("[1/3] Checking database schema & migrations...")
    try:
        res = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=BACKEND_DIR,
            capture_output=True,
            text=True
        )
        if res.returncode == 0:
            print("   [OK] Database schema is up to date.")
        else:
            print(f"   [NOTE] Alembic: {res.stderr.strip() or res.stdout.strip()}")
    except Exception as e:
        print(f"   [WARN] Could not run alembic: {e}")

def main():
    print_banner()
    run_migrations()

    processes = []

    try:
        # 1. Start Backend Server
        print("[2/3] Starting FastAPI Backend (Port 8000)...")
        backend_proc = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"],
            cwd=BACKEND_DIR,
            shell=False
        )
        processes.append(backend_proc)

        # 2. Start Frontend Turborepo Dev Server (Portals: 3000, 3001, 3002)
        print("[3/3] Starting All 3 Frontend Portals (Ports: 3000, 3001, 3002)...")
        pnpm_cmd = "pnpm" if os.name != "nt" else "pnpm.cmd"
        frontend_proc = subprocess.Popen(
            [pnpm_cmd, "dev"],
            cwd=ROOT_DIR,
            shell=True if os.name == "nt" else False
        )
        processes.append(frontend_proc)

        print("\n>> All services initiated. Waiting for readiness...")
        time.sleep(4)
        print("\n===========================================================================")
        print("  UNIEX ICMS IS LIVE AND RUNNING!")
        print("  * Customer Portal:      http://localhost:3000")
        print("  * Operations Admin:     http://localhost:3001")
        print("  * Super Admin Portal:   http://localhost:3002")
        print("  * Backend Swagger Docs: http://localhost:8000/docs")
        print("===========================================================================\n")

        # Keep parent alive and monitor child processes
        while True:
            for p in processes:
                poll = p.poll()
                if poll is not None:
                    print(f"\n[WARN] A service process exited with code {poll}.")
            time.sleep(1)

    except KeyboardInterrupt:
        print("\n>> Shutting down UniEx ICMS services...")
    finally:
        for p in processes:
            try:
                if os.name == "nt":
                    subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], capture_output=True)
                else:
                    p.terminate()
                    p.wait(timeout=3)
            except Exception:
                pass
        print(">> All services stopped gracefully.\n")

if __name__ == "__main__":
    main()
