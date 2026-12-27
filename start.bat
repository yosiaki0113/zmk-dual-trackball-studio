@echo off
chcp 65001 >nul
setlocal
title ZMK Dual-Trackball Studio Server
pushd "%~dp0"

set "NODE_EXE="
for /f "delims=" %%I in ('where node 2^>nul') do (
  if not defined NODE_EXE set "NODE_EXE=%%I"
)
if not defined NODE_EXE if exist "C:\Program Files\nodejs\node.exe" set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not defined NODE_EXE if exist "C:\Program Files (x86)\nodejs\node.exe" set "NODE_EXE=C:\Program Files (x86)\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE_EXE if defined NVM_SYMLINK if exist "%NVM_SYMLINK%\node.exe" set "NODE_EXE=%NVM_SYMLINK%\node.exe"

if not defined NODE_EXE (
  echo [ERROR] Node.js ^(node.exe^) was not found.
  echo Please install Node.js from https://nodejs.org/
  pause
  exit /b 1
)

echo Using Node.js: "%NODE_EXE%"
"%NODE_EXE%" "%~dp0scripts\server.mjs" --open
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
  echo.
  echo [ERROR] Server exited with code %EXIT_CODE%.
  pause
)
exit /b %EXIT_CODE%
