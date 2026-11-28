@echo off
cd /d "%~dp0"
"%~dp0runtime\node.exe" "%~dp0launcher.mjs"
if errorlevel 1 (
  echo.
  echo Agenduhs Local could not start. See the message above.
  pause
)
