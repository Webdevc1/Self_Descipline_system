@echo off
title Abyssal System
cd /d "%~dp0"
where node >nul 2>nul || set "PATH=%PATH%;%ProgramFiles%\nodejs"

if not exist node_modules (
  echo First run: setting things up...
  call setup.bat
)

echo Starting Abyssal System... (keep this window open while you play)
call npm run app > run-log.txt 2>&1
if errorlevel 1 (
  type run-log.txt
  echo.
  echo SOMETHING WENT WRONG. The full message is saved in run-log.txt.
  echo Tell Claude and it can read that file itself.
  pause
)
