import { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  Newspaper,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { fetchNeutralNewsClient } from '../../core/desktopBridge';
import type { NeutralNewsCategory, NeutralNewsItem } from '../../core/types';

interface RavenNewsAppProps {
  onNavigate: (url: string, title?: string) => void;
  onOpenInNewTab: (url: string) => void;
}

const NEWS_CATEGORIES: Array<{ id: NeutralNewsCategory; label: string }> = [
  { id: 'all', label: 'Vše' },
  { id: 'svet', label: 'Svět' },
  { id: 'veda', label: 'Věda a tech' },
  { id: 'doprava', label: 'Doprava' },
  { id: 'sport', label: 'Sport' },
  { id: 'kultura', label: 'Kultura' },
  { id: 'priroda', label: 'Příroda' },
  { id: 'cestovani', label: 'Cestování' },
];

const CATEGORY_LABELS: Record<Exclude<NeutralNewsCategory, 'all'>, string> = {
  svet: 'Svět',
  veda: 'Věda a tech',
  doprava: 'Doprava',
  sport: 'Sport',
  kultura: 'Kultura',
  priroda: 'Příroda',
  cestovani: 'Cestování',
};

function NewsCardMedia({ item }: { item: NeutralNewsItem }) {
  const [failed, setFailed] = useState(false);
  const gradients: Record<string, string> = {
    svet: 'from-[#221D3F] via-[#2B2450] to-[#17142B]',
    veda: 'from-[#172844] via-[#1F3559] to-[#14172C]',
    doprava: 'from-[#22273B] via-[#2D334D] to-[#161726]',
    sport: 'from-[#163433] via-[#1E4542] to-[#131C26]',
    kultura: 'from-[#331E3A] via-[#402648] to-[#18142B]',
    priroda: 'from-[#183329] via-[#214537] to-[#141E22]',
    cestovani: 'from-[#342622] via-[#42312B] to-[#181529]',
  };

  if (!item.thumbnailUrl || failed) {
    return (
      <div
        className={`w-full aspect-[16/9] bg-gradient-to-br ${gradients[item.category] || gradients.svet} flex flex-col items-center justify-center gap-2 text-white/75 px-4`}
      >
        <Newspaper className="w-7 h-7 opacity-65" />
        <span className="text-[11px] font-medium tracking-wide text-white/60">
          {item.source}
        </span>
      </div>
    );
  }

  return (
    <img
      src={item.thumbnailUrl}
      alt={item.title}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full aspect-[16/9] object-cover bg-slate-200 dark:bg-white/10 group-hover:scale-[1.03] transition-transform duration-300"
    />
  );
}

export function RavenNewsApp({ onNavigate, onOpenInNewTab }: RavenNewsAppProps) {
  const [category, setCategory] = useState<NeutralNewsCategory>('all');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<NeutralNewsItem[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchNeutralNewsClient(category, 48, controller.signal)
      .then((res) => {
        setItems(res.items);
        setSources(res.sources);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError('Nepodařilo se načíst nejnovější zprávy. Zkuste to za chvíli.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [category, refreshTick]);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        (item.snippet || '').toLowerCase().includes(q)
    );
  }, [items, query]);

  const openArticle = (e: React.MouseEvent, item: NeutralNewsItem) => {
    if (e.ctrlKey || e.metaKey || e.button === 1) {
      e.preventDefault();
      onOpenInNewTab(item.url);
      return;
    }
    onNavigate(item.url, item.title);
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#F5F6FA] dark:bg-[#121024] text-slate-900 dark:text-white">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#5B4CE6] dark:text-[#A99EFF] mb-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Neutrální přehled bez politiky a válečných témat</span>
            </div>
            <h1 className="text-3xl font-semibold tracking-tight">Zprávy</h1>
            {sources.length > 0 && (
              <p className="mt-1 text-xs text-slate-500 dark:text-[#A4A0C3]">
                Nejnovější zprávy ze zdrojů: {sources.join(' · ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 md:w-[260px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrovat zprávy…"
                aria-label="Filtrovat zprávy"
                className="w-full h-9 pl-9 pr-3 rounded-xl bg-white dark:bg-[#1B1831] border border-slate-200 dark:border-white/12 text-xs focus:outline-none focus:border-[#5B4CE6]"
              />
            </div>
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              aria-label="Obnovit zprávy"
              className="h-9 px-3 rounded-xl bg-white dark:bg-[#1B1831] border border-slate-200 dark:border-white/12 hover:border-[#5B4CE6] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Obnovit</span>
            </button>
          </div>
        </header>

        {/* Category Tabs */}
        <nav aria-label="Rubriky zpráv" className="flex items-center gap-1.5 py-4 overflow-x-auto no-scrollbar">
          {NEWS_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                  active
                    ? 'bg-[#5B4CE6] text-white'
                    : 'bg-white dark:bg-white/6 text-slate-700 dark:text-[#C5C0DE] border border-slate-200/80 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/12'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </nav>

        {/* States */}
        {loading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="rounded-2xl overflow-hidden bg-white dark:bg-[#19162E] border border-slate-200 dark:border-white/10"
              >
                <div className="aspect-[16/9] bg-slate-200 dark:bg-white/8" />
                <div className="p-4 space-y-2.5">
                  <div className="h-3 bg-slate-200 dark:bg-white/10 rounded w-1/3" />
                  <div className="h-4 bg-slate-200 dark:bg-white/10 rounded w-11/12" />
                  <div className="h-4 bg-slate-200 dark:bg-white/10 rounded w-3/4" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="p-5 rounded-2xl bg-white dark:bg-[#19162E] border border-red-200 dark:border-red-900/50 text-sm text-red-600 dark:text-red-300">
            {error}
          </div>
        )}

        {!loading && !error && visibleItems.length === 0 && (
          <div className="p-8 text-center rounded-2xl bg-white dark:bg-[#19162E] border border-slate-200 dark:border-white/10 text-sm text-slate-500 dark:text-[#A4A0C3]">
            Pro vybraný filtr nejsou momentálně k dispozici žádné neutrální zprávy.
          </div>
        )}

        {!loading && !error && visibleItems.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={(e) => openArticle(e, item)}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    onOpenInNewTab(item.url);
                  }
                }}
                className="group text-left rounded-2xl overflow-hidden bg-white dark:bg-[#19162E] border border-slate-200/80 dark:border-white/10 hover:border-[#5B4CE6]/60 hover:shadow-lg transition-all flex flex-col cursor-pointer"
              >
                <div className="overflow-hidden">
                  <NewsCardMedia item={item} />
                </div>
                <div className="p-4 flex flex-col flex-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#A4A0C3]">
                    <span className="font-semibold text-[#5B4CE6] dark:text-[#ABA1FF] truncate">
                      {item.source}
                    </span>
                    <span className="shrink-0 font-mono-tabular">
                      {CATEGORY_LABELS[item.category]} · {item.relativeTime}
                    </span>
                  </div>
                  <h2 className="mt-2 text-[15px] font-semibold leading-snug line-clamp-3 group-hover:text-[#5B4CE6] dark:group-hover:text-[#C4BCFF] transition-colors">
                    {item.title}
                  </h2>
                  {item.snippet && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-[#B9B4D4] line-clamp-2 leading-relaxed">
                      {item.snippet}
                    </p>
                  )}
                  <div className="mt-auto pt-3 flex items-center justify-end text-[11px] text-slate-400 group-hover:text-[#5B4CE6] dark:group-hover:text-[#C4BCFF]">
                    <span>Číst článek</span>
                    <ExternalLink className="w-3 h-3 ml-1" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
