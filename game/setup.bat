@echo off
title Abyssal System - Setup
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Installing it now...
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  if errorlevel 1 (
    echo.
    echo Could not install Node.js automatically.
    echo Install the LTS version from https://nodejs.org, then double-click setup.bat again.
    pause
    exit /b 1
  )
  set "PATH=%PATH%;%ProgramFiles%\nodejs"
)

echo.
echo Installing the game's packages. The first time takes a few minutes...
call npm install
if errorlevel 1 (
  echo.
  echo Setup failed. Copy the message above and send it to Claude.
  pause
  exit /b 1
)

echo.
echo Setup done. Double-click run.bat to play.
pause
