import { contextBridge, ipcRenderer } from 'electron';

export interface RavenDesktopBridge {
  isDesktop: true;
  getRuntimeInfo(): Promise<{
    platform: string;
    arch: string;
    appVersion: string;
    electronVersion: string;
    chromiumVersion: string;
    downloadsPath: string;
    osEncryptionAvailable: boolean;
    providers: Record<string, boolean>;
  }>;
  minimizeWindow(): Promise<void>;
  toggleMaximizeWindow(): Promise<boolean>;
  closeWindow(): Promise<void>;
  isWindowMaximized(): Promise<boolean>;
  setTheme(theme: 'light' | 'dark' | 'system'): Promise<void>;
  showWebTab(payload: { tabId: string; url: string; isAnonymous: boolean }): Promise<void>;
  hideWebTab(): Promise<void>;
  setWebViewportBounds(bounds: { x: number; y: number; width: number; height: number }): Promise<void>;
  tabGoBack(tabId: string): Promise<boolean>;
  tabGoForward(tabId: string): Promise<boolean>;
  tabReload(tabId: string): Promise<void>;
  tabClose(tabId: string): Promise<void>;
  updatePrivacyConfig(config: {
    blockTrackers?: boolean;
    blockPopups?: boolean;
    permissions?: {
      location: 'ask' | 'block' | 'allow';
      camera: 'ask' | 'block' | 'allow';
      microphone: 'ask' | 'block' | 'allow';
      notifications: 'ask' | 'block' | 'allow';
      popups: 'block' | 'allow';
    };
  }): Promise<void>;
  clearBrowsingData(): Promise<void>;
  showDownloadInFolder(downloadId: string): Promise<boolean>;
  search(payload: { query: string; category: string; engine: string; page?: number }): Promise<unknown>;
  suggest(query: string): Promise<Array<{ text: string; source: 'live' | 'wikipedia' }>>;
  chatAi(messages: Array<{ role: 'user' | 'assistant'; text: string }>): Promise<{ reply: string }>;
  translate(payload: {
    text: string;
    sourceLang: string;
    targetLang: string;
  }): Promise<{
    translatedText: string;
    detectedLanguageCode: string;
    detectedLanguageName: string;
    alternatives: string[];
    pronunciation?: string;
    usageNote?: string;
  }>;
  loadPersistedState(): Promise<unknown>;
  savePersistedState(state: unknown): Promise<boolean>;
  onWindowMaximized(cb: (maximized: boolean) => void): () => void;
  onTrackerBlocked(cb: (info: { url: string; isAnonymous: boolean }) => void): () => void;
  onTabStateChanged(
    cb: (state: {
      tabId: string;
      url: string;
      title: string;
      canGoBack: boolean;
      canGoForward: boolean;
      isLoading: boolean;
    }) => void
  ): () => void;
  onTabTitleUpdated(cb: (info: { tabId: string; url: string; title: string }) => void): () => void;
  onOpenNewTabRequested(cb: (info: { url: string; isAnonymous: boolean }) => void): () => void;
  onDownloadUpdated(
    cb: (item: {
      id: string;
      filename: string;
      url: string;
      sizeBytes: number;
      receivedBytes: number;
      status: 'in_progress' | 'completed' | 'cancelled';
      startedAt: number;
      mimeType: string;
      hasLocalFile: boolean;
    }) => void
  ): () => void;
}

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: RavenDesktopBridge = {
  isDesktop: true,
  getRuntimeInfo: () => ipcRenderer.invoke('raven:runtime:info'),
  minimizeWindow: () => ipcRenderer.invoke('raven:window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('raven:window:toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('raven:window:close'),
  isWindowMaximized: () => ipcRenderer.invoke('raven:window:is-maximized'),
  setTheme: (theme) => ipcRenderer.invoke('raven:theme:set', theme),
  showWebTab: (payload) => ipcRenderer.invoke('raven:tab:show-web', payload),
  hideWebTab: () => ipcRenderer.invoke('raven:tab:hide-web'),
  setWebViewportBounds: (bounds) => ipcRenderer.invoke('raven:tab:set-bounds', bounds),
  tabGoBack: (tabId) => ipcRenderer.invoke('raven:tab:back', tabId),
  tabGoForward: (tabId) => ipcRenderer.invoke('raven:tab:forward', tabId),
  tabReload: (tabId) => ipcRenderer.invoke('raven:tab:reload', tabId),
  tabClose: (tabId) => ipcRenderer.invoke('raven:tab:close', tabId),
  updatePrivacyConfig: (config) => ipcRenderer.invoke('raven:privacy:config', config),
  clearBrowsingData: () => ipcRenderer.invoke('raven:privacy:clear-data'),
  showDownloadInFolder: (downloadId) => ipcRenderer.invoke('raven:download:show-in-folder', downloadId),
  search: (payload) => ipcRenderer.invoke('raven:search:execute', payload),
  suggest: (query) => ipcRenderer.invoke('raven:search:suggest', query),
  chatAi: (messages) => ipcRenderer.invoke('raven:ai:chat', messages),
  translate: (payload) => ipcRenderer.invoke('raven:ai:translate', payload),
  loadPersistedState: () => ipcRenderer.invoke('raven:storage:load'),
  savePersistedState: (state) => ipcRenderer.invoke('raven:storage:save', state),
  onWindowMaximized: (cb) => subscribe('raven:window:maximized', cb),
  onTrackerBlocked: (cb) => subscribe('raven:privacy:tracker-blocked', cb),
  onTabStateChanged: (cb) => subscribe('raven:tab:state', cb),
  onTabTitleUpdated: (cb) => subscribe('raven:tab:title', cb),
  onOpenNewTabRequested: (cb) => subscribe('raven:tab:open-new', cb),
  onDownloadUpdated: (cb) => subscribe('raven:download:updated', cb),
};

contextBridge.exposeInMainWorld('ravenDesktop', api);
