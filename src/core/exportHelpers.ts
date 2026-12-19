import type { Bookmark, DownloadItem } from './types';

function triggerBrowserFileDownload(filename: string, content: string, mimeType: string): DownloadItem {
  const blob = new Blob([content], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);

  return {
    id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    filename,
    url: `raven://export/${filename}`,
    sizeBytes: blob.size,
    status: 'completed',
    startedAt: Date.now(),
    mimeType,
  };
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function downloadWindowsInstallerAsset(
  type: 'exe' | 'zip',
  fallbackFilename: string
): Promise<{ filename: string; sizeBytes: number }> {
  const res = await fetch(`/api/windows-installer/payload?type=${type}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Instalační soubor se nepodařilo stáhnout ze serveru.');
  }
  const data = (await res.json()) as {
    filename?: string;
    sizeBytes?: number;
    base64?: string;
  };
  if (!data.base64) {
    throw new Error('Instalační soubor je prázdný.');
  }

  const filename = data.filename || fallbackFilename;
  const bytes = decodeBase64ToBytes(data.base64);
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: 'application/octet-stream' });
  const objectUrl = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);

  return { filename, sizeBytes: bytes.byteLength };
}

export function exportBookmarksAsJson(bookmarks: Bookmark[]): DownloadItem {
  const payload = JSON.stringify(
    {
      application: 'Raven',
      exportedAt: new Date().toISOString(),
      bookmarks,
    },
    null,
    2
  );
  return triggerBrowserFileDownload('raven-zalozky.json', payload, 'application/json');
}

export function downloadWindowsBuildScript(): DownloadItem {
  const script = `@echo off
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
call node scripts\\build-electron.mjs
if errorlevel 1 goto :error

echo.
echo [4/4] Vytvarim Windows instalator a prenosnou verzi (.exe)...
for /f "delims=" %%V in ('node -p "require('./electron/node_modules/electron/package.json').version"') do set "ELECTRON_VERSION=%%V"
if "%ELECTRON_VERSION%"=="" goto :error
call "%~dp0electron\\node_modules\\.bin\\electron-builder.cmd" --win nsis portable --x64 --publish never --config electron-builder.yml -c.electronVersion="%ELECTRON_VERSION%" -c.npmRebuild=false
if errorlevel 1 goto :error

echo.
echo ========================================================
echo   HOTOVO! Instalatory najdete ve slozce: release\\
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
`.replace(/\n/g, '\r\n');

  return triggerBrowserFileDownload('build-raven-windows.bat', script, 'text/plain');
}

export function downloadDesktopArchitectureBlueprint(): DownloadItem {
  const markdown = `# Raven — Desktopová aplikace pro Windows 10 a Windows 11

## 1. Implementovaná architektura Electron + Chromium
Projekt obsahuje plnohodnotnou desktopovou vrstvu v adresáři \`electron/\`:
- \`electron/main.ts\`: Hlavní proces Electron, nativní bezrámečkové okno Windows 10/11, vestavěný vyhledávací backend a ukládání uživatelských dat (\`app.getPath('userData')\`).
- \`electron/tabManager.ts\`: Nativní panely přes Chromium \`WebContentsView\` — plné vykreslování Gmailu, Seznam Emailu, Outlooku, YouTube i bankovnictví bez omezení webového rámce.
- \`electron/trackerBlocker.ts\`: Síťové blokování sledovacích skriptů (\`session.webRequest.onBeforeRequest\`), oddělený anonymní kontejner (\`raven-anonymous\`), blokování vyskakovacích oken a správa oprávnění webů.
- \`electron/preload.ts\`: Zabezpečený \`contextBridge\` se zapnutým \`sandbox: true\` a \`contextIsolation: true\`.

## 2. Jak vytvořit instalační soubor .exe na Windows 10 / 11
1. Nainstalujte Node.js 20+ a otevřete složku projektu v terminálu.
2. Spusťte \`npm install\`.
3. Spusťte \`npm run dist:win\`.
4. Ve složce \`release/\` vznikne podepsatelný instalátor \`Raven-Setup-1.0.0.exe\` (NSIS pro x64 i ARM64) a přenosná verze \`Raven-Portable-1.0.0.exe\`.

## 3. Automatické sestavení v cloudu (GitHub Actions)
Soubor \`.github/workflows/build-windows.yml\` automaticky sestaví Windows \`.exe\` instalátor na runneru \`windows-latest\` a nahraje jej jako stažitelný artefakt.
`;

  return triggerBrowserFileDownload('raven-windows-instrukce.md', markdown, 'text/markdown');
}
