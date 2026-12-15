@echo off
REM Learning Mate AI - run the project on this PC (double-click).
REM First run: makes a virtual environment, installs packages, asks for the free Gemini key once.
cd /d "%~dp0"
set PYTHONUTF8=1
title Learning Mate AI
where python >nul 2>nul
if errorlevel 1 goto nopython
if not exist .venv\Scripts\python.exe (
  echo First run: installing packages - this takes a few minutes...
  python -m venv .venv
  if errorlevel 1 goto fail
)
.venv\Scripts\python -m pip install -q --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto fail
.venv\Scripts\python first_run.py
if errorlevel 1 goto fail
echo Starting... the browser opens at http://localhost:8000  - close this window to stop.
.venv\Scripts\python run.py
pause
exit /b 0
:nopython
echo Python 3.10 or newer is not installed. The download page opens now.
echo Tick "Add python.exe to PATH" while installing, then double-click this file again.
start "" https://www.python.org/downloads/
pause
exit /b 1
:fail
echo Setup failed - read the message above, then run this file again.
pause
exit /b 1
