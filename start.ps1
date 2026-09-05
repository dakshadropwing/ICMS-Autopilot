# UniEx ICMS - PowerShell 1-Click Launcher
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

Write-Host "=======================================================================" -ForegroundColor Cyan
Write-Host "  UNIEX ICMS - 1-CLICK LAUNCHER (PowerShell)" -ForegroundColor Cyan
Write-Host "=======================================================================" -ForegroundColor Cyan
Write-Host ""

python start.py
