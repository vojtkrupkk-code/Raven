import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudRain,
  CloudSun,
  Download,
  ExternalLink,
  Folder,
  Languages,
  MapPin,
  Newspaper,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Snowflake,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { loadCalendarEvents } from '../core/calendarStore';
import { callRavenTranslate, fetchNeutralNewsClient } from '../core/desktopBridge';
import { detectInstantAnswer, evaluateSafeMath, formatCzechNumber } from '../core/instantAnswers';
import type {
  Bookmark as BookmarkType,
  BrowserSettings,
  DownloadItem,
  NeutralNewsItem,
  PrivacyStats,
  ReadingListItem,
} from '../core/types';
import {
  formatDomain,
  RAVEN_BOOKMARKS_URL,
  RAVEN_CALENDAR_URL,
  RAVEN_DOWNLOADS_URL,
  RAVEN_NEWS_URL,
  RAVEN_PRIVACY_URL,
  RAVEN_TRANSLATE_URL,
  RAVEN_WEATHER_URL,
} from '../core/urlUtils';
import type { HomeWidgetId } from '../core/widgets';

interface HomeWidgetsProps {
  widgets: HomeWidgetId[];
  settings: BrowserSettings;
  downloads: DownloadItem[];
  bookmarks: BookmarkType[];
  readingList: ReadingListItem[];
  privacyStats: PrivacyStats;
  onNavigate: (url: string, title?: string) => void;
  onMoveWidget: (id: HomeWidgetId, dir: 'left' | 'right') => void;
  onRemoveWidget: (id: HomeWidgetId) => void;
  onOpenCustomize: () => void;
}

function formatBytesShort(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

function weatherLabel(code: number | null): string {
  if (code === null) return 'Načítám…';
  if (code === 0) return 'Jasno';
  if (code <= 2) return 'Polojasno';
  if (code === 3) return 'Zataženo';
  if (code >= 71 && code <= 77) return 'Sněžení';
  if (code >= 51) return 'Déšť';
  return 'Oblačno';
}

function WeatherIcon({ code, className = 'w-6 h-6' }: { code: number | null; className?: string }) {
  if (code === null || code === 0) return <Sun className={`${className} text-amber-400`} />;
  if (code <= 2) return <CloudSun className={`${className} text-amber-300`} />;
  if (code >= 71 && code <= 77) return <Snowflake className={`${className} text-sky-300`} />;
  if (code >= 51) return <CloudRain className={`${className} text-sky-400`} />;
  return <Cloud className={`${className} text-slate-400 dark:text-slate-300`} />;
}

const CZECH_DAYS = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'];

function NewsThumb({ item }: { item: NeutralNewsItem }) {
  const [failed, setFailed] = useState(false);
  const gradients: Record<string, string> = {
    svet: 'from-indigo-500/70 to-violet-700/80',
    veda: 'from-sky-500/70 to-indigo-700/80',
    doprava: 'from-slate-500/75 to-indigo-700/80',
    sport: 'from-emerald-500/70 to-teal-700/80',
    kultura: 'from-rose-400/70 to-purple-700/80',
    priroda: 'from-emerald-600/70 to-cyan-700/80',
    cestovani: 'from-amber-400/70 to-indigo-600/80',
  };

  if (!item.thumbnailUrl || failed) {
    return (
      <div
        className={`w-[92px] h-[54px] shrink-0 rounded-xl bg-gradient-to-br ${gradients[item.category] || gradients.svet} flex items-center justify-center text-white/90`}
      >
        <Newspaper className="w-5 h-5" />
      </div>
    );
  }

  return (
    <img
      src={item.thumbnailUrl}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-[92px] h-[54px] shrink-0 rounded-xl object-cover bg-slate-200 dark:bg-white/10"
    />
  );
}

function WidgetShell({
  id,
  index,
  total,
  icon,
  title,
  actionLabel,
  onAction,
  onMove,
  onRemove,
  children,
}: {
  id: HomeWidgetId;
  index: number;
  total: number;
  icon: React.ReactNode;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  onMove: (id: HomeWidgetId, dir: 'left' | 'right') => void;
  onRemove: (id: HomeWidgetId) => void;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="group relative flex flex-col justify-between min-h-[188px] p-4 sm:p-[18px] rounded-[20px] bg-white/84 dark:bg-[#19162E]/78 backdrop-blur-2xl border border-white/75 dark:border-white/10 shadow-[0_14px_38px_rgba(9,8,24,0.22)] dark:shadow-[0_16px_42px_rgba(6,5,18,0.48)] text-slate-900 dark:text-white transition-colors"
    >
      {/* Subtle Hover Controls to Reorder / Remove */}
      <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute -top-2.5 right-3 flex items-center gap-1 bg-white dark:bg-[#242042] border border-slate-200 dark:border-white/15 rounded-full px-1.5 py-0.5 shadow-md z-10">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMove(id, 'left')}
          aria-label={`Posunout ${title} vlevo`}
          className="p-0.5 text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white disabled:opacity-30 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          onClick={() => onMove(id, 'right')}
          aria-label={`Posunout ${title} vpravo`}
          className="p-0.5 text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white disabled:opacity-30 cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onRemove(id)}
          aria-label={`Odebrat widget ${title}`}
          className="p-0.5 text-slate-500 hover:text-red-600 dark:text-slate-300 dark:hover:text-red-400 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] truncate">{title}</h2>
        </div>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="text-[11.5px] font-medium text-slate-500 hover:text-[#5B4CE6] dark:text-[#A4A0C3] dark:hover:text-white inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
          >
            <span>{actionLabel}</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="flex-1 flex flex-col justify-center min-h-0">{children}</div>
    </section>
  );
}

function NewsWidgetContent({ onNavigate }: { onNavigate: (url: string, title?: string) => void }) {
  const [items, setItems] = useState<NeutralNewsItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetchNeutralNewsClient('all', 6, controller.signal)
      .then((res) => {
        const sorted = [...res.items].sort(
          (a, b) => Number(Boolean(b.thumbnailUrl)) - Number(Boolean(a.thumbnailUrl))
        );
        setItems(sorted.slice(0, 2));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  if (loading) {
    return (
      <div className="space-y-3 animate-pulse">
        {[0, 1].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="w-[92px] h-[54px] rounded-xl bg-slate-200 dark:bg-white/10 shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 bg-slate-200 dark:bg-white/10 rounded w-11/12" />
              <div className="h-2.5 bg-slate-200 dark:bg-white/10 rounded w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="text-xs text-slate-500 dark:text-[#A4A0C3] py-4">
        Aktuálně nejsou k dispozici žádné zprávy.{' '}
        <button
          type="button"
          onClick={() => onNavigate(RAVEN_NEWS_URL, 'Zprávy')}
          className="text-[#5B4CE6] dark:text-indigo-300 underline cursor-pointer"
        >
          Otevřít složku Zprávy
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onNavigate(item.url, item.title)}
          className="w-full flex items-center gap-3 text-left rounded-xl hover:bg-slate-900/4 dark:hover:bg-white/5 p-1 -m-1 transition-colors cursor-pointer"
        >
          <NewsThumb item={item} />
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-medium leading-[1.32] line-clamp-2 text-slate-900 dark:text-white/95">
              {item.title}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-[#9D98BD] truncate">
              {item.source} · {item.relativeTime}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}

function WeatherWidgetContent({
  settings,
  onNavigate,
}: {
  settings: BrowserSettings;
  onNavigate: (url: string, title?: string) => void;
}) {
  const [data, setData] = useState<{
    temp: number | null;
    code: number | null;
    days: Array<{ label: string; code: number; maxTemp: number }>;
  }>({ temp: null, code: null, days: [] });

  const lat = settings.weatherLocation?.lat ?? 50.186;
  const lon = settings.weatherLocation?.lon ?? 15.041;
  const city = settings.weatherLocation?.name || settings.weatherCity || 'Nymburk';

  useEffect(() => {
    const controller = new AbortController();
    fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max&forecast_days=4&timezone=auto`,
      { signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (json: {
          current?: { temperature_2m?: number; weather_code?: number };
          daily?: { time?: string[]; weather_code?: number[]; temperature_2m_max?: number[] };
        } | null) => {
          if (!json?.current) return;
          const times = json.daily?.time || [];
          const codes = json.daily?.weather_code || [];
          const maxTemps = json.daily?.temperature_2m_max || [];
          const days = times.slice(0, 4).map((iso, idx) => {
            const d = new Date(`${iso}T12:00:00`);
            const label = idx === 0 ? 'Dnes' : idx === 1 ? 'Zítra' : CZECH_DAYS[d.getDay()];
            return {
              label,
              code: codes[idx] ?? 1,
              maxTemp: Math.round(maxTemps[idx] ?? json.current?.temperature_2m ?? 0),
            };
          });
          setData({
            temp: Math.round(json.current.temperature_2m ?? 0),
            code: json.current.weather_code ?? 0,
            days,
          });
        }
      )
      .catch(() => {});
    return () => controller.abort();
  }, [lat, lon]);

  return (
    <button
      type="button"
      onClick={() => onNavigate(RAVEN_WEATHER_URL, 'Raven Počasí')}
      className="w-full h-full flex flex-col justify-between text-left cursor-pointer"
    >
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[36px] leading-none font-normal tracking-tight font-mono-tabular">
            {data.temp !== null ? `${data.temp} °C` : '— °C'}
          </div>
          <div className="mt-1.5 text-[12.5px] text-slate-600 dark:text-[#C5C0DE] inline-flex items-center gap-1.5">
            <span>{weatherLabel(data.code)}</span>
            <span className="text-slate-400 dark:text-white/30">·</span>
            <span className="inline-flex items-center gap-0.5 text-slate-500 dark:text-[#A4A0C3]">
              <MapPin className="w-3 h-3" />
              {city}
            </span>
          </div>
        </div>
        <WeatherIcon code={data.code} className="w-12 h-12 shrink-0" />
      </div>

      {data.days.length > 0 && (
        <div className="mt-4 pt-2.5 border-t border-slate-200/70 dark:border-white/8 grid grid-cols-4 gap-2 text-center">
          {data.days.map((d) => (
            <div key={d.label} className="flex flex-col items-center gap-1">
              <span className="text-[10.5px] text-slate-500 dark:text-[#A4A0C3]">{d.label}</span>
              <WeatherIcon code={d.code} className="w-4 h-4" />
              <span className="text-[11.5px] font-medium font-mono-tabular">{d.maxTemp}°</span>
            </div>
          ))}
        </div>
      )}
    </button>
  );
}

function DownloadsWidgetContent({
  downloads,
  onNavigate,
}: {
  downloads: DownloadItem[];
  onNavigate: (url: string, title?: string) => void;
}) {
  const recent = downloads.slice(0, 2);

  if (recent.length === 0) {
    return (
      <div className="flex flex-col items-start justify-center gap-2 py-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-11 rounded-xl bg-indigo-500/12 dark:bg-[#8B7CF6]/18 text-[#5B4CE6] dark:text-[#C5BEFF] inline-flex items-center justify-center shrink-0">
            <Download className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[13px] font-medium">Žádné aktivní stahování</div>
            <div className="text-[11.5px] text-slate-500 dark:text-[#9D98BD]">
              Nově stažené soubory se zobrazí tady.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {recent.map((dl) => (
        <button
          key={dl.id}
          type="button"
          onClick={() => onNavigate(RAVEN_DOWNLOADS_URL)}
          className="w-full flex items-center gap-3 text-left rounded-xl hover:bg-slate-900/4 dark:hover:bg-white/5 p-1.5 -m-1.5 transition-colors cursor-pointer"
        >
          <div className="w-10 h-11 rounded-xl bg-indigo-500/12 dark:bg-[#9C92E8]/22 text-[#5B4CE6] dark:text-[#D9D4FF] inline-flex items-center justify-center shrink-0">
            <Download className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium truncate">{dl.filename}</div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#5B4CE6] to-[#9C7CF6]"
                style={{ width: dl.status === 'completed' ? '100%' : '52%' }}
              />
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-[#9D98BD] font-mono-tabular">
              {formatBytesShort(dl.sizeBytes)} ·{' '}
              {dl.status === 'completed'
                ? 'Dokončeno'
                : dl.status === 'cancelled'
                  ? 'Zrušeno'
                  : 'Stahuje se…'}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}

function ClockWidgetContent() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const zones = [
    { label: 'Londýn', tz: 'Europe/London' },
    { label: 'New York', tz: 'America/New_York' },
    { label: 'Tokio', tz: 'Asia/Tokyo' },
  ];

  return (
    <div className="space-y-3">
      <div>
        <div className="text-[36px] leading-none font-normal font-mono-tabular tracking-tight">
          {now.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })}
        </div>
        <div className="mt-1 text-xs text-slate-500 dark:text-[#A4A0C3] capitalize">
          {now.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' })}
        </div>
      </div>
      <div className="pt-2 border-t border-slate-200/70 dark:border-white/8 grid grid-cols-3 gap-2">
        {zones.map((z) => (
          <div key={z.tz}>
            <div className="text-[10.5px] text-slate-500 dark:text-[#9D98BD]">{z.label}</div>
            <div className="text-xs font-medium font-mono-tabular">
              {now.toLocaleTimeString('cs-CZ', { timeZone: z.tz, hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MiniCalculatorContent() {
  const [expr, setExpr] = useState('');
  const result = expr.trim() ? evaluateSafeMath(expr) : null;

  return (
    <div className="space-y-2.5">
      <input
        type="text"
        value={expr}
        onChange={(e) => setExpr(e.target.value)}
        placeholder="Např. (120 + 45) * 3"
        className="w-full h-9 px-3 rounded-xl bg-slate-100 dark:bg-white/8 border border-slate-200/80 dark:border-white/10 text-sm font-mono-tabular focus:outline-none focus:border-[#5B4CE6]"
      />
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] text-slate-500 dark:text-[#9D98BD]">Výsledek</span>
        <span className="text-xl font-semibold font-mono-tabular text-[#5B4CE6] dark:text-[#C5BEFF]">
          {result !== null ? formatCzechNumber(result) : '—'}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', 'C', '+'].map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setExpr((prev) => (k === 'C' ? '' : prev + k))}
            className="h-7 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/15 font-mono-tabular cursor-pointer"
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  );
}

function NotesWidgetContent() {
  const [note, setNote] = useState(() => {
    try {
      return localStorage.getItem('raven_quick_note') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('raven_quick_note', note);
    } catch {
      // ignore
    }
  }, [note]);

  return (
    <textarea
      value={note}
      onChange={(e) => setNote(e.target.value)}
      placeholder="Napište si rychlou poznámku…"
      className="w-full h-[116px] resize-none p-2.5 rounded-xl bg-slate-100/90 dark:bg-white/6 border border-slate-200/70 dark:border-white/10 text-xs leading-relaxed focus:outline-none focus:border-[#5B4CE6]"
    />
  );
}

interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

function TodoWidgetContent() {
  const [todos, setTodos] = useState<TodoItem[]>(() => {
    try {
      const raw = localStorage.getItem('raven_quick_todos');
      return raw ? (JSON.parse(raw) as TodoItem[]) : [];
    } catch {
      return [];
    }
  });
  const [draft, setDraft] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem('raven_quick_todos', JSON.stringify(todos));
    } catch {
      // ignore
    }
  }, [todos]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setTodos((prev) => [{ id: `td-${Date.now()}`, text: trimmed, done: false }, ...prev].slice(0, 12));
    setDraft('');
  };

  return (
    <div className="space-y-2">
      <form onSubmit={add} className="flex gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Přidat úkol…"
          className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-white/8 border border-slate-200/70 dark:border-white/10 text-xs focus:outline-none focus:border-[#5B4CE6]"
        />
        <button
          type="submit"
          aria-label="Přidat úkol"
          className="w-8 h-8 rounded-lg bg-[#5B4CE6] text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </form>
      <ul className="space-y-1 max-h-[84px] overflow-y-auto">
        {todos.length === 0 ? (
          <li className="text-[11.5px] text-slate-500 dark:text-[#9D98BD] py-2">Zatím žádné úkoly.</li>
        ) : (
          todos.map((t) => (
            <li key={t.id} className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  setTodos((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))
                }
                className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 cursor-pointer ${
                  t.done
                    ? 'bg-[#5B4CE6] border-[#5B4CE6] text-white'
                    : 'border-slate-300 dark:border-white/25'
                }`}
              >
                {t.done && <Check className="w-3 h-3" />}
              </button>
              <span className={`flex-1 truncate ${t.done ? 'line-through opacity-50' : ''}`}>
                {t.text}
              </span>
              <button
                type="button"
                onClick={() => setTodos((prev) => prev.filter((x) => x.id !== t.id))}
                aria-label="Smazat úkol"
                className="text-slate-400 hover:text-red-500 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

function ConverterWidgetContent() {
  const [query, setQuery] = useState('10 km na míle');
  const answer = detectInstantAnswer(query);

  return (
    <div className="space-y-2.5">
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Např. 25 °C na °F"
        className="w-full h-9 px-3 rounded-xl bg-slate-100 dark:bg-white/8 border border-slate-200/80 dark:border-white/10 text-xs focus:outline-none focus:border-[#5B4CE6]"
      />
      <div className="text-xl font-semibold font-mono-tabular text-[#5B4CE6] dark:text-[#C5BEFF]">
        {answer && answer.kind === 'unit'
          ? `${answer.formattedResult} ${answer.toUnit}`
          : answer && answer.kind === 'percentage'
            ? answer.formattedResult
            : '—'}
      </div>
      <div className="text-[11px] text-slate-500 dark:text-[#9D98BD]">
        Zkuste: 5 kg na lb · 20% z 500 · 25 °C na °F
      </div>
    </div>
  );
}

function PomodoroWidgetContent() {
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-[36px] leading-none font-mono-tabular">{mm}:{ss}</div>
        <div className="mt-1 text-xs text-slate-500 dark:text-[#9D98BD]">
          {running ? 'Soustředění běží' : 'Připraveno (25 min)'}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          aria-label={running ? 'Pozastavit' : 'Spustit'}
          className="w-10 h-10 rounded-full bg-[#5B4CE6] text-white inline-flex items-center justify-center cursor-pointer"
        >
          {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            setSecondsLeft(25 * 60);
          }}
          aria-label="Resetovat časovač"
          className="w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 inline-flex items-center justify-center cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function QuickTranslateWidgetContent() {
  const [text, setText] = useState('');
  const [out, setOut] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const res = await callRavenTranslate(text.trim(), 'auto', 'en');
      setOut(res.translatedText);
    } catch {
      setOut('Překlad se nezdařil.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={run} className="space-y-2">
      <div className="flex gap-1.5">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Přeložit do angličtiny…"
          className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-white/8 border border-slate-200/70 dark:border-white/10 text-xs focus:outline-none focus:border-[#5B4CE6]"
        />
        <button
          type="submit"
          className="px-2.5 h-8 rounded-lg bg-[#5B4CE6] text-white text-xs font-medium cursor-pointer shrink-0"
        >
          {busy ? '…' : 'OK'}
        </button>
      </div>
      <div className="min-h-[50px] p-2 rounded-xl bg-slate-100/70 dark:bg-white/5 text-xs text-slate-700 dark:text-slate-200">
        {out || 'Zadejte slovo nebo větu a stiskněte OK.'}
      </div>
    </form>
  );
}

function CalendarWidgetContent({ onNavigate }: { onNavigate: (url: string, title?: string) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const events = loadCalendarEvents()
    .filter((ev) => ev.date >= today)
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))
    .slice(0, 2);

  if (events.length === 0) {
    return (
      <div className="text-xs text-slate-500 dark:text-[#9D98BD]">
        Žádné nadcházející události.{' '}
        <button
          type="button"
          onClick={() => onNavigate(RAVEN_CALENDAR_URL, 'Raven Kalendář')}
          className="text-[#5B4CE6] dark:text-indigo-300 underline cursor-pointer"
        >
          Naplánovat
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {events.map((ev) => (
        <button
          key={ev.id}
          type="button"
          onClick={() => onNavigate(RAVEN_CALENDAR_URL, 'Raven Kalendář')}
          className="w-full text-left flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-100/80 dark:bg-white/6 hover:bg-slate-200/70 dark:hover:bg-white/10 transition cursor-pointer"
        >
          <span className="text-xs font-medium truncate">{ev.title}</span>
          <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-[#A4A0C3] shrink-0">
            {ev.date.slice(5)} · {ev.startTime}
          </span>
        </button>
      ))}
    </div>
  );
}

export function HomeWidgets({
  widgets,
  settings,
  downloads,
  bookmarks,
  readingList,
  privacyStats,
  onNavigate,
  onMoveWidget,
  onRemoveWidget,
  onOpenCustomize,
}: HomeWidgetsProps) {
  if (widgets.length === 0) {
    return (
      <div className="flex justify-center pb-5 px-5">
        <button
          type="button"
          onClick={onOpenCustomize}
          className="px-4 py-2 rounded-full bg-white/80 dark:bg-[#19162E]/78 backdrop-blur-xl border border-white/60 dark:border-white/12 text-xs font-medium text-slate-800 dark:text-white inline-flex items-center gap-2 hover:brightness-105 transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Přidat widgety na plochu
        </button>
      </div>
    );
  }

  return (
    <div className="relative z-20 w-full max-w-[1220px] mx-auto px-4 sm:px-6 pb-4 sm:pb-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {widgets.map((id, idx) => {
          const common = { id, index: idx, total: widgets.length, onMove: onMoveWidget, onRemove: onRemoveWidget };

          switch (id) {
            case 'news':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<Newspaper className="w-4 h-4 text-slate-500 dark:text-[#C5C0DE] shrink-0" />}
                  title="Hlavní zprávy"
                  actionLabel="Zobrazit více"
                  onAction={() => onNavigate(RAVEN_NEWS_URL, 'Zprávy')}
                >
                  <NewsWidgetContent onNavigate={onNavigate} />
                </WidgetShell>
              );

            case 'weather':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<Sun className="w-4 h-4 text-amber-400 shrink-0" />}
                  title="Počasí"
                  actionLabel="Předpověď"
                  onAction={() => onNavigate(RAVEN_WEATHER_URL, 'Raven Počasí')}
                >
                  <WeatherWidgetContent settings={settings} onNavigate={onNavigate} />
                </WidgetShell>
              );

            case 'downloads':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<Folder className="w-4 h-4 text-slate-500 dark:text-[#C5C0DE] shrink-0" />}
                  title="Stahování"
                  actionLabel="Zobrazit vše"
                  onAction={() => onNavigate(RAVEN_DOWNLOADS_URL)}
                >
                  <DownloadsWidgetContent downloads={downloads} onNavigate={onNavigate} />
                </WidgetShell>
              );

            case 'clock':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<CalendarDays className="w-4 h-4 text-indigo-400 shrink-0" />}
                  title="Hodiny a světový čas"
                >
                  <ClockWidgetContent />
                </WidgetShell>
              );

            case 'calculator':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<span className="text-sm font-mono font-bold text-indigo-400">±</span>}
                  title="Kalkulačka"
                >
                  <MiniCalculatorContent />
                </WidgetShell>
              );

            case 'notes':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<BookOpen className="w-4 h-4 text-indigo-400 shrink-0" />}
                  title="Rychlé poznámky"
                >
                  <NotesWidgetContent />
                </WidgetShell>
              );

            case 'todo':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                  title="Úkoly"
                >
                  <TodoWidgetContent />
                </WidgetShell>
              );

            case 'converter':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<ArrowRight className="w-4 h-4 text-sky-400 shrink-0" />}
                  title="Převodník jednotek"
                >
                  <ConverterWidgetContent />
                </WidgetShell>
              );

            case 'pomodoro':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<Sun className="w-4 h-4 text-rose-400 shrink-0" />}
                  title="Soustředění"
                >
                  <PomodoroWidgetContent />
                </WidgetShell>
              );

            case 'calendar':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<CalendarDays className="w-4 h-4 text-rose-400 shrink-0" />}
                  title="Kalendář"
                  actionLabel="Otevřít"
                  onAction={() => onNavigate(RAVEN_CALENDAR_URL, 'Raven Kalendář')}
                >
                  <CalendarWidgetContent onNavigate={onNavigate} />
                </WidgetShell>
              );

            case 'bookmarks':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<Bookmark className="w-4 h-4 text-amber-400 shrink-0" />}
                  title="Záložky"
                  actionLabel="Všechny"
                  onAction={() => onNavigate(RAVEN_BOOKMARKS_URL)}
                >
                  <div className="space-y-1.5">
                    {bookmarks.slice(0, 3).map((bm) => (
                      <button
                        key={bm.id}
                        type="button"
                        onClick={() => onNavigate(bm.url, bm.title)}
                        className="w-full flex items-center justify-between gap-2 text-left text-xs py-1 px-2 -mx-2 rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/6 cursor-pointer"
                      >
                        <span className="truncate font-medium">{bm.title}</span>
                        <span className="text-[11px] text-slate-500 dark:text-[#9D98BD] shrink-0 font-mono-tabular">
                          {formatDomain(bm.url)}
                        </span>
                      </button>
                    ))}
                  </div>
                </WidgetShell>
              );

            case 'reading-list':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<BookOpen className="w-4 h-4 text-violet-400 shrink-0" />}
                  title="Seznam ke čtení"
                >
                  {readingList.length === 0 ? (
                    <div className="text-xs text-slate-500 dark:text-[#9D98BD]">
                      Ukládejte články na později pomocí ikony v postranním panelu.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {readingList.slice(0, 3).map((rl) => (
                        <button
                          key={rl.id}
                          type="button"
                          onClick={() => onNavigate(rl.url, rl.title)}
                          className="w-full flex items-center justify-between gap-2 text-left text-xs py-1 px-2 -mx-2 rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/6 cursor-pointer"
                        >
                          <span className="truncate font-medium">{rl.title}</span>
                          <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </WidgetShell>
              );

            case 'translate':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<Languages className="w-4 h-4 text-sky-400 shrink-0" />}
                  title="Rychlý překlad"
                  actionLabel="Překladač"
                  onAction={() => onNavigate(RAVEN_TRANSLATE_URL, 'Raven Překladač')}
                >
                  <QuickTranslateWidgetContent />
                </WidgetShell>
              );

            case 'privacy':
              return (
                <WidgetShell
                  key={id}
                  {...common}
                  icon={<ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />}
                  title="Ochrana soukromí"
                  actionLabel="Nastavení"
                  onAction={() => onNavigate(RAVEN_PRIVACY_URL)}
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="text-2xl font-semibold font-mono-tabular">
                        {privacyStats.trackersBlocked}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#9D98BD]">
                        Blokováno trackerů
                      </div>
                    </div>
                    <div>
                      <div className="text-2xl font-semibold font-mono-tabular">
                        {privacyStats.trackingParamsStripped}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#9D98BD]">
                        Očištěno odkazů
                      </div>
                    </div>
                  </div>
                </WidgetShell>
              );
          }
        })}
      </div>
    </div>
  );
}
