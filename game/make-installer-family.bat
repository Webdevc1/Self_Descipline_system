@echo off
title Abyssal System Family - Build installer
cd /d "%~dp0"
where node >nul 2>nul || set "PATH=%PATH%;%ProgramFiles%\nodejs"
if not exist node_modules call setup.bat

echo Building the family installer. This takes a minute or two...
echo (Everything is also saved to build-log.txt so Claude can read it.)
call npm run dist:family > build-log.txt 2>&1
if errorlevel 1 (
  type build-log.txt
  echo.
  echo BUILD FAILED. The full message is saved in build-log.txt.
  echo Tell Claude "the build failed" and it can read that file itself.
  pause
  exit /b 1
)

echo.
echo Done. The family installer is in the release-family folder, opening it now.
start "" "%~dp0release-family"
pause
