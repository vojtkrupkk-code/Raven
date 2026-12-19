import { useEffect, useMemo, useState } from 'react';
import { RavenAiApp } from './components/apps/RavenAiApp';
import { RavenCalendarApp } from './components/apps/RavenCalendarApp';
import { RavenDriveApp } from './components/apps/RavenDriveApp';
import { RavenTranslateApp } from './components/apps/RavenTranslateApp';
import { RavenWeatherApp } from './components/apps/RavenWeatherApp';
import { BrowserChrome } from './components/BrowserChrome';
import { HomeView } from './components/HomeView';
import { NativeWebViewport } from './components/NativeWebViewport';
import { SearchView } from './components/SearchView';
import { SettingsView } from './components/SettingsView';
import { WebPageView } from './components/WebPageView';
import {
  addDownloadRecord,
  addFavoriteInState,
  canGoBack,
  closeTabInState,
  DEFAULT_FAVORITES,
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
  RAVEN_SETTINGS_URL,
  RAVEN_TRANSLATE_URL,
  RAVEN_WEATHER_URL,
} from './core/urlUtils';

const VALID_SETTINGS_SECTIONS = new Set<SettingsSection>([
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

  // Global keyboard shortcuts (Ctrl+T new tab, Ctrl+Shift+N anonymous tab)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 't' && !e.shiftKey) {
        e.preventDefault();
        setState((prev) => openNewTabInState(prev, prev.settings.homeUrl || RAVEN_HOME_URL));
      } else if (key === 'n' && e.shiftKey) {
        e.preventDefault();
        setState((prev) => openNewTabInState(prev, RAVEN_HOME_URL, { isAnonymous: true }));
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
    desktop?.tabClose(tabId).catch(() => {});
    setState((prev) => closeTabInState(prev, tabId));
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

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F8F9FB] dark:bg-[#0B0F17]">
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
      />

      {currentEntry.url === RAVEN_HOME_URL ? (
        <HomeView
          isAnonymous={activeTab.isAnonymous}
          favorites={state.favorites}
          bookmarks={state.bookmarks}
          history={state.history}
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
          suspendedByOverlay={chromeOverlayOpen}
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
  );
}
