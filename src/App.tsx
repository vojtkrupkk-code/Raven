import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { RavenAiApp } from './components/apps/RavenAiApp';
import { RavenCalendarApp } from './components/apps/RavenCalendarApp';
import { RavenDriveApp } from './components/apps/RavenDriveApp';
import { RavenMailApp } from './components/apps/RavenMailApp';
import { RavenNewsApp } from './components/apps/RavenNewsApp';
import { RavenTranslateApp } from './components/apps/RavenTranslateApp';
import { RavenWeatherApp } from './components/apps/RavenWeatherApp';
import { AppSidebar } from './components/AppSidebar';
import { BrowserChrome } from './components/BrowserChrome';
import { HomeView } from './components/HomeView';
import { NativeWebViewport } from './components/NativeWebViewport';
import { SearchView } from './components/SearchView';
import { SettingsView } from './components/SettingsView';
import { SidePanel, type SidePanelTab } from './components/SidePanel';
import { WebPageView } from './components/WebPageView';
import {
  signInWithGoogleForRaven,
  signOutFromRaven,
  subscribeGoogleAuth,
} from './core/googleAuth';
import {
  addDownloadRecord,
  addFavoriteInState,
  canGoBack,
  closeOtherTabsInState,
  closeTabInState,
  DEFAULT_FAVORITES,
  duplicateTabInState,
  getActiveTab,
  getCurrentEntry,
  goBackInTab,
  goForwardInTab,
  hydrateBrowserState,
  localStorageAdapter,
  navigateTabInState,
  openNewTabInState,
  removeFavoriteInState,
  toggleBookmarkInState,
  toggleMuteTabInState,
  togglePinTabInState,
  toggleReadingListItem,
  updateTabTitle,
} from './core/browserStore';
import { getDesktopBridge } from './core/desktopBridge';
import {
  downloadDesktopArchitectureBlueprint,
  downloadWindowsBuildScript,
  exportBookmarksAsJson,
} from './core/exportHelpers';
import type {
  BrowserSettings,
  BrowserState,
  SettingsSection,
  SitePermissions,
} from './core/types';
import {
  analyzeUrlSecurity,
  isInternalRavenUrl,
  normalizeExternalUrl,
  parseSearchUrl,
  parseSettingsSection,
  RAVEN_AI_URL,
  RAVEN_CALENDAR_URL,
  RAVEN_DRIVE_URL,
  RAVEN_HOME_URL,
  RAVEN_MAIL_URL,
  RAVEN_NEWS_URL,
  RAVEN_SETTINGS_URL,
  RAVEN_TRANSLATE_URL,
  RAVEN_WEATHER_URL,
} from './core/urlUtils';

const VALID_SETTINGS_SECTIONS = new Set<SettingsSection>([
  'account',
  'appearance',
  'search',
  'home',
  'bookmarks',
  'history',
  'privacy',
  'downloads',
  'shortcuts',
  'desktop',
]);

function extractLaunchOpenUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const hash = window.location.hash || '';
    if (hash.startsWith('#open=')) {
      const decoded = decodeURIComponent(hash.slice('#open='.length));
      return normalizeExternalUrl(decoded);
    }
    const params = new URLSearchParams(window.location.search);
    const openParam = params.get('open');
    if (openParam) {
      return normalizeExternalUrl(openParam);
    }
  } catch {
    return null;
  }
  return null;
}

export default function App() {
  const desktop = getDesktopBridge();
  const [state, setState] = useState<BrowserState>(() => {
    const initial = hydrateBrowserState(localStorageAdapter);
    const launchUrl = extractLaunchOpenUrl();
    if (launchUrl) {
      return navigateTabInState(initial, initial.activeTabId, launchUrl);
    }
    return initial;
  });
  const [chromeOverlayOpen, setChromeOverlayOpen] = useState(false);
  const [closedTabs, setClosedTabs] = useState<Array<{ url: string; title: string }>>([]);
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  const [sidePanelTab, setSidePanelTab] = useState<SidePanelTab>('bookmarks');
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [tabSearchOpen, setTabSearchOpen] = useState(false);
  const [tabSearchQuery, setTabSearchQuery] = useState('');
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [hasGmailToken, setHasGmailToken] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeGoogleAuth((snapshot) => {
      setAuthChecking(snapshot.isChecking);
      setAuthUser(snapshot.user);
      setHasGmailToken(snapshot.hasGmailToken);
    });
    return unsubscribe;
  }, []);

  const handleGoogleSignIn = async (): Promise<string | null> => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await signInWithGoogleForRaven();
      setAuthUser(result.user);
      setHasGmailToken(Boolean(result.accessToken));
      return result.accessToken;
    } catch (err) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: string }).code) : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Přihlášení bylo zrušeno. Zkuste to prosím znovu.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Prohlížeč zablokoval vyskakovací okno. Povolte vyskakovací okna a zkuste to znovu.');
      } else {
        setAuthError('Nepodařilo se přihlásit přes Google. Zkuste to prosím znovu.');
      }
      return null;
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutFromRaven();
    } finally {
      setAuthUser(null);
      setHasGmailToken(false);
    }
  };

  // Listen for Windows Default Browser URL handoff via hash updates (#open=...)
  useEffect(() => {
    const onHashChange = () => {
      const targetUrl = extractLaunchOpenUrl();
      if (targetUrl) {
        setState((prev) => openNewTabInState(prev, targetUrl, { activate: true }));
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Hydrate persisted state from Electron userData file when running as Windows desktop app
  useEffect(() => {
    if (!desktop) return;
    desktop
      .loadPersistedState()
      .then((saved) => {
        if (!saved || typeof saved !== 'object') return;
        const parsed = saved as Partial<BrowserState>;
        setState((prev) => ({
          ...prev,
          favorites:
            Array.isArray(parsed.favorites) && parsed.favorites.length > 0
              ? parsed.favorites
              : prev.favorites,
          bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : prev.bookmarks,
          history: Array.isArray(parsed.history) ? parsed.history : prev.history,
          downloads: Array.isArray(parsed.downloads) ? parsed.downloads : prev.downloads,
          settings: parsed.settings
            ? {
                ...prev.settings,
                ...parsed.settings,
                permissions: {
                  ...prev.settings.permissions,
                  ...(parsed.settings.permissions || {}),
                },
              }
            : prev.settings,
          privacyStats: parsed.privacyStats
            ? { ...prev.privacyStats, ...parsed.privacyStats }
            : prev.privacyStats,
        }));
      })
      .catch(() => {});
  }, [desktop]);

  // Persist user preferences, favorites, bookmarks, history, downloads (localStorage + Electron userData)
  useEffect(() => {
    localStorageAdapter.save(state);
    if (desktop) {
      desktop
        .savePersistedState({
          favorites: state.favorites,
          bookmarks: state.bookmarks,
          readingList: state.readingList || [],
          history: state.settings.clearHistoryOnExit ? [] : state.history,
          downloads: state.downloads,
          settings: state.settings,
          privacyStats: state.privacyStats,
        })
        .catch(() => {});
    }
  }, [
    desktop,
    state.favorites,
    state.bookmarks,
    state.readingList,
    state.history,
    state.downloads,
    state.settings,
    state.privacyStats,
  ]);

  // Sync privacy & permission rules to native Electron Chromium session
  useEffect(() => {
    if (!desktop) return;
    desktop
      .updatePrivacyConfig({
        blockTrackers: state.settings.blockTrackers,
        blockPopups: state.settings.blockPopups,
        permissions: state.settings.permissions,
      })
      .catch(() => {});
  }, [desktop, state.settings.blockTrackers, state.settings.blockPopups, state.settings.permissions]);

  // Subscribe to native Electron events (blocked trackers, tab title/nav updates, new-tab requests, native downloads)
  useEffect(() => {
    if (!desktop) return;

    const unsubTracker = desktop.onTrackerBlocked(() => {
      setState((prev) => ({
        ...prev,
        privacyStats: {
          ...prev.privacyStats,
          trackersBlocked: prev.privacyStats.trackersBlocked + 1,
        },
      }));
    });

    const unsubTitle = desktop.onTabTitleUpdated(({ tabId, url, title }) => {
      setState((prev) => updateTabTitle(prev, tabId, url, title));
    });

    const unsubNewTab = desktop.onOpenNewTabRequested(({ url, isAnonymous }) => {
      setState((prev) => openNewTabInState(prev, url, { isAnonymous, activate: true }));
    });

    const unsubDownloads = desktop.onDownloadUpdated((dl) => {
      setState((prev) => {
        const exists = prev.downloads.some((item) => item.id === dl.id);
        const nextDownloads = exists
          ? prev.downloads.map((item) => (item.id === dl.id ? { ...item, ...dl } : item))
          : [dl, ...prev.downloads].slice(0, 50);
        return { ...prev, downloads: nextDownloads };
      });
    });

    return () => {
      unsubTracker();
      unsubTitle();
      unsubNewTab();
      unsubDownloads();
    };
  }, [desktop]);

  // Apply Light / Dark / System theme to <html> and Windows nativeTheme
  useEffect(() => {
    const root = document.documentElement;
    const applyTheme = () => {
      const prefersDark =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldBeDark =
        state.settings.theme === 'dark' || (state.settings.theme === 'system' && prefersDark);
      root.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    desktop?.setTheme(state.settings.theme).catch(() => {});
    if (state.settings.theme !== 'system') return;

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [desktop, state.settings.theme]);

  // Apply font scale preference
  useEffect(() => {
    const scale = state.settings.fontScale || 'normal';
    document.documentElement.style.fontSize =
      scale === 'small' ? '15px' : scale === 'large' ? '17.5px' : '16px';
  }, [state.settings.fontScale]);

  const activeTab = useMemo(() => getActiveTab(state), [state]);
  const currentEntry = useMemo(() => getCurrentEntry(activeTab), [activeTab]);

  // Keep document title synced with active tab
  useEffect(() => {
    document.title =
      currentEntry.url === RAVEN_HOME_URL
        ? 'Raven — Internet. Bez zbytečností.'
        : `${currentEntry.title} | Raven`;
  }, [currentEntry.title, currentEntry.url]);

  // Global keyboard shortcuts (Ctrl+T, Ctrl+Shift+N, Ctrl+Shift+T, Ctrl+F, Ctrl+Shift+A, Ctrl+/-/0, F11)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
        e.preventDefault();
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
        return;
      }
      if (e.key === 'Escape') {
        setFindBarOpen(false);
        setTabSearchOpen(false);
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 't' && !e.shiftKey) {
        e.preventDefault();
        setState((prev) => openNewTabInState(prev, prev.settings.homeUrl || RAVEN_HOME_URL));
      } else if (key === 't' && e.shiftKey) {
        e.preventDefault();
        setClosedTabs((prev) => {
          if (prev.length === 0) return prev;
          const [last, ...rest] = prev;
          setState((st) => openNewTabInState(st, last.url, { activate: true }));
          return rest;
        });
      } else if (key === 'n' && e.shiftKey) {
        e.preventDefault();
        setState((prev) => openNewTabInState(prev, RAVEN_HOME_URL, { isAnonymous: true }));
      } else if (key === 'f') {
        e.preventDefault();
        setFindBarOpen(true);
      } else if (key === 'a' && e.shiftKey) {
        e.preventDefault();
        setTabSearchOpen((v) => !v);
        setTabSearchQuery('');
      } else if (key === '=' || key === '+') {
        e.preventDefault();
        setState((prev) => ({
          ...prev,
          settings: { ...prev.settings, zoomLevel: Math.min(150, (prev.settings.zoomLevel || 100) + 10) },
        }));
      } else if (key === '-') {
        e.preventDefault();
        setState((prev) => ({
          ...prev,
          settings: { ...prev.settings, zoomLevel: Math.max(70, (prev.settings.zoomLevel || 100) - 10) },
        }));
      } else if (key === '0') {
        e.preventDefault();
        setState((prev) => ({ ...prev, settings: { ...prev.settings, zoomLevel: 100 } }));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const security = useMemo(
    () => analyzeUrlSecurity(currentEntry.url, state.settings.phishingProtection),
    [currentEntry.url, state.settings.phishingProtection]
  );

  const isCurrentBookmarked = useMemo(
    () => state.bookmarks.some((b) => b.url === currentEntry.url),
    [state.bookmarks, currentEntry.url]
  );

  const handleNavigate = (url: string, title?: string) => {
    // In web mode, route Gmail shortcut directly to the built-in Raven Gmail inbox;
    // in the native Windows desktop browser (Electron), open real mail.google.com in persistent Chromium.
    if (!desktop && /^https?:\/\/(mail\.google\.com|gmail\.com)(\/|$)/i.test(url)) {
      setState((prev) => navigateTabInState(prev, prev.activeTabId, RAVEN_MAIL_URL, 'Gmail'));
      return;
    }
    setState((prev) => navigateTabInState(prev, prev.activeTabId, url, title));
  };

  const handleOpenInNewTab = (url: string) => {
    setState((prev) =>
      openNewTabInState(prev, url, { isAnonymous: activeTab.isAnonymous, activate: true })
    );
  };

  const handleSelectTab = (tabId: string) => {
    setState((prev) => ({ ...prev, activeTabId: tabId }));
  };

  const handleCloseTab = (tabId: string) => {
    const closing = state.tabs.find((t) => t.id === tabId);
    if (closing && !closing.isAnonymous) {
      const entry = getCurrentEntry(closing);
      if (entry.url !== RAVEN_HOME_URL) {
        setClosedTabs((prev) => [{ url: entry.url, title: entry.title }, ...prev].slice(0, 15));
      }
    }
    desktop?.tabClose(tabId).catch(() => {});
    setState((prev) => closeTabInState(prev, tabId));
  };

  const handleReopenClosedTab = () => {
    if (closedTabs.length === 0) return;
    const [last, ...rest] = closedTabs;
    setClosedTabs(rest);
    setState((prev) => openNewTabInState(prev, last.url, { activate: true }));
  };

  const handleChangeZoom = (delta: number | 'reset') => {
    setState((prev) => {
      const current = prev.settings.zoomLevel || 100;
      const next = delta === 'reset' ? 100 : Math.max(70, Math.min(150, current + delta));
      return { ...prev, settings: { ...prev.settings, zoomLevel: next } };
    });
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleToggleReadingList = (url?: string, title?: string) => {
    const targetUrl = url || currentEntry.url;
    const targetTitle = title || currentEntry.title;
    setState((prev) => toggleReadingListItem(prev, targetUrl, targetTitle));
    setSidePanelTab('reading');
    setSidePanelOpen(true);
  };

  const runFindInPage = (direction: 'next' | 'prev' = 'next') => {
    if (!findQuery.trim()) return;
    const win = window as unknown as {
      find?: (str: string, cs?: boolean, backward?: boolean, wrap?: boolean) => boolean;
    };
    win.find?.(findQuery.trim(), false, direction === 'prev', true);
  };

  const handleNewTab = (isAnonymous = false) => {
    setState((prev) => {
      const startupUrl =
        prev.settings.startupBehavior === 'raven-ai'
          ? RAVEN_AI_URL
          : prev.settings.homeUrl || RAVEN_HOME_URL;
      return openNewTabInState(prev, isAnonymous ? RAVEN_HOME_URL : startupUrl, { isAnonymous });
    });
  };

  const handleGoBack = () => {
    if (desktop && !isInternalRavenUrl(currentEntry.url)) {
      desktop
        .tabGoBack(activeTab.id)
        .then((handled) => {
          if (!handled) {
            setState((prev) => goBackInTab(prev, prev.activeTabId));
          }
        })
        .catch(() => setState((prev) => goBackInTab(prev, prev.activeTabId)));
      return;
    }
    setState((prev) => goBackInTab(prev, prev.activeTabId));
  };

  const handleGoForward = () => {
    if (desktop && !isInternalRavenUrl(currentEntry.url)) {
      desktop
        .tabGoForward(activeTab.id)
        .then((handled) => {
          if (!handled) {
            setState((prev) => goForwardInTab(prev, prev.activeTabId));
          }
        })
        .catch(() => setState((prev) => goForwardInTab(prev, prev.activeTabId)));
      return;
    }
    setState((prev) => goForwardInTab(prev, prev.activeTabId));
  };

  const handleReload = () => {
    if (desktop && !isInternalRavenUrl(currentEntry.url)) {
      desktop.tabReload(activeTab.id).catch(() => {});
    }
    setState((prev) => ({
      ...prev,
      tabs: prev.tabs.map((tab) =>
        tab.id === prev.activeTabId ? { ...tab, reloadNonce: tab.reloadNonce + 1 } : tab
      ),
    }));
  };

  const handleGoHome = () => {
    handleNavigate(state.settings.homeUrl || RAVEN_HOME_URL);
  };

  const handleToggleBookmark = () => {
    setState((prev) => {
      const tab = getActiveTab(prev);
      const entry = getCurrentEntry(tab);
      return toggleBookmarkInState(prev, entry.url, entry.title);
    });
  };

  const handleAddBookmark = (title: string, url: string) => {
    setState((prev) => {
      if (prev.bookmarks.some((b) => b.url === url)) return prev;
      return toggleBookmarkInState(prev, url, title);
    });
  };

  const handleDeleteBookmark = (id: string) => {
    setState((prev) => ({
      ...prev,
      bookmarks: prev.bookmarks.filter((b) => b.id !== id),
    }));
  };

  const handleUpdateSettings = (patch: Partial<BrowserSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const handleUpdatePermission = <K extends keyof SitePermissions>(
    key: K,
    value: SitePermissions[K]
  ) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        permissions: {
          ...prev.settings.permissions,
          [key]: value,
        },
      },
    }));
  };

  const handleAddFavorite = (name: string, url: string) => {
    setState((prev) => addFavoriteInState(prev, name, url));
  };

  const handleRemoveFavorite = (id: string) => {
    setState((prev) => removeFavoriteInState(prev, id));
  };

  const handleResetDefaultFavorites = () => {
    setState((prev) => ({ ...prev, favorites: [...DEFAULT_FAVORITES] }));
  };

  const handleClearHistory = () => {
    setState((prev) => ({ ...prev, history: [] }));
  };

  const handleDeleteHistoryItem = (id: string) => {
    setState((prev) => ({
      ...prev,
      history: prev.history.filter((h) => h.id !== id),
    }));
  };

  const handleClearAllSiteData = () => {
    desktop?.clearBrowsingData().catch(() => {});
    setState((prev) => ({
      ...prev,
      history: [],
      downloads: [],
      privacyStats: {
        trackingParamsStripped: 0,
        trackersBlocked: 0,
        phishingWarningsShown: 0,
      },
    }));
  };

  const handleTriggerExportBookmarks = () => {
    const dl = exportBookmarksAsJson(state.bookmarks);
    setState((prev) => addDownloadRecord(prev, dl));
  };

  const handleExportFullProfile = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      product: 'Raven Browser',
      settings: state.settings,
      favorites: state.favorites,
      bookmarks: state.bookmarks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `raven-profil-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setState((prev) =>
      addDownloadRecord(prev, {
        id: `dl-profile-${Date.now()}`,
        filename: a.download,
        url: 'raven://profile-export',
        sizeBytes: blob.size,
        startedAt: Date.now(),
        status: 'completed',
        mimeType: 'application/json',
      })
    );
  };

  const handleImportFullProfile = (rawJson: string): boolean => {
    try {
      const parsed = JSON.parse(rawJson) as Partial<BrowserState>;
      if (!parsed || typeof parsed !== 'object') return false;
      setState((prev) => ({
        ...prev,
        favorites:
          Array.isArray(parsed.favorites) && parsed.favorites.length > 0
            ? parsed.favorites
            : prev.favorites,
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : prev.bookmarks,
        settings: parsed.settings
          ? {
              ...prev.settings,
              ...parsed.settings,
              permissions: {
                ...prev.settings.permissions,
                ...(parsed.settings.permissions || {}),
              },
            }
          : prev.settings,
      }));
      return true;
    } catch {
      return false;
    }
  };

  const handleTriggerDownloadSpec = () => {
    const dl = downloadDesktopArchitectureBlueprint();
    setState((prev) => addDownloadRecord(prev, dl));
  };

  const handleTriggerDownloadBuildScript = () => {
    const dl = downloadWindowsBuildScript();
    setState((prev) => addDownloadRecord(prev, dl));
  };

  const handleRecordWindowsInstallerDownload = (filename: string, sizeBytes: number) => {
    setState((prev) =>
      addDownloadRecord(prev, {
        id: `dl-win-${Date.now()}`,
        filename,
        url: '/api/windows-installer/download',
        sizeBytes,
        startedAt: Date.now(),
        status: 'completed',
        mimeType: 'application/vnd.microsoft.portable-executable',
      })
    );
  };

  const handleShowDownloadInFolder = (downloadId: string) => {
    desktop?.showDownloadInFolder(downloadId).catch(() => {});
  };

  const handleClearDownloads = () => {
    setState((prev) => ({ ...prev, downloads: [] }));
  };

  const handleBypassPhishing = (url: string) => {
    setState((prev) => ({
      ...prev,
      tabs: prev.tabs.map((tab) =>
        tab.id === prev.activeTabId
          ? { ...tab, phishingBypassedUrls: [...tab.phishingBypassedUrls, url] }
          : tab
      ),
    }));
  };

  const handleTitleDiscovered = (url: string, title: string) => {
    setState((prev) => updateTabTitle(prev, prev.activeTabId, url, title));
  };

  // Determine active viewport content
  const searchParsed = parseSearchUrl(currentEntry.url);
  const settingsRawSection = parseSettingsSection(currentEntry.url);
  const settingsSection: SettingsSection =
    settingsRawSection && VALID_SETTINGS_SECTIONS.has(settingsRawSection as SettingsSection)
      ? (settingsRawSection as SettingsSection)
      : 'appearance';

  const isExternalWebUrl = !isInternalRavenUrl(currentEntry.url);
  const isPhishingBlocked =
    security.level === 'phishing' && !activeTab.phishingBypassedUrls.includes(currentEntry.url);
  const shouldUseNativeChromiumView = Boolean(desktop && isExternalWebUrl && !isPhishingBlocked);

  // Ensure native Chromium view is hidden whenever internal Raven screens are shown
  useEffect(() => {
    if (!desktop) return;
    if (!shouldUseNativeChromiumView) {
      desktop.hideWebTab().catch(() => {});
    }
  }, [desktop, shouldUseNativeChromiumView]);

  const isDarkTheme = state.settings.theme === 'dark';
  const zoomScale = (state.settings.zoomLevel || 100) / 100;
  const matchingTabs = state.tabs.filter((t) => {
    const entry = getCurrentEntry(t);
    const q = tabSearchQuery.trim().toLowerCase();
    return !q || entry.title.toLowerCase().includes(q) || entry.url.toLowerCase().includes(q);
  });

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#F4F5FA] dark:bg-[#121024]">
      {/* Sleek Left Vertical Icon Sidebar matching attached screenshot */}
      <AppSidebar
        currentUrl={currentEntry.url}
        isDark={isDarkTheme}
        sidePanelOpen={sidePanelOpen}
        onNavigate={handleNavigate}
        onToggleTheme={() => handleUpdateSettings({ theme: isDarkTheme ? 'light' : 'dark' })}
        onToggleSidePanel={() => setSidePanelOpen((v) => !v)}
      />

      {/* Main Column: Top Browser Chrome + Active Viewport + Right Side Panel */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <BrowserChrome
          tabs={state.tabs}
          activeTab={activeTab}
          security={security}
          isCurrentBookmarked={isCurrentBookmarked}
          bookmarks={state.bookmarks}
          history={state.history}
          downloads={state.downloads}
          settings={state.settings}
          privacyStats={state.privacyStats}
          authUser={authUser}
          hasGmailToken={hasGmailToken}
          isSigningIn={isSigningIn}
          authError={authError}
          onSignInWithGoogle={handleGoogleSignIn}
          onSignOutGoogle={handleGoogleSignOut}
          onSelectTab={handleSelectTab}
          onCloseTab={handleCloseTab}
          onNewTab={handleNewTab}
          onGoBack={handleGoBack}
          onGoForward={handleGoForward}
          onReload={handleReload}
          onGoHome={handleGoHome}
          onNavigate={handleNavigate}
          onToggleBookmark={handleToggleBookmark}
          onDeleteBookmark={handleDeleteBookmark}
          onUpdateSettings={handleUpdateSettings}
          onClearHistory={handleClearHistory}
          onTriggerExportBookmarks={handleTriggerExportBookmarks}
          onTriggerDownloadSpec={handleTriggerDownloadSpec}
          onRecordWindowsInstallerDownload={handleRecordWindowsInstallerDownload}
          onClearDownloads={handleClearDownloads}
          onShowDownloadInFolder={handleShowDownloadInFolder}
          onPopoverOpenChange={setChromeOverlayOpen}
          canReopenClosedTab={closedTabs.length > 0}
          onReopenClosedTab={handleReopenClosedTab}
          onTogglePinTab={(tabId) => setState((prev) => togglePinTabInState(prev, tabId))}
          onToggleMuteTab={(tabId) => setState((prev) => toggleMuteTabInState(prev, tabId))}
          onDuplicateTab={(tabId) => setState((prev) => duplicateTabInState(prev, tabId))}
          onCloseOtherTabs={(tabId) => setState((prev) => closeOtherTabsInState(prev, tabId))}
          onToggleFindBar={() => setFindBarOpen((v) => !v)}
          onToggleTabSearch={() => {
            setTabSearchOpen((v) => !v);
            setTabSearchQuery('');
          }}
          onToggleReadingList={() => handleToggleReadingList()}
          onChangeZoom={handleChangeZoom}
          onToggleFullscreen={handleToggleFullscreen}
        />

        {/* Find-in-Page Bar (Ctrl+F) */}
        {findBarOpen && (
          <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-2 bg-white dark:bg-[#19162E] border-b border-slate-200 dark:border-white/10 text-xs z-30">
            <input
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') runFindInPage(e.shiftKey ? 'prev' : 'next');
              }}
              placeholder="Najít na stránce…"
              autoFocus
              className="w-56 h-7 px-2.5 rounded-lg bg-slate-100 dark:bg-white/8 border border-slate-200 dark:border-white/12 text-slate-900 dark:text-white focus:outline-none focus:border-[#5B4CE6]"
            />
            <button
              type="button"
              onClick={() => runFindInPage('prev')}
              className="px-2 h-7 rounded-lg bg-slate-100 dark:bg-white/8 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer"
            >
              ↑
            </button>
            <button
              type="button"
              onClick={() => runFindInPage('next')}
              className="px-2 h-7 rounded-lg bg-slate-100 dark:bg-white/8 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer"
            >
              ↓
            </button>
            <button
              type="button"
              onClick={() => setFindBarOpen(false)}
              className="px-2 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-slate-300 cursor-pointer"
            >
              Zavřít
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div
            className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden"
            style={zoomScale !== 1 ? { zoom: zoomScale } : undefined}
          >
            {currentEntry.url === RAVEN_HOME_URL ? (
              <HomeView
                isAnonymous={activeTab.isAnonymous}
                favorites={state.favorites}
                bookmarks={state.bookmarks}
                readingList={state.readingList || []}
                history={state.history}
                downloads={state.downloads}
                privacyStats={state.privacyStats}
                settings={state.settings}
                onNavigate={handleNavigate}
                onOpenInNewTab={handleOpenInNewTab}
                onAddFavorite={handleAddFavorite}
                onRemoveFavorite={handleRemoveFavorite}
                onUpdateSettings={handleUpdateSettings}
              />
            ) : searchParsed ? (
              <SearchView
                query={searchParsed.query}
                category={searchParsed.category}
                reloadNonce={activeTab.reloadNonce}
                isAnonymous={activeTab.isAnonymous}
                bookmarks={state.bookmarks}
                history={state.history}
                settings={state.settings}
                onNavigate={handleNavigate}
                onOpenInNewTab={handleOpenInNewTab}
              />
            ) : currentEntry.url.startsWith(RAVEN_NEWS_URL) ? (
              <RavenNewsApp
                onNavigate={handleNavigate}
                onOpenInNewTab={handleOpenInNewTab}
              />
            ) : currentEntry.url.startsWith(RAVEN_MAIL_URL) ? (
              <RavenMailApp
                authChecking={authChecking}
                user={authUser}
                hasGmailToken={hasGmailToken}
                isSigningIn={isSigningIn}
                authError={authError}
                onSignIn={handleGoogleSignIn}
                onSignOut={handleGoogleSignOut}
              />
            ) : currentEntry.url.startsWith(RAVEN_WEATHER_URL) ? (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <RavenWeatherApp
                  currentLocation={state.settings.weatherLocation}
                  onUpdateLocation={(loc) => handleUpdateSettings({ weatherLocation: loc })}
                  onGoHome={() => handleNavigate(RAVEN_HOME_URL)}
                />
              </div>
            ) : currentEntry.url.startsWith(RAVEN_AI_URL) ? (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <RavenAiApp
                  initialQuery={(() => {
                    const qIdx = currentEntry.url.indexOf('?');
                    if (qIdx === -1) return undefined;
                    return new URLSearchParams(currentEntry.url.slice(qIdx + 1)).get('q') || undefined;
                  })()}
                  onGoHome={() => handleNavigate(RAVEN_HOME_URL)}
                />
              </div>
            ) : currentEntry.url.startsWith(RAVEN_CALENDAR_URL) ? (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <RavenCalendarApp />
              </div>
            ) : currentEntry.url.startsWith(RAVEN_DRIVE_URL) ? (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <RavenDriveApp />
              </div>
            ) : currentEntry.url.startsWith(RAVEN_TRANSLATE_URL) ? (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <RavenTranslateApp />
              </div>
            ) : settingsRawSection !== null ? (
              <SettingsView
                activeSection={settingsSection}
                settings={state.settings}
                bookmarks={state.bookmarks}
                history={state.history}
                downloads={state.downloads}
                privacyStats={state.privacyStats}
                authUser={authUser}
                hasGmailToken={hasGmailToken}
                isSigningIn={isSigningIn}
                authError={authError}
                onSignInWithGoogle={handleGoogleSignIn}
                onSignOutGoogle={handleGoogleSignOut}
                onSelectSection={(sec) => handleNavigate(`${RAVEN_SETTINGS_URL}?section=${sec}`)}
                onUpdateSettings={handleUpdateSettings}
                onUpdatePermission={handleUpdatePermission}
                onNavigate={handleNavigate}
                onAddBookmark={handleAddBookmark}
                onDeleteBookmark={handleDeleteBookmark}
                onDeleteHistoryItem={handleDeleteHistoryItem}
                onClearHistory={handleClearHistory}
                onClearAllSiteData={handleClearAllSiteData}
                onResetDefaultFavorites={handleResetDefaultFavorites}
                onTriggerExportBookmarks={handleTriggerExportBookmarks}
                onTriggerDownloadSpec={handleTriggerDownloadSpec}
                onTriggerDownloadBuildScript={handleTriggerDownloadBuildScript}
                onRecordWindowsInstallerDownload={handleRecordWindowsInstallerDownload}
                onClearDownloads={handleClearDownloads}
                onShowDownloadInFolder={handleShowDownloadInFolder}
                onExportFullProfile={handleExportFullProfile}
                onImportFullProfile={handleImportFullProfile}
              />
            ) : shouldUseNativeChromiumView ? (
              <NativeWebViewport
                tabId={activeTab.id}
                url={currentEntry.url}
                isAnonymous={activeTab.isAnonymous}
                suspendedByOverlay={chromeOverlayOpen || sidePanelOpen || tabSearchOpen}
              />
            ) : (
              <WebPageView
                url={currentEntry.url}
                reloadNonce={activeTab.reloadNonce}
                security={security}
                phishingBypassed={activeTab.phishingBypassedUrls.includes(currentEntry.url)}
                onBypassPhishing={handleBypassPhishing}
                onGoBackOrHome={() => {
                  if (canGoBack(activeTab)) {
                    handleGoBack();
                  } else {
                    handleNavigate(RAVEN_HOME_URL);
                  }
                }}
                onTitleDiscovered={handleTitleDiscovered}
                onNavigate={handleNavigate}
                onOpenInNewTab={handleOpenInNewTab}
              />
            )}
          </div>

          <SidePanel
            open={sidePanelOpen}
            activeTab={sidePanelTab}
            bookmarks={state.bookmarks}
            readingList={state.readingList || []}
            history={state.history}
            currentUrl={currentEntry.url}
            currentTitle={currentEntry.title}
            onChangeTab={setSidePanelTab}
            onClose={() => setSidePanelOpen(false)}
            onNavigate={handleNavigate}
            onToggleReadingList={(url, title) => handleToggleReadingList(url, title)}
            onDeleteBookmark={handleDeleteBookmark}
          />
        </div>
      </div>

      {/* Tab Search Overlay (Ctrl+Shift+A) */}
      {tabSearchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-24 bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setTabSearchOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Hledat v otevřených panelech"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] p-3 bg-white dark:bg-[#19162E] border border-slate-200 dark:border-white/12 rounded-2xl shadow-2xl text-slate-900 dark:text-white"
          >
            <input
              type="text"
              value={tabSearchQuery}
              onChange={(e) => setTabSearchQuery(e.target.value)}
              placeholder="Hledat otevřený panel…"
              autoFocus
              className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/6 border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:border-[#5B4CE6]"
            />
            <ul className="mt-2 max-h-[300px] overflow-y-auto space-y-1">
              {matchingTabs.map((t) => {
                const entry = getCurrentEntry(t);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectTab(t.id);
                        setTabSearchOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                        t.id === activeTab.id
                          ? 'bg-[#5B4CE6]/15 text-[#5B4CE6] dark:text-[#C5BEFF]'
                          : 'hover:bg-slate-100 dark:hover:bg-white/8'
                      }`}
                    >
                      <span className="font-medium truncate">{entry.title}</span>
                      <span className="text-[11px] text-slate-400 truncate max-w-[45%]">
                        {entry.url}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
