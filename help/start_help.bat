@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python help_server.py --open
) else (
  py -3 help_server.py --open
)
pause
