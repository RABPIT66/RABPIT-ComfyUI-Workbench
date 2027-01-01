@echo off
cd /d "%~dp0"
if exist "%~dp0Tagger.exe" goto packaged
where python.exe >nul 2>&1
if errorlevel 1 goto check_launcher
python.exe -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>&1
if errorlevel 1 goto check_launcher
python.exe system\bridge\run.py %*
pause
exit /b

:check_launcher
where py.exe >nul 2>&1
if errorlevel 1 goto browser
py.exe -3 -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>&1
if errorlevel 1 goto browser
py.exe -3 system\bridge\run.py %*
pause
exit /b

:browser
start "" "%~dp0index.html"
exit /b

:packaged
"%~dp0Tagger.exe" %*
if errorlevel 1 pause
exit /b
