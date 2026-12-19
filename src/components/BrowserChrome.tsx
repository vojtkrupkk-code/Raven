import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  CalendarDays,
  Check,
  CloudSun,
  Compass,
  Copy,
  Download,
  EyeOff,
  FileDown,
  FolderOpen,
  Globe,
  HardDrive,
  History,
  Languages,
  Lock,
  LogOut,
  Mail,
  Maximize2,
  Minus,
  Monitor,
  MoreVertical,
  Newspaper,
  Pin,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Star,
  Trash2,
  User as UserIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getDesktopBridge } from '../core/desktopBridge';
import { downloadWindowsInstallerAsset } from '../core/exportHelpers';
import { usePWAInstall, useWindowsInstallerInfo } from '../hooks/usePWAInstall';
import type {
  Bookmark as BookmarkType,
  BrowserSettings,
  BrowserTab,
  DownloadItem,
  HistoryRecord,
  PrivacyStats,
  SecurityAssessment,
} from '../core/types';
import { canGoBack, canGoForward, getCurrentEntry } from '../core/browserStore';
import {
  buildGoogleDisplayUrl,
  formatDomain,
  isInternalRavenUrl,
  parseSearchUrl,
  RAVEN_ACCOUNT_URL,
  RAVEN_AI_URL,
  RAVEN_BOOKMARKS_URL,
  RAVEN_CALENDAR_URL,
  RAVEN_DOWNLOADS_URL,
  RAVEN_DRIVE_URL,
  RAVEN_HISTORY_URL,
  RAVEN_HOME_URL,
  RAVEN_MAIL_URL,
  RAVEN_NEWS_URL,
  RAVEN_PRIVACY_URL,
  RAVEN_SETTINGS_URL,
  RAVEN_TRANSLATE_URL,
  RAVEN_WEATHER_URL,
  resolveOmniboxInput,
  stripTrackingParams,
} from '../core/urlUtils';
import { GoogleSignInButton } from './GoogleSignInButton';
import { RavenLogo } from './RavenLogo';

interface BrowserChromeProps {
  tabs: BrowserTab[];
  activeTab: BrowserTab;
  security: SecurityAssessment;
  isCurrentBookmarked: boolean;
  bookmarks: BookmarkType[];
  history: HistoryRecord[];
  downloads: DownloadItem[];
  settings: BrowserSettings;
  privacyStats: PrivacyStats;
  authUser?: User | null;
  hasGmailToken?: boolean;
  isSigningIn?: boolean;
  authError?: string | null;
  onSignInWithGoogle?: () => Promise<string | null>;
  onSignOutGoogle?: () => Promise<void>;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: (isAnonymous?: boolean) => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onReload: () => void;
  onGoHome: () => void;
  onNavigate: (url: string, title?: string) => void;
  onToggleBookmark: () => void;
  onDeleteBookmark: (id: string) => void;
  onUpdateSettings: (patch: Partial<BrowserSettings>) => void;
  onClearHistory: () => void;
  onTriggerExportBookmarks: () => void;
  onTriggerDownloadSpec: () => void;
  onRecordWindowsInstallerDownload?: (filename: string, sizeBytes: number) => void;
  onClearDownloads: () => void;
  onShowDownloadInFolder?: (downloadId: string) => void;
  onPopoverOpenChange?: (open: boolean) => void;
  canReopenClosedTab?: boolean;
  onReopenClosedTab?: () => void;
  onTogglePinTab?: (tabId: string) => void;
  onToggleMuteTab?: (tabId: string) => void;
  onDuplicateTab?: (tabId: string) => void;
  onCloseOtherTabs?: (tabId: string) => void;
  onToggleFindBar?: () => void;
  onToggleTabSearch?: () => void;
  onToggleReadingList?: () => void;
  onChangeZoom?: (delta: number | 'reset') => void;
  onToggleFullscreen?: () => void;
}

type ActivePopover = 'none' | 'security' | 'shield' | 'bookmarks' | 'downloads' | 'profile' | 'menu';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function GoogleTabIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.02c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.12A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.61H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l3.99-3.12Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l3.99 3.12c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function getOmniboxDisplayValue(url: string): string {
  if (url === RAVEN_HOME_URL) return '';
  const search = parseSearchUrl(url);
  if (search && search.query) {
    return buildGoogleDisplayUrl(search.query, search.category);
  }
  return url;
}

export function BrowserChrome({
  tabs,
  activeTab,
  security,
  isCurrentBookmarked,
  bookmarks,
  history,
  downloads,
  settings,
  privacyStats,
  authUser = null,
  hasGmailToken = false,
  isSigningIn = false,
  authError = null,
  onSignInWithGoogle,
  onSignOutGoogle,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onGoBack,
  onGoForward,
  onReload,
  onGoHome,
  onNavigate,
  onToggleBookmark,
  onDeleteBookmark,
  onUpdateSettings,
  onClearHistory,
  onTriggerExportBookmarks,
  onTriggerDownloadSpec,
  onRecordWindowsInstallerDownload,
  onClearDownloads,
  onShowDownloadInFolder,
  onPopoverOpenChange,
  canReopenClosedTab,
  onReopenClosedTab,
  onTogglePinTab,
  onToggleMuteTab,
  onDuplicateTab,
  onCloseOtherTabs,
  onToggleFindBar,
  onToggleTabSearch,
  onToggleReadingList,
  onChangeZoom,
  onToggleFullscreen,
}: BrowserChromeProps) {
  const currentEntry = getCurrentEntry(activeTab);
  const desktop = getDesktopBridge();
  const { isInstalled } = usePWAInstall();
  const winInstaller = useWindowsInstallerInfo();
  const [addressValue, setAddressValue] = useState(() => getOmniboxDisplayValue(currentEntry.url));
  const [addressFocused, setAddressFocused] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [popover, setPopover] = useState<ActivePopover>('none');
  const [isMaximized, setIsMaximized] = useState(false);
  const [downloadingType, setDownloadingType] = useState<'exe' | 'zip' | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [tabContext, setTabContext] = useState<{ tabId: string; x: number; y: number } | null>(null);
  const [copiedCleanUrl, setCopiedCleanUrl] = useState(false);

  const handleDownloadInstaller = async (type: 'exe' | 'zip', fallbackFilename: string) => {
    if (downloadingType) return;
    setDownloadingType(type);
    setDownloadError(null);
    try {
      const result = await downloadWindowsInstallerAsset(type, fallbackFilename);
      onRecordWindowsInstallerDownload?.(result.filename, result.sizeBytes);
      setPopover('none');
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Stažení instalačního balíčku se nezdařilo.'
      );
    } finally {
      setDownloadingType(null);
    }
  };

  useEffect(() => {
    onPopoverOpenChange?.(popover !== 'none');
  }, [popover, onPopoverOpenChange]);

  useEffect(() => {
    if (!desktop) return;
    desktop.isWindowMaximized().then(setIsMaximized).catch(() => {});
    return desktop.onWindowMaximized(setIsMaximized);
  }, [desktop]);

  const chromeRef = useRef<HTMLElement>(null);
  const omniboxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!addressFocused) {
      setAddressValue(getOmniboxDisplayValue(currentEntry.url));
      setAddressError(null);
    }
  }, [currentEntry.url, activeTab.id, addressFocused]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (chromeRef.current && !chromeRef.current.contains(e.target as Node)) {
        setPopover('none');
      }
      setTabContext(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopover('none');
        setTabContext(null);
        setAddressFocused(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        omniboxRef.current?.focus();
        omniboxRef.current?.select();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const isAnon = activeTab.isAnonymous;
  const searchParsed = parseSearchUrl(currentEntry.url);
  const isHome = currentEntry.url === RAVEN_HOME_URL;
  const canBookmarkCurrent =
    !isInternalRavenUrl(currentEntry.url) || currentEntry.url.startsWith('raven://search');

  const omniboxMatches =
    addressFocused && addressValue.trim().length >= 2
      ? [
          ...bookmarks
            .filter(
              (b) =>
                b.title.toLowerCase().includes(addressValue.trim().toLowerCase()) ||
                b.url.toLowerCase().includes(addressValue.trim().toLowerCase())
            )
            .slice(0, 3)
            .map((b) => ({ kind: 'bookmark' as const, title: b.title, url: b.url })),
          ...history
            .filter(
              (h) =>
                h.title.toLowerCase().includes(addressValue.trim().toLowerCase()) ||
                h.url.toLowerCase().includes(addressValue.trim().toLowerCase())
            )
            .slice(0, 3)
            .map((h) => ({ kind: 'history' as const, title: h.title, url: h.url })),
        ]
      : [];

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolved = resolveOmniboxInput(addressValue, settings.searchEngine);
    if ('error' in resolved) {
      setAddressError(resolved.error);
      return;
    }
    setAddressError(null);
    setAddressFocused(false);
    omniboxRef.current?.blur();
    onNavigate(resolved.url);
  };

  const togglePopover = (next: ActivePopover) => {
    setPopover((prev) => (prev === next ? 'none' : next));
  };

  return (
    <header
      ref={chromeRef}
      className={`shrink-0 select-none relative z-40 transition-colors duration-200 ${
        isAnon
          ? 'bg-[#100E1F] border-b border-white/10 text-slate-100'
          : 'bg-[#E9ECF4] dark:bg-[#131126] border-b border-slate-200/80 dark:border-white/8 text-[#1E1E32] dark:text-[#ECEAF8]'
      }`}
    >
      {/* Row 1: Tab Strip */}
      <div className="flex items-end gap-1 px-2.5 pt-1.5 overflow-x-auto no-scrollbar app-drag">
        <div role="tablist" aria-label="Otevřené panely" className="flex items-end gap-1 min-w-0 flex-1">
          {tabs.map((tab) => {
            const entry = getCurrentEntry(tab);
            const active = tab.id === activeTab.id;
            const tabSearch = parseSearchUrl(entry.url);
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={active}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setTabContext({ tabId: tab.id, x: Math.min(e.clientX, window.innerWidth - 210), y: e.clientY + 6 });
                }}
                className={`app-no-drag group flex items-center gap-2 ${
                  tab.pinned ? 'w-[44px] justify-center px-1.5' : 'min-w-[126px] max-w-[238px] flex-1 sm:flex-initial sm:w-[210px] px-3'
                } h-[34px] rounded-t-xl text-[12.5px] font-medium transition-all duration-150 ${
                  active
                    ? isAnon
                      ? 'bg-[#1B1830] text-white border-t border-x border-white/10'
                      : 'bg-white dark:bg-[#221E3B] text-[#1B1D30] dark:text-white border-t border-x border-slate-200/70 dark:border-white/8'
                    : isAnon
                      ? 'text-slate-400 hover:bg-white/6 hover:text-slate-200'
                      : 'text-slate-600 dark:text-[#A4A0C3] hover:bg-white/50 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left focus-visible:outline-none cursor-pointer"
                >
                  {tab.isAnonymous ? (
                    <EyeOff className="w-3.5 h-3.5 shrink-0 text-indigo-300" aria-hidden="true" />
                  ) : tabSearch ? (
                    <GoogleTabIcon />
                  ) : entry.url.startsWith(RAVEN_WEATHER_URL) ? (
                    <CloudSun className="w-3.5 h-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                  ) : entry.url.startsWith(RAVEN_AI_URL) ? (
                    <Sparkles className="w-3.5 h-3.5 shrink-0 text-indigo-500 dark:text-indigo-300" aria-hidden="true" />
                  ) : entry.url.startsWith(RAVEN_CALENDAR_URL) ? (
                    <CalendarDays className="w-3.5 h-3.5 shrink-0 text-rose-500" aria-hidden="true" />
                  ) : entry.url.startsWith(RAVEN_DRIVE_URL) ? (
                    <HardDrive className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : entry.url.startsWith(RAVEN_TRANSLATE_URL) ? (
                    <Languages className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  ) : entry.url.startsWith(RAVEN_NEWS_URL) ? (
                    <Newspaper className="w-3.5 h-3.5 shrink-0 text-violet-500 dark:text-violet-300" aria-hidden="true" />
                  ) : entry.url.startsWith(RAVEN_MAIL_URL) ? (
                    <Mail className="w-3.5 h-3.5 shrink-0 text-red-500 dark:text-red-400" aria-hidden="true" />
                  ) : entry.url.startsWith('raven://settings') ? (
                    <Settings className="w-3.5 h-3.5 shrink-0 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                  ) : entry.url === RAVEN_HOME_URL ? (
                    <RavenLogo className="w-4 h-4 shrink-0 text-[#1D1E33] dark:text-white" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 shrink-0 text-indigo-700/80 dark:text-indigo-300" aria-hidden="true" />
                  )}
                  {!tab.pinned && <span className="truncate">{entry.title}</span>}
                  {tab.muted && !tab.pinned && <VolumeX className="w-3 h-3 shrink-0 text-slate-400" />}
                </button>
                {!tab.pinned && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    aria-label={`Zavřít panel ${entry.title}`}
                    className={`p-0.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                      active
                        ? 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-black/10 dark:hover:bg-white/15'
                        : 'text-slate-600/70 dark:text-slate-400 opacity-65 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/15'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => onNewTab(false)}
            aria-label="Nový panel"
            title="Nový panel (Ctrl+T)"
            className={`app-no-drag mb-1 ml-1 w-7 h-7 inline-flex items-center justify-center rounded-full transition-colors shrink-0 cursor-pointer ${
              isAnon
                ? 'text-slate-300 hover:text-white hover:bg-white/10'
                : 'text-[#1E1E32] dark:text-slate-200 hover:bg-white/35 dark:hover:bg-white/10'
            }`}
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Right of Tab Strip: Incognito indicator + Native Electron window controls */}
        <div className="flex items-center gap-1.5 pb-1 pr-0.5 shrink-0 app-no-drag">
          {isAnon && (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-indigo-500/20 text-[11px] font-medium text-indigo-200 whitespace-nowrap">
              <EyeOff className="w-3 h-3" aria-hidden="true" />
              Anonymní
            </span>
          )}

          {desktop && (
            <div className="flex items-center gap-0.5 ml-1">
              <button
                type="button"
                onClick={() => desktop.minimizeWindow()}
                aria-label="Minimalizovat okno"
                className="w-8 h-7 inline-flex items-center justify-center rounded-lg text-slate-800 dark:text-slate-200 hover:bg-white/35 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => desktop.toggleMaximizeWindow()}
                aria-label={isMaximized ? 'Obnovit velikost okna' : 'Maximalizovat okno'}
                className="w-8 h-7 inline-flex items-center justify-center rounded-lg text-slate-800 dark:text-slate-200 hover:bg-white/35 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Square className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => desktop.closeWindow()}
                aria-label="Zavřít Raven"
                className="w-8 h-7 inline-flex items-center justify-center rounded-lg text-slate-800 dark:text-slate-200 hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Frosted Navigation Toolbar + Pill Omnibox + Clean Right Icons */}
      <div
        className={`flex items-center gap-2 px-3 ${
          settings.compactChrome ? 'py-1.5' : 'py-2'
        } ${
          isAnon
            ? 'bg-[#1B1830]'
            : 'bg-white dark:bg-[#1E1A35]'
        }`}
      >
        {/* Navigation Arrows & Reload */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onGoBack}
            disabled={!canGoBack(activeTab)}
            aria-label="Zpět"
            title="Zpět"
            className="w-8 h-8 inline-flex items-center justify-center rounded-full text-[#282B47] dark:text-slate-200 hover:bg-black/8 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onGoForward}
            disabled={!canGoForward(activeTab)}
            aria-label="Vpřed"
            title="Vpřed"
            className="hidden sm:inline-flex w-8 h-8 items-center justify-center rounded-full text-[#282B47] dark:text-slate-200 hover:bg-black/8 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onReload}
            aria-label="Obnovit stránku"
            title="Obnovit stránku"
            className="w-8 h-8 inline-flex items-center justify-center rounded-full text-[#282B47] dark:text-slate-200 hover:bg-black/8 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        </div>

        {/* Rounded Frosted Pill Omnibox */}
        <div className="relative flex-1 min-w-0">
          <form
            onSubmit={handleAddressSubmit}
            className={`flex items-center h-[35px] px-3.5 rounded-full border transition-all duration-150 ${
              isAnon
                ? 'bg-[#100E1F] border-white/12 focus-within:border-[#7C6DF2]'
                : 'bg-slate-100/90 dark:bg-[#141226] border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/18 focus-within:bg-white dark:focus-within:bg-[#121022] focus-within:border-[#6351E8]'
            }`}
          >
            {/* Leading Icon: Search on Home, Lock on HTTPS/Google Search, Warning on Phishing/HTTP */}
            <button
              type="button"
              onClick={() => togglePopover('security')}
              aria-label={`Zabezpečení stránky: ${security.label}`}
              aria-expanded={popover === 'security'}
              title={security.label}
              className={`mr-2 p-1 rounded-full transition-colors shrink-0 cursor-pointer ${
                security.level === 'phishing'
                  ? 'text-red-600 dark:text-red-400 hover:bg-red-50'
                  : security.level === 'insecure'
                    ? 'text-amber-600 dark:text-amber-400 hover:bg-amber-50'
                    : searchParsed || security.level === 'secure'
                      ? 'text-slate-600 dark:text-slate-300 hover:bg-black/6 dark:hover:bg-white/10'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-black/6 dark:hover:bg-white/10'
              }`}
            >
              {security.level === 'phishing' ? (
                <ShieldAlert className="w-4 h-4" />
              ) : security.level === 'insecure' ? (
                <AlertTriangle className="w-4 h-4" />
              ) : isHome ? (
                <Search className="w-4 h-4" />
              ) : searchParsed || security.level === 'secure' ? (
                <Lock className="w-3.5 h-3.5" />
              ) : (
                <Compass className="w-3.5 h-3.5" />
              )}
            </button>

            <input
              ref={omniboxRef}
              type="text"
              value={addressValue}
              onChange={(e) => {
                setAddressValue(e.target.value);
                setAddressError(null);
              }}
              onFocus={(e) => {
                setAddressFocused(true);
                setPopover('none');
                e.currentTarget.select();
              }}
              onBlur={() => {
                setTimeout(() => setAddressFocused(false), 140);
              }}
              placeholder="Hledejte na webu nebo zadejte adresu..."
              aria-label="Adresní řádek"
              className={`w-full min-w-0 bg-transparent text-[13.5px] focus:outline-none truncate ${
                isAnon
                  ? 'text-slate-100 placeholder:text-slate-400'
                  : 'text-[#1E1E32] dark:text-slate-100 placeholder:text-slate-600/75 dark:placeholder:text-slate-400'
              }`}
            />

            {/* Bookmark Star */}
            <button
              type="button"
              onClick={canBookmarkCurrent ? onToggleBookmark : () => togglePopover('bookmarks')}
              aria-label={isCurrentBookmarked ? 'Odebrat ze záložek' : 'Přidat do záložek'}
              title={isCurrentBookmarked ? 'Odebrat ze záložek' : 'Přidat do záložek'}
              className={`ml-1.5 p-1 rounded-full transition-colors shrink-0 cursor-pointer ${
                isCurrentBookmarked
                  ? 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50'
                  : 'text-slate-600/80 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-black/6 dark:hover:bg-white/10'
              }`}
            >
              <Star className={`w-4 h-4 ${isCurrentBookmarked ? 'fill-current' : ''}`} />
            </button>
          </form>

          {addressError && (
            <div
              role="alert"
              className="absolute left-0 right-0 top-full mt-1.5 px-3 py-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/90 border border-red-200 dark:border-red-800 rounded-xl shadow-md z-50"
            >
              {addressError}
            </div>
          )}

          {omniboxMatches.length > 0 && !addressError && (
            <div className="absolute left-0 right-0 top-full mt-1.5 py-1.5 bg-white/95 dark:bg-[#15192E]/95 backdrop-blur-xl border border-white/70 dark:border-white/15 rounded-2xl shadow-xl z-50">
              {omniboxMatches.map((m, i) => (
                <button
                  key={`${m.kind}-${m.url}-${i}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setAddressFocused(false);
                    onNavigate(m.url, m.title);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2 text-left text-xs hover:bg-indigo-50/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {m.kind === 'bookmark' ? (
                      <Bookmark className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    ) : (
                      <Globe className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    )}
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {m.title}
                    </span>
                  </span>
                  <span className="text-slate-400 truncate max-w-[40%] font-mono-tabular">
                    {formatDomain(m.url)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Security Popover */}
          {popover === 'security' && (
            <div
              role="dialog"
              aria-label="Informace o zabezpečení stránky"
              className="absolute left-0 top-full mt-2 w-[330px] max-w-[calc(100vw-2rem)] p-4 bg-white/95 dark:bg-[#15192E]/95 backdrop-blur-xl border border-slate-200/80 dark:border-white/15 rounded-2xl shadow-xl z-50 text-[#0F172A] dark:text-slate-100"
            >
              <div className="flex items-start gap-3">
                <div
                  className={`p-2 rounded-xl shrink-0 ${
                    security.level === 'phishing'
                      ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                      : security.level === 'insecure'
                        ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                        : security.level === 'secure' || searchParsed
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                          : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  }`}
                >
                  {security.level === 'phishing' ? (
                    <ShieldAlert className="w-5 h-5" />
                  ) : security.level === 'insecure' ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : security.level === 'secure' || searchParsed ? (
                    <Lock className="w-5 h-5" />
                  ) : (
                    <Compass className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold leading-snug">
                    {searchParsed ? 'Vyhledávání Google v Raven (HTTPS)' : security.label}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {searchParsed
                      ? 'Výsledky vyhledávání běží bezpečně přes šifrované připojení přímo v rozhraní Raven.'
                      : security.detail}
                  </p>
                </div>
              </div>
              {security.reasons.length > 0 && (
                <ul className="mt-3 pt-3 border-t border-slate-100 dark:border-white/10 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {security.reasons.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              )}
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs">
                <span className="text-slate-400 font-mono-tabular truncate max-w-[180px]">
                  {searchParsed ? 'www.google.com' : security.hostname}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onNavigate(RAVEN_PRIVACY_URL);
                  }}
                  className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline cursor-pointer whitespace-nowrap"
                >
                  Nastavení bezpečnosti
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Toolbar Utility Icons matching Screenshot 1 & 2 */}
        <div className="flex items-center gap-1 shrink-0 relative">
          {/* Downloads */}
          <button
            type="button"
            onClick={() => togglePopover('downloads')}
            aria-label="Správce stahování"
            aria-expanded={popover === 'downloads'}
            title="Stahování"
            className={`hidden sm:inline-flex w-8 h-8 items-center justify-center rounded-full transition-colors cursor-pointer ${
              popover === 'downloads'
                ? 'bg-white/70 dark:bg-white/15 text-indigo-700 dark:text-white'
                : 'text-[#282B47] dark:text-slate-200 hover:bg-black/8 dark:hover:bg-white/10'
            }`}
          >
            <Download className="w-[17px] h-[17px]" />
          </button>

          {/* Bookmarks */}
          <button
            type="button"
            onClick={() => togglePopover('bookmarks')}
            aria-label="Záložky"
            aria-expanded={popover === 'bookmarks'}
            title="Záložky"
            className={`hidden sm:inline-flex w-8 h-8 items-center justify-center rounded-full transition-colors cursor-pointer ${
              popover === 'bookmarks'
                ? 'bg-white/70 dark:bg-white/15 text-indigo-700 dark:text-white'
                : 'text-[#282B47] dark:text-slate-200 hover:bg-black/8 dark:hover:bg-white/10'
            }`}
          >
            <Bookmark className="w-[17px] h-[17px]" />
          </button>

          {/* Privacy Shield / Incognito */}
          <button
            type="button"
            onClick={() => togglePopover('shield')}
            aria-label="Štít soukromí a anonymní režim"
            aria-expanded={popover === 'shield'}
            title="Štít soukromí Raven"
            className={`w-8 h-8 inline-flex items-center justify-center rounded-full transition-colors cursor-pointer ${
              popover === 'shield'
                ? 'bg-white/70 dark:bg-white/15 text-indigo-700 dark:text-white'
                : 'text-[#282B47] dark:text-slate-200 hover:bg-black/8 dark:hover:bg-white/10'
            }`}
          >
            {settings.phishingProtection && settings.stripTrackingParams ? (
              <ShieldCheck className="w-[17px] h-[17px]" />
            ) : (
              <Shield className="w-[17px] h-[17px]" />
            )}
          </button>

          <span
            aria-hidden="true"
            className="hidden sm:block w-px h-4 bg-[#282B47]/20 dark:bg-white/15 mx-1"
          />

          {/* Quick Settings gear (matching screenshot) */}
          <button
            type="button"
            onClick={() => onNavigate(RAVEN_SETTINGS_URL)}
            aria-label="Nastavení"
            title="Nastavení Raven"
            className="hidden sm:inline-flex w-8 h-8 items-center justify-center rounded-full text-slate-600 dark:text-[#C5C0DE] hover:bg-black/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Settings className="w-[17px] h-[17px]" />
          </button>

          {/* Profile Avatar Circle */}
          <button
            type="button"
            onClick={() => togglePopover('profile')}
            aria-label={authUser ? `Účet ${authUser.displayName || authUser.email}` : 'Účet Raven a přihlášení přes Google'}
            aria-expanded={popover === 'profile'}
            title={authUser ? `Účet: ${authUser.email}` : 'Přihlásit se přes Google'}
            className="w-7 h-7 rounded-full bg-[#5B4CE6] text-white text-xs font-semibold inline-flex items-center justify-center shadow-xs hover:brightness-110 transition cursor-pointer overflow-hidden"
          >
            {authUser?.photoURL ? (
              <img
                src={authUser.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : authUser ? (
              (authUser.displayName || authUser.email || 'U')[0].toUpperCase()
            ) : (
              <UserIcon className="w-4 h-4" />
            )}
          </button>

          {/* Overflow Menu (⋮) */}
          <button
            type="button"
            onClick={() => togglePopover('menu')}
            aria-label="Menu Raven"
            aria-expanded={popover === 'menu'}
            title="Menu a nastavení"
            className={`w-8 h-8 inline-flex items-center justify-center rounded-full transition-colors cursor-pointer ${
              popover === 'menu'
                ? 'bg-white/70 dark:bg-white/15 text-indigo-700 dark:text-white'
                : 'text-[#282B47] dark:text-slate-200 hover:bg-black/8 dark:hover:bg-white/10'
            }`}
          >
            <MoreVertical className="w-[17px] h-[17px]" />
          </button>

          {/* Profile & Google Account Popover */}
          {popover === 'profile' && (
            <div
              role="dialog"
              aria-label="Účet Raven a přihlášení přes Google"
              className="absolute right-0 top-full mt-2 w-[332px] max-w-[calc(100vw-1.5rem)] p-4 bg-white/95 dark:bg-[#15192E]/95 backdrop-blur-xl border border-slate-200/80 dark:border-white/15 rounded-2xl shadow-xl z-50 text-[#0F172A] dark:text-slate-100"
            >
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-white/10">
                <div className="w-10 h-10 rounded-full bg-[#C9C3F5] dark:bg-indigo-500/35 text-[#26205A] dark:text-indigo-100 font-semibold flex items-center justify-center shrink-0 overflow-hidden">
                  {authUser?.photoURL ? (
                    <img
                      src={authUser.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : authUser ? (
                    (authUser.displayName || authUser.email || 'U')[0].toUpperCase()
                  ) : (
                    <UserIcon className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">
                    {authUser ? authUser.displayName || 'Účet Google' : 'Nepřihlášený profil Raven'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {authUser
                      ? authUser.email
                      : desktop
                        ? 'Desktopová aplikace Windows'
                        : 'Přihlaste se přes účet Google'}
                  </div>
                </div>
              </div>

              <div className="py-3 space-y-2">
                {!authUser && onSignInWithGoogle && (
                  <>
                    <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed px-0.5">
                      Přihlaste se přes Google pro propojení s Gmailem a trvalé přihlášení bez opakovaného zadávání hesla.
                    </p>
                    <GoogleSignInButton
                      fullWidth
                      disabled={isSigningIn}
                      label={isSigningIn ? 'Přihlašuji…' : 'Přihlásit se přes Google'}
                      onClick={() => {
                        onSignInWithGoogle().catch(() => {});
                      }}
                    />
                  </>
                )}

                {authUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setPopover('none');
                      onNavigate(RAVEN_MAIL_URL, 'Gmail');
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-[#5B4CE6] hover:bg-[#4E3FD9] text-white text-xs font-medium inline-flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Mail className="w-4 h-4 shrink-0" />
                      Otevřít Gmail v Ravenu
                    </span>
                    {!hasGmailToken && (
                      <span className="text-[10px] opacity-85">Obnovit</span>
                    )}
                  </button>
                )}

                {authError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400 px-1">{authError}</p>
                )}

                {!desktop && !isInstalled && winInstaller?.available && (
                  <button
                    type="button"
                    disabled={downloadingType !== null}
                    onClick={() => handleDownloadInstaller('exe', winInstaller.filename)}
                    className="w-full py-2 px-3 rounded-xl bg-[#4338CA]/12 hover:bg-[#4338CA]/20 dark:bg-indigo-500/20 dark:hover:bg-indigo-500/30 disabled:opacity-60 text-[#3730A3] dark:text-indigo-200 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Monitor className="w-4 h-4 shrink-0" />
                    {downloadingType === 'exe'
                      ? 'Připravuji stažení (.exe)…'
                      : 'Stáhnout Raven pro Windows (.exe)'}
                  </button>
                )}
                {downloadError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400 px-1">{downloadError}</p>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onNavigate(RAVEN_ACCOUNT_URL);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100/90 dark:bg-white/8 hover:bg-slate-200/80 dark:hover:bg-white/14 text-left text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center justify-between cursor-pointer"
                >
                  <span>Správa účtu a přihlášení</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onNewTab(true);
                  }}
                  className="w-full py-2 px-3 rounded-xl hover:bg-slate-100 dark:hover:bg-white/8 text-left text-xs text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5 text-indigo-500" />
                  Nový anonymní panel (Ctrl+Shift+N)
                </button>

                {authUser && onSignOutGoogle && (
                  <button
                    type="button"
                    onClick={() => {
                      setPopover('none');
                      onSignOutGoogle().catch(() => {});
                    }}
                    className="w-full py-2 px-3 rounded-xl hover:bg-red-50 dark:hover:bg-red-950/35 text-left text-xs text-red-600 dark:text-red-400 flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Odhlásit se z účtu Google
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Overflow Menu Popover (⋮) */}
          {popover === 'menu' && (
            <div
              role="menu"
              aria-label="Hlavní menu Raven"
              className="absolute right-0 top-full mt-2 w-[250px] p-2 bg-white/95 dark:bg-[#15192E]/95 backdrop-blur-xl border border-slate-200/80 dark:border-white/15 rounded-2xl shadow-xl z-50 text-[#0F172A] dark:text-slate-100 text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  setPopover('none');
                  onNewTab(false);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Plus className="w-3.5 h-3.5 text-slate-500" />
                  Nová karta
                </span>
                <span className="text-[11px] text-slate-400">Ctrl+T</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPopover('none');
                  onNewTab(true);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <EyeOff className="w-3.5 h-3.5 text-indigo-500" />
                  Nové anonymní okno
                </span>
                <span className="text-[11px] text-slate-400">Ctrl+Shift+N</span>
              </button>
              {canReopenClosedTab && onReopenClosedTab && (
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onReopenClosedTab();
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                    Znovu otevřít panel
                  </span>
                  <span className="text-[11px] text-slate-400">Ctrl+Shift+T</span>
                </button>
              )}
              {onToggleTabSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onToggleTabSearch();
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Search className="w-3.5 h-3.5 text-slate-500" />
                    Hledat v panelech
                  </span>
                  <span className="text-[11px] text-slate-400">Ctrl+Shift+A</span>
                </button>
              )}
              {onToggleFindBar && (
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onToggleFindBar();
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Search className="w-3.5 h-3.5 text-slate-500" />
                    Najít na stránce
                  </span>
                  <span className="text-[11px] text-slate-400">Ctrl+F</span>
                </button>
              )}
              <div className="my-1.5 border-t border-slate-100 dark:border-white/10" />
              <div className="px-3 py-1.5 flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Lupa</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onChangeZoom?.(-10)}
                    className="w-6 h-6 rounded-md bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 cursor-pointer"
                    aria-label="Zmenšit"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeZoom?.('reset')}
                    className="px-1.5 text-[11px] font-mono-tabular cursor-pointer"
                    title="Obnovit 100 %"
                  >
                    {settings.zoomLevel || 100}%
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeZoom?.(10)}
                    className="w-6 h-6 rounded-md bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 cursor-pointer"
                    aria-label="Zvětšit"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1 px-1 py-1">
                <button
                  type="button"
                  onClick={() => {
                    const clean = stripTrackingParams(currentEntry.url, true).cleanUrl;
                    navigator.clipboard?.writeText(clean).catch(() => {});
                    setCopiedCleanUrl(true);
                    setTimeout(() => setCopiedCleanUrl(false), 1500);
                  }}
                  className="py-1.5 px-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex flex-col items-center gap-1 text-[10px] cursor-pointer"
                >
                  {copiedCleanUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCleanUrl ? 'Zkopírováno' : 'Čistá URL'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onToggleReadingList?.();
                  }}
                  className="py-1.5 px-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex flex-col items-center gap-1 text-[10px] cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Ke čtení</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    window.print();
                  }}
                  className="py-1.5 px-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex flex-col items-center gap-1 text-[10px] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Tisk</span>
                </button>
              </div>
              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onToggleFullscreen();
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Maximize2 className="w-3.5 h-3.5 text-slate-500" />
                    Celá obrazovka
                  </span>
                  <span className="text-[11px] text-slate-400">F11</span>
                </button>
              )}
              <div className="my-1.5 border-t border-slate-100 dark:border-white/10" />
              <button
                type="button"
                onClick={() => {
                  setPopover('none');
                  onNavigate(RAVEN_HISTORY_URL);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-slate-500" />
                Historie ({history.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setPopover('none');
                  onNavigate(RAVEN_BOOKMARKS_URL);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5 text-slate-500" />
                Správce záložek
              </button>
              <button
                type="button"
                onClick={() => {
                  setPopover('none');
                  onNavigate(RAVEN_DOWNLOADS_URL);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                Stahování
              </button>
              <div className="my-1.5 border-t border-slate-100 dark:border-white/10" />
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Aplikace Raven
              </div>
              <div className="grid grid-cols-2 gap-1 px-1 pb-1">
                {[
                  { url: RAVEN_MAIL_URL, label: 'Gmail', icon: Mail, color: 'text-red-500' },
                  { url: RAVEN_WEATHER_URL, label: 'Počasí', icon: CloudSun, color: 'text-amber-500' },
                  { url: RAVEN_AI_URL, label: 'Raven AI', icon: Sparkles, color: 'text-indigo-500' },
                  { url: RAVEN_CALENDAR_URL, label: 'Kalendář', icon: CalendarDays, color: 'text-rose-500' },
                  { url: RAVEN_DRIVE_URL, label: 'Disk', icon: HardDrive, color: 'text-emerald-600' },
                  { url: RAVEN_TRANSLATE_URL, label: 'Překladač', icon: Languages, color: 'text-sky-500' },
                ].map((appItem) => {
                  const AppIcon = appItem.icon;
                  return (
                    <button
                      key={appItem.url}
                      type="button"
                      onClick={() => {
                        setPopover('none');
                        onNavigate(appItem.url);
                      }}
                      className="px-2.5 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-left cursor-pointer"
                    >
                      <AppIcon className={`w-3.5 h-3.5 shrink-0 ${appItem.color}`} />
                      <span className="truncate">{appItem.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="my-1.5 border-t border-slate-100 dark:border-white/10" />
              <button
                type="button"
                onClick={() => {
                  setPopover('none');
                  onNavigate(RAVEN_SETTINGS_URL);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 font-medium cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-slate-500" />
                Nastavení Raven
              </button>
              <button
                type="button"
                onClick={() => {
                  setPopover('none');
                  onGoHome();
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-slate-500" />
                Domovská stránka
              </button>
            </div>
          )}

          {/* Privacy Shield Popover */}
          {popover === 'shield' && (
            <div
              role="dialog"
              aria-label="Štít soukromí Raven"
              className="absolute right-0 top-full mt-2 w-[320px] max-w-[calc(100vw-1.5rem)] p-4 bg-white/95 dark:bg-[#15192E]/95 backdrop-blur-xl border border-slate-200/80 dark:border-white/15 rounded-2xl shadow-xl z-50 text-[#0F172A] dark:text-slate-100"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/10">
                <div>
                  <h3 className="text-sm font-semibold">Štít soukromí</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {desktop ? 'Nativní ochrana Chromium' : 'Aktivní ochrana v relaci'}
                  </p>
                </div>
                <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                  {privacyStats.trackersBlocked + privacyStats.trackingParamsStripped} zablokováno
                </span>
              </div>

              <div className="py-3 space-y-3 text-xs">
                {desktop && (
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span>
                      <span className="block font-medium text-slate-800 dark:text-slate-200">
                        Blokovat sledovací skripty
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        Síťový filtr Chromium ({privacyStats.trackersBlocked} zablokováno)
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.blockTrackers}
                      onChange={(e) => onUpdateSettings({ blockTrackers: e.target.checked })}
                      className="h-4 w-4 accent-indigo-600 rounded cursor-pointer"
                    />
                  </label>
                )}

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span>
                    <span className="block font-medium text-slate-800 dark:text-slate-200">
                      Ochrana před phishingem
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Kontrola podezřelých adres a IDN
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.phishingProtection}
                    onChange={(e) => onUpdateSettings({ phishingProtection: e.target.checked })}
                    className="h-4 w-4 accent-indigo-600 rounded cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span>
                    <span className="block font-medium text-slate-800 dark:text-slate-200">
                      Odstraňovat sledovací parametry
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Čistí utm_*, fbclid, gclid z URL
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.stripTrackingParams}
                    onChange={(e) => onUpdateSettings({ stripTrackingParams: e.target.checked })}
                    className="h-4 w-4 accent-indigo-600 rounded cursor-pointer"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onNewTab(true);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 font-medium inline-flex items-center justify-center gap-2 hover:brightness-95 transition cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  Otevřít anonymní panel
                </button>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setPopover('none');
                  }}
                  className="text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                >
                  Vymazat historii ({history.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onNavigate(RAVEN_PRIVACY_URL);
                  }}
                  className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline cursor-pointer"
                >
                  Všechna nastavení
                </button>
              </div>
            </div>
          )}

          {/* Bookmarks Popover */}
          {popover === 'bookmarks' && (
            <div
              role="dialog"
              aria-label="Záložky"
              className="absolute right-0 top-full mt-2 w-[320px] max-w-[calc(100vw-1.5rem)] p-4 bg-white/95 dark:bg-[#15192E]/95 backdrop-blur-xl border border-slate-200/80 dark:border-white/15 rounded-2xl shadow-xl z-50 text-[#0F172A] dark:text-slate-100"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/10">
                <h3 className="text-sm font-semibold">Záložky</h3>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ showBookmarksBar: !settings.showBookmarksBar })}
                  className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  {settings.showBookmarksBar ? 'Skrýt lištu' : 'Zobrazit lištu'}
                </button>
              </div>

              {bookmarks.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Zatím nemáte žádné uložené záložky.
                </p>
              ) : (
                <ul className="py-2 max-h-[260px] overflow-y-auto divide-y divide-slate-100 dark:divide-white/10">
                  {bookmarks.slice(0, 8).map((bm) => (
                    <li key={bm.id} className="flex items-center justify-between gap-2 py-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPopover('none');
                          onNavigate(bm.url, bm.title);
                        }}
                        className="min-w-0 flex-1 text-left hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-medium truncate">{bm.title}</div>
                        <div className="text-[11px] text-slate-400 truncate font-mono-tabular">
                          {formatDomain(bm.url)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBookmark(bm.id)}
                        aria-label={`Smazat záložku ${bm.title}`}
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onNavigate(RAVEN_HISTORY_URL);
                  }}
                  className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Historie
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onNavigate(RAVEN_BOOKMARKS_URL);
                  }}
                  className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline cursor-pointer"
                >
                  Správce záložek
                </button>
              </div>
            </div>
          )}

          {/* Downloads Popover */}
          {popover === 'downloads' && (
            <div
              role="dialog"
              aria-label="Správce stahování"
              className="absolute right-0 top-full mt-2 w-[330px] max-w-[calc(100vw-1.5rem)] p-4 bg-white/95 dark:bg-[#15192E]/95 backdrop-blur-xl border border-slate-200/80 dark:border-white/15 rounded-2xl shadow-xl z-50 text-[#0F172A] dark:text-slate-100"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/10">
                <h3 className="text-sm font-semibold">Stahování</h3>
                {downloads.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearDownloads}
                    className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Vymazat seznam
                  </button>
                )}
              </div>

              {downloads.length === 0 ? (
                <div className="py-5 text-center">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Zatím žádné stažené soubory.
                  </p>
                  <div className="mt-3 flex flex-col gap-1.5">
                    {!desktop && winInstaller?.available && (
                      <button
                        type="button"
                        disabled={downloadingType !== null}
                        onClick={() => handleDownloadInstaller('exe', winInstaller.filename)}
                        className="w-full py-2 px-3 text-xs font-medium rounded-xl bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-60 text-white inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        {downloadingType === 'exe'
                          ? 'Stahuji instalátor…'
                          : `Stáhnout do PC (${winInstaller.filename})`}
                      </button>
                    )}
                    {!desktop &&
                      winInstaller?.zipAvailable &&
                      winInstaller.zipDownloadUrl &&
                      winInstaller.zipFilename && (
                        <button
                          type="button"
                          disabled={downloadingType !== null}
                          onClick={() => handleDownloadInstaller('zip', winInstaller.zipFilename!)}
                          className="w-full py-2 px-3 text-xs font-medium rounded-xl border border-slate-200 dark:border-white/15 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-60 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          {downloadingType === 'zip'
                            ? 'Stahuji přenosnou verzi…'
                            : 'Přenosná verze bez instalace (.zip)'}
                        </button>
                      )}
                    {downloadError && (
                      <p className="text-[11px] text-red-600 dark:text-red-400">{downloadError}</p>
                    )}
                    <button
                      type="button"
                      onClick={onTriggerExportBookmarks}
                      className="w-full py-2 px-3 text-xs font-medium rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      Exportovat záložky (JSON)
                    </button>
                    <button
                      type="button"
                      onClick={onTriggerDownloadSpec}
                      className="w-full py-2 px-3 text-xs font-medium rounded-xl border border-slate-200 dark:border-white/15 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      Stáhnout návrh desktopové architektury
                    </button>
                  </div>
                </div>
              ) : (
                <ul className="py-2 max-h-[240px] overflow-y-auto divide-y divide-slate-100 dark:divide-white/10">
                  {downloads.slice(0, 6).map((dl) => (
                    <li key={dl.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{dl.filename}</div>
                        <div className="text-[11px] text-slate-400 font-mono-tabular">
                          {formatBytes(dl.sizeBytes)} ·{' '}
                          {dl.status === 'in_progress'
                            ? 'Stahuje se…'
                            : dl.status === 'cancelled'
                              ? 'Zrušeno'
                              : 'Dokončeno'}
                        </div>
                      </div>
                      {dl.hasLocalFile && onShowDownloadInFolder ? (
                        <button
                          type="button"
                          onClick={() => onShowDownloadInFolder(dl.id)}
                          aria-label={`Zobrazit ${dl.filename} ve složce`}
                          title="Zobrazit ve složce"
                          className="p-1 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 rounded cursor-pointer"
                        >
                          <FolderOpen className="w-4 h-4" />
                        </button>
                      ) : (
                        <FileDown className="w-4 h-4 shrink-0 text-slate-400" />
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <div className="pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={onTriggerExportBookmarks}
                  className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Export záložek
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPopover('none');
                    onNavigate(RAVEN_DOWNLOADS_URL);
                  }}
                  className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline cursor-pointer"
                >
                  Všechna stahování
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Optional Bookmarks Bar */}
      {settings.showBookmarksBar && bookmarks.length > 0 && (
        <nav
          aria-label="Lišta záložek"
          className={`flex items-center gap-1 px-3 py-1.5 border-t overflow-x-auto no-scrollbar ${
            isAnon
              ? 'bg-[#161B2E] border-white/10'
              : 'bg-white/65 dark:bg-[#1B2038] border-white/40 dark:border-white/10 backdrop-blur-md'
          }`}
        >
          {bookmarks.map((bm) => (
            <button
              key={bm.id}
              type="button"
              onClick={() => onNavigate(bm.url, bm.title)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-3 h-3 text-indigo-500 shrink-0" aria-hidden="true" />
              <span className="max-w-[150px] truncate">{bm.title}</span>
            </button>
          ))}
        </nav>
      )}
      {/* Tab Right-Click Context Menu */}
      {tabContext && (() => {
        const target = tabs.find((t) => t.id === tabContext.tabId);
        if (!target) return null;
        return (
          <div
            role="menu"
            style={{ left: tabContext.x, top: tabContext.y }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed z-50 w-[200px] p-1.5 bg-white dark:bg-[#19162E] border border-slate-200 dark:border-white/12 rounded-xl shadow-2xl text-xs text-slate-900 dark:text-white"
          >
            <button
              type="button"
              onClick={() => {
                onTogglePinTab?.(target.id);
                setTabContext(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
            >
              <Pin className="w-3.5 h-3.5 text-slate-400" />
              {target.pinned ? 'Odepnout panel' : 'Připnout panel'}
            </button>
            <button
              type="button"
              onClick={() => {
                onDuplicateTab?.(target.id);
                setTabContext(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-slate-400" />
              Duplikovat panel
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleMuteTab?.(target.id);
                setTabContext(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
            >
              {target.muted ? <Volume2 className="w-3.5 h-3.5 text-slate-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
              {target.muted ? 'Zapnout zvuk panelu' : 'Ztlumit panel'}
            </button>
            <div className="my-1 border-t border-slate-100 dark:border-white/10" />
            <button
              type="button"
              onClick={() => {
                onCloseOtherTabs?.(target.id);
                setTabContext(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
            >
              Zavřít ostatní panely
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseTab(target.id);
                setTabContext(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center gap-2 cursor-pointer"
            >
              Zavřít panel
            </button>
          </div>
        );
      })()}
    </header>
  );
}
