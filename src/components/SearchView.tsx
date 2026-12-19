import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Image as ImageIcon,
  Info,
  MapPin,
  Maximize2,
  Newspaper,
  PlayCircle,
  PlusSquare,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { fetchSearchAiOverviewClient, runLiveSearch } from '../core/desktopBridge';
import type {
  Bookmark,
  BrowserSettings,
  HistoryRecord,
  ImageSearchResult,
  MapSearchResult,
  ProductCardItem,
  SearchCategory,
  SearchResponse,
} from '../core/types';
import { buildSearchUrl, formatDomain, RAVEN_AI_URL, RAVEN_HOME_URL } from '../core/urlUtils';
import { InstantAnswerCard } from './InstantAnswerCard';
import { RavenLogo } from './RavenLogo';
import { SearchInput } from './SearchInput';

interface SearchViewProps {
  query: string;
  category: SearchCategory;
  reloadNonce: number;
  isAnonymous: boolean;
  bookmarks: Bookmark[];
  history: HistoryRecord[];
  settings: BrowserSettings;
  onNavigate: (url: string, title?: string) => void;
  onOpenInNewTab: (url: string) => void;
}

const CATEGORIES: Array<{ id: SearchCategory; label: string }> = [
  { id: 'all', label: 'Vše' },
  { id: 'images', label: 'Obrázky' },
  { id: 'maps', label: 'Mapy' },
  { id: 'videos', label: 'Videa' },
  { id: 'news', label: 'Zprávy' },
  { id: 'shopping', label: 'Nákupy' },
  { id: 'web', label: 'Web' },
];

function getDomainInitial(url: string): string {
  const domain = formatDomain(url).replace(/^www\./, '');
  if (domain.includes('wikipedia')) return 'W';
  return (domain[0] || 'R').toUpperCase();
}

function getFactIcon(label: string) {
  const lower = label.toLowerCase();
  if (lower.includes('poloh') || lower.includes('míst') || lower.includes('stát') || lower.includes('zem')) {
    return <MapPin className="w-4 h-4 text-slate-500 dark:text-indigo-300 shrink-0 mt-0.5" />;
  }
  if (lower.includes('obyvat') || lower.includes('lid') || lower.includes('zaklad') || lower.includes('autor')) {
    return <Users className="w-4 h-4 text-slate-500 dark:text-indigo-300 shrink-0 mt-0.5" />;
  }
  if (lower.includes('rozloh') || lower.includes('velik') || lower.includes('výšk') || lower.includes('délk')) {
    return <Maximize2 className="w-4 h-4 text-slate-500 dark:text-indigo-300 shrink-0 mt-0.5" />;
  }
  return <Info className="w-4 h-4 text-slate-500 dark:text-indigo-300 shrink-0 mt-0.5" />;
}

function ImageTile({
  image,
  onSelect,
}: {
  image: ImageSearchResult;
  onSelect: (image: ImageSearchResult) => void;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={() => onSelect(image)}
      className="group text-left rounded-2xl overflow-hidden bg-white/70 dark:bg-white/8 backdrop-blur-md border border-white/75 dark:border-white/15 hover:border-indigo-400/70 hover:shadow-[0_8px_22px_rgba(30,27,75,0.1)] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60"
    >
      <div className="aspect-[4/3] w-full bg-slate-200/60 dark:bg-slate-900 overflow-hidden flex items-center justify-center">
        {failed ? (
          <div className="flex flex-col items-center justify-center p-4 text-center text-slate-400">
            <ImageIcon className="w-6 h-6 mb-1.5 opacity-60" />
            <span className="text-[11px] line-clamp-2">{image.title}</span>
          </div>
        ) : (
          <img
            src={image.thumbnailUrl}
            alt={image.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
          />
        )}
      </div>
      <div className="p-2.5">
        <div className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
          {image.title}
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular truncate">
          {image.source}
          {image.width && image.height ? ` · ${image.width}×${image.height}` : ''}
        </div>
      </div>
    </button>
  );
}

function ProductCard({
  product,
  onOpen,
}: {
  product: ProductCardItem;
  onOpen: (e: React.MouseEvent, url: string, title?: string) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={(e) => onOpen(e, product.url, product.title)}
      className="group text-left rounded-2xl overflow-hidden bg-white/80 hover:bg-white dark:bg-[#19162E]/88 dark:hover:bg-[#221E3B] border border-slate-200/80 dark:border-white/10 hover:border-[#5B4CE6]/60 shadow-xs hover:shadow-md transition-all flex flex-col cursor-pointer"
    >
      {product.thumbnailUrl && !imgFailed ? (
        <div className="w-full aspect-[4/3] bg-slate-100 dark:bg-white/6 overflow-hidden">
          <img
            src={product.thumbnailUrl}
            alt={product.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
          />
        </div>
      ) : (
        <div className="w-full h-16 bg-gradient-to-br from-[#5B4CE6]/15 to-[#8B5CF6]/15 dark:from-[#5B4CE6]/25 dark:to-[#8B5CF6]/18 flex items-center justify-center text-[#5B4CE6] dark:text-[#C5BEFF]">
          <ShoppingBag className="w-6 h-6" />
        </div>
      )}
      <div className="p-3 flex flex-col flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#5B4CE6] dark:text-[#B4ABFF] truncate">
            {product.shopName}
          </span>
          {product.isComparator && (
            <span className="text-[10px] text-slate-500 dark:text-[#9D98BD] shrink-0">Srovnávač</span>
          )}
        </div>
        <div className="mt-1 text-[12.5px] font-medium leading-snug line-clamp-2 text-slate-900 dark:text-white">
          {product.title}
        </div>
        {product.priceText ? (
          <div className="mt-auto pt-2 text-[14px] font-semibold font-mono-tabular text-slate-900 dark:text-white">
            {product.priceText}
          </div>
        ) : (
          <div className="mt-auto pt-2 inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#A4A0C3] group-hover:text-[#5B4CE6] dark:group-hover:text-[#C5BEFF]">
            <span>Přejít do obchodu</span>
            <ExternalLink className="w-3 h-3" />
          </div>
        )}
      </div>
    </button>
  );
}

function buildOsmEmbedUrl(place: MapSearchResult): string {
  if (place.boundingBox) {
    const [south, north, west, east] = place.boundingBox;
    return `https://www.openstreetmap.org/export/embed.html?bbox=${west},${south},${east},${north}&layer=mapnik&marker=${place.lat},${place.lon}`;
  }
  const delta = 0.04;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${place.lon - delta},${place.lat - delta},${place.lon + delta},${place.lat + delta}&layer=mapnik&marker=${place.lat},${place.lon}`;
}

export function SearchView({
  query,
  category,
  reloadNonce,
  isAnonymous,
  bookmarks,
  history,
  settings,
  onNavigate,
  onOpenInNewTab,
}: SearchViewProps) {
  const [data, setData] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [selectedMapPlace, setSelectedMapPlace] = useState<MapSearchResult | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const [lightboxList, setLightboxList] = useState<ImageSearchResult[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const engineParam = settings.searchEngine === 'raven-wikipedia' ? 'wikipedia' : 'hybrid';

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setData(null);
      setError(null);
      setAiLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setAiLoading(false);
    setLoadingMore(false);
    setPage(1);
    setError(null);
    setLightboxIndex(null);

    const shouldLoadAi = category === 'all' && settings.showAiOverview !== false;

    runLiveSearch(trimmed, category, engineParam, controller.signal, 1, shouldLoadAi)
      .then((result) => {
        setData(result);
        setSelectedMapPlace(result.maps?.[0] || null);
        setLoading(false);

        if (shouldLoadAi && !result.summary && result.results.length > 0) {
          setAiLoading(true);
          fetchSearchAiOverviewClient(trimmed, category, result.results, controller.signal)
            .then((ai) => {
              if (!ai?.summary) return;
              setData((prev) => {
                if (!prev || prev.query.toLowerCase() !== trimmed.toLowerCase()) return prev;
                const nextFacts = ai.facts && ai.facts.length > 0 ? ai.facts.slice(0, 4) : undefined;
                return {
                  ...prev,
                  summary: ai.summary,
                  summaryTitle: ai.summaryTitle || 'Raven AI přehled',
                  summaryPoints: ai.summaryPoints?.length ? ai.summaryPoints : prev.summaryPoints,
                  summarySources: ai.summarySources?.length ? ai.summarySources : prev.summarySources,
                  relatedQueries: ai.relatedQueries?.length ? ai.relatedQueries : prev.relatedQueries,
                  providerUsed: prev.providerUsed.includes('Raven AI')
                    ? prev.providerUsed
                    : `${prev.providerUsed} · Raven AI`,
                  knowledgePanel:
                    prev.knowledgePanel || nextFacts
                      ? {
                          title:
                            prev.knowledgePanel?.title ||
                            trimmed.charAt(0).toUpperCase() + trimmed.slice(1),
                          subtitle: ai.subtitle || prev.knowledgePanel?.subtitle || 'Přehled tématu',
                          description:
                            prev.knowledgePanel?.description ||
                            ai.summary?.split(/(?<=[.!?])\s+/)[0] ||
                            '',
                          imageUrl: prev.knowledgePanel?.imageUrl,
                          wikiUrl: prev.knowledgePanel?.wikiUrl,
                          facts: nextFacts || prev.knowledgePanel?.facts || [],
                        }
                      : undefined,
                };
              });
            })
            .catch(() => {
              // Ignore aborted or transient AI overview failures; web results stay intact
            })
            .finally(() => {
              if (!controller.signal.aborted) setAiLoading(false);
            });
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Nepodařilo se načíst výsledky vyhledávání.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [query, category, engineParam, reloadNonce, retryCounter, settings.showAiOverview]);

  const handleLoadMore = async () => {
    if (loadingMore || !data || !query.trim()) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const more = await runLiveSearch(query.trim(), category, engineParam, undefined, nextPage);
      setData((prev) => {
        if (!prev) return more;
        const existingUrls = new Set(prev.results.map((r) => r.url.toLowerCase()));
        const appended = more.results.filter((r) => !existingUrls.has(r.url.toLowerCase()));
        return {
          ...prev,
          results: [...prev.results, ...appended],
          page: nextPage,
          hasMore: Boolean(more.hasMore && appended.length > 0 && nextPage < 8),
        };
      });
      setPage(nextPage);
    } catch {
      // keep existing results intact
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((idx) => (idx === null ? null : (idx + 1) % lightboxList.length));
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((idx) =>
          idx === null ? null : (idx - 1 + lightboxList.length) % lightboxList.length
        );
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxIndex, lightboxList.length]);

  const openLightbox = (images: ImageSearchResult[], clicked: ImageSearchResult) => {
    const index = images.findIndex((i) => i.id === clicked.id);
    setLightboxList(images);
    setLightboxIndex(index >= 0 ? index : 0);
  };

  const handleSearchSubmit = (nextQuery: string) => {
    const trimmed = nextQuery.trim();
    if (!trimmed) return;
    onNavigate(buildSearchUrl(trimmed, category));
  };

  const handleCategorySwitch = (nextCategory: SearchCategory) => {
    if (!query.trim()) return;
    onNavigate(buildSearchUrl(query, nextCategory));
  };

  const handleResultOpen = (e: React.MouseEvent, url: string, title?: string) => {
    if (e.ctrlKey || e.metaKey || e.button === 1 || settings.openSearchResultsInNewTab) {
      e.preventDefault();
      onOpenInNewTab(url);
      return;
    }
    onNavigate(url, title);
  };

  const activeLightboxImage =
    lightboxIndex !== null && lightboxList[lightboxIndex] ? lightboxList[lightboxIndex] : null;

  const featuredResult = category === 'all' && data?.results?.[0] ? data.results[0] : null;
  const featuredHeroImage = data?.previewImages?.[0];
  const remainingResults =
    category === 'all' && featuredResult ? data?.results.slice(1) || [] : data?.results || [];

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-[#F4F5FA] dark:bg-[#121024] text-[#1B1D30] dark:text-slate-100">
      {/* Search Header */}
      <div className="sticky top-0 z-20 bg-white/85 dark:bg-[#161329]/92 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/8">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-8 pt-4 pb-0">
          <div className="flex items-center gap-4 sm:gap-7">
            <RavenLogo
              onClick={() => onNavigate(RAVEN_HOME_URL)}
              className="w-10 h-10 text-white drop-shadow-[0_2px_8px_rgba(30,27,75,0.28)]"
            />
            <div className="flex-1 max-w-[680px]">
              <SearchInput
                initialValue={query}
                variant="search-pill"
                size="compact"
                placeholder="Hledat na webu..."
                enableSuggestions={settings.enableSuggestions}
                bookmarks={bookmarks}
                history={isAnonymous ? [] : history}
                ariaLabel="Vyhledávací pole Raven"
                onSubmit={handleSearchSubmit}
                onSelectUrl={(url, title) => onNavigate(url, title)}
              />
            </div>
          </div>

          {/* Search Categories Bar */}
          <nav
            aria-label="Kategorie vyhledávání"
            className="flex items-center gap-1.5 mt-3 -mb-px overflow-x-auto no-scrollbar sm:pl-[68px]"
          >
            {CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleCategorySwitch(cat.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3.5 py-2.5 text-[14px] font-medium border-b-[2.5px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#5B4CE6] dark:border-indigo-400 text-[#4338CA] dark:text-indigo-300'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1220px] w-full mx-auto px-4 sm:px-8 py-6">
        <div className="sm:pl-[68px]">
          {/* Instant Browser Answer Widget (Calculator, Unit Converter, Percentages, Color, Date) */}
          {category === 'all' && (
            <div className="mb-6 max-w-[680px]">
              <InstantAnswerCard query={query} />
            </div>
          )}

          {/* Loading Skeleton */}
          {loading && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7" aria-live="polite" aria-busy="true">
              <div className="lg:col-span-8 space-y-6">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Vyhledávám výsledky pro „{query}“…
                </div>
                <div className="p-6 rounded-3xl bg-white/55 dark:bg-white/6 backdrop-blur-md border border-white/60 dark:border-white/10 space-y-3 animate-pulse">
                  <div className="h-4 w-44 bg-indigo-200/70 dark:bg-white/10 rounded" />
                  <div className="h-6 w-2/3 bg-slate-300/60 dark:bg-white/10 rounded" />
                  <div className="h-4 w-full bg-slate-300/50 dark:bg-white/10 rounded" />
                  <div className="h-4 w-5/6 bg-slate-300/40 dark:bg-white/10 rounded" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 animate-pulse">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-48 rounded-2xl bg-white/55 dark:bg-white/6 border border-white/60 dark:border-white/10"
                    />
                  ))}
                </div>
              </div>
              <div className="lg:col-span-4">
                <div className="h-[360px] rounded-3xl bg-white/55 dark:bg-white/6 border border-white/60 dark:border-white/10 animate-pulse" />
              </div>
            </div>
          )}

          {/* Error State */}
          {!loading && error && (
            <div
              role="alert"
              className="max-w-[660px] p-5 rounded-2xl bg-white/80 dark:bg-[#191D33] border border-red-200 dark:border-red-900/60 backdrop-blur-md"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold">Vyhledávání se nepodařilo dokončit</h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{error}</p>
                  <button
                    type="button"
                    onClick={() => setRetryCounter((c) => c + 1)}
                    className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full bg-[#4338CA] text-white hover:bg-[#3730A3] transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Zkusit znovu
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Category: ALL — Two-Column Google-Style Layout matching Screenshot 2 */}
          {!loading && !error && data && category === 'all' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
              {/* Left Primary Column */}
              <div className="lg:col-span-8 space-y-6">
                {/* 0. Prominent Helpful Raven AI Overview Card (streams right in without delaying web results) */}
                {!data.summary && aiLoading && settings.showAiOverview !== false && (
                  <section
                    aria-label="Raven AI přehled se načítá"
                    className="p-5 rounded-3xl bg-white/70 dark:bg-[#191E38]/72 backdrop-blur-xl border border-indigo-200/70 dark:border-indigo-400/20 animate-pulse"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#4338CA] dark:text-indigo-300 mb-3">
                      <span className="w-6 h-6 rounded-lg bg-[#4E51C7]/15 dark:bg-indigo-500/25 inline-flex items-center justify-center">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </span>
                      <span>Raven AI připravuje přehled…</span>
                    </div>
                    <div className="space-y-2">
                      <div className="h-3.5 bg-slate-300/60 dark:bg-white/10 rounded w-11/12" />
                      <div className="h-3.5 bg-slate-300/60 dark:bg-white/10 rounded w-4/5" />
                      <div className="h-3.5 bg-slate-300/60 dark:bg-white/10 rounded w-2/3" />
                    </div>
                  </section>
                )}

                {data.summary && settings.showAiOverview !== false && (
                  <section
                    aria-label="Raven AI přehled"
                    className="p-5 sm:p-6 rounded-3xl bg-white/75 dark:bg-[#191E38]/80 backdrop-blur-xl border border-indigo-200/80 dark:border-indigo-400/20 shadow-[0_10px_28px_rgba(67,56,202,0.08)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#4338CA] dark:text-indigo-300">
                        <span className="w-6 h-6 rounded-lg bg-[#4E51C7]/15 dark:bg-indigo-500/25 inline-flex items-center justify-center">
                          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        </span>
                        <span>{data.summaryTitle || 'Raven AI přehled'}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {data.totalEstimate || 'Celý web'} · {data.elapsedMs} ms
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate(`${RAVEN_AI_URL}?q=${encodeURIComponent(query.trim())}`)
                          }
                          className="font-semibold text-[#4338CA] dark:text-indigo-300 hover:underline cursor-pointer"
                        >
                          Zeptat se v Raven AI →
                        </button>
                      </div>
                    </div>

                    <p className="text-[14.5px] leading-[1.68] text-slate-800 dark:text-slate-100">
                      {data.summary}
                    </p>

                    {data.summaryPoints && data.summaryPoints.length > 0 && (
                      <ul className="mt-3.5 pt-3 border-t border-slate-300/35 dark:border-white/10 space-y-2">
                        {data.summaryPoints.map((point, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-slate-700 dark:text-slate-200"
                          >
                            <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#5B4CE6] dark:bg-indigo-400 shrink-0" />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {data.summarySources && data.summarySources.length > 0 && (
                      <div className="mt-3.5 pt-3 border-t border-slate-300/35 dark:border-white/10 flex flex-wrap gap-2">
                        {data.summarySources.map((src, idx) => (
                          <button
                            key={`${src.url}-${idx}`}
                            type="button"
                            onClick={(e) => handleResultOpen(e, src.url, src.title)}
                            className="inline-flex items-center gap-1.5 max-w-[230px] px-2.5 py-1 rounded-full bg-white/80 dark:bg-white/10 border border-white/80 dark:border-white/15 hover:border-indigo-400 text-xs text-slate-700 dark:text-slate-200 transition cursor-pointer"
                          >
                            <span className="w-4 h-4 rounded-full bg-indigo-100 dark:bg-indigo-500/30 text-[10px] font-semibold text-indigo-700 dark:text-indigo-200 inline-flex items-center justify-center shrink-0">
                              {getDomainInitial(src.url)}
                            </span>
                            <span className="truncate">{src.title}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* 0.5. E-shop & Product Cards (automatically shown for shopping intent queries like "židle") */}
                {data.productCards && data.productCards.length > 0 && (
                  <section aria-label="Obchody a nabídky">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <button
                        type="button"
                        onClick={() => handleCategorySwitch('shopping')}
                        className="inline-flex items-center gap-1.5 text-[18px] font-semibold text-slate-900 dark:text-white hover:text-[#5B4CE6] dark:hover:text-[#B4ABFF] transition-colors cursor-pointer"
                      >
                        <ShoppingBag className="w-4 h-4 text-[#5B4CE6] dark:text-[#B4ABFF]" />
                        <span>E-shopy a nabídky pro „{query}“</span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCategorySwitch('shopping')}
                        className="text-xs font-medium text-[#5B4CE6] dark:text-[#B4ABFF] hover:underline cursor-pointer"
                      >
                        Zobrazit více
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {data.productCards.slice(0, 8).map((prod) => (
                        <ProductCard key={prod.id} product={prod} onOpen={handleResultOpen} />
                      ))}
                    </div>
                  </section>
                )}

                {/* 1. Featured Lead Result Hero (with photo on right & sub-topic chips) */}
                {featuredResult && (
                  <section
                    aria-label="Hlavní výsledek"
                    className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start"
                  >
                    <div className={featuredHeroImage ? 'md:col-span-7' : 'md:col-span-12'}>
                      <div className="flex items-center gap-2.5 mb-2">
                        <span className="w-8 h-8 rounded-full bg-white/85 dark:bg-white/15 border border-white/80 dark:border-white/15 text-sm font-serif font-semibold text-slate-800 dark:text-white inline-flex items-center justify-center shadow-xs shrink-0">
                          {getDomainInitial(featuredResult.url)}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-slate-800 dark:text-slate-100 truncate">
                            {formatDomain(featuredResult.url)}
                          </div>
                          <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate font-mono-tabular">
                            {featuredResult.displayUrl}
                          </div>
                        </div>
                      </div>

                      <h1 className="mt-1">
                        <button
                          type="button"
                          onClick={(e) => handleResultOpen(e, featuredResult.url, featuredResult.title)}
                          onAuxClick={(e) => {
                            if (e.button === 1) {
                              e.preventDefault();
                              onOpenInNewTab(featuredResult.url);
                            }
                          }}
                          className="text-left text-[24px] font-medium leading-tight text-[#1A4FD8] dark:text-[#81A4FF] hover:underline cursor-pointer"
                        >
                          {featuredResult.title.replace(/\s+[—–-]\s+Wikipedi[ae]$/i, '')}
                        </button>
                      </h1>

                      <p className="mt-2 text-[14.5px] leading-[1.62] text-slate-700 dark:text-slate-200">
                        {featuredResult.snippet}
                      </p>

                      {/* Clickable Sub-topic Chips (Historie, Památky, Doprava, Geografie...) */}
                      {data.relatedQueries && data.relatedQueries.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          {data.relatedQueries.slice(0, 4).map((topic, idx) => (
                            <button
                              key={`${topic}-${idx}`}
                              type="button"
                              onClick={() =>
                                onNavigate(
                                  buildSearchUrl(
                                    topic.toLowerCase().includes(query.toLowerCase())
                                      ? topic
                                      : `${query} ${topic}`,
                                    'all'
                                  )
                                )
                              }
                              className="px-4 py-1.5 rounded-full bg-white/55 hover:bg-white/85 dark:bg-white/10 dark:hover:bg-white/18 border border-slate-400/35 dark:border-white/15 text-[13px] font-medium text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
                            >
                              {topic}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {featuredHeroImage && (
                      <div className="md:col-span-5">
                        <button
                          type="button"
                          onClick={() => openLightbox(data.previewImages || [featuredHeroImage], featuredHeroImage)}
                          className="group block w-full overflow-hidden rounded-2xl shadow-[0_10px_28px_rgba(30,27,75,0.14)] border border-white/70 dark:border-white/15 cursor-pointer"
                        >
                          <img
                            src={featuredHeroImage.thumbnailUrl}
                            alt={featuredHeroImage.title}
                            referrerPolicy="no-referrer"
                            className="w-full aspect-[16/10] object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        </button>
                      </div>
                    )}
                  </section>
                )}

                {/* 2. Horizontal "Zprávy >" 3-Card Section (matching Screenshot 2) */}
                {data.newsCards && data.newsCards.length > 0 && (
                  <section aria-label="Zprávy k tématu">
                    <button
                      type="button"
                      onClick={() => handleCategorySwitch('news')}
                      className="inline-flex items-center gap-1.5 text-[20px] font-semibold tracking-[-0.01em] text-[#1B1D30] dark:text-white hover:text-[#4338CA] dark:hover:text-indigo-300 transition-colors mb-3.5 cursor-pointer"
                    >
                      <span>Zprávy</span>
                      <ChevronRight className="w-5 h-5 text-slate-500" />
                    </button>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {data.newsCards.map((card) => (
                        <button
                          key={card.id}
                          type="button"
                          onClick={(e) => handleResultOpen(e, card.url, card.title)}
                          onAuxClick={(e) => {
                            if (e.button === 1) {
                              e.preventDefault();
                              onOpenInNewTab(card.url);
                            }
                          }}
                          className="group text-left rounded-2xl overflow-hidden bg-white/68 hover:bg-white/88 dark:bg-white/8 dark:hover:bg-white/14 backdrop-blur-xl border border-white/75 dark:border-white/15 shadow-[0_6px_20px_rgba(30,27,75,0.06)] transition-all flex flex-col cursor-pointer"
                        >
                          {card.thumbnailUrl ? (
                            <div className="w-full aspect-[16/10] overflow-hidden bg-slate-200/70 dark:bg-slate-800">
                              <img
                                src={card.thumbnailUrl}
                                alt={card.title}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                              />
                            </div>
                          ) : (
                            <div className="w-full aspect-[16/10] bg-gradient-to-br from-indigo-200/60 to-rose-100/60 dark:from-indigo-950 dark:to-slate-900 flex items-center justify-center">
                              <Newspaper className="w-7 h-7 text-indigo-500/70" />
                            </div>
                          )}

                          <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                            <div className="text-[14px] font-medium leading-snug text-[#1A4FD8] dark:text-[#81A4FF] group-hover:underline line-clamp-3">
                              {card.title}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11.5px] text-slate-600 dark:text-slate-300">
                              <span className="w-4 h-4 rounded bg-indigo-600/15 dark:bg-indigo-400/20 text-[#4338CA] dark:text-indigo-200 text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                                {(card.source[0] || 'Z').toUpperCase()}
                              </span>
                              <span className="font-medium truncate">{card.source}</span>
                              {card.publishedAt && (
                                <span className="text-slate-400 shrink-0">· {card.publishedAt}</span>
                              )}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* 4. Full Live Web Results List */}
                {remainingResults.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 px-1">
                      <span>
                        Zobrazeno <strong>{data.results.length}</strong> relevantních výsledků z celého webu
                        {data.totalEstimate ? ` · ${data.totalEstimate}` : ''}
                      </span>
                      <span className="hidden sm:inline">{data.providerUsed}</span>
                    </div>
                    <ol className="space-y-4">
                      {remainingResults.map((item) => (
                        <li
                          key={item.id}
                          className="group p-4 rounded-2xl bg-white/55 hover:bg-white/80 dark:bg-white/5 dark:hover:bg-white/9 backdrop-blur-md border border-white/65 dark:border-white/10 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
                              <span className="w-5 h-5 rounded-full bg-white/85 dark:bg-white/15 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center shrink-0">
                                {getDomainInitial(item.url)}
                              </span>
                              <span className="font-mono-tabular truncate">{item.displayUrl}</span>
                              <span aria-hidden="true">·</span>
                              <span className="whitespace-nowrap shrink-0">{item.source}</span>
                              {item.publishedAt && (
                                <span className="text-slate-400 font-mono-tabular whitespace-nowrap shrink-0">
                                  · {item.publishedAt}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenInNewTab(item.url)}
                              title="Otevřít v novém panelu Raven"
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10 rounded-lg cursor-pointer shrink-0"
                            >
                              <PlusSquare className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Nový panel</span>
                            </button>
                          </div>

                          <h3 className="mt-1.5">
                            <button
                              type="button"
                              onClick={(e) => handleResultOpen(e, item.url, item.title)}
                              onAuxClick={(e) => {
                                if (e.button === 1) {
                                  e.preventDefault();
                                  onOpenInNewTab(item.url);
                                }
                              }}
                              className="text-left text-[17.5px] font-medium leading-snug text-[#1A4FD8] dark:text-[#81A4FF] hover:underline cursor-pointer"
                            >
                              {item.title}
                            </button>
                          </h3>

                          <p className="mt-1 text-[14px] leading-[1.6] text-slate-700 dark:text-slate-300 line-clamp-3">
                            {item.snippet}
                          </p>
                        </li>
                      ))}
                    </ol>

                    {data.hasMore && (
                      <div className="pt-3 flex flex-col items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void handleLoadMore()}
                          disabled={loadingMore}
                          className="px-6 py-2.5 rounded-full bg-white/85 hover:bg-white dark:bg-white/10 dark:hover:bg-white/18 border border-white/85 dark:border-white/15 text-sm font-medium text-[#4338CA] dark:text-indigo-200 shadow-sm transition-all cursor-pointer disabled:opacity-60"
                        >
                          {loadingMore
                            ? 'Načítám další výsledky z internetu…'
                            : `Načíst další výsledky (stránka ${page + 1})`}
                        </button>
                        <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                          {[1, 2, 3, 4, 5].map((pNum) => (
                            <span
                              key={pNum}
                              className={`w-7 h-7 rounded-full inline-flex items-center justify-center font-medium ${
                                pNum <= page
                                  ? 'bg-[#4338CA] text-white'
                                  : 'bg-white/60 dark:bg-white/8 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {pNum}
                            </span>
                          ))}
                          <span className="ml-1 text-[11px] opacity-80">… miliony výsledků</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Right Column: Frosted Glass Knowledge Panel Card (matching Screenshot 2) */}
              {data.knowledgePanel && (
                <aside
                  aria-label={`Informační karta: ${data.knowledgePanel.title}`}
                  className="lg:col-span-4 rounded-3xl p-5 bg-white/62 dark:bg-white/7 backdrop-blur-xl border border-white/75 dark:border-white/15 shadow-[0_12px_32px_rgba(30,27,75,0.07)] sticky top-[130px]"
                >
                  <div className="mb-3.5">
                    <h2 className="text-[26px] font-semibold tracking-[-0.02em] text-[#1B1D30] dark:text-white leading-tight">
                      {data.knowledgePanel.title}
                    </h2>
                    {data.knowledgePanel.subtitle && (
                      <p className="mt-0.5 text-[13.5px] text-slate-600 dark:text-slate-300">
                        {data.knowledgePanel.subtitle}
                      </p>
                    )}
                  </div>

                  {data.knowledgePanel.imageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        if (data.previewImages?.length) {
                          const match =
                            data.previewImages.find(
                              (img) => img.thumbnailUrl === data.knowledgePanel?.imageUrl
                            ) || data.previewImages[0];
                          openLightbox(data.previewImages, match);
                        }
                      }}
                      className="block w-full mb-4 overflow-hidden rounded-2xl shadow-sm border border-white/70 dark:border-white/15 cursor-pointer"
                    >
                      <img
                        src={data.knowledgePanel.imageUrl}
                        alt={data.knowledgePanel.title}
                        referrerPolicy="no-referrer"
                        className="w-full aspect-[16/10] object-cover hover:scale-[1.02] transition-transform duration-300"
                      />
                    </button>
                  )}

                  <p className="text-[13.5px] leading-[1.62] text-slate-700 dark:text-slate-200">
                    {data.knowledgePanel.description}
                  </p>

                  {data.knowledgePanel.wikiUrl && (
                    <button
                      type="button"
                      onClick={(e) =>
                        handleResultOpen(
                          e,
                          data.knowledgePanel!.wikiUrl!,
                          `${data.knowledgePanel!.title} — Wikipedie`
                        )
                      }
                      className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#1B1D30] dark:text-indigo-200 hover:text-[#4338CA] dark:hover:text-white cursor-pointer"
                    >
                      <span>Více na Wikipedii</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}

                  {data.knowledgePanel.facts.length > 0 && (
                    <dl className="mt-4 pt-4 border-t border-slate-400/25 dark:border-white/12 space-y-2.5 text-[13.5px]">
                      {data.knowledgePanel.facts.map((fact, idx) => (
                        <div key={idx} className="flex items-start gap-2.5">
                          {getFactIcon(fact.label)}
                          <div>
                            <dt className="inline font-semibold text-[#1B1D30] dark:text-white">
                              {fact.label}:{' '}
                            </dt>
                            <dd className="inline text-slate-700 dark:text-slate-300">
                              {fact.value}
                            </dd>
                          </div>
                        </div>
                      ))}
                    </dl>
                  )}
                </aside>
              )}
            </div>
          )}

          {/* Categories: VIDEOS / NEWS / SHOPPING / WEB */}
          {!loading &&
            !error &&
            data &&
            (category === 'videos' ||
              category === 'news' ||
              category === 'shopping' ||
              category === 'web') && (
              <div className="max-w-[820px] space-y-5">
                {data.summary && category !== 'web' && settings.showAiOverview !== false && (
                  <section className="p-5 rounded-3xl bg-white/70 dark:bg-white/7 backdrop-blur-xl border border-white/75 dark:border-white/15">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#4338CA] dark:text-indigo-300 mb-2">
                      {category === 'shopping' ? (
                        <ShoppingBag className="w-4 h-4" />
                      ) : category === 'videos' ? (
                        <PlayCircle className="w-4 h-4" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      <span>{data.summaryTitle || 'Raven AI přehled'}</span>
                    </div>
                    <p className="text-[14.5px] leading-[1.65] text-slate-800 dark:text-slate-100">
                      {data.summary}
                    </p>
                  </section>
                )}

                {category === 'shopping' && data.productCards && data.productCards.length > 0 && (
                  <section aria-label="Obchody a produkty">
                    <h2 className="text-[16px] font-semibold mb-3 inline-flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-[#5B4CE6] dark:text-[#B4ABFF]" />
                      Nabídky a české e-shopy
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                      {data.productCards.map((prod) => (
                        <ProductCard key={prod.id} product={prod} onOpen={handleResultOpen} />
                      ))}
                    </div>
                  </section>
                )}

                {data.results.length === 0 ? (
                  <div className="p-8 rounded-3xl bg-white/65 dark:bg-white/7 border border-white/70 dark:border-white/15 text-center">
                    <p className="text-sm font-medium">
                      Pro dotaz „{query}“ nebyly nalezeny žádné výsledky.
                    </p>
                  </div>
                ) : (
                  <>
                    <ol className="space-y-4">
                      {data.results.map((item) => (
                        <li
                          key={item.id}
                          className="group p-4 rounded-2xl bg-white/60 hover:bg-white/82 dark:bg-white/6 dark:hover:bg-white/10 backdrop-blur-md border border-white/70 dark:border-white/12 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
                              <span className="w-5 h-5 rounded-full bg-white/90 dark:bg-white/15 text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                                {getDomainInitial(item.url)}
                              </span>
                              <span className="font-mono-tabular truncate">{item.displayUrl}</span>
                              <span aria-hidden="true">·</span>
                              <span className="whitespace-nowrap shrink-0">{item.source}</span>
                              {item.publishedAt && (
                                <span className="text-slate-400 font-mono-tabular whitespace-nowrap shrink-0">
                                  · {item.publishedAt}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenInNewTab(item.url)}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10 rounded-lg cursor-pointer shrink-0"
                            >
                              <PlusSquare className="w-3.5 h-3.5" />
                              Nový panel
                            </button>
                          </div>

                          <h3 className="mt-1.5">
                            <button
                              type="button"
                              onClick={(e) => handleResultOpen(e, item.url, item.title)}
                              onAuxClick={(e) => {
                                if (e.button === 1) {
                                  e.preventDefault();
                                  onOpenInNewTab(item.url);
                                }
                              }}
                              className="text-left text-[18px] font-medium leading-snug text-[#1A4FD8] dark:text-[#81A4FF] hover:underline cursor-pointer"
                            >
                              {item.title}
                            </button>
                          </h3>

                          <p className="mt-1 text-[14px] leading-[1.6] text-slate-700 dark:text-slate-300 line-clamp-3">
                            {item.snippet}
                          </p>
                        </li>
                      ))}
                    </ol>
                    {category === 'web' && data.hasMore && (
                      <div className="pt-2 flex justify-center">
                        <button
                          type="button"
                          onClick={() => void handleLoadMore()}
                          disabled={loadingMore}
                          className="px-6 py-2.5 rounded-full bg-white/80 hover:bg-white dark:bg-white/10 dark:hover:bg-white/18 border border-white/80 dark:border-white/15 text-sm font-medium text-[#4338CA] dark:text-indigo-200 shadow-sm transition-all cursor-pointer disabled:opacity-60"
                        >
                          {loadingMore ? 'Načítám další výsledky…' : 'Načíst další výsledky z webu'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

          {/* Category: IMAGES (Expanded 40-photo gallery + In-App Lightbox) */}
          {!loading && !error && data && category === 'images' && (
            <div>
              {!data.images || data.images.length === 0 ? (
                <div className="max-w-[640px] p-8 rounded-3xl bg-white/65 dark:bg-white/7 border border-white/75 dark:border-white/15 text-center">
                  <p className="text-sm font-medium">
                    Nebyly nalezeny žádné obrázky pro „{query}“.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
                  {data.images.map((img) => (
                    <ImageTile
                      key={img.id}
                      image={img}
                      onSelect={(clicked) => openLightbox(data.images!, clicked)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Category: MAPS */}
          {!loading && !error && data && category === 'maps' && (
            <div>
              {!data.maps || data.maps.length === 0 ? (
                <div className="max-w-[640px] p-8 rounded-3xl bg-white/65 dark:bg-white/7 border border-white/75 dark:border-white/15 text-center">
                  <p className="text-sm font-medium">
                    Nebylo nalezeno žádné místo pro „{query}“.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <ul className="lg:col-span-5 space-y-2.5">
                    {data.maps.map((place) => {
                      const active = selectedMapPlace?.id === place.id;
                      return (
                        <li key={place.id}>
                          <div
                            className={`p-4 rounded-2xl border backdrop-blur-md transition-colors ${
                              active
                                ? 'bg-white/85 dark:bg-white/12 border-indigo-500/70 shadow-sm'
                                : 'bg-white/60 dark:bg-white/6 border-white/70 dark:border-white/12 hover:bg-white/75'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedMapPlace(place)}
                              className="w-full text-left cursor-pointer"
                            >
                              <div className="text-sm font-semibold">{place.name}</div>
                              <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                {place.displayName}
                              </div>
                              <div className="mt-2 text-[11px] font-mono-tabular text-slate-500">
                                {place.lat.toFixed(4)}, {place.lon.toFixed(4)}
                                {place.category ? ` · ${place.category}` : ''}
                              </div>
                            </button>
                            <div className="mt-3 pt-2.5 border-t border-slate-300/30 dark:border-white/10 flex items-center gap-4 text-xs">
                              <button
                                type="button"
                                onClick={() => onNavigate(place.googleMapsUrl, `Mapa: ${place.name}`)}
                                className="text-[#4338CA] dark:text-indigo-300 font-medium hover:underline cursor-pointer"
                              >
                                Otevřít v panelu Raven
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenInNewTab(place.osmUrl)}
                                className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                              >
                                Nový panel
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {selectedMapPlace && (
                    <div className="lg:col-span-7 rounded-3xl overflow-hidden bg-white/80 dark:bg-[#15192E] border border-white/75 dark:border-white/15 shadow-lg sticky top-[130px]">
                      <div className="px-4 py-3 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{selectedMapPlace.name}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            Interaktivní mapa OpenStreetMap
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenInNewTab(selectedMapPlace.googleMapsUrl)}
                          className="px-3 py-1.5 text-xs font-medium rounded-full bg-[#4338CA] text-white hover:bg-[#3730A3] whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          Otevřít v novém panelu
                          <Compass className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="relative w-full h-[460px] bg-slate-100 dark:bg-slate-900">
                        <iframe
                          key={selectedMapPlace.id}
                          title={`Mapa: ${selectedMapPlace.name}`}
                          src={buildOsmEmbedUrl(selectedMapPlace)}
                          className="w-full h-full border-0 relative z-10"
                          loading="eager"
                          referrerPolicy="strict-origin-when-cross-origin"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* In-App Image Lightbox Modal */}
      {activeLightboxImage && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Náhled obrázku: ${activeLightboxImage.title}`}
          onClick={() => setLightboxIndex(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[960px] max-h-[90vh] flex flex-col rounded-3xl overflow-hidden bg-white dark:bg-[#15192E] border border-white/20 shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {activeLightboxImage.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  {activeLightboxImage.source}
                  {activeLightboxImage.width && activeLightboxImage.height
                    ? ` · ${activeLightboxImage.width}×${activeLightboxImage.height}`
                    : ''}
                  {` · ${lightboxIndex + 1} / ${lightboxList.length}`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Zavřít náhled obrázku"
                className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative flex-1 min-h-[300px] max-h-[68vh] bg-[#0B0F17] flex items-center justify-center p-4 overflow-hidden">
              {lightboxList.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex((lightboxIndex - 1 + lightboxList.length) % lightboxList.length)
                  }
                  aria-label="Předchozí obrázek"
                  className="absolute left-3 z-10 w-10 h-10 rounded-full bg-slate-900/75 hover:bg-slate-800 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <img
                key={activeLightboxImage.id}
                src={
                  activeLightboxImage.width && activeLightboxImage.width > 1400
                    ? activeLightboxImage.thumbnailUrl
                    : activeLightboxImage.imageUrl
                }
                alt={activeLightboxImage.title}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[62vh] object-contain rounded-lg"
              />

              {lightboxList.length > 1 && (
                <button
                  type="button"
                  onClick={() => setLightboxIndex((lightboxIndex + 1) % lightboxList.length)}
                  aria-label="Další obrázek"
                  className="absolute right-3 z-10 w-10 h-10 rounded-full bg-slate-900/75 hover:bg-slate-800 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-[#101325]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLightboxIndex(null);
                    onNavigate(activeLightboxImage.sourceUrl, activeLightboxImage.title);
                  }}
                  className="px-4 py-2 text-xs font-medium rounded-full bg-[#4338CA] text-white hover:bg-[#3730A3] transition-colors cursor-pointer"
                >
                  Otevřít zdroj v panelu Raven
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInNewTab(activeLightboxImage.sourceUrl)}
                  className="px-3.5 py-2 text-xs font-medium rounded-full bg-white dark:bg-white/10 border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PlusSquare className="w-3.5 h-3.5" />
                  Nový panel
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLightboxIndex(null);
                  onNavigate(activeLightboxImage.imageUrl, activeLightboxImage.title);
                }}
                className="text-xs text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-300 inline-flex items-center gap-1 cursor-pointer"
              >
                Zobrazit obrázek v panelu
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
