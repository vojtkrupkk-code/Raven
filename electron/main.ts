import 'dotenv/config';
import {
  BrowserWindow,
  app,
  ipcMain,
  nativeTheme,
  safeStorage,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  executeRavenSearch,
  fetchLiveSuggestions,
  getConfiguredProviders,
} from '../server/search/providers.ts';
import {
  chatWithRavenAi,
  translateWithRaven,
  type RavenChatMessage,
} from '../server/ai/ravenAi.ts';
import type { SearchCategory } from '../server/search/types.ts';
import { buildCleanChromeUserAgent, shouldAllowAuthPopup } from './sessionPolicy.ts';
import { ChromiumTabManager, type DesktopPrivacyConfig, type ViewportBounds } from './tabManager.ts';
import { isAllowedNavigationUrl } from './trackerBlocker.ts';

const VALID_CATEGORIES = new Set<SearchCategory>([
  'all',
  'images',
  'videos',
  'news',
  'maps',
  'shopping',
  'web',
]);

let mainWindow: BrowserWindow | null = null;
let tabManager: ChromiumTabManager | null = null;
let pendingLaunchUrl: string | null = null;

function extractUrlFromArgv(argv: string[]): string | null {
  for (const arg of argv.slice(1)) {
    if (/^https?:\/\//i.test(arg) && isAllowedNavigationUrl(arg)) {
      return arg;
    }
  }
  return null;
}

function getStateFilePath(): string {
  return path.join(app.getPath('userData'), 'raven-state.json');
}

function createMainWindow() {
  const isWindows = process.platform === 'win32';
  const preloadPath = path.join(__dirname, 'preload.cjs');

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 820,
    minHeight: 560,
    title: 'Raven — Internet. Bez zbytečností.',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0B0F17' : '#F8F9FB',
    frame: !isWindows,
    titleBarStyle: isWindows ? 'hidden' : 'default',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });

  tabManager = new ChromiumTabManager(mainWindow);

  // Prevent the browser chrome UI window itself from navigating to external sites
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const devUrl = process.env.RAVEN_DEV_URL;
    if (devUrl && targetUrl.startsWith(devUrl)) return;
    if (targetUrl.startsWith('file://')) return;
    event.preventDefault();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (shouldAllowAuthPopup(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          title: 'Přihlášení přes Google — Raven',
          webPreferences: {
            partition: 'persist:raven-main',
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
          },
        },
      };
    }
    if (isAllowedNavigationUrl(url)) {
      mainWindow?.webContents.send('raven:tab:open-new', { url, isAnonymous: false });
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.once('did-finish-load', () => {
    if (pendingLaunchUrl) {
      mainWindow?.webContents.send('raven:tab:open-new', {
        url: pendingLaunchUrl,
        isAnonymous: false,
      });
      pendingLaunchUrl = null;
    }
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('raven:window:maximized', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('raven:window:maximized', false);
  });

  mainWindow.on('closed', () => {
    tabManager?.destroyAll();
    tabManager = null;
    mainWindow = null;
  });

  const devUrl = process.env.RAVEN_DEV_URL;
  if (devUrl && (devUrl.startsWith('http://localhost:') || devUrl.startsWith('http://127.0.0.1:'))) {
    mainWindow.loadURL(devUrl).catch((err) => console.error('Failed to load dev URL:', err));
  } else {
    const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
    mainWindow.loadFile(indexHtml).catch((err) => console.error('Failed to load Raven UI:', err));
  }
}

function registerIpcHandlers() {
  // Desktop runtime info (real Chromium + Electron versions & Windows DPAPI availability)
  ipcMain.handle('raven:runtime:info', () => ({
    platform: process.platform,
    arch: process.arch,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    chromiumVersion: process.versions.chrome,
    downloadsPath: app.getPath('downloads'),
    osEncryptionAvailable: safeStorage.isEncryptionAvailable(),
    providers: getConfiguredProviders(),
  }));

  // Native Windows 10/11 window controls
  ipcMain.handle('raven:window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('raven:window:toggle-maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('raven:window:close', () => mainWindow?.close());
  ipcMain.handle('raven:window:is-maximized', () => mainWindow?.isMaximized() ?? false);

  // Sync theme with Windows titlebar/nativeTheme
  ipcMain.handle('raven:theme:set', (_e, theme: 'light' | 'dark' | 'system') => {
    nativeTheme.themeSource = theme;
  });

  // Native Chromium WebContentsView controls
  ipcMain.handle(
    'raven:tab:show-web',
    (_e, payload: { tabId: string; url: string; isAnonymous: boolean }) => {
      if (!payload || typeof payload.tabId !== 'string' || typeof payload.url !== 'string') return;
      tabManager?.showWebTab(payload.tabId, payload.url, Boolean(payload.isAnonymous));
    }
  );

  ipcMain.handle('raven:tab:hide-web', () => {
    tabManager?.hideActiveWebTab();
  });

  ipcMain.handle('raven:tab:set-bounds', (_e, bounds: ViewportBounds) => {
    if (!bounds) return;
    tabManager?.setBounds(bounds);
  });

  ipcMain.handle('raven:tab:back', (_e, tabId: string) => tabManager?.goBack(tabId) ?? false);
  ipcMain.handle('raven:tab:forward', (_e, tabId: string) => tabManager?.goForward(tabId) ?? false);
  ipcMain.handle('raven:tab:reload', (_e, tabId: string) => tabManager?.reload(tabId));
  ipcMain.handle('raven:tab:close', (_e, tabId: string) => tabManager?.closeTab(tabId));

  // Privacy & Downloads IPC
  ipcMain.handle('raven:privacy:config', (_e, config: Partial<DesktopPrivacyConfig>) => {
    tabManager?.updatePrivacyConfig(config || {});
  });
  ipcMain.handle('raven:privacy:clear-data', async () => {
    await tabManager?.clearBrowsingData();
  });
  ipcMain.handle('raven:download:show-in-folder', (_e, downloadId: string) => {
    return tabManager?.showDownloadInFolder(downloadId) ?? false;
  });

  // Built-in Live Search, Autocomplete & Raven AI (works standalone in .exe without external Express server)
  ipcMain.handle(
    'raven:search:execute',
    async (_e, payload: { query: string; category: string; engine: string; page?: number }) => {
      const q = typeof payload?.query === 'string' ? payload.query.trim() : '';
      if (!q || q.length > 300) {
        throw new Error('Zadejte platný vyhledávací dotaz.');
      }
      const category: SearchCategory = VALID_CATEGORIES.has(payload.category as SearchCategory)
        ? (payload.category as SearchCategory)
        : 'all';
      const engine = payload.engine === 'wikipedia' ? 'wikipedia' : 'hybrid';
      const page = typeof payload.page === 'number' && Number.isFinite(payload.page) ? payload.page : 1;
      return executeRavenSearch(q, category, engine, page);
    }
  );

  ipcMain.handle('raven:search:suggest', async (_e, query: string) => {
    const q = typeof query === 'string' ? query.trim() : '';
    if (q.length < 2 || q.length > 150) return [];
    return fetchLiveSuggestions(q);
  });

  ipcMain.handle('raven:ai:chat', async (_e, messages: RavenChatMessage[]) => {
    const list = Array.isArray(messages) ? messages : [];
    return chatWithRavenAi(list);
  });

  ipcMain.handle(
    'raven:ai:translate',
    async (_e, payload: { text: string; sourceLang: string; targetLang: string }) => {
      const text = typeof payload?.text === 'string' ? payload.text : '';
      const sourceLang = typeof payload?.sourceLang === 'string' ? payload.sourceLang : 'auto';
      const targetLang = typeof payload?.targetLang === 'string' ? payload.targetLang : 'en';
      return translateWithRaven(text, sourceLang, targetLang);
    }
  );

  // Local userData state persistence
  ipcMain.handle('raven:storage:load', () => {
    try {
      const file = getStateFilePath();
      if (!fs.existsSync(file)) return null;
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  });

  ipcMain.handle('raven:storage:save', (_e, data: unknown) => {
    try {
      const file = getStateFilePath();
      fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
      return true;
    } catch {
      return false;
    }
  });
}

// Single-instance lock for Windows desktop app + Default Browser URL handoff
pendingLaunchUrl = extractUrlFromArgv(process.argv);

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const incomingUrl = extractUrlFromArgv(commandLine);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (incomingUrl) {
        mainWindow.webContents.send('raven:tab:open-new', {
          url: incomingUrl,
          isAnonymous: false,
        });
      }
    }
  });

  app.whenReady().then(() => {
    app.userAgentFallback = buildCleanChromeUserAgent(app.userAgentFallback || '');
    registerIpcHandlers();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('before-quit', () => {
    tabManager?.flushPersistentCookies().catch(() => {});
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
