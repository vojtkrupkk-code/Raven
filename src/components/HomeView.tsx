import { useEffect, useRef, useState } from 'react';
import {
  Bookmark as BookmarkIcon,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudRain,
  CloudSun,
  EyeOff,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Languages,
  LayoutGrid,
  MapPin,
  Moon,
  Plus,
  Settings,
  Snowflake,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import twilightLakeImg from '../assets/images/raven_twilight_lake_1797070491748.jpg';
import type {
  Bookmark,
  BrowserSettings,
  FavoriteService,
  HistoryRecord,
} from '../core/types';
import {
  formatDomain,
  normalizeExternalUrl,
  RAVEN_AI_URL,
  RAVEN_BOOKMARKS_URL,
  RAVEN_CALENDAR_URL,
  RAVEN_DRIVE_URL,
  RAVEN_SETTINGS_URL,
  RAVEN_TRANSLATE_URL,
  RAVEN_WEATHER_URL,
  resolveOmniboxInput,
} from '../core/urlUtils';
import { findWallpaperById, WALLPAPER_LIBRARY } from '../data/wallpapers';
import { RavenLogo } from './RavenLogo';
import { SearchInput } from './SearchInput';
import { WallpaperLibraryModal } from './WallpaperLibraryModal';

interface HomeViewProps {
  isAnonymous: boolean;
  favorites: FavoriteService[];
  bookmarks: Bookmark[];
  history: HistoryRecord[];
  settings: BrowserSettings;
  onNavigate: (url: string, title?: string) => void;
  onOpenInNewTab: (url: string) => void;
  onAddFavorite: (name: string, url: string) => void;
  onRemoveFavorite: (id: string) => void;
  onUpdateSettings: (patch: Partial<BrowserSettings>) => void;
}

const RAVEN_ECOSYSTEM_APPS = [
  {
    id: 'ai',
    name: 'Raven AI',
    subtitle: 'Chytrý asistent',
    url: RAVEN_AI_URL,
    icon: Sparkles,
    gradient: 'from-[#4F46E5] to-[#7C3AED]',
  },
  {
    id: 'weather',
    name: 'Raven Počasí',
    subtitle: 'Předpověď a aktivity',
    url: RAVEN_WEATHER_URL,
    icon: CloudSun,
    gradient: 'from-[#0284C7] to-[#38BDF8]',
  },
  {
    id: 'calendar',
    name: 'Raven Kalendář',
    subtitle: 'Akce a plánovač',
    url: RAVEN_CALENDAR_URL,
    icon: CalendarDays,
    gradient: 'from-[#DB2777] to-[#F43F5E]',
  },
  {
    id: 'drive',
    name: 'Raven Disk',
    subtitle: 'Soubory a dokumenty',
    url: RAVEN_DRIVE_URL,
    icon: HardDrive,
    gradient: 'from-[#059669] to-[#10B981]',
  },
  {
    id: 'translate',
    name: 'Raven Překladač',
    subtitle: 'Překlady jazyků',
    url: RAVEN_TRANSLATE_URL,
    icon: Languages,
    gradient: 'from-[#2563EB] to-[#6366F1]',
  },
  {
    id: 'bookmarks',
    name: 'Záložky',
    subtitle: 'Uložené weby',
    url: RAVEN_BOOKMARKS_URL,
    icon: BookmarkIcon,
    gradient: 'from-[#D97706] to-[#F59E0B]',
  },
];

function BrandFavoriteIcon({ service }: { service: FavoriteService }) {
  const lower = `${service.name} ${service.url}`.toLowerCase();

  if (lower.includes('youtube')) {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10" aria-hidden="true">
        <rect x="4" y="10" width="40" height="28" rx="8" fill="#FF0000" />
        <path d="M20 18L31 24L20 30V18Z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (lower.includes('gmail') || lower.includes('mail.google')) {
    return (
      <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
        <path fill="#4285F4" d="M6 15.5V36a3 3 0 0 0 3 3h5V22.5L6 15.5Z" />
        <path fill="#34A853" d="M42 15.5V36a3 3 0 0 1-3 3h-5V22.5l8-7Z" />
        <path fill="#FBBC05" d="M34 22.5V12l8 3.5v7l-8 0Z" opacity="0.01" />
        <path fill="#EA4335" d="M14 22.5L24 30l10-7.5V12L24 19.5 14 12v10.5Z" />
        <path fill="#C5221F" d="M6 15.5V12a3 3 0 0 1 4.8-2.4L14 12v10.5L6 15.5Z" />
        <path fill="#FBBC05" d="M42 15.5V12a3 3 0 0 0-4.8-2.4L34 12v10.5l8-7Z" />
      </svg>
    );
  }

  if (lower.includes('google.com') || lower.includes('google.cz')) {
    return (
      <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M43.6 24.5c0-1.5-.13-2.9-.38-4.3H24v8.2h11c-.47 2.55-1.92 4.7-4.08 6.15v5.1h6.6c3.87-3.56 6.08-8.8 6.08-15.15Z"
        />
        <path
          fill="#34A853"
          d="M24 44.5c5.52 0 10.16-1.83 13.54-4.95l-6.6-5.1c-1.83 1.23-4.18 1.96-6.94 1.96-5.34 0-9.86-3.6-11.47-8.45H5.7v5.28A20.47 20.47 0 0 0 24 44.5Z"
        />
        <path
          fill="#FBBC05"
          d="M12.53 27.96A12.3 12.3 0 0 1 11.88 24c0-1.37.24-2.7.65-3.96v-5.28H5.7A20.47 20.47 0 0 0 3.5 24c0 3.3.79 6.43 2.2 9.24l6.83-5.28Z"
        />
        <path
          fill="#EA4335"
          d="M24 11.59c3 0 5.7 1.03 7.82 3.06l5.86-5.86C34.15 5.47 29.52 3.5 24 3.5A20.47 20.47 0 0 0 5.7 14.76l6.83 5.28c1.61-4.85 6.13-8.45 11.47-8.45Z"
        />
      </svg>
    );
  }

  if (lower.includes('github')) {
    return (
      <svg viewBox="0 0 48 48" className="w-9 h-9 text-[#181717]" aria-hidden="true">
        <path
          fill="currentColor"
          fillRule="evenodd"
          clipRule="evenodd"
          d="M24 5C13.5 5 5 13.5 5 24c0 8.4 5.44 15.52 12.99 18.04.95.17 1.3-.41 1.3-.92 0-.45-.02-1.95-.03-3.54-5.28 1.15-6.4-2.24-6.4-2.24-.86-2.2-2.11-2.78-2.11-2.78-1.72-1.18.13-1.15.13-1.15 1.91.13 2.91 1.96 2.91 1.96 1.69 2.9 4.44 2.06 5.53 1.58.17-1.23.66-2.06 1.2-2.54-4.22-.48-8.65-2.11-8.65-9.39 0-2.07.74-3.77 1.96-5.1-.2-.48-.85-2.41.19-5.03 0 0 1.6-.51 5.23 1.95a18.2 18.2 0 0 1 9.52 0c3.63-2.46 5.22-1.95 5.22-1.95 1.04 2.62.39 4.55.19 5.03 1.22 1.33 1.96 3.03 1.96 5.1 0 7.3-4.44 8.9-8.68 9.37.68.59 1.29 1.75 1.29 3.53 0 2.55-.02 4.6-.02 5.23 0 .51.34 1.1 1.31.91C37.57 39.51 43 32.4 43 24c0-10.5-8.5-19-19-19Z"
        />
      </svg>
    );
  }

  if (lower.includes('reddit')) {
    return (
      <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
        <circle cx="24" cy="24" r="20" fill="#FF4500" />
        <circle cx="34.5" cy="14.5" r="2.6" fill="#FFFFFF" />
        <path
          d="M24 18l2.6-7.6 5.5 1.3"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <ellipse cx="24" cy="27.5" rx="11.5" ry="7.8" fill="#FFFFFF" />
        <circle cx="13.5" cy="24.5" r="2.8" fill="#FFFFFF" />
        <circle cx="34.5" cy="24.5" r="2.8" fill="#FFFFFF" />
        <circle cx="19.8" cy="26.5" r="1.9" fill="#FF4500" />
        <circle cx="28.2" cy="26.5" r="1.9" fill="#FF4500" />
        <path
          d="M19.5 31c1.3 1.2 3 1.6 4.5 1.6s3.2-.4 4.5-1.6"
          stroke="#FF4500"
          strokeWidth="1.9"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    );
  }

  const initial = (service.name.trim()[0] || 'W').toUpperCase();
  return (
    <span className="w-9 h-9 rounded-xl bg-indigo-600/15 text-indigo-700 font-bold text-base inline-flex items-center justify-center">
      {initial || <Globe className="w-5 h-5" />}
    </span>
  );
}

function WeatherGlyph({ code }: { code: number | null }) {
  if (code === null) return <CloudSun className="w-5 h-5 text-amber-300 shrink-0" />;
  if (code === 0) return <Sun className="w-5 h-5 text-amber-300 shrink-0" />;
  if (code <= 3) return <CloudSun className="w-5 h-5 text-amber-300 shrink-0" />;
  if (code >= 71 && code <= 77) return <Snowflake className="w-5 h-5 text-sky-200 shrink-0" />;
  if (code >= 51) return <CloudRain className="w-5 h-5 text-sky-300 shrink-0" />;
  return <Cloud className="w-5 h-5 text-slate-200 shrink-0" />;
}

export function HomeView({
  isAnonymous,
  favorites,
  bookmarks,
  history,
  settings,
  onNavigate,
  onOpenInNewTab,
  onAddFavorite,
  onRemoveFavorite,
  onUpdateSettings,
}: HomeViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [wallpaperModalOpen, setWallpaperModalOpen] = useState(false);
  const [appLauncherOpen, setAppLauncherOpen] = useState(false);
  const [weather, setWeather] = useState<{
    temp: number | null;
    code: number | null;
    cityName: string;
    isGeo: boolean;
  }>({
    temp: null,
    code: null,
    cityName: settings.weatherLocation?.name || settings.weatherCity || 'Praha',
    isGeo: Boolean(settings.weatherLocation?.isAutoDetected),
  });

  const searchInputRef = useRef<HTMLInputElement>(null);
  const launcherRef = useRef<HTMLDivElement>(null);

  const activeWallpaperId = settings.wallpaper || 'dream-lake';
  const activeWallpaperItem = findWallpaperById(activeWallpaperId);
  const isCustomWallpaper = activeWallpaperId === 'custom' && Boolean(settings.customWallpaperUrl);

  // Close app launcher on outside click or Escape
  useEffect(() => {
    if (!appLauncherOpen) return;
    const onDown = (e: MouseEvent) => {
      if (launcherRef.current && !launcherRef.current.contains(e.target as Node)) {
        setAppLauncherOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAppLauncherOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [appLauncherOpen]);

  // Auto-detect user's current position (if permission allowed/prompted) & fetch live Open-Meteo weather
  useEffect(() => {
    const controller = new AbortController();

    const fetchTempFor = async (lat: number, lon: number, label: string, isGeo: boolean) => {
      try {
        const res = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          current?: { temperature_2m?: number; weather_code?: number };
        };
        if (json.current && typeof json.current.temperature_2m === 'number') {
          setWeather({
            temp: Math.round(json.current.temperature_2m),
            code: typeof json.current.weather_code === 'number' ? json.current.weather_code : 1,
            cityName: label,
            isGeo,
          });
        }
      } catch {
        // ignore abort/network error
      }
    };

    const savedLoc = settings.weatherLocation;
    if (savedLoc) {
      fetchTempFor(savedLoc.lat, savedLoc.lon, savedLoc.name, Boolean(savedLoc.isAutoDetected));
    } else {
      // Load Praha immediately while checking geolocation
      fetchTempFor(50.0755, 14.4378, settings.weatherCity || 'Praha', false);
    }

    // Attempt automatic geolocation if browser supports it and user hasn't manually pinned another location
    if (
      !savedLoc &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator &&
      settings.permissions.location !== 'block'
    ) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          let resolvedName = 'Moje poloha';
          try {
            const rev = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=cs`,
              { signal: controller.signal }
            );
            if (rev.ok) {
              const data = (await rev.json()) as {
                address?: { city?: string; town?: string; village?: string; municipality?: string };
              };
              resolvedName =
                data.address?.city ||
                data.address?.town ||
                data.address?.village ||
                data.address?.municipality ||
                'Moje poloha';
            }
          } catch {
            // keep Moje poloha
          }
          onUpdateSettings({
            weatherCity: resolvedName,
            weatherLocation: { name: resolvedName, lat, lon, isAutoDetected: true },
          });
          fetchTempFor(lat, lon, resolvedName, true);
        },
        () => {
          // User denied or unavailable — keep fallback silently
        },
        { timeout: 4000, maximumAge: 10 * 60 * 1000 }
      );
    }

    return () => controller.abort();
  }, [
    settings.weatherLocation?.lat,
    settings.weatherLocation?.lon,
    settings.weatherLocation?.name,
    settings.weatherCity,
  ]);

  // Ctrl+K / Cmd+K focuses the centered glass search bar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSearchOrUrl = (input: string) => {
    const resolved = resolveOmniboxInput(input, settings.searchEngine);
    if ('url' in resolved) {
      onNavigate(resolved.url);
    }
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newName.trim();
    const normalized = normalizeExternalUrl(newUrl);

    if (!trimmedName) {
      setFormError('Zadejte název stránky.');
      return;
    }
    if (!normalized) {
      setFormError('Zadejte platnou webovou adresu (např. seznam.cz nebo https://ct24.cz).');
      return;
    }

    onAddFavorite(trimmedName, normalized);
    setNewName('');
    setNewUrl('');
    setFormError(null);
    setModalOpen(false);
  };

  const isDarkTheme = settings.theme === 'dark';
  const activeWallpaperLabel = isCustomWallpaper
    ? 'Vlastní tapeta'
    : activeWallpaperItem.name;

  return (
    <main className="relative flex-1 flex flex-col justify-between overflow-hidden select-none">
      {/* Full-bleed Atmospheric Background Layer (supports all 115+ wallpapers + custom upload) */}
      {isAnonymous ? (
        <div className="absolute inset-0 bg-gradient-to-br from-[#121629] via-[#1B1D3B] to-[#0F1221]" />
      ) : isCustomWallpaper && settings.customWallpaperUrl ? (
        <>
          <img
            src={settings.customWallpaperUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div
            className={`absolute inset-0 transition-colors duration-300 ${
              isDarkTheme ? 'bg-slate-950/55' : 'bg-slate-950/20'
            }`}
          />
        </>
      ) : activeWallpaperItem.kind === 'builtin-lake' ? (
        <>
          <img
            src={twilightLakeImg}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover object-center scale-[1.01]"
          />
          <div
            className={`absolute inset-0 transition-colors duration-300 ${
              isDarkTheme
                ? 'bg-gradient-to-b from-[#0E1124]/65 via-[#181736]/45 to-[#0A0D1B]/75'
                : 'bg-gradient-to-b from-[#5F66B8]/18 via-transparent to-[#1B173D]/32'
            }`}
          />
        </>
      ) : activeWallpaperItem.kind === 'photo' && activeWallpaperItem.imageUrl ? (
        <>
          <div
            className="absolute inset-0"
            style={{ background: activeWallpaperItem.cssBackground }}
          />
          <img
            src={activeWallpaperItem.imageUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div
            className={`absolute inset-0 transition-colors duration-300 ${
              isDarkTheme
                ? 'bg-gradient-to-b from-[#0E1124]/60 via-[#121528]/45 to-[#0A0D1B]/70'
                : 'bg-gradient-to-b from-slate-950/15 via-transparent to-slate-950/30'
            }`}
          />
        </>
      ) : (
        <>
          <div
            className="absolute inset-0 transition-all duration-300"
            style={{ background: activeWallpaperItem.cssBackground }}
          />
          {isDarkTheme && !activeWallpaperItem.isDarkSurface && (
            <div className="absolute inset-0 bg-[#0D1022]/55" />
          )}
        </>
      )}

      {/* Top Overlay Controls: Perched Raven Emblem Left + 3 Frosted Circular Buttons Right */}
      <div className="relative z-30 flex items-center justify-between px-6 sm:px-8 pt-6">
        <div className="flex items-center gap-3">
          <RavenLogo className="w-10 h-10 text-white drop-shadow-[0_3px_12px_rgba(15,23,42,0.3)]" />
          {isAnonymous && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-xs font-medium text-indigo-200 border border-white/15">
              <EyeOff className="w-3.5 h-3.5" />
              Anonymní panel
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {/* Circular App Launcher Button (Raven AI, Počasí, Kalendář, Disk, Překladač) */}
          {settings.showAppLauncherOnHome !== false && (
            <div ref={launcherRef} className="relative">
              <button
                type="button"
                onClick={() => setAppLauncherOpen((v) => !v)}
                aria-label="Aplikace Raven"
                aria-expanded={appLauncherOpen}
                title="Aplikace Raven"
                className={`w-10 h-10 rounded-full backdrop-blur-md border text-[#1F2138] dark:text-white inline-flex items-center justify-center shadow-xs transition cursor-pointer ${
                  appLauncherOpen
                    ? 'bg-white/65 dark:bg-white/25 border-white/80 dark:border-white/30'
                    : 'bg-white/28 hover:bg-white/42 dark:bg-white/12 dark:hover:bg-white/22 border-white/40 dark:border-white/15'
                }`}
              >
                <LayoutGrid className="w-[18px] h-[18px]" />
              </button>

              {appLauncherOpen && (
                <div
                  role="dialog"
                  aria-label="Aplikace Raven"
                  className="absolute right-0 top-full mt-2.5 w-[310px] sm:w-[332px] p-4 rounded-3xl bg-white/90 dark:bg-[#14182E]/95 backdrop-blur-2xl border border-white/80 dark:border-white/15 shadow-2xl text-[#1B1D30] dark:text-white"
                >
                  <div className="flex items-center justify-between px-1 pb-3 mb-2 border-b border-slate-200/70 dark:border-white/10">
                    <div>
                      <div className="text-sm font-semibold">Aplikace Raven</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Všechny nástroje přímo v prohlížeči
                      </div>
                    </div>
                    <RavenLogo className="w-6 h-6 text-[#4338CA] dark:text-indigo-300" />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {RAVEN_ECOSYSTEM_APPS.map((app) => {
                      const Icon = app.icon;
                      return (
                        <button
                          key={app.id}
                          type="button"
                          onClick={() => {
                            setAppLauncherOpen(false);
                            onNavigate(app.url, app.name);
                          }}
                          className="group flex flex-col items-center p-2.5 rounded-2xl hover:bg-indigo-50/90 dark:hover:bg-white/10 transition cursor-pointer"
                        >
                          <span
                            className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${app.gradient} text-white inline-flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform`}
                          >
                            <Icon className="w-5 h-5" />
                          </span>
                          <span className="mt-2 text-[11.5px] font-semibold text-center leading-tight">
                            {app.name.replace(/^Raven\s+/, '')}
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 text-center truncate w-full">
                            {app.subtitle}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => onUpdateSettings({ theme: isDarkTheme ? 'light' : 'dark' })}
            aria-label={isDarkTheme ? 'Přepnout na světlý režim' : 'Přepnout na tmavý režim'}
            title={isDarkTheme ? 'Světlý režim' : 'Tmavý režim'}
            className="w-10 h-10 rounded-full bg-white/28 hover:bg-white/42 dark:bg-white/12 dark:hover:bg-white/22 backdrop-blur-md border border-white/40 dark:border-white/15 text-[#1F2138] dark:text-white inline-flex items-center justify-center shadow-xs transition cursor-pointer"
          >
            {isDarkTheme ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
          </button>

          <button
            type="button"
            onClick={() => onNavigate(RAVEN_SETTINGS_URL)}
            aria-label="Nastavení Raven"
            title="Nastavení"
            className="w-10 h-10 rounded-full bg-white/28 hover:bg-white/42 dark:bg-white/12 dark:hover:bg-white/22 backdrop-blur-md border border-white/40 dark:border-white/15 text-[#1F2138] dark:text-white inline-flex items-center justify-center shadow-xs transition cursor-pointer"
          >
            <Settings className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>

      {/* Center Stage: Frosted Pill Search Bar + Speed-Dial Frosted Squircle Tiles */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 pb-10 -mt-4">
        <div className="w-full max-w-[660px] flex flex-col items-center">
          {isAnonymous && (
            <p className="mb-4 text-xs text-indigo-200/85 text-center max-w-md">
              Historie a vyhledávací dotazy z tohoto panelu se nikam neukládají.
            </p>
          )}

          {/* Centered Frosted Pill Search Input */}
          <div className="w-full">
            <SearchInput
              variant="glass"
              size="hero"
              placeholder="Hledat na webu..."
              shortcutHint="Ctrl K"
              enableSuggestions={settings.enableSuggestions}
              bookmarks={bookmarks}
              history={isAnonymous ? [] : history}
              autoFocus
              inputRefExternal={searchInputRef}
              ariaLabel="Hlavní vyhledávání Raven"
              onSubmit={handleSearchOrUrl}
              onSelectUrl={(url, title) => onNavigate(url, title)}
            />
          </div>

          {/* Speed-Dial Squircle Tiles */}
          {settings.showFavoritesOnHome && (
            <section aria-label="Oblíbené služby a stránky" className="w-full mt-9">
              <div className="flex flex-wrap items-start justify-center gap-5 sm:gap-7">
                {favorites.map((service) => (
                  <div
                    key={service.id}
                    className="group relative flex flex-col items-center w-[76px]"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey) {
                          onOpenInNewTab(service.url);
                        } else {
                          onNavigate(service.url, service.name);
                        }
                      }}
                      onAuxClick={(e) => {
                        if (e.button === 1) {
                          e.preventDefault();
                          onOpenInNewTab(service.url);
                        }
                      }}
                      title={`${service.name} — kliknutím otevřete přímo v Raven`}
                      className="w-[72px] h-[72px] rounded-[20px] bg-white/75 hover:bg-white/92 dark:bg-white/15 dark:hover:bg-white/25 backdrop-blur-xl border border-white/65 dark:border-white/20 shadow-[0_10px_26px_rgba(18,16,52,0.18)] inline-flex items-center justify-center transition-all duration-150 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                    >
                      <BrandFavoriteIcon service={service} />
                    </button>

                    <span className="mt-2.5 w-full text-center text-[13px] font-medium text-white drop-shadow-[0_1px_5px_rgba(15,23,42,0.55)] truncate">
                      {service.name}
                    </span>

                    <button
                      type="button"
                      onClick={() => onRemoveFavorite(service.id)}
                      aria-label={`Odebrat oblíbenou stránku ${service.name}`}
                      title={`Odebrat ${service.name}`}
                      className="absolute -top-1.5 -right-1 w-5 h-5 inline-flex items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-red-600 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shadow-sm cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}

                {/* + Přidat Tile */}
                <div className="flex flex-col items-center w-[76px]">
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setModalOpen(true);
                    }}
                    aria-label="Přidat vlastní oblíbenou stránku"
                    className="w-[72px] h-[72px] rounded-[20px] bg-white/62 hover:bg-white/85 dark:bg-white/12 dark:hover:bg-white/22 backdrop-blur-xl border border-white/55 dark:border-white/20 shadow-[0_10px_26px_rgba(18,16,52,0.14)] text-[#1E1E32] dark:text-white inline-flex items-center justify-center transition-all duration-150 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                  >
                    <Plus className="w-6 h-6" aria-hidden="true" />
                  </button>
                  <span className="mt-2.5 text-[13px] font-medium text-white drop-shadow-[0_1px_5px_rgba(15,23,42,0.55)] whitespace-nowrap">
                    Přidat
                  </span>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Bottom Floating Bar: Wallpaper Library Pill Left + Live Geolocation Weather -> Raven Počasí Right */}
      <div className="relative z-20 flex items-center justify-between px-5 sm:px-7 pb-5">
        {/* Wallpaper Library Trigger ("Plocha snů ∨" -> opens 115+ Wallpaper Library) */}
        <button
          type="button"
          onClick={() => setWallpaperModalOpen(true)}
          title={`Otevřít knihovnu tapet (${WALLPAPER_LIBRARY.length}+ tapet)`}
          className="h-11 px-4 rounded-2xl bg-[#1E1C3A]/48 hover:bg-[#1E1C3A]/65 backdrop-blur-xl border border-white/25 text-white text-[13px] font-medium inline-flex items-center gap-2.5 shadow-md transition cursor-pointer"
        >
          <ImageIcon className="w-4 h-4 text-indigo-200 shrink-0" />
          <span className="max-w-[140px] sm:max-w-none truncate">{activeWallpaperLabel}</span>
          <ChevronDown className="w-4 h-4 text-white/75 shrink-0" />
        </button>

        {/* Live Weather Pill -> Opens Raven Počasí App directly! */}
        {settings.showWeatherOnHome !== false && (
          <button
            type="button"
            onClick={() => onNavigate(RAVEN_WEATHER_URL, 'Raven Počasí')}
            title="Otevřít aplikaci Raven Počasí"
            className="h-11 px-4 rounded-2xl bg-[#1E1C3A]/48 hover:bg-[#1E1C3A]/65 backdrop-blur-xl border border-white/25 text-white inline-flex items-center gap-2.5 shadow-md transition cursor-pointer"
          >
            <WeatherGlyph code={weather.code} />
            <div className="text-left leading-tight">
              <div className="text-[13.5px] font-semibold font-mono-tabular">
                {weather.temp !== null ? `${weather.temp} °C` : '— °C'}
              </div>
              <div className="text-[11px] text-white/85 inline-flex items-center gap-1 max-w-[120px] truncate">
                {weather.isGeo && <MapPin className="w-2.5 h-2.5 text-indigo-200 shrink-0" />}
                <span className="truncate">{weather.cityName}</span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/70 ml-0.5 shrink-0" />
          </button>
        )}
      </div>

      {/* 115+ Wallpaper Library Modal */}
      {wallpaperModalOpen && (
        <WallpaperLibraryModal
          activeWallpaperId={activeWallpaperId}
          customWallpaperUrl={settings.customWallpaperUrl}
          onSelectWallpaper={(id) => {
            onUpdateSettings({ wallpaper: id });
          }}
          onSetCustomWallpaper={(url) => {
            onUpdateSettings({ wallpaper: 'custom', customWallpaperUrl: url });
            setWallpaperModalOpen(false);
          }}
          onClose={() => setWallpaperModalOpen(false)}
        />
      )}

      {/* Add Custom Favorite Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-fav-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[400px] p-6 bg-white/95 dark:bg-[#15192E]/95 backdrop-blur-xl border border-slate-200 dark:border-white/15 rounded-2xl shadow-2xl text-[#0F172A] dark:text-slate-100"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="add-fav-title" className="text-base font-semibold">
                Přidat oblíbenou stránku
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Zavřít dialog"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="fav-name-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Název
                </label>
                <input
                  id="fav-name-input"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Např. Seznam Email nebo ČT24"
                  autoFocus
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#0E1122] border border-slate-200 dark:border-white/15 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="fav-url-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Webová adresa (URL)
                </label>
                <input
                  id="fav-url-input"
                  type="text"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://email.seznam.cz"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#0E1122] border border-slate-200 dark:border-white/15 text-sm font-mono-tabular focus:outline-none focus:border-indigo-500"
                />
                {newUrl.trim() && normalizeExternalUrl(newUrl) && (
                  <p className="mt-1 text-[11px] text-slate-400 font-mono-tabular">
                    Doména: {formatDomain(normalizeExternalUrl(newUrl)!)}
                  </p>
                )}
              </div>

              {formError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                >
                  Zrušit
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-xl transition-colors cursor-pointer"
                >
                  Uložit odkaz
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
