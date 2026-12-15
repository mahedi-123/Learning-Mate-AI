@echo off
REM Runs ALL automated tests and opens the report (no internet or API key needed).
cd /d "%~dp0.."
set PYTHONUTF8=1
title Learning Mate AI - tests
where python >nul 2>nul
if errorlevel 1 (
  echo Python 3.10 or newer is not installed. Opening the download page...
  start "" https://www.python.org/downloads/
  pause
  exit /b 1
)
if not exist .venv\Scripts\python.exe (
  echo First run: installing packages - a few minutes...
  python -m venv .venv
)
.venv\Scripts\python -m pip install -q --disable-pip-version-check -r requirements.txt reportlab httpx
.venv\Scripts\python tests\run_all.py
start "" "%~dp0TEST_REPORT.html"
pause
