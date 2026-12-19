import type {
  Bookmark,
  BrowserSettings,
  BrowserState,
  BrowserTab,
  DownloadItem,
  FavoriteService,
  HistoryRecord,
  ReadingListItem,
} from './types';
import { DEFAULT_HOME_WIDGETS } from './widgets';
import {
  analyzeUrlSecurity,
  getFriendlyTitleForUrl,
  isInternalRavenUrl,
  RAVEN_HOME_URL,
  stripTrackingParams,
} from './urlUtils';

export const DEFAULT_FAVORITES: FavoriteService[] = [
  { id: 'fav-youtube', name: 'YouTube', url: 'https://www.youtube.com', category: 'media', isDefault: true },
  { id: 'fav-google', name: 'Google', url: 'https://www.google.com', category: 'custom', isDefault: true },
  { id: 'fav-github', name: 'GitHub', url: 'https://github.com', category: 'custom', isDefault: true },
  { id: 'fav-reddit', name: 'Reddit', url: 'https://www.reddit.com', category: 'custom', isDefault: true },
  { id: 'fav-gmail', name: 'Gmail', url: 'https://mail.google.com', category: 'mail', isDefault: true },
];

export const DEFAULT_BOOKMARKS: Bookmark[] = [
  {
    id: 'bm-wiki-cs',
    title: 'Wikipedie — Otevřená encyklopedie',
    url: 'https://cs.wikipedia.org',
    folder: 'Lišta záložek',
    createdAt: 1730000000000,
  },
  {
    id: 'bm-seznam',
    title: 'Seznam.cz',
    url: 'https://www.seznam.cz',
    folder: 'Lišta záložek',
    createdAt: 1730000001000,
  },
  {
    id: 'bm-osm',
    title: 'OpenStreetMap',
    url: 'https://www.openstreetmap.org',
    folder: 'Lišta záložek',
    createdAt: 1730000002000,
  },
];

export const DEFAULT_SETTINGS: BrowserSettings = {
  theme: 'dark',
  accent: 'indigo',
  fontScale: 'normal',
  wallpaper: 'dream-lake',
  weatherCity: 'Nymburk',
  showWeatherOnHome: true,
  showAppLauncherOnHome: true,
  showAiOverview: true,
  safeSearch: false,
  openSearchResultsInNewTab: false,
  startupBehavior: 'home',
  homeWidgets: [...DEFAULT_HOME_WIDGETS],
  zoomLevel: 100,
  showSidebar: true,
  showBookmarksBar: false,
  compactChrome: false,
  searchEngine: 'raven-hybrid',
  enableSuggestions: true,
  homeUrl: RAVEN_HOME_URL,
  showFavoritesOnHome: true,
  showSloganOnHome: true,
  stripTrackingParams: true,
  blockTrackers: true,
  phishingProtection: true,
  blockPopups: true,
  clearHistoryOnExit: false,
  cookiesPolicy: 'block-third-party',
  permissions: {
    location: 'ask',
    camera: 'ask',
    microphone: 'ask',
    notifications: 'block',
    popups: 'block',
  },
};

export function createTab(
  initialUrl: string = RAVEN_HOME_URL,
  options: { isAnonymous?: boolean; id?: string; title?: string } = {}
): BrowserTab {
  const id = options.id || `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    entries: [{ url: initialUrl, title: options.title || getFriendlyTitleForUrl(initialUrl) }],
    currentIndex: 0,
    isAnonymous: Boolean(options.isAnonymous),
    isLoading: false,
    reloadNonce: 0,
    phishingBypassedUrls: [],
  };
}

export function getActiveTab(state: BrowserState): BrowserTab {
  return state.tabs.find((t) => t.id === state.activeTabId) || state.tabs[0];
}

export function getCurrentEntry(tab: BrowserTab) {
  return tab.entries[tab.currentIndex] || { url: RAVEN_HOME_URL, title: 'Nová karta' };
}

export function canGoBack(tab: BrowserTab): boolean {
  return tab.currentIndex > 0;
}

export function canGoForward(tab: BrowserTab): boolean {
  return tab.currentIndex < tab.entries.length - 1;
}

export function createInitialBrowserState(): BrowserState {
  const firstTab = createTab(RAVEN_HOME_URL, { id: 'tab-initial' });
  return {
    tabs: [firstTab],
    activeTabId: firstTab.id,
    favorites: [...DEFAULT_FAVORITES],
    bookmarks: [...DEFAULT_BOOKMARKS],
    readingList: [],
    history: [],
    downloads: [],
    settings: {
      ...DEFAULT_SETTINGS,
      homeWidgets: [...DEFAULT_HOME_WIDGETS],
      permissions: { ...DEFAULT_SETTINGS.permissions },
    },
    privacyStats: {
      trackingParamsStripped: 0,
      trackersBlocked: 0,
      phishingWarningsShown: 0,
    },
  };
}

export function navigateTabInState(
  state: BrowserState,
  tabId: string,
  rawTargetUrl: string,
  customTitle?: string,
  now: number = Date.now()
): BrowserState {
  const targetTab = state.tabs.find((t) => t.id === tabId);
  if (!targetTab) return state;

  const { cleanUrl, strippedCount } = stripTrackingParams(
    rawTargetUrl,
    state.settings.stripTrackingParams
  );
  const assessment = analyzeUrlSecurity(cleanUrl, state.settings.phishingProtection);
  const title = customTitle || getFriendlyTitleForUrl(cleanUrl);

  const current = getCurrentEntry(targetTab);
  const isSameUrl = current.url === cleanUrl;

  const updatedTabs = state.tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    if (isSameUrl) {
      return {
        ...tab,
        reloadNonce: tab.reloadNonce + 1,
      };
    }
    const nextEntries = [...tab.entries.slice(0, tab.currentIndex + 1), { url: cleanUrl, title }];
    return {
      ...tab,
      entries: nextEntries,
      currentIndex: nextEntries.length - 1,
      reloadNonce: tab.reloadNonce + 1,
    };
  });

  // Never record browsing history for anonymous tabs or home/settings pages
  const shouldRecordHistory =
    !targetTab.isAnonymous &&
    cleanUrl !== RAVEN_HOME_URL &&
    !cleanUrl.startsWith('raven://settings') &&
    assessment.level !== 'phishing';

  let nextHistory = state.history;
  if (shouldRecordHistory) {
    const newRecord: HistoryRecord = {
      id: `hist-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      url: cleanUrl,
      visitedAt: now,
    };
    nextHistory = [newRecord, ...state.history].slice(0, 250);
  }

  return {
    ...state,
    tabs: updatedTabs,
    history: nextHistory,
    privacyStats: {
      trackingParamsStripped: state.privacyStats.trackingParamsStripped + strippedCount,
      trackersBlocked: state.privacyStats.trackersBlocked,
      phishingWarningsShown:
        state.privacyStats.phishingWarningsShown + (assessment.level === 'phishing' ? 1 : 0),
    },
  };
}

export function goBackInTab(state: BrowserState, tabId: string): BrowserState {
  return {
    ...state,
    tabs: state.tabs.map((tab) =>
      tab.id === tabId && tab.currentIndex > 0
        ? { ...tab, currentIndex: tab.currentIndex - 1 }
        : tab
    ),
  };
}

export function goForwardInTab(state: BrowserState, tabId: string): BrowserState {
  return {
    ...state,
    tabs: state.tabs.map((tab) =>
      tab.id === tabId && tab.currentIndex < tab.entries.length - 1
        ? { ...tab, currentIndex: tab.currentIndex + 1 }
        : tab
    ),
  };
}

export function updateTabTitle(state: BrowserState, tabId: string, url: string, title: string): BrowserState {
  const trimmed = title.trim();
  if (!trimmed) return state;

  const updatedTabs = state.tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    const entries = tab.entries.map((entry, idx) =>
      idx === tab.currentIndex && entry.url === url ? { ...entry, title: trimmed } : entry
    );
    return { ...tab, entries };
  });

  // Also update most recent matching history entry if non-anonymous
  const active = state.tabs.find((t) => t.id === tabId);
  let nextHistory = state.history;
  if (active && !active.isAnonymous && state.history.length > 0 && state.history[0].url === url) {
    nextHistory = [{ ...state.history[0], title: trimmed }, ...state.history.slice(1)];
  }

  return {
    ...state,
    tabs: updatedTabs,
    history: nextHistory,
  };
}

export function openNewTabInState(
  state: BrowserState,
  url: string = RAVEN_HOME_URL,
  options: { isAnonymous?: boolean; activate?: boolean } = {}
): BrowserState {
  const newTab = createTab(url, { isAnonymous: options.isAnonymous });
  const activate = options.activate !== false;
  return {
    ...state,
    tabs: [...state.tabs, newTab],
    activeTabId: activate ? newTab.id : state.activeTabId,
  };
}

export function closeTabInState(state: BrowserState, tabId: string): BrowserState {
  const idx = state.tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) return state;

  const remaining = state.tabs.filter((t) => t.id !== tabId);
  if (remaining.length === 0) {
    const fresh = createTab(state.settings.homeUrl || RAVEN_HOME_URL);
    return {
      ...state,
      tabs: [fresh],
      activeTabId: fresh.id,
    };
  }

  let nextActiveId = state.activeTabId;
  if (state.activeTabId === tabId) {
    const nextIdx = Math.min(idx, remaining.length - 1);
    nextActiveId = remaining[nextIdx].id;
  }

  return {
    ...state,
    tabs: remaining,
    activeTabId: nextActiveId,
  };
}

export function toggleBookmarkInState(
  state: BrowserState,
  url: string,
  title: string,
  folder = 'Lišta záložek'
): BrowserState {
  if (isInternalRavenUrl(url) && !url.startsWith('raven://search')) {
    return state;
  }
  const existing = state.bookmarks.find((b) => b.url === url);
  if (existing) {
    return {
      ...state,
      bookmarks: state.bookmarks.filter((b) => b.id !== existing.id),
    };
  }
  const created: Bookmark = {
    id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: title || getFriendlyTitleForUrl(url),
    url,
    folder,
    createdAt: Date.now(),
  };
  return {
    ...state,
    bookmarks: [created, ...state.bookmarks],
  };
}

export function addFavoriteInState(
  state: BrowserState,
  name: string,
  url: string
): BrowserState {
  const favorite: FavoriteService = {
    id: `fav-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim(),
    url,
    category: 'custom',
  };
  return {
    ...state,
    favorites: [...state.favorites, favorite],
  };
}

export function removeFavoriteInState(state: BrowserState, id: string): BrowserState {
  return {
    ...state,
    favorites: state.favorites.filter((f) => f.id !== id),
  };
}

export function addDownloadRecord(state: BrowserState, item: DownloadItem): BrowserState {
  return {
    ...state,
    downloads: [item, ...state.downloads].slice(0, 50),
  };
}

export function togglePinTabInState(state: BrowserState, tabId: string): BrowserState {
  const nextTabs = state.tabs.map((t) => (t.id === tabId ? { ...t, pinned: !t.pinned } : t));
  nextTabs.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  return { ...state, tabs: nextTabs };
}

export function toggleMuteTabInState(state: BrowserState, tabId: string): BrowserState {
  return {
    ...state,
    tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, muted: !t.muted } : t)),
  };
}

export function duplicateTabInState(state: BrowserState, tabId: string): BrowserState {
  const source = state.tabs.find((t) => t.id === tabId);
  if (!source) return state;
  const entry = getCurrentEntry(source);
  const copy = createTab(entry.url, { isAnonymous: source.isAnonymous, title: entry.title });
  const idx = state.tabs.findIndex((t) => t.id === tabId);
  const nextTabs = [...state.tabs.slice(0, idx + 1), copy, ...state.tabs.slice(idx + 1)];
  return { ...state, tabs: nextTabs, activeTabId: copy.id };
}

export function closeOtherTabsInState(state: BrowserState, keepTabId: string): BrowserState {
  const remaining = state.tabs.filter((t) => t.id === keepTabId || t.pinned);
  if (remaining.length === 0) return state;
  return {
    ...state,
    tabs: remaining,
    activeTabId: keepTabId,
  };
}

export function toggleReadingListItem(
  state: BrowserState,
  url: string,
  title: string
): BrowserState {
  if (isInternalRavenUrl(url) && !url.startsWith('raven://search')) return state;
  const current = state.readingList || [];
  const exists = current.find((item) => item.url === url);
  if (exists) {
    return {
      ...state,
      readingList: current.filter((item) => item.id !== exists.id),
    };
  }
  const created: ReadingListItem = {
    id: `rl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: title || getFriendlyTitleForUrl(url),
    url,
    addedAt: Date.now(),
    read: false,
  };
  return {
    ...state,
    readingList: [created, ...current].slice(0, 100),
  };
}

export interface StorageAdapter {
  load(): Partial<BrowserState> | null;
  save(state: BrowserState): void;
  clear(): void;
}

const STORAGE_KEY = 'raven_browser_state_v1';

/**
 * LocalStorage persistence adapter for the web prototype.
 * Designed as a clean interface so Electron/Tauri can plug in SQLite / OS storage later.
 */
export const localStorageAdapter: StorageAdapter = {
  load() {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as Partial<BrowserState>;
    } catch {
      return null;
    }
  },
  save(state: BrowserState) {
    if (typeof window === 'undefined') return;
    try {
      // Never persist anonymous tabs or history when clearHistoryOnExit is active
      const persistable = {
        favorites: state.favorites,
        bookmarks: state.bookmarks,
        readingList: state.readingList || [],
        history: state.settings.clearHistoryOnExit ? [] : state.history,
        downloads: state.downloads,
        settings: state.settings,
        privacyStats: state.privacyStats,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // Ignore storage quota issues gracefully
    }
  },
  clear() {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  },
};

export function hydrateBrowserState(adapter: StorageAdapter = localStorageAdapter): BrowserState {
  const base = createInitialBrowserState();
  const saved = adapter.load();
  if (!saved) return base;

  return {
    ...base,
    favorites: Array.isArray(saved.favorites) && saved.favorites.length > 0 ? saved.favorites : base.favorites,
    bookmarks: Array.isArray(saved.bookmarks) ? saved.bookmarks : base.bookmarks,
    readingList: Array.isArray(saved.readingList) ? saved.readingList : base.readingList,
    history: Array.isArray(saved.history) ? saved.history : base.history,
    downloads: Array.isArray(saved.downloads) ? saved.downloads : base.downloads,
    settings: saved.settings
      ? {
          ...base.settings,
          ...saved.settings,
          homeWidgets: Array.isArray(saved.settings.homeWidgets)
            ? saved.settings.homeWidgets
            : base.settings.homeWidgets,
          permissions: {
            ...base.settings.permissions,
            ...(saved.settings.permissions || {}),
          },
        }
      : base.settings,
    privacyStats: saved.privacyStats
      ? { ...base.privacyStats, ...saved.privacyStats }
      : base.privacyStats,
  };
}
