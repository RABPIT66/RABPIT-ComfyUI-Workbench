@echo off
setlocal
cd /d "%~dp0"
set "TAGGER_PYTHON="
if exist "%~dp0..\..\..\python_embeded\python.exe" set "TAGGER_PYTHON=%~dp0..\..\..\python_embeded\python.exe"
if not defined TAGGER_PYTHON if exist "%~dp0..\..\.venv\Scripts\python.exe" set "TAGGER_PYTHON=%~dp0..\..\.venv\Scripts\python.exe"
if not defined TAGGER_PYTHON if exist "%~dp0..\..\venv\Scripts\python.exe" set "TAGGER_PYTHON=%~dp0..\..\venv\Scripts\python.exe"
if not defined TAGGER_PYTHON goto missing
"%TAGGER_PYTHON%" -s -c "import onnxruntime" >nul 2>&1
if not errorlevel 1 goto models
"%TAGGER_PYTHON%" -s -m pip install -r "%~dp0requirements.txt"
if errorlevel 1 goto failed
:models
"%TAGGER_PYTHON%" -s "%~dp0install.py"
if errorlevel 1 goto failed
pause
exit /b 0
:missing
echo ComfyUI Python was not found.
echo Extract this folder into ComfyUI\custom_nodes\WorkbenchTaggers.
echo For a custom Python environment, run: your-python -m pip install -r requirements.txt
echo Then run: your-python install.py
pause
exit /b 1
:failed
echo Setup failed. See the error above, or use the manual download links in Workbench.
pause
exit /b 1
