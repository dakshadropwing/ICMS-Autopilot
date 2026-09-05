@echo off
title UniEx ICMS - All Services Launcher
cd /d "%~dp0"

echo =======================================================================
echo   UNIEX ICMS - 1-CLICK LAUNCHER (Windows)
echo =======================================================================
echo.

where python >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Python is not found in PATH. Please install Python 3.11+.
    pause
    exit /b 1
)

python start.py
pause
