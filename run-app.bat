@echo off
setlocal
cd /d "%~dp0"
title Chatbot Adventure SQL

echo Chatbot Adventure SQL
echo.
echo This window runs the local app server.
echo Open http://localhost:3000 in your browser.
echo Close this window to stop the app.
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Please install Node.js 22.14 or newer.
  echo.
  pause
  exit /b 1
)

where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Please install Node.js with npm.
  echo.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing dependencies. This may take a few minutes on first run...
  call npm.cmd install
  if errorlevel 1 (
    echo.
    echo Dependency installation failed.
    pause
    exit /b 1
  )
  echo.
)

call npm.cmd run dev -- -p 3000

echo.
echo App server stopped.
pause
