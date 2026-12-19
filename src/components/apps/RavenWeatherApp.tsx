import { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Compass,
  Droplets,
  Eye,
  Flame,
  Footprints,
  Gauge,
  Heart,
  LocateFixed,
  Mountain,
  Search,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import type { WeatherLocationPref } from '../../core/types';
import {
  describeWeatherCode,
  evaluateActivities,
  formatDayNameCs,
  type ActivitySuitability,
} from '../../core/weatherLogic';
import { RavenLogo } from '../RavenLogo';

interface RavenWeatherAppProps {
  currentLocation?: WeatherLocationPref;
  onUpdateLocation: (loc: WeatherLocationPref) => void;
  onGoHome: () => void;
}

interface GeoSearchCity {
  id: number;
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

interface ForecastPayload {
  timezone: string;
  current: {
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    weather_code: number;
    wind_speed_10m: number;
    wind_gusts_10m?: number;
    surface_pressure: number;
    is_day: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: number[];
    weather_code: number[];
    uv_index: number[];
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    uv_index_max: number[];
    sunrise: string[];
    sunset: string[];
    wind_speed_10m_max: number[];
  };
}

const SAVED_CITIES_KEY = 'raven_weather_saved_cities_v1';

const DEFAULT_SAVED_CITIES: WeatherLocationPref[] = [
  { name: 'Praha', country: 'Česko', lat: 50.0755, lon: 14.4378 },
  { name: 'Brno', country: 'Česko', lat: 49.1951, lon: 16.6068 },
  { name: 'Londýn', country: 'Velká Británie', lat: 51.5072, lon: -0.1276 },
  { name: 'Tokio', country: 'Japonsko', lat: 35.6762, lon: 139.6503 },
];

function WeatherIcon({ code, className = 'w-6 h-6' }: { code: number; className?: string }) {
  const { category } = describeWeatherCode(code);
  if (category === 'clear') return <Sun className={`${className} text-amber-400`} />;
  if (category === 'partly-cloudy') return <CloudSun className={`${className} text-amber-300`} />;
  if (category === 'fog') return <CloudFog className={`${className} text-slate-300`} />;
  if (category === 'rain') return <CloudRain className={`${className} text-sky-400`} />;
  if (category === 'snow') return <Snowflake className={`${className} text-cyan-300`} />;
  if (category === 'storm') return <CloudLightning className={`${className} text-indigo-400`} />;
  return <Cloud className={`${className} text-slate-400`} />;
}

function ActivityIcon({ id }: { id: ActivitySuitability['id'] }) {
  if (id === 'running') return <Footprints className="w-4 h-4" />;
  if (id === 'cycling') return <Bike className="w-4 h-4" />;
  if (id === 'hiking') return <Mountain className="w-4 h-4" />;
  if (id === 'swimming') return <Waves className="w-4 h-4" />;
  if (id === 'picnic') return <Flame className="w-4 h-4" />;
  return <Eye className="w-4 h-4" />;
}

function ratingColorClass(rating: ActivitySuitability['rating']): string {
  if (rating === 'Skvělé') {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25';
  }
  if (rating === 'Vhodné') {
    return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/25';
  }
  if (rating === 'S opatrností') {
    return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25';
  }
  return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25';
}

export function RavenWeatherApp({
  currentLocation,
  onUpdateLocation,
  onGoHome,
}: RavenWeatherAppProps) {
  const [selectedLoc, setSelectedLoc] = useState<WeatherLocationPref>(
    currentLocation || { name: 'Praha', country: 'Česko', lat: 50.0755, lon: 14.4378 }
  );
  const [savedCities, setSavedCities] = useState<WeatherLocationPref[]>(() => {
    try {
      const raw = window.localStorage.getItem(SAVED_CITIES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WeatherLocationPref[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_SAVED_CITIES;
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeoSearchCity[]>([]);
  const [searching, setSearching] = useState(false);
  const [forecast, setForecast] = useState<ForecastPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_CITIES_KEY, JSON.stringify(savedCities));
    } catch {
      // ignore
    }
  }, [savedCities]);

  // Global Open-Meteo Geocoding search (debounced)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          q
        )}&count=6&language=cs&format=json`,
        { signal: controller.signal }
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((json: { results?: GeoSearchCity[] } | null) => {
          setSearchResults(json?.results || []);
        })
        .catch(() => {})
        .finally(() => setSearching(false));
    }, 240);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  // Fetch rich live forecast from Open-Meteo (hourly + 7-day + current)
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${selectedLoc.lat}&longitude=${selectedLoc.lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_gusts_10m,surface_pressure,is_day` +
      `&hourly=temperature_2m,precipitation_probability,weather_code,uv_index` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset,wind_speed_10m_max` +
      `&timezone=auto&forecast_days=7`;

    fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('Nepodařilo se načíst data o počasí.');
        return res.json();
      })
      .then((data: ForecastPayload) => {
        setForecast(data);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError('Nepodařilo se načíst aktuální předpověď. Zkontrolujte prosím připojení.');
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [selectedLoc.lat, selectedLoc.lon]);

  const selectCity = (loc: WeatherLocationPref) => {
    setSelectedLoc(loc);
    onUpdateLocation(loc);
    setSearchQuery('');
    setSearchResults([]);
  };

  const handleDetectMyLocation = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        let name = 'Moje poloha';
        let country = '';
        try {
          const rev = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=cs`
          );
          if (rev.ok) {
            const data = (await rev.json()) as {
              address?: {
                city?: string;
                town?: string;
                village?: string;
                municipality?: string;
                country?: string;
              };
            };
            name =
              data.address?.city ||
              data.address?.town ||
              data.address?.village ||
              data.address?.municipality ||
              'Moje poloha';
            country = data.address?.country || '';
          }
        } catch {
          // keep fallback name
        }
        selectCity({ name, country, lat, lon, isAutoDetected: true });
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { timeout: 6000 }
    );
  };

  const isSaved = savedCities.some(
    (c) => Math.abs(c.lat - selectedLoc.lat) < 0.05 && Math.abs(c.lon - selectedLoc.lon) < 0.05
  );

  const toggleSaveCity = () => {
    if (isSaved) {
      setSavedCities((prev) =>
        prev.filter(
          (c) => !(Math.abs(c.lat - selectedLoc.lat) < 0.05 && Math.abs(c.lon - selectedLoc.lon) < 0.05)
        )
      );
    } else {
      setSavedCities((prev) => [selectedLoc, ...prev].slice(0, 10));
    }
  };

  const next24Hours = useMemo(() => {
    if (!forecast?.hourly) return [];
    const nowHourIso = new Date().toISOString().slice(0, 13);
    const startIdx = Math.max(
      0,
      forecast.hourly.time.findIndex((t) => t.slice(0, 13) >= nowHourIso)
    );
    return forecast.hourly.time.slice(startIdx, startIdx + 24).map((time, idx) => {
      const i = startIdx + idx;
      return {
        time,
        hourLabel: idx === 0 ? 'Teď' : time.slice(11, 16),
        temp: Math.round(forecast.hourly.temperature_2m[i] ?? 0),
        precip: forecast.hourly.precipitation_probability[i] ?? 0,
        code: forecast.hourly.weather_code[i] ?? 1,
        uv: forecast.hourly.uv_index[i] ?? 0,
      };
    });
  }, [forecast]);

  const activities = useMemo(() => {
    if (!forecast) return [];
    return evaluateActivities({
      tempC: forecast.current.temperature_2m,
      windKmh: forecast.current.wind_speed_10m,
      precipProb: forecast.daily.precipitation_probability_max[0] ?? 0,
      uvIndex: forecast.daily.uv_index_max[0] ?? 0,
      weatherCode: forecast.current.weather_code,
    });
  }, [forecast]);

  const weeklyRange = useMemo(() => {
    if (!forecast?.daily) return { min: 0, max: 30 };
    const min = Math.min(...forecast.daily.temperature_2m_min);
    const max = Math.max(...forecast.daily.temperature_2m_max);
    return { min, max: Math.max(min + 1, max) };
  }, [forecast]);

  return (
    <main className="flex-1 overflow-y-auto bg-gradient-to-br from-[#B8C4FA] via-[#E8E6F8] to-[#FCE4D8] dark:from-[#0F1327] dark:via-[#151933] dark:to-[#1F1A33] text-[#1B1D30] dark:text-slate-100">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-8 py-6 space-y-6">
        {/* Top App Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onGoHome}
              title="Zpět na domovskou stránku Raven"
              className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0284C7] to-[#4338CA] text-white inline-flex items-center justify-center shadow-md cursor-pointer"
            >
              <RavenLogo className="w-6 h-6 text-white" />
            </button>
            <div>
              <h1 className="text-xl font-semibold tracking-[-0.02em] leading-tight">
                Raven Počasí
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Přesná předpověď pro každé místo na světě a doporučení aktivit
              </p>
            </div>
          </div>

          {/* Global City Search */}
          <div className="relative flex-1 max-w-[440px] min-w-[240px]">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Vyhledat město kdekoliv na světě (např. Tokio, Řím, Brno)…"
                  aria-label="Vyhledat město v Raven Počasí"
                  className="w-full h-10 pl-10 pr-8 rounded-full bg-white/80 dark:bg-white/10 backdrop-blur-xl border border-white/80 dark:border-white/15 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults([]);
                    }}
                    aria-label="Vymazat hledání"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleDetectMyLocation}
                disabled={locating}
                title="Zjistit moji aktuální polohu"
                className="h-10 px-3.5 rounded-full bg-white/75 hover:bg-white dark:bg-white/10 dark:hover:bg-white/18 backdrop-blur-xl border border-white/80 dark:border-white/15 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <LocateFixed className={`w-4 h-4 text-indigo-600 dark:text-indigo-300 ${locating ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Moje poloha</span>
              </button>
            </div>

            {(searchResults.length > 0 || searching) && (
              <div className="absolute left-0 right-0 top-full mt-2 py-1.5 rounded-2xl bg-white/95 dark:bg-[#151930]/95 backdrop-blur-xl border border-white/80 dark:border-white/15 shadow-2xl z-30">
                {searching && searchResults.length === 0 ? (
                  <div className="px-4 py-2.5 text-xs text-slate-500">Hledám lokality…</div>
                ) : (
                  searchResults.map((city) => (
                    <button
                      key={city.id}
                      type="button"
                      onClick={() =>
                        selectCity({
                          name: city.name,
                          country: [city.admin1, city.country].filter(Boolean).join(', '),
                          lat: city.latitude,
                          lon: city.longitude,
                        })
                      }
                      className="w-full px-4 py-2.5 text-left hover:bg-indigo-50/80 dark:hover:bg-white/10 flex items-center justify-between gap-3 transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{city.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {[city.admin1, city.country].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                        {city.latitude.toFixed(2)}, {city.longitude.toFixed(2)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </header>

        {/* Saved Cities Strip */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {savedCities.map((city) => {
            const active =
              Math.abs(city.lat - selectedLoc.lat) < 0.05 &&
              Math.abs(city.lon - selectedLoc.lon) < 0.05;
            return (
              <button
                key={`${city.name}-${city.lat.toFixed(2)}`}
                type="button"
                onClick={() => selectCity(city)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border transition cursor-pointer ${
                  active
                    ? 'bg-[#4338CA] text-white border-[#4338CA] shadow-xs'
                    : 'bg-white/60 hover:bg-white/85 dark:bg-white/8 dark:hover:bg-white/14 border-white/75 dark:border-white/15 text-slate-700 dark:text-slate-200'
                }`}
              >
                {city.name}
              </button>
            );
          })}
        </div>

        {/* Loading / Error */}
        {loading && !forecast ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
            <div className="lg:col-span-7 h-64 rounded-3xl bg-white/55 dark:bg-white/6" />
            <div className="lg:col-span-5 h-64 rounded-3xl bg-white/55 dark:bg-white/6" />
          </div>
        ) : error ? (
          <div className="p-6 rounded-3xl bg-white/80 dark:bg-white/8 border border-red-200 dark:border-red-900/50 text-sm">
            {error}
          </div>
        ) : forecast ? (
          <>
            {/* Top Row: Current Hero + Detailed Metrics */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Current Conditions Hero */}
              <section className="lg:col-span-7 p-6 sm:p-7 rounded-3xl bg-white/68 dark:bg-white/7 backdrop-blur-xl border border-white/80 dark:border-white/15 shadow-[0_12px_32px_rgba(30,27,75,0.07)] flex flex-col justify-between">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.02em]">
                        {selectedLoc.name}
                      </h2>
                      <button
                        type="button"
                        onClick={toggleSaveCity}
                        title={isSaved ? 'Odebrat z uložených měst' : 'Uložit město'}
                        className={`p-1.5 rounded-full transition cursor-pointer ${
                          isSaved
                            ? 'text-rose-500 bg-rose-500/10'
                            : 'text-slate-400 hover:text-rose-500 hover:bg-white/60 dark:hover:bg-white/10'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {selectedLoc.country || forecast.timezone}
                    </p>
                  </div>
                  <div className="text-right text-xs text-slate-500 dark:text-slate-400">
                    <div>
                      Max {Math.round(forecast.daily.temperature_2m_max[0])}° · Min{' '}
                      {Math.round(forecast.daily.temperature_2m_min[0])}°
                    </div>
                    <div className="mt-0.5">
                      Pocitově {Math.round(forecast.current.apparent_temperature)} °C
                    </div>
                  </div>
                </div>

                <div className="my-6 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-5">
                    <WeatherIcon code={forecast.current.weather_code} className="w-16 h-16 shrink-0" />
                    <div>
                      <div className="text-5xl sm:text-6xl font-semibold tracking-[-0.03em] font-mono-tabular">
                        {Math.round(forecast.current.temperature_2m)}°C
                      </div>
                      <div className="text-base font-medium text-slate-700 dark:text-slate-200 mt-1">
                        {describeWeatherCode(forecast.current.weather_code).label}
                      </div>
                    </div>
                  </div>

                  <div className="hidden sm:flex flex-col gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <div className="inline-flex items-center gap-2">
                      <Sunrise className="w-4 h-4 text-amber-500" />
                      <span>Východ: {forecast.daily.sunrise[0]?.slice(11, 16) || '—'}</span>
                    </div>
                    <div className="inline-flex items-center gap-2">
                      <Sunset className="w-4 h-4 text-orange-500" />
                      <span>Západ: {forecast.daily.sunset[0]?.slice(11, 16) || '—'}</span>
                    </div>
                  </div>
                </div>

                {/* Quick Metric Pills */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-4 border-t border-slate-300/35 dark:border-white/10">
                  <div className="p-3 rounded-2xl bg-white/60 dark:bg-white/6">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <Wind className="w-3.5 h-3.5 text-sky-500" />
                      Vítr
                    </div>
                    <div className="mt-1 text-sm font-semibold font-mono-tabular">
                      {Math.round(forecast.current.wind_speed_10m)} km/h
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-white/60 dark:bg-white/6">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <Droplets className="w-3.5 h-3.5 text-blue-500" />
                      Vlhkost
                    </div>
                    <div className="mt-1 text-sm font-semibold font-mono-tabular">
                      {Math.round(forecast.current.relative_humidity_2m)} %
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-white/60 dark:bg-white/6">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <Thermometer className="w-3.5 h-3.5 text-amber-500" />
                      UV index
                    </div>
                    <div className="mt-1 text-sm font-semibold font-mono-tabular">
                      {(forecast.daily.uv_index_max[0] ?? 0).toFixed(1)}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-white/60 dark:bg-white/6">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <Gauge className="w-3.5 h-3.5 text-indigo-500" />
                      Tlak
                    </div>
                    <div className="mt-1 text-sm font-semibold font-mono-tabular">
                      {Math.round(forecast.current.surface_pressure)} hPa
                    </div>
                  </div>
                </div>
              </section>

              {/* Activity Suitability Recommendations */}
              <section
                aria-label="Vhodnost počasí pro aktivity"
                className="lg:col-span-5 p-6 rounded-3xl bg-white/68 dark:bg-white/7 backdrop-blur-xl border border-white/80 dark:border-white/15 shadow-[0_12px_32px_rgba(30,27,75,0.07)]"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Compass className="w-4 h-4 text-[#4338CA] dark:text-indigo-300" />
                    <h2 className="text-sm font-semibold">Vhodnost pro dnešní aktivity</h2>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Podle aktuálních podmínek
                  </span>
                </div>

                <div className="space-y-2.5">
                  {activities.map((act) => (
                    <div
                      key={act.id}
                      className="p-3 rounded-2xl bg-white/60 dark:bg-white/6 border border-white/70 dark:border-white/10"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <span className="text-[#4338CA] dark:text-indigo-300">
                            <ActivityIcon id={act.id} />
                          </span>
                          <span>{act.name}</span>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${ratingColorClass(
                            act.rating
                          )}`}
                        >
                          {act.rating}
                        </span>
                      </div>
                      <p className="mt-1 text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {act.tip}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* 24-Hour Hourly Forecast */}
            <section
              aria-label="Hodinová předpověď"
              className="p-5 sm:p-6 rounded-3xl bg-white/65 dark:bg-white/7 backdrop-blur-xl border border-white/80 dark:border-white/15"
            >
              <h2 className="text-sm font-semibold mb-4">Hodinová předpověď (24 hodin)</h2>
              <div className="flex items-stretch gap-2.5 overflow-x-auto pb-2 no-scrollbar">
                {next24Hours.map((hr) => (
                  <div
                    key={hr.time}
                    className="min-w-[72px] py-3 px-2 rounded-2xl bg-white/65 dark:bg-white/7 border border-white/70 dark:border-white/10 flex flex-col items-center justify-between gap-2 shrink-0"
                  >
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 font-mono-tabular">
                      {hr.hourLabel}
                    </span>
                    <WeatherIcon code={hr.code} className="w-6 h-6" />
                    <span className="text-sm font-semibold font-mono-tabular">{hr.temp}°</span>
                    <span className="text-[10.5px] text-sky-600 dark:text-sky-300 font-mono-tabular">
                      {hr.precip > 0 ? `${hr.precip}%` : '·'}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* 7-Day Forecast */}
            <section
              aria-label="Předpověď na 7 dní"
              className="p-5 sm:p-6 rounded-3xl bg-white/65 dark:bg-white/7 backdrop-blur-xl border border-white/80 dark:border-white/15"
            >
              <h2 className="text-sm font-semibold mb-4">Předpověď na 7 dní dopředu</h2>
              <div className="divide-y divide-slate-300/35 dark:divide-white/10">
                {forecast.daily.time.map((dateStr, idx) => {
                  const minT = Math.round(forecast.daily.temperature_2m_min[idx] ?? 0);
                  const maxT = Math.round(forecast.daily.temperature_2m_max[idx] ?? 0);
                  const precip = forecast.daily.precipitation_probability_max[idx] ?? 0;
                  const windMax = Math.round(forecast.daily.wind_speed_10m_max[idx] ?? 0);
                  const code = forecast.daily.weather_code[idx] ?? 1;
                  const span = weeklyRange.max - weeklyRange.min;
                  const leftPct = ((minT - weeklyRange.min) / span) * 100;
                  const widthPct = Math.max(8, ((maxT - minT) / span) * 100);

                  return (
                    <div
                      key={dateStr}
                      className="py-3 grid grid-cols-12 items-center gap-3 text-sm"
                    >
                      <div className="col-span-4 sm:col-span-3 font-medium">
                        <div>{formatDayNameCs(dateStr, idx)}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                          {dateStr.slice(8, 10)}. {dateStr.slice(5, 7)}.
                        </div>
                      </div>

                      <div className="col-span-3 sm:col-span-3 flex items-center gap-2.5">
                        <WeatherIcon code={code} className="w-6 h-6 shrink-0" />
                        <div className="min-w-0 hidden sm:block">
                          <div className="text-xs font-medium truncate">
                            {describeWeatherCode(code).label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Déšť {precip}% · Vítr {windMax} km/h
                          </div>
                        </div>
                      </div>

                      <div className="col-span-5 sm:col-span-6 flex items-center gap-3">
                        <span className="w-9 text-right text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                          {minT}°
                        </span>
                        <div className="flex-1 h-2 rounded-full bg-slate-300/45 dark:bg-white/10 relative overflow-hidden">
                          <div
                            className="absolute top-0 bottom-0 rounded-full bg-gradient-to-r from-sky-400 via-indigo-500 to-amber-400"
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          />
                        </div>
                        <span className="w-9 text-xs font-semibold font-mono-tabular">
                          {maxT}°
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}
