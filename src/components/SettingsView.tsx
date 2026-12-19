import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bookmark,
  Clock,
  Download,
  ExternalLink,
  FileDown,
  FolderOpen,
  Home,
  Image as ImageIcon,
  Keyboard,
  KeyRound,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Palette,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Terminal,
  Trash2,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import {
  type DesktopRuntimeInfo,
  getDesktopBridge,
  isLocalInstalledApp,
} from '../core/desktopBridge';
import { findWallpaperById, WALLPAPER_LIBRARY } from '../data/wallpapers';
import { downloadWindowsInstallerAsset } from '../core/exportHelpers';
import { usePWAInstall, useWindowsInstallerInfo } from '../hooks/usePWAInstall';
import type {
  AccentTheme,
  Bookmark as BookmarkType,
  BrowserSettings,
  DownloadItem,
  FontScaleOption,
  HistoryRecord,
  PermissionPolicy,
  PrivacyStats,
  SearchEngineOption,
  SettingsSection,
  SitePermissions,
  StartupBehavior,
  ThemeMode,
} from '../core/types';
import { formatDomain, normalizeExternalUrl, RAVEN_MAIL_URL } from '../core/urlUtils';
import { GoogleSignInButton } from './GoogleSignInButton';
import { RavenLogo } from './RavenLogo';
import { WallpaperLibraryModal } from './WallpaperLibraryModal';

interface SettingsViewProps {
  activeSection: SettingsSection;
  settings: BrowserSettings;
  bookmarks: BookmarkType[];
  history: HistoryRecord[];
  downloads: DownloadItem[];
  privacyStats: PrivacyStats;
  authUser?: User | null;
  hasGmailToken?: boolean;
  isSigningIn?: boolean;
  authError?: string | null;
  onSignInWithGoogle?: () => Promise<string | null>;
  onSignOutGoogle?: () => Promise<void>;
  onSelectSection: (section: SettingsSection) => void;
  onUpdateSettings: (patch: Partial<BrowserSettings>) => void;
  onUpdatePermission: <K extends keyof SitePermissions>(key: K, value: SitePermissions[K]) => void;
  onNavigate: (url: string, title?: string) => void;
  onAddBookmark: (title: string, url: string) => void;
  onDeleteBookmark: (id: string) => void;
  onDeleteHistoryItem: (id: string) => void;
  onClearHistory: () => void;
  onClearAllSiteData: () => void;
  onResetDefaultFavorites: () => void;
  onTriggerExportBookmarks: () => void;
  onTriggerDownloadSpec: () => void;
  onTriggerDownloadBuildScript: () => void;
  onRecordWindowsInstallerDownload?: (filename: string, sizeBytes: number) => void;
  onClearDownloads: () => void;
  onShowDownloadInFolder?: (downloadId: string) => void;
  onExportFullProfile?: () => void;
  onImportFullProfile?: (rawJson: string) => boolean;
}

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: typeof Palette }> = [
  { id: 'account', label: 'Účet a Google', icon: UserIcon },
  { id: 'appearance', label: 'Vzhled a tapety', icon: Palette },
  { id: 'search', label: 'Vyhledávání a AI', icon: Search },
  { id: 'home', label: 'Domovská stránka', icon: Home },
  { id: 'bookmarks', label: 'Záložky', icon: Bookmark },
  { id: 'history', label: 'Historie', icon: Clock },
  { id: 'privacy', label: 'Soukromí a bezpečnost', icon: Shield },
  { id: 'downloads', label: 'Stahování', icon: Download },
  { id: 'shortcuts', label: 'Zkratky a záloha', icon: Keyboard },
  { id: 'desktop', label: 'Windows (.exe)', icon: Monitor },
];

const ACCENT_OPTIONS: Array<{ id: AccentTheme; label: string; swatch: string }> = [
  { id: 'indigo', label: 'Indigová', swatch: 'bg-[#4E51C7]' },
  { id: 'ocean', label: 'Oceánová', swatch: 'bg-sky-500' },
  { id: 'emerald', label: 'Smaragdová', swatch: 'bg-emerald-500' },
  { id: 'rose', label: 'Růžová', swatch: 'bg-rose-500' },
  { id: 'slate', label: 'Grafitová', swatch: 'bg-slate-700' },
];

interface ProviderStatus {
  googleSearchGrounding: boolean;
  braveSearchApi: boolean;
  wikipediaApi: boolean;
  wikimediaCommonsImages: boolean;
  openStreetMapNominatim: boolean;
  duckDuckGoAutocomplete: boolean;
}

function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat('cs-CZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-[#0F172A] dark:text-slate-100">{title}</span>
        <span className="block mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {description}
        </span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-blue-600 rounded shrink-0 cursor-pointer"
      />
    </label>
  );
}

export function SettingsView({
  activeSection,
  settings,
  bookmarks,
  history,
  downloads,
  privacyStats,
  authUser = null,
  hasGmailToken = false,
  isSigningIn = false,
  authError = null,
  onSignInWithGoogle,
  onSignOutGoogle,
  onSelectSection,
  onUpdateSettings,
  onUpdatePermission,
  onNavigate,
  onAddBookmark,
  onDeleteBookmark,
  onDeleteHistoryItem,
  onClearHistory,
  onClearAllSiteData,
  onResetDefaultFavorites,
  onTriggerExportBookmarks,
  onTriggerDownloadSpec,
  onTriggerDownloadBuildScript,
  onRecordWindowsInstallerDownload,
  onClearDownloads,
  onShowDownloadInFolder,
  onExportFullProfile,
  onImportFullProfile,
}: SettingsViewProps) {
  const desktop = getDesktopBridge();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const winInstaller = useWindowsInstallerInfo();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [wallpaperModalOpen, setWallpaperModalOpen] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);
  const [downloadingType, setDownloadingType] = useState<'exe' | 'zip' | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const handleDownloadInstaller = async (type: 'exe' | 'zip', fallbackFilename: string) => {
    if (downloadingType) return;
    setDownloadingType(type);
    setDownloadError(null);
    try {
      const result = await downloadWindowsInstallerAsset(type, fallbackFilename);
      onRecordWindowsInstallerDownload?.(result.filename, result.sizeBytes);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Stažení instalačního balíčku se nezdařilo.'
      );
    } finally {
      setDownloadingType(null);
    }
  };
  const [bookmarkFilter, setBookmarkFilter] = useState('');
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [bmError, setBmError] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState('');
  const [providers, setProviders] = useState<ProviderStatus | null>(null);
  const [runtimeInfo, setRuntimeInfo] = useState<DesktopRuntimeInfo | null>(null);
  const [dataClearedMessage, setDataClearedMessage] = useState<string | null>(null);
  const activeWallpaper = findWallpaperById(settings.wallpaper);

  useEffect(() => {
    if (activeSection !== 'search' && activeSection !== 'desktop' && activeSection !== 'downloads') {
      return;
    }
    if (desktop) {
      desktop
        .getRuntimeInfo()
        .then((info) => {
          setRuntimeInfo(info);
          setProviders(info.providers as unknown as ProviderStatus);
        })
        .catch(() => {});
      return;
    }
    if (isLocalInstalledApp()) {
      setProviders({
        googleSearchGrounding: false,
        braveSearchApi: false,
        wikipediaApi: true,
        wikimediaCommonsImages: true,
        openStreetMapNominatim: true,
        duckDuckGoAutocomplete: false,
      });
      return;
    }
    fetch('/api/providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.providers) setProviders(data.providers as ProviderStatus);
      })
      .catch(() => {});
  }, [activeSection, desktop]);

  const handleAddBookmarkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newBmTitle.trim();
    const normalized = normalizeExternalUrl(newBmUrl);
    if (!title) {
      setBmError('Zadejte název záložky.');
      return;
    }
    if (!normalized) {
      setBmError('Zadejte platnou adresu (např. https://cs.wikipedia.org).');
      return;
    }
    onAddBookmark(title, normalized);
    setNewBmTitle('');
    setNewBmUrl('');
    setBmError(null);
  };

  const filteredBookmarks = bookmarks.filter((b) => {
    const q = bookmarkFilter.trim().toLowerCase();
    if (!q) return true;
    return b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q);
  });

  const filteredHistory = history.filter((h) => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return true;
    return h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q);
  });

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0 bg-gradient-to-br from-[#DCE0FC] via-[#F2F0FA] to-[#FDEEE6] dark:from-[#0E1226] dark:via-[#141830] dark:to-[#1E1A2E] text-[#0F172A] dark:text-slate-100 overflow-hidden">
      {/* Sidebar Navigation */}
      <aside
        aria-label="Sekce nastavení"
        className="md:w-[265px] shrink-0 border-b md:border-b-0 md:border-r border-white/70 dark:border-white/10 bg-white/65 dark:bg-[#141930]/80 backdrop-blur-xl md:py-6 md:px-4 overflow-x-auto md:overflow-y-auto"
      >
        <div className="hidden md:flex items-center justify-between px-3 pb-5 mb-3 border-b border-slate-200/70 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#5B5FD6] to-[#363992] text-white flex items-center justify-center shadow-sm">
              <RavenLogo className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-sm font-semibold leading-tight text-slate-900 dark:text-white">
                Raven
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Nastavení</div>
            </div>
          </div>
          <span className="text-[11px] font-mono-tabular text-slate-400">v1.0</span>
        </div>

        <nav className="flex md:flex-col gap-1 p-2 md:p-0">
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onSelectSection(sec.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#4E51C7]/12 dark:bg-[#5E62E8]/25 text-[#3739A3] dark:text-[#C9CDFF]'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#4E51C7] dark:text-[#9CA0FF]' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Settings Content */}
      <main className="flex-1 overflow-y-auto px-5 sm:px-10 py-8">
        <div className="max-w-[780px]">
          {/* SECTION: ACCOUNT */}
          {activeSection === 'account' && (
            <section aria-labelledby="sec-account">
              <h1 id="sec-account" className="text-2xl font-semibold tracking-[-0.01em]">
                Účet Raven a přihlášení přes Google
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Přihlaste se přes Google jednou a zůstaňte přihlášení v Ravenu i při otevírání Gmailu a dalších služeb Google.
              </p>

              <div className="mt-6 p-6 rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-14 h-14 rounded-full bg-[#5B4CE6]/15 text-[#5B4CE6] dark:text-indigo-200 font-semibold text-lg flex items-center justify-center shrink-0 overflow-hidden">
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
                        <UserIcon className="w-6 h-6" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-semibold text-slate-900 dark:text-white truncate">
                        {authUser ? authUser.displayName || 'Účet Google' : 'Nepřihlášeno'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {authUser
                          ? authUser.email
                          : 'Vytvořte si účet přihlášením přes váš existující účet Google.'}
                      </div>
                    </div>
                  </div>

                  {authUser ? (
                    <button
                      type="button"
                      onClick={() => onSignOutGoogle?.()}
                      className="h-10 px-4 rounded-full border border-slate-300 dark:border-white/15 hover:bg-red-50 hover:border-red-300 hover:text-red-700 dark:hover:bg-red-950/35 dark:hover:text-red-300 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
                    >
                      <LogOut className="w-4 h-4" />
                      Odhlásit se
                    </button>
                  ) : (
                    onSignInWithGoogle && (
                      <GoogleSignInButton
                        disabled={isSigningIn}
                        label={isSigningIn ? 'Přihlašuji…' : 'Přihlásit se přes Google'}
                        onClick={() => {
                          onSignInWithGoogle().catch(() => {});
                        }}
                      />
                    )
                  )}
                </div>

                {authError && (
                  <p role="alert" className="mt-4 text-xs text-red-600 dark:text-red-400">
                    {authError}
                  </p>
                )}

                <div className="mt-6 pt-5 border-t border-slate-200/70 dark:border-white/10 space-y-3 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>Trvalá relace na Windows:</strong> Po přihlášení do Gmailu, Disku, YouTube nebo Kalendáře v desktopové verzi Ravenu se všechny cookies a přihlášení bezpečně ukládají na disk a prohlížeč vás sám neodhlašuje.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Mail className="w-4 h-4 text-[#5B4CE6] dark:text-indigo-300 shrink-0 mt-0.5" />
                    <span>
                      <strong>Gmail přímo v Ravenu:</strong> Po připojení účtu můžete číst svou doručenou poštu přímo na kartě Gmail (pouze ke čtení, s vaším svolením).
                    </span>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigate(RAVEN_MAIL_URL, 'Gmail')}
                    className="h-9 px-4 rounded-full bg-[#5B4CE6] hover:bg-[#4E3FD9] text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {authUser && !hasGmailToken ? 'Otevřít Gmail a obnovit přístup' : 'Otevřít Gmail v Ravenu'}
                  </button>
                  <a
                    href="https://mail.google.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-4 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/16 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    Otevřít mail.google.com
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </section>
          )}

          {/* SECTION: APPEARANCE */}
          {activeSection === 'appearance' && (
            <section aria-labelledby="sec-appearance">
              <h1 id="sec-appearance" className="text-2xl font-semibold tracking-[-0.01em]">
                Vzhled a tapety
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Přizpůsobte si barevný režim, tapetu Plocha snů, velikost písma a vzhled lišt Raven.
              </p>

              {/* Wallpaper Library Preview Card */}
              <div className="mt-6 p-5 rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div
                      className="w-24 h-16 rounded-2xl shrink-0 border border-white/70 dark:border-white/15 shadow-inner overflow-hidden bg-cover bg-center"
                      style={
                        settings.customWallpaperUrl
                          ? { backgroundImage: `url("${settings.customWallpaperUrl}")` }
                          : activeWallpaper.imageUrl
                            ? { backgroundImage: `url("${activeWallpaper.imageUrl}")` }
                            : { background: activeWallpaper.cssBackground }
                      }
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[#4E51C7] dark:text-[#A9ADFF]">
                        Plocha snů
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                        {settings.customWallpaperUrl ? 'Vlastní tapeta' : activeWallpaper.name}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Knihovna nabízí {WALLPAPER_LIBRARY.length} tapet (fotky, města, vesmír, přechody i čisté barvy) + vlastní obrázek.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWallpaperModalOpen(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#4E51C7] hover:bg-[#4144B3] text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer shrink-0"
                  >
                    <ImageIcon className="w-4 h-4" />
                    Otevřít knihovnu tapet
                  </button>
                </div>
              </div>

              <div className="mt-5 p-6 rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-sm space-y-6">
                <div>
                  <h2 className="text-sm font-semibold mb-3">Barevný režim</h2>
                  <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Barevný režim">
                    {(
                      [
                        { id: 'light', label: 'Světlý', icon: Sun },
                        { id: 'dark', label: 'Tmavý', icon: Moon },
                        { id: 'system', label: 'Podle systému', icon: Monitor },
                      ] as Array<{ id: ThemeMode; label: string; icon: typeof Sun }>
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = settings.theme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => onUpdateSettings({ theme: opt.id })}
                          className={`flex flex-col items-center gap-2 py-4 px-3 rounded-2xl border text-sm font-medium transition-all cursor-pointer ${
                            active
                              ? 'border-[#4E51C7] bg-[#4E51C7]/10 dark:bg-[#5E62E8]/25 text-[#3739A3] dark:text-[#C9CDFF]'
                              : 'border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/5'
                          }`}
                        >
                          <Icon className="w-5 h-5" aria-hidden="true" />
                          <span className="whitespace-nowrap">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Font Size Scale */}
                <div className="pt-4 border-t border-slate-200/70 dark:border-white/10">
                  <h2 className="text-sm font-semibold mb-2.5">Velikost písma rozhraní</h2>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: 'small', label: 'Kompaktní' },
                        { id: 'normal', label: 'Standardní' },
                        { id: 'large', label: 'Větší (čitelné)' },
                      ] as Array<{ id: FontScaleOption; label: string }>
                    ).map((opt) => {
                      const active = (settings.fontScale || 'normal') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateSettings({ fontScale: opt.id })}
                          className={`py-2.5 px-3 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-[#4E51C7] bg-[#4E51C7]/10 dark:bg-[#5E62E8]/25 text-[#3739A3] dark:text-[#C9CDFF]'
                              : 'border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/5'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Accent Palette */}
                <div className="pt-4 border-t border-slate-200/70 dark:border-white/10">
                  <h2 className="text-sm font-semibold mb-2.5">Akcentní odstín</h2>
                  <div className="flex flex-wrap gap-2.5">
                    {ACCENT_OPTIONS.map((opt) => {
                      const active = (settings.accent || 'indigo') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateSettings({ accent: opt.id })}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-[#4E51C7] bg-[#4E51C7]/10 dark:bg-[#5E62E8]/25 text-[#3739A3] dark:text-white'
                              : 'border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <span className={`w-3.5 h-3.5 rounded-full ${opt.swatch}`} />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 divide-y divide-slate-200/60 dark:divide-white/10">
                  <ToggleRow
                    title="Zobrazovat lištu záložek"
                    description="Zobrazí přehlednou řádku s vašimi záložkami přímo pod adresním řádkem."
                    checked={settings.showBookmarksBar}
                    onChange={(v) => onUpdateSettings({ showBookmarksBar: v })}
                  />
                  <ToggleRow
                    title="Kompaktní horní lišta"
                    description="Zmenší svislé odsazení navigační lišty pro více prostoru pro obsah stránky."
                    checked={settings.compactChrome}
                    onChange={(v) => onUpdateSettings({ compactChrome: v })}
                  />
                </div>
              </div>
            </section>
          )}

          {/* SECTION: SEARCH */}
          {activeSection === 'search' && (
            <section aria-labelledby="sec-search">
              <h1 id="sec-search" className="text-2xl font-semibold tracking-[-0.01em]">
                Vyhledávání a Raven AI
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Plné vyhledávání napříč celým internetem doplněné o praktický Raven AI přehled.
              </p>

              <div className="mt-7 p-6 rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-sm space-y-5">
                <div>
                  <label htmlFor="search-engine-select" className="block text-sm font-semibold mb-1.5">
                    Výchozí vyhledávač
                  </label>
                  <select
                    id="search-engine-select"
                    value={settings.searchEngine}
                    onChange={(e) =>
                      onUpdateSettings({ searchEngine: e.target.value as SearchEngineOption })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-white/90 dark:bg-[#0D131F] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-[#4E51C7]"
                  >
                    <option value="raven-hybrid">Raven (Plný webový index + Raven AI přehled)</option>
                    <option value="raven-wikipedia">Raven (Wikipedie OpenSearch API)</option>
                    <option value="google">Google (otevřít přímo)</option>
                    <option value="seznam">Seznam.cz (otevřít přímo)</option>
                    <option value="duckduckgo">DuckDuckGo (otevřít přímo)</option>
                  </select>
                </div>

                <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 divide-y divide-slate-200/60 dark:divide-white/10">
                  <ToggleRow
                    title="Zobrazovat Raven AI přehled u výsledků"
                    description="Nad výsledky vyhledávání zobrazí praktickou a jasnou odpověď na váš dotaz s klíčovými body."
                    checked={settings.showAiOverview !== false}
                    onChange={(v) => onUpdateSettings({ showAiOverview: v })}
                  />
                  <ToggleRow
                    title="Našeptávač při psaní"
                    description="Zobrazuje aktuální návrhy dotazů a shody ze záložek při psaní do vyhledávacího pole."
                    checked={settings.enableSuggestions}
                    onChange={(v) => onUpdateSettings({ enableSuggestions: v })}
                  />
                  <ToggleRow
                    title="Otevírat výsledky vyhledávání v novém panelu"
                    description="Kliknutí na výsledek otevře webovou stránku v nové kartě Raven a ponechá seznam výsledků otevřený."
                    checked={Boolean(settings.openSearchResultsInNewTab)}
                    onChange={(v) => onUpdateSettings({ openSearchResultsInNewTab: v })}
                  />
                  <ToggleRow
                    title="Bezpečné vyhledávání (SafeSearch)"
                    description="Preferuje rodinně bezpečné výsledky a filtruje nevhodný obsah."
                    checked={settings.safeSearch !== false}
                    onChange={(v) => onUpdateSettings({ safeSearch: v })}
                  />
                </div>
              </div>

              <div className="mt-5 p-6 rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-sm">
                <h2 className="text-sm font-semibold mb-3">Připojené živé vyhledávací zdroje</h2>
                <dl className="divide-y divide-slate-200/60 dark:divide-white/10 text-xs">
                  {[
                    {
                      name: 'Raven Web Index (živé vyhledávání napříč celým webem se stránkováním)',
                      active: true,
                    },
                    {
                      name: 'Raven AI přehled (praktické odpovědi a shrnutí tématu)',
                      active: providers ? providers.googleSearchGrounding : true,
                    },
                    {
                      name: 'Wikipedie API (doplňkový encyklopedický panel)',
                      active: providers ? providers.wikipediaApi : true,
                    },
                    {
                      name: 'Wikimedia Commons API (obrázky)',
                      active: providers ? providers.wikimediaCommonsImages : true,
                    },
                    {
                      name: 'OpenStreetMap Nominatim API (mapy)',
                      active: providers ? providers.openStreetMapNominatim : true,
                    },
                    {
                      name: 'DuckDuckGo Autocomplete (našeptávač)',
                      active: providers ? providers.duckDuckGoAutocomplete : true,
                    },
                  ].map((row) => (
                    <div key={row.name} className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-slate-700 dark:text-slate-300">{row.name}</dt>
                      <dd
                        className={`font-medium whitespace-nowrap ${
                          row.active
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {row.active ? 'Aktivní' : 'Připraveno k napojení'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </section>
          )}

          {/* SECTION: HOME */}
          {activeSection === 'home' && (
            <section aria-labelledby="sec-home">
              <h1 id="sec-home" className="text-2xl font-semibold tracking-[-0.01em]">
                Domovská stránka
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Domovská stránka Raven záměrně neobsahuje žádné zprávy, reklamy ani rušivé feedy.
              </p>

              <div className="mt-7 p-6 rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-sm divide-y divide-slate-200/60 dark:divide-white/10">
                <div className="pb-4">
                  <label htmlFor="startup-select" className="block text-sm font-semibold mb-1.5">
                    Otevřít v nové kartě
                  </label>
                  <select
                    id="startup-select"
                    value={settings.startupBehavior || 'home'}
                    onChange={(e) =>
                      onUpdateSettings({ startupBehavior: e.target.value as StartupBehavior })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-white/90 dark:bg-[#0D131F] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-[#4E51C7]"
                  >
                    <option value="home">Domovská stránka Raven (Plocha snů)</option>
                    <option value="raven-ai">Raven AI chat</option>
                  </select>
                </div>

                <ToggleRow
                  title="Zobrazit oblíbené služby"
                  description="Zobrazí pod vyhledávacím polem rychlé odkazy na Gmail, Seznam Email, Outlook, YouTube, Google Maps a vaše vlastní weby."
                  checked={settings.showFavoritesOnHome}
                  onChange={(v) => onUpdateSettings({ showFavoritesOnHome: v })}
                />
                <ToggleRow
                  title="Widget Raven Počasí vpravo dole"
                  description="Zobrazí aktuální teplotu podle vaší polohy s proklikem do aplikace Raven Počasí."
                  checked={settings.showWeatherOnHome !== false}
                  onChange={(v) => onUpdateSettings({ showWeatherOnHome: v })}
                />
                <ToggleRow
                  title="Tlačítko Aplikace Raven vpravo nahoře"
                  description="Rychlý spouštěč pro Raven Počasí, Raven AI, Raven Kalendář, Raven Disk a Raven Překladač."
                  checked={settings.showAppLauncherOnHome !== false}
                  onChange={(v) => onUpdateSettings({ showAppLauncherOnHome: v })}
                />
                <ToggleRow
                  title="Zobrazit slogan pod logem"
                  description="Zobrazí decentní podtitul „Internet. Bez zbytečností.“ na domovské obrazovce."
                  checked={settings.showSloganOnHome}
                  onChange={(v) => onUpdateSettings({ showSloganOnHome: v })}
                />
                <div className="pt-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">Výchozí oblíbené služby</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Obnoví původní pětici služeb (Gmail, Seznam Email, Outlook, YouTube, Google Maps).
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onResetDefaultFavorites}
                    className="px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Obnovit výchozí
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* SECTION: BOOKMARKS */}
          {activeSection === 'bookmarks' && (
            <section aria-labelledby="sec-bookmarks">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 id="sec-bookmarks" className="text-2xl font-semibold tracking-[-0.01em]">
                    Záložky
                  </h1>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Správa uložených webových stránek ({bookmarks.length}).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onTriggerExportBookmarks}
                  className="px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Exportovat JSON
                </button>
              </div>

              {/* Add Bookmark Form */}
              <form
                onSubmit={handleAddBookmarkSubmit}
                className="mt-6 p-5 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800"
              >
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3">
                  Přidat novou záložku
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={newBmTitle}
                    onChange={(e) => setNewBmTitle(e.target.value)}
                    placeholder="Název stránky"
                    aria-label="Název nové záložky"
                    className="sm:col-span-4 h-9 px-3 rounded-xl bg-slate-50 dark:bg-[#0D131F] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="text"
                    value={newBmUrl}
                    onChange={(e) => setNewBmUrl(e.target.value)}
                    placeholder="https://example.cz"
                    aria-label="URL nové záložky"
                    className="sm:col-span-5 h-9 px-3 rounded-xl bg-slate-50 dark:bg-[#0D131F] border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-3 h-9 px-3 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Přidat
                  </button>
                </div>
                {bmError && (
                  <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
                    {bmError}
                  </p>
                )}
              </form>

              <div className="mt-5">
                <input
                  type="search"
                  value={bookmarkFilter}
                  onChange={(e) => setBookmarkFilter(e.target.value)}
                  placeholder="Filtrovat záložky…"
                  aria-label="Filtrovat záložky"
                  className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="mt-4 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                {filteredBookmarks.length === 0 ? (
                  <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Žádné záložky neodpovídají filtru.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredBookmarks.map((bm) => (
                      <li
                        key={bm.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onNavigate(bm.url, bm.title)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate hover:text-blue-600 dark:hover:text-blue-400">
                            {bm.title}
                          </div>
                          <div className="text-xs text-slate-400 font-mono-tabular truncate">
                            {bm.url}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBookmark(bm.id)}
                          aria-label={`Smazat záložku ${bm.title}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}

          {/* SECTION: HISTORY */}
          {activeSection === 'history' && (
            <section aria-labelledby="sec-history">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 id="sec-history" className="text-2xl font-semibold tracking-[-0.01em]">
                    Historie prohlížení
                  </h1>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Záznamy z běžných panelů (anonymní panely se do historie nikdy neukládají).
                  </p>
                </div>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearHistory}
                    className="px-3.5 py-2 text-xs font-medium rounded-xl text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950/80 transition-colors cursor-pointer"
                  >
                    Vymazat celou historii
                  </button>
                )}
              </div>

              <div className="mt-6">
                <input
                  type="search"
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                  placeholder="Hledat v historii…"
                  aria-label="Hledat v historii"
                  className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="mt-4 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                {filteredHistory.length === 0 ? (
                  <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Historie prohlížení je prázdná.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredHistory.map((item) => (
                      <li
                        key={item.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onNavigate(item.url, item.title)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate hover:text-blue-600 dark:hover:text-blue-400">
                            {item.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                            <span className="font-mono-tabular truncate">{formatDomain(item.url)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular whitespace-nowrap shrink-0">
                              {formatDateTime(item.visitedAt)}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteHistoryItem(item.id)}
                          aria-label={`Odstranit z historie: ${item.title}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}

          {/* SECTION: PRIVACY & SECURITY */}
          {activeSection === 'privacy' && (
            <section aria-labelledby="sec-privacy">
              <h1 id="sec-privacy" className="text-2xl font-semibold tracking-[-0.01em]">
                Soukromí a bezpečnost
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Aktivní ochrany v prototypu a jasně označené funkce připravované pro desktopové jádro Chromium.
              </p>

              {/* Active Safeguards */}
              <div className="mt-7 p-6 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                <div className="pb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold">Aktivní ochrany v Raven</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-tabular">
                      Zablokované sledovací skripty: {privacyStats.trackersBlocked} · Očištěné parametry:{' '}
                      {privacyStats.trackingParamsStripped} · Phishing: {privacyStats.phishingWarningsShown}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('http://seznam-login-verify.xyz/auth')}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                    Otestovat ochranu před phishingem
                  </button>
                </div>

                <ToggleRow
                  title="Blokování sledovacích skriptů v jádru Chromium"
                  description={
                    desktop
                      ? 'Aktivní v síťové vrstvě Chromium (webRequest) — blokuje analytické a reklamní skripty třetích stran.'
                      : 'Implementováno v desktopovém jádru Electron (electron/trackerBlocker.ts) — aktivuje se automaticky ve Windows verzi.'
                  }
                  checked={settings.blockTrackers}
                  onChange={(v) => onUpdateSettings({ blockTrackers: v })}
                />

                <ToggleRow
                  title="Ochrana před phishingem"
                  description="Před načtením stránky kontroluje napodobeniny domén, Punycode (IDN), přímé IP adresy a vložené přihlašovací řetězce."
                  checked={settings.phishingProtection}
                  onChange={(v) => onUpdateSettings({ phishingProtection: v })}
                />
                <ToggleRow
                  title="Automatické odstraňování sledovacích parametrů z URL"
                  description="Před otevřením odkazu automaticky odstraňuje sledovací parametry (utm_*, fbclid, gclid, yclid a další)."
                  checked={settings.stripTrackingParams}
                  onChange={(v) => onUpdateSettings({ stripTrackingParams: v })}
                />
                <ToggleRow
                  title="Vymazat historii při ukončení relace"
                  description="Neukládá historii prohlížení do trvalého lokálního úložiště mezi relacemi."
                  checked={settings.clearHistoryOnExit}
                  onChange={(v) => onUpdateSettings({ clearHistoryOnExit: v })}
                />

                {/* Cookies Policy */}
                <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <label htmlFor="cookies-policy-select" className="block text-sm font-medium">
                      Správa cookies
                    </label>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Nastavení preferované politiky cookies (plné vynucení přes Chromium network stack v desktopové verzi).
                    </span>
                  </div>
                  <select
                    id="cookies-policy-select"
                    value={settings.cookiesPolicy}
                    onChange={(e) =>
                      onUpdateSettings({
                        cookiesPolicy: e.target.value as BrowserSettings['cookiesPolicy'],
                      })
                    }
                    className="h-9 px-3 rounded-xl bg-slate-50 dark:bg-[#0D131F] border border-slate-200 dark:border-slate-700 text-xs shrink-0 focus:outline-none focus:border-blue-600"
                  >
                    <option value="block-third-party">Blokovat cookies třetích stran</option>
                    <option value="standard">Povolit všechny cookies</option>
                    <option value="block-all">Blokovat všechny cookies</option>
                  </select>
                </div>

                {/* Clear Data Actions */}
                <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">Vymazat data prohlížení</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Odstraní historii, stažené položky a lokální data relace.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllSiteData();
                      setDataClearedMessage('Historie, seznam stahování a data relace byla vymazána.');
                    }}
                    className="px-3.5 py-2 text-xs font-medium rounded-xl text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950/80 transition-colors cursor-pointer"
                  >
                    Vymazat data nyní
                  </button>
                </div>
                {dataClearedMessage && (
                  <p className="pt-3 text-xs text-emerald-700 dark:text-emerald-400">
                    {dataClearedMessage}
                  </p>
                )}
              </div>

              {/* Site Permissions */}
              <div className="mt-5 p-6 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800">
                <h2 className="text-sm font-semibold mb-1">Oprávnění webových stránek</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Výchozí zásady přístupu webů k zařízením a funkcím prohlížeče.
                </p>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {(
                    [
                      { key: 'location', label: 'Poloha' },
                      { key: 'camera', label: 'Kamera' },
                      { key: 'microphone', label: 'Mikrofon' },
                      { key: 'notifications', label: 'Oznámení' },
                    ] as Array<{ key: 'location' | 'camera' | 'microphone' | 'notifications'; label: string }>
                  ).map((perm) => (
                    <div key={perm.key} className="py-3 flex items-center justify-between gap-4">
                      <label htmlFor={`perm-${perm.key}`} className="text-slate-700 dark:text-slate-200">
                        {perm.label}
                      </label>
                      <select
                        id={`perm-${perm.key}`}
                        value={settings.permissions[perm.key]}
                        onChange={(e) =>
                          onUpdatePermission(perm.key, e.target.value as PermissionPolicy)
                        }
                        className="h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#0D131F] border border-slate-200 dark:border-slate-700 text-xs"
                      >
                        <option value="ask">Vždy se zeptat</option>
                        <option value="block">Blokovat</option>
                        <option value="allow">Povolit</option>
                      </select>
                    </div>
                  ))}
                  <div className="py-3 flex items-center justify-between gap-4">
                    <label htmlFor="perm-popups" className="text-slate-700 dark:text-slate-200">
                      Vyskakovací okna a přesměrování
                    </label>
                    <select
                      id="perm-popups"
                      value={settings.permissions.popups}
                      onChange={(e) =>
                        onUpdatePermission('popups', e.target.value as 'block' | 'allow')
                      }
                      className="h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#0D131F] border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <option value="block">Blokovat (doporučeno)</option>
                      <option value="allow">Povolit</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Planned Native Desktop Security Features */}
              <div className="mt-5 p-6 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800">
                <h2 className="text-sm font-semibold mb-1">
                  Připravováno pro nativní desktopovou verzi (Windows 10 / 11)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">
                  Následující funkce vyžadují přímý přístup k síťové vrstvě Chromium a systémovému úložišti Windows. Ve webovém prototypu je nesimulujeme.
                </p>
                <div className="space-y-4 text-xs">
                  <div className="flex items-start gap-3">
                    <Shield className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        Síťové blokování sledovacích skriptů (EasyPrivacy / Chromium webRequest)
                      </div>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        Blokování analytických a reklamních skriptů třetích stran ještě před stažením v jádru Chromium.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <KeyRound className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        Bezpečné ukládání hesel (Windows Credential Manager / DPAPI)
                      </div>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        Šifrovaný trezor hesel vázaný na účet Windows s podporou Windows Hello. Webový prototyp hesla neukládá v prohlížeči.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* SECTION: DOWNLOADS */}
          {activeSection === 'downloads' && (
            <section aria-labelledby="sec-downloads">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 id="sec-downloads" className="text-2xl font-semibold tracking-[-0.01em]">
                    Stahování
                  </h1>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Přehled stažených a exportovaných souborů.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onTriggerExportBookmarks}
                    className="px-3.5 py-2 text-xs font-medium rounded-xl bg-[#0F172A] dark:bg-blue-600 text-white hover:opacity-90 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Export záložek
                  </button>
                  {downloads.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearDownloads}
                      className="px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Vymazat seznam
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-6 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                {downloads.length === 0 ? (
                  <div className="p-8 text-center">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Zatím jste nestáhli žádný soubor.
                    </p>
                    <button
                      type="button"
                      onClick={onTriggerDownloadSpec}
                      className="mt-3 px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      Stáhnout návrh Windows architektury (.md)
                    </button>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {downloads.map((dl) => (
                      <li key={dl.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{dl.filename}</div>
                          <div className="mt-0.5 text-xs text-slate-400 font-mono-tabular">
                            {formatBytes(dl.sizeBytes)} · {formatDateTime(dl.startedAt)} ·{' '}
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
                            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            Zobrazit ve složce
                          </button>
                        ) : (
                          <FileDown className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mt-5 p-4 rounded-xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                {runtimeInfo ? (
                  <>
                    Výchozí složka stahování ve Windows:{' '}
                    <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                      {runtimeInfo.downloadsPath}
                    </span>
                  </>
                ) : (
                  <>
                    Ve Windows aplikaci Raven se soubory ukládají přímo do vaší systémové složky{' '}
                    <span className="font-mono-tabular">Stažené soubory (Downloads)</span>.
                  </>
                )}
              </div>
            </section>
          )}

          {/* SECTION: WINDOWS 10 / 11 DESKTOP APP & .EXE INSTALLER */}
          {activeSection === 'desktop' && (
            <section aria-labelledby="sec-desktop">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 id="sec-desktop" className="text-2xl font-semibold tracking-[-0.01em]">
                    Desktopová aplikace pro Windows 10 a Windows 11
                  </h1>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {desktop
                      ? 'Raven běží jako nativní desktopová aplikace s jádrem Chromium.'
                      : 'Projekt je připraven jako plnohodnotná aplikace Electron + Chromium s instalačním balíčkem .exe (NSIS).'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onTriggerDownloadBuildScript}
                    className="px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    Build skript (.bat)
                  </button>
                  <button
                    type="button"
                    onClick={onTriggerDownloadSpec}
                    className="px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Instrukce (.md)
                  </button>
                </div>
              </div>

              {!desktop && winInstaller?.available && (
                <div className="mt-6 p-6 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/90 dark:border-slate-800 shadow-[0_6px_20px_rgba(15,23,42,0.04)]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-semibold text-[#0F172A] dark:text-white">
                        Stáhnout Raven přímo do PC (Windows 10 / 11)
                      </h2>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl">
                        Instalační soubor <span className="font-mono-tabular text-slate-700 dark:text-slate-300">{winInstaller.filename}</span> ({formatBytes(winInstaller.sizeBytes)}, verze {winInstaller.version}) nainstaluje Raven jako samostatnou desktopovou aplikaci se zástupcem na ploše, v nabídce Start a se standardním odinstalátorem ve Windows.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={downloadingType !== null}
                        onClick={() => handleDownloadInstaller('exe', winInstaller.filename)}
                        className="px-4 py-2.5 text-xs font-medium rounded-xl bg-[#0F172A] dark:bg-blue-600 text-white hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-2 transition-opacity whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        {downloadingType === 'exe'
                          ? 'Stahuji instalátor…'
                          : `Stáhnout ${winInstaller.filename}`}
                      </button>
                      {winInstaller.zipAvailable && winInstaller.zipDownloadUrl && winInstaller.zipFilename && (
                        <button
                          type="button"
                          disabled={downloadingType !== null}
                          onClick={() => handleDownloadInstaller('zip', winInstaller.zipFilename!)}
                          className="px-4 py-2.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-[#0F172A] dark:text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <FileDown className="w-4 h-4" />
                          {downloadingType === 'zip'
                            ? 'Stahuji ZIP…'
                            : 'Přenosná verze (.zip)'}
                        </button>
                      )}
                      {downloadError && (
                        <p className="w-full text-xs text-red-600 dark:text-red-400 mt-1">
                          {downloadError}
                        </p>
                      )}
                      {!isInstalled && isInstallable && (
                        <button
                          type="button"
                          onClick={() => {
                            install().catch(() => {});
                          }}
                          className="px-4 py-2.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0F172A] dark:text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Monitor className="w-4 h-4" />
                          Nainstalovat ihned (1 klik)
                        </button>
                      )}
                      {!isInstalled && isIOS && (
                        <button
                          type="button"
                          onClick={() => setShowIOSGuide((v) => !v)}
                          className="px-3.5 py-2.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Instalace na iOS
                        </button>
                      )}
                    </div>
                  </div>
                  {showIOSGuide && (
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                      V Safari klepněte na tlačítko <strong>Sdílet</strong> a vyberte{' '}
                      <strong>Přidat na plochu</strong>.
                    </div>
                  )}
                </div>
              )}

              {/* Windows Default Browser Registration Card */}
              <div className="mt-5 p-5 rounded-2xl bg-white dark:bg-[#131A26] border border-indigo-200/80 dark:border-indigo-900/50">
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                  Nastavit Raven jako výchozí prohlížeč Windows 10 / 11
                </h2>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Instalátor <span className="font-mono-tabular">Raven-Setup-Windows.exe</span> automaticky registruje Raven jako systémový webový prohlížeč pro odkazy <span className="font-mono-tabular">http://</span>, <span className="font-mono-tabular">https://</span> a soubory <span className="font-mono-tabular">.html</span>. Po instalaci jej můžete nastavit jako hlavní prohlížeč v počítači:
                </p>
                <ol className="mt-2.5 space-y-1 text-xs text-slate-600 dark:text-slate-400 list-decimal list-inside">
                  <li>Otevřete v počítači <strong>Nastavení Windows → Aplikace → Výchozí aplikace</strong>.</li>
                  <li>Vyhledejte v seznamu aplikaci <strong>Raven Browser</strong>.</li>
                  <li>Klikněte na <strong>Nastavit jako výchozí</strong> (nebo přiřaďte protokoly HTTP / HTTPS).</li>
                </ol>
              </div>

              {runtimeInfo && (
                <div className="mt-6 p-5 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800">
                  <h2 className="text-sm font-semibold mb-3">Aktivní desktopové prostředí</h2>
                  <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    <div className="py-2 flex items-center justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Verze Raven</dt>
                      <dd className="font-mono-tabular font-medium">{runtimeInfo.appVersion}</dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Vykreslovací jádro Chromium</dt>
                      <dd className="font-mono-tabular font-medium">{runtimeInfo.chromiumVersion}</dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Electron runtime</dt>
                      <dd className="font-mono-tabular font-medium">{runtimeInfo.electronVersion}</dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Šifrování systému (Windows DPAPI)</dt>
                      <dd className="font-medium text-emerald-700 dark:text-emerald-400">
                        {runtimeInfo.osEncryptionAvailable ? 'Dostupné' : 'Nedostupné'}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              <div className="mt-6 space-y-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800">
                  <h2 className="text-sm font-semibold">
                    1. Sestavení instalačního souboru .exe (Windows 10 / 11)
                  </h2>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Stáhněte a rozbalte <strong>celou složku tohoto projektu</strong> na počítač s Windows 10 nebo Windows 11 (s nainstalovaným Node.js 20+). Soubor <span className="font-mono-tabular">build-raven-windows.bat</span> nelze spouštět samostatně ze složky <span className="font-mono-tabular">Downloads</span> — musí ležet přímo v hlavní složce projektu vedle <span className="font-mono-tabular">package.json</span>. Pak na něj poklepejte (nebo v příkazovém řádku spusťte):
                  </p>
                  <pre className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D131F] border border-slate-200/70 dark:border-slate-800 text-xs font-mono-tabular text-slate-800 dark:text-slate-200 overflow-x-auto">
{`build-raven-windows.bat`}
                  </pre>
                  <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Výstupem ve složce <span className="font-mono-tabular">release/</span> bude plnohodnotný instalátor <span className="font-mono-tabular">Raven-Setup-1.0.0-x64.exe</span> (průvodce instalací, zástupce na ploše i v nabídce Start, odinstalátor ve Windows) a přenosná verze <span className="font-mono-tabular">Raven-Portable-1.0.0-x64.exe</span>.
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800">
                  <h2 className="text-sm font-semibold">
                    2. Automatické sestavení .exe bez instalace nástrojů (GitHub Actions)
                  </h2>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Součástí projektu je připravený workflow soubor <span className="font-mono-tabular">.github/workflows/build-windows.yml</span>. Po nahrání repozitáře na GitHub automaticky sestaví Windows instalátor <span className="font-mono-tabular">.exe</span> na serveru <span className="font-mono-tabular">windows-latest</span> a nabídne jej přímo ke stažení v záložce Actions / Releases.
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800">
                  <h2 className="text-sm font-semibold">
                    3. Co vše obsahuje nativní desktopová vrstva Raven
                  </h2>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    <li>• Nativní vykreslovací jádro Chromium (<span className="font-mono-tabular">WebContentsView</span>) — Gmail, Seznam Email, Outlook, YouTube i bankovnictví fungují přímo v panelech Raven.</li>
                    <li>• Bezrámečkové okno Windows 10/11 s vlastní lištou panelů a nativními ovládacími prvky okna.</li>
                    <li>• Síťové blokování sledovacích skriptů (<span className="font-mono-tabular">webRequest</span>) a oddělený anonymní kontejner bez ukládání cookies na disk.</li>
                    <li>• Nativní správce stahování do složky Windows Downloads a vestavěné vyhledávání bez nutnosti samostatného lokálního serveru.</li>
                  </ul>
                </div>

                <div className="pt-1 flex items-center gap-4 text-xs text-slate-500">
                  <a
                    href="https://www.electronjs.org/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1"
                  >
                    Electron <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="https://www.electron.build/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1"
                  >
                    electron-builder (NSIS .exe) <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </section>
          )}
          {/* SECTION: SHORTCUTS & PROFILE BACKUP */}
          {activeSection === 'shortcuts' && (
            <section aria-labelledby="sec-shortcuts">
              <h1 id="sec-shortcuts" className="text-2xl font-semibold tracking-[-0.01em]">
                Klávesové zkratky a záloha profilu
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Ovládejte Raven rychleji klávesnicí nebo si zazálohujte své nastavení, tapety a záložky.
              </p>

              <div className="mt-6 p-6 rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-sm">
                <h2 className="text-sm font-semibold mb-3">Klávesové zkratky Raven</h2>
                <dl className="divide-y divide-slate-200/60 dark:divide-white/10 text-sm">
                  {[
                    { action: 'Otevřít nový panel', keys: 'Ctrl + T' },
                    { action: 'Otevřít nový anonymní panel', keys: 'Ctrl + Shift + N' },
                    { action: 'Přejít do adresního řádku', keys: 'Ctrl + L' },
                    { action: 'Rychlé vyhledávání na domovské stránce', keys: 'Ctrl + K' },
                    { action: 'Otevřít odkaz v novém panelu Raven', keys: 'Ctrl + klik' },
                    { action: 'Zavřít otevřené okno nebo nabídku', keys: 'Esc' },
                  ].map((item) => (
                    <div key={item.action} className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-700 dark:text-slate-200">{item.action}</dt>
                      <dd className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 font-mono-tabular text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {item.keys}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="mt-5 p-6 rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-sm">
                <h2 className="text-sm font-semibold">Záloha a přenos profilu Raven</h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Uložte si všechna svá nastavení vzhledu, zvolenou tapetu, oblíbené služby i záložky do jednoho souboru JSON a kdykoli je přeneste do jiného počítače.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onExportFullProfile?.()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4E51C7] hover:bg-[#4144B3] text-white text-xs font-semibold cursor-pointer"
                  >
                    <FileDown className="w-4 h-4" />
                    Exportovat celý profil (.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => importFileRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/90 dark:bg-white/10 border border-slate-200 dark:border-white/15 hover:bg-white text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    Importovat profil ze souboru
                  </button>
                  <input
                    ref={importFileRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const text = await file.text();
                      const ok = onImportFullProfile ? onImportFullProfile(text) : false;
                      setImportStatus(
                        ok
                          ? 'Profil Raven byl úspěšně obnoven.'
                          : 'Soubor neobsahuje platnou zálohu profilu Raven.'
                      );
                      e.target.value = '';
                    }}
                  />
                </div>
                {importStatus && (
                  <p className="mt-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {importStatus}
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
      </main>

      {wallpaperModalOpen && (
        <WallpaperLibraryModal
          activeWallpaperId={settings.wallpaper || 'dream-lake'}
          customWallpaperUrl={settings.customWallpaperUrl}
          onSelectWallpaper={(wallpaperId) =>
            onUpdateSettings({ wallpaper: wallpaperId, customWallpaperUrl: undefined })
          }
          onSetCustomWallpaper={(customUrl) =>
            onUpdateSettings({ wallpaper: 'custom', customWallpaperUrl: customUrl })
          }
          onClose={() => setWallpaperModalOpen(false)}
        />
      )}
    </div>
  );
}
