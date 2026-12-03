@echo off
rem Starts StateSync Studio on your laptop. Double-click this file.
cd /d "%~dp0"
if not exist node_modules (
  echo Installing needed pieces. This runs once and takes a minute...
  call npm install
)
echo.
echo Starting the web application. Open http://localhost:5173 in Chrome.
echo Close this window to stop it.
echo.
call npm run dev
pause
