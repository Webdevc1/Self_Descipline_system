@echo off
title Abyssal System - Build installer
cd /d "%~dp0"
where node >nul 2>nul || set "PATH=%PATH%;%ProgramFiles%\nodejs"
if not exist node_modules call setup.bat

echo Building the Windows installer. This takes a minute or two...
echo (Everything is also saved to build-log.txt so Claude can read it.)
call npm run dist > build-log.txt 2>&1
if errorlevel 1 (
  type build-log.txt
  echo.
  echo BUILD FAILED. The full message is saved in build-log.txt.
  echo Tell Claude "the build failed" and it can read that file itself.
  pause
  exit /b 1
)

echo.
echo Done. The installer is in the release folder, opening it now.
start "" "%~dp0release"
pause
