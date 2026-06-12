@echo off
setlocal
cd /d "%~dp0"
title Stop Chatbot Adventure SQL

echo Stopping Chatbot Adventure SQL...
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command "$connections = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; $stopped = $false; foreach ($connection in $connections) { $process = Get-Process -Id $connection.OwningProcess -ErrorAction SilentlyContinue; if ($process -and $process.ProcessName -eq 'node') { Stop-Process -Id $process.Id -Force; $stopped = $true } }; if ($stopped) { Write-Host 'Stopped the local app server on port 3000.' } else { Write-Host 'No Node app server was found on port 3000.' }"

echo.
pause
