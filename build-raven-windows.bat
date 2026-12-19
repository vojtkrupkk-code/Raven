@echo off
chcp 65001 >nul
setlocal
title Sestaveni Raven Browser (.exe) pro Windows

cd /d "%~dp0"

echo ========================================================
echo   Raven Browser - sestaveni nativni Windows aplikace
echo ========================================================
echo.

if not exist "%~dp0package.json" (
  echo [CHYBA] Nenalezen soubor package.json ve slozce:
  echo   %~dp0
  echo.
  echo Tento .bat skript nelze spustit samostatne ze slozky Downloads.
  echo Nejprve stahnete a rozbalte cely projekt Raven (z GitHubu nebo
  echo exportem z AI Studia), presunte tento soubor do hlavni slozky
  echo projektu vedle package.json a spuste jej tam.
  echo.
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [CHYBA] Node.js neni nainstalovan.
  echo Stahnete LTS verzi z https://nodejs.org/ a spuste tento soubor znovu.
  echo.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [CHYBA] npm nebyl nalezen. Preinstalujte Node.js z https://nodejs.org/
  echo.
  pause
  exit /b 1
)

echo [1/4] Instaluji zakladni balicky...
call npm install --legacy-peer-deps
if errorlevel 1 goto :error

echo.
echo [2/4] Instaluji Electron a nastroje pro tvorbu .exe...
call npm --prefix electron install
if errorlevel 1 goto :error

echo.
echo [3/4] Kompiluji rozhrani a jadro Raven (Chromium)...
set "ELECTRON_BUILD=1"
call npx vite build
if errorlevel 1 goto :error
call node scripts\build-electron.mjs
if errorlevel 1 goto :error

echo.
echo [4/4] Vytvarim Windows instalator a prenosnou verzi (.exe)...
for /f "delims=" %%V in ('node -p "require('./electron/node_modules/electron/package.json').version"') do set "ELECTRON_VERSION=%%V"
if "%ELECTRON_VERSION%"=="" goto :error
call "%~dp0electron\node_modules\.bin\electron-builder.cmd" --win nsis portable --x64 --publish never --config electron-builder.yml -c.electronVersion="%ELECTRON_VERSION%" -c.npmRebuild=false
if errorlevel 1 goto :error

echo.
echo ========================================================
echo   HOTOVO! Instalatory najdete ve slozce: release\
echo   - Raven-Setup-1.0.0-x64.exe
echo   - Raven-Portable-1.0.0-x64.exe
echo ========================================================
echo.
if exist "%~dp0release" explorer "%~dp0release"
pause
exit /b 0

:error
echo.
echo [CHYBA] Sestaveni selhalo. Zkontrolujte zpravu vyse.
echo.
pause
exit /b 1
