import { BrowserWindow, WebContentsView, app, session, shell } from 'electron';
import type { Session } from 'electron';
import path from 'node:path';
import {
  buildCleanChromeUserAgent,
  isGoogleSessionUrl,
  shouldAllowAuthPopup,
} from './sessionPolicy.ts';
import { isAllowedNavigationUrl, shouldBlockTrackerRequest } from './trackerBlocker.ts';

export interface ViewportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopPrivacyConfig {
  blockTrackers: boolean;
  blockPopups: boolean;
  permissions: {
    location: 'ask' | 'block' | 'allow';
    camera: 'ask' | 'block' | 'allow';
    microphone: 'ask' | 'block' | 'allow';
    notifications: 'ask' | 'block' | 'allow';
    popups: 'block' | 'allow';
  };
}

interface ManagedTabView {
  tabId: string;
  isAnonymous: boolean;
  view: WebContentsView;
  lastUrl: string;
}

export class ChromiumTabManager {
  private readonly mainWindow: BrowserWindow;
  private readonly tabs = new Map<string, ManagedTabView>();
  private readonly downloadPathsById = new Map<string, string>();
  private readonly configuredSessions = new WeakSet<Session>();
  private readonly cleanUserAgent: string;
  private activeTabId: string | null = null;
  private bounds: ViewportBounds = { x: 0, y: 84, width: 1280, height: 720 };
  private isVisible = false;
  private privacy: DesktopPrivacyConfig = {
    blockTrackers: true,
    blockPopups: true,
    permissions: {
      location: 'ask',
      camera: 'ask',
      microphone: 'ask',
      notifications: 'block',
      popups: 'block',
    },
  };

  constructor(mainWindow: BrowserWindow) {
    this.mainWindow = mainWindow;
    this.cleanUserAgent = buildCleanChromeUserAgent(app.userAgentFallback || '');
    app.userAgentFallback = this.cleanUserAgent;
    this.configureSession(session.fromPartition('persist:raven-main'), false);
    this.configureSession(session.fromPartition('raven-anonymous'), true);
  }

  public updatePrivacyConfig(config: Partial<DesktopPrivacyConfig>) {
    this.privacy = {
      ...this.privacy,
      ...config,
      permissions: {
        ...this.privacy.permissions,
        ...(config.permissions || {}),
      },
    };
  }

  private sendToUi(channel: string, payload: unknown) {
    if (!this.mainWindow.isDestroyed() && !this.mainWindow.webContents.isDestroyed()) {
      this.mainWindow.webContents.send(channel, payload);
    }
  }

  private configureSession(ses: Session, isAnonymous: boolean) {
    if (this.configuredSessions.has(ses)) return;
    this.configuredSessions.add(ses);

    // Use a clean Chromium User-Agent so Google Accounts / Gmail accept sign-in natively
    ses.setUserAgent(this.cleanUserAgent);

    // 1. Native Chromium Network Tracker Blocker
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      const blocked = shouldBlockTrackerRequest({
        url: details.url,
        resourceType: details.resourceType,
        pageUrl: details.referrer,
        enabled: this.privacy.blockTrackers,
      });

      if (blocked) {
        this.sendToUi('raven:privacy:tracker-blocked', {
          url: details.url,
          isAnonymous,
        });
        callback({ cancel: true });
        return;
      }
      callback({});
    });

    // 2. Native Chromium Site Permission Enforcement
    ses.setPermissionRequestHandler((_webContents, permission, callback) => {
      if (permission === 'geolocation') {
        callback(this.privacy.permissions.location === 'allow');
        return;
      }
      if (permission === 'notifications') {
        callback(this.privacy.permissions.notifications === 'allow');
        return;
      }
      if (permission === 'media') {
        const allowMedia =
          this.privacy.permissions.camera === 'allow' ||
          this.privacy.permissions.microphone === 'allow';
        callback(allowMedia);
        return;
      }
      callback(false);
    });

    // 3. Native Windows Downloads Manager
    ses.on('will-download', (_event, item) => {
      const id = `dl-native-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const filename = item.getFilename();
      const savePath = path.join(app.getPath('downloads'), filename);
      item.setSavePath(savePath);
      this.downloadPathsById.set(id, savePath);

      const emitUpdate = (status: 'in_progress' | 'completed' | 'cancelled') => {
        this.sendToUi('raven:download:updated', {
          id,
          filename,
          url: item.getURL(),
          sizeBytes: item.getTotalBytes() || item.getReceivedBytes(),
          receivedBytes: item.getReceivedBytes(),
          status,
          startedAt: Date.now(),
          mimeType: item.getMimeType() || 'application/octet-stream',
          hasLocalFile: status === 'completed',
        });
      };

      emitUpdate('in_progress');
      item.on('updated', () => emitUpdate('in_progress'));
      item.once('done', (_doneEvent, state) => {
        emitUpdate(state === 'completed' ? 'completed' : 'cancelled');
      });
    });
  }

  private getOrCreateTabView(tabId: string, isAnonymous: boolean): ManagedTabView {
    const existing = this.tabs.get(tabId);
    if (existing) return existing;

    const partition = isAnonymous ? 'raven-anonymous' : 'persist:raven-main';
    const view = new WebContentsView({
      webPreferences: {
        partition,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        spellcheck: true,
      },
    });

    const wc = view.webContents;
    wc.setUserAgent(this.cleanUserAgent);

    // Allow HTTPS OAuth / Google Sign-In popups in the same persistent session partition
    // so window.opener completes SSO and Gmail stays logged in across restarts.
    wc.setWindowOpenHandler(({ url, disposition }) => {
      if (!isAllowedNavigationUrl(url)) {
        return { action: 'deny' };
      }
      if (shouldAllowAuthPopup(url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            title: 'Přihlášení — Raven',
            webPreferences: {
              partition,
              nodeIntegration: false,
              contextIsolation: true,
              sandbox: true,
              webSecurity: true,
            },
          },
        };
      }
      if (
        this.privacy.permissions.popups === 'block' &&
        disposition !== 'foreground-tab' &&
        disposition !== 'background-tab' &&
        disposition !== 'new-window'
      ) {
        return { action: 'deny' };
      }
      this.sendToUi('raven:tab:open-new', { url, isAnonymous });
      return { action: 'deny' };
    });

    const emitNavState = (url: string) => {
      if (!isAnonymous && isGoogleSessionUrl(url)) {
        session.fromPartition('persist:raven-main').cookies.flushStore().catch(() => {});
      }
      this.sendToUi('raven:tab:state', {
        tabId,
        url,
        title: wc.getTitle() || url,
        canGoBack: wc.navigationHistory.canGoBack(),
        canGoForward: wc.navigationHistory.canGoForward(),
        isLoading: wc.isLoading(),
      });
    };

    wc.on('did-start-loading', () => emitNavState(wc.getURL()));
    wc.on('did-stop-loading', () => emitNavState(wc.getURL()));
    wc.on('did-navigate', (_e, url) => emitNavState(url));
    wc.on('did-navigate-in-page', (_e, url) => emitNavState(url));
    wc.on('page-title-updated', (_e, title) => {
      this.sendToUi('raven:tab:title', { tabId, url: wc.getURL(), title });
    });

    const managed: ManagedTabView = { tabId, isAnonymous, view, lastUrl: '' };
    this.tabs.set(tabId, managed);
    return managed;
  }

  public showWebTab(tabId: string, url: string, isAnonymous: boolean) {
    if (!isAllowedNavigationUrl(url)) return;

    const managed = this.getOrCreateTabView(tabId, isAnonymous);

    // Detach previously visible view if switching tabs
    if (this.activeTabId && this.activeTabId !== tabId) {
      const prev = this.tabs.get(this.activeTabId);
      if (prev) {
        this.mainWindow.contentView.removeChildView(prev.view);
      }
    }

    if (!this.isVisible || this.activeTabId !== tabId) {
      this.mainWindow.contentView.addChildView(managed.view);
    }

    this.activeTabId = tabId;
    this.isVisible = true;
    managed.view.setBounds(this.bounds);

    if (managed.lastUrl !== url && managed.view.webContents.getURL() !== url) {
      managed.lastUrl = url;
      managed.view.webContents.loadURL(url).catch(() => {});
    }
  }

  public hideActiveWebTab() {
    if (!this.activeTabId || !this.isVisible) return;
    const current = this.tabs.get(this.activeTabId);
    if (current) {
      this.mainWindow.contentView.removeChildView(current.view);
    }
    this.isVisible = false;
  }

  public setBounds(bounds: ViewportBounds) {
    this.bounds = {
      x: Math.max(0, Math.round(bounds.x)),
      y: Math.max(0, Math.round(bounds.y)),
      width: Math.max(0, Math.round(bounds.width)),
      height: Math.max(0, Math.round(bounds.height)),
    };
    if (this.isVisible && this.activeTabId) {
      const current = this.tabs.get(this.activeTabId);
      if (current) {
        current.view.setBounds(this.bounds);
      }
    }
  }

  public goBack(tabId: string): boolean {
    const tab = this.tabs.get(tabId);
    if (tab && tab.view.webContents.navigationHistory.canGoBack()) {
      tab.view.webContents.navigationHistory.goBack();
      return true;
    }
    return false;
  }

  public goForward(tabId: string): boolean {
    const tab = this.tabs.get(tabId);
    if (tab && tab.view.webContents.navigationHistory.canGoForward()) {
      tab.view.webContents.navigationHistory.goForward();
      return true;
    }
    return false;
  }

  public reload(tabId: string) {
    const tab = this.tabs.get(tabId);
    if (tab) {
      tab.view.webContents.reload();
    }
  }

  public closeTab(tabId: string) {
    const tab = this.tabs.get(tabId);
    if (!tab) return;
    if (this.activeTabId === tabId) {
      this.hideActiveWebTab();
      this.activeTabId = null;
    }
    tab.view.webContents.close();
    this.tabs.delete(tabId);

    // Clear anonymous Chromium session automatically once all anonymous tabs are closed
    if (tab.isAnonymous) {
      const anyAnonLeft = Array.from(this.tabs.values()).some((t) => t.isAnonymous);
      if (!anyAnonLeft) {
        session
          .fromPartition('raven-anonymous')
          .clearStorageData()
          .catch(() => {});
      }
    }
  }

  public async clearBrowsingData() {
    await Promise.allSettled([
      session.fromPartition('persist:raven-main').clearStorageData(),
      session.fromPartition('persist:raven-main').clearCache(),
      session.fromPartition('raven-anonymous').clearStorageData(),
    ]);
  }

  public showDownloadInFolder(downloadId: string): boolean {
    const savedPath = this.downloadPathsById.get(downloadId);
    if (!savedPath) return false;
    shell.showItemInFolder(savedPath);
    return true;
  }

  public async flushPersistentCookies() {
    await session.fromPartition('persist:raven-main').cookies.flushStore().catch(() => {});
  }

  public destroyAll() {
    this.flushPersistentCookies().catch(() => {});
    for (const tabId of Array.from(this.tabs.keys())) {
      this.closeTab(tabId);
    }
  }
}
