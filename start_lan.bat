@echo off
setlocal
cd /d "%~dp0"
set "LAN_IP="
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "$ip=(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.IPv4Address } | ForEach-Object { $_.IPv4Address.IPAddress } | Where-Object { $_ -match '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)' } | Select-Object -First 1); if(-not $ip){ $ip=(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -match '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Hyper-V|Loopback|Virtual' } | Select-Object -First 1).IPAddress }; if($ip){ $ip }" 2^>nul`) do set "LAN_IP=%%I"
if not defined LAN_IP set "LAN_IP=<this-PC-IPv4>"
echo RABPIT ComfyUI Workbench 1.1.1 - LAN
echo Local URL: http://localhost:8000/index.html
echo Mobile URL: http://%LAN_IP%:8000/index.html
if not exist "%~dp0Tagger.exe" goto source
"%~dp0Tagger.exe" --host 0.0.0.0 --port 8000 %*
if errorlevel 1 pause
exit /b %errorlevel%

:source
call "%~dp0start.bat" --host 0.0.0.0 --port 8000 %*
exit /b %errorlevel%
