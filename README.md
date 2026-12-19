# Raven — Internet. Bez zbytečností.

Minimalistický desktopový internetový prohlížeč pro **Windows 10** a **Windows 11** postavený na **Electron + Chromium (`WebContentsView`)**, Reactu a TypeScriptu.

## Sestavení instalačního souboru `.exe` (Windows 10 / 11)

Požadavky: Windows 10 nebo Windows 11, Node.js 20+.

```bash
npm install
npm run dist:win
```

Výstupní instalační balíčky najdete ve složce `release/`:
- `Raven-Setup-1.0.0-x64.exe` / `Raven-Setup-1.0.0-arm64.exe` — klasický Windows instalátor (NSIS) se zástupcem na ploše, v nabídce Start a odinstalátorem.
- `Raven-Portable-1.0.0-x64.exe` — přenosná spustitelná verze bez instalace.

## Spuštění desktopové aplikace v režimu vývoje

```bash
npm run electron:start
```

## Automatické sestavení `.exe` přes GitHub Actions

Soubor `.github/workflows/build-windows.yml` automaticky spustí testy, sestaví Electron aplikaci na `windows-latest` a uloží `Raven-Setup-*.exe` jako artefakt ke stažení.
