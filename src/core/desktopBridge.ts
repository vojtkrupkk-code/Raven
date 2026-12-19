import type {
  NeutralNewsCategory,
  NeutralNewsResponse,
  SearchCategory,
  SearchResponse,
  WebSearchResult,
} from './types';

export interface DesktopRuntimeInfo {
  platform: string;
  arch: string;
  appVersion: string;
  electronVersion: string;
  chromiumVersion: string;
  downloadsPath: string;
  osEncryptionAvailable: boolean;
  providers: Record<string, boolean>;
}

export interface RavenChatMessagePayload {
  role: 'user' | 'assistant';
  text: string;
}

export interface RavenTranslationPayload {
  translatedText: string;
  detectedLanguageCode: string;
  detectedLanguageName: string;
  alternatives: string[];
  pronunciation?: string;
  usageNote?: string;
}

export interface RavenDesktopAPI {
  isDesktop: true;
  getRuntimeInfo(): Promise<DesktopRuntimeInfo>;
  minimizeWindow(): Promise<void>;
  toggleMaximizeWindow(): Promise<boolean>;
  closeWindow(): Promise<void>;
  isWindowMaximized(): Promise<boolean>;
  setTheme(theme: 'light' | 'dark' | 'system'): Promise<void>;
  showWebTab(payload: { tabId: string; url: string; isAnonymous: boolean }): Promise<void>;
  hideWebTab(): Promise<void>;
  setWebViewportBounds(bounds: { x: number; y: number; width: number; height: number }): Promise<void>;
  tabGoBack(tabId: string): Promise<boolean>;
  tabGoForward(tabId: string): Promise<boolean>;
  tabReload(tabId: string): Promise<void>;
  tabClose(tabId: string): Promise<void>;
  updatePrivacyConfig(config: {
    blockTrackers?: boolean;
    blockPopups?: boolean;
    permissions?: {
      location: 'ask' | 'block' | 'allow';
      camera: 'ask' | 'block' | 'allow';
      microphone: 'ask' | 'block' | 'allow';
      notifications: 'ask' | 'block' | 'allow';
      popups: 'block' | 'allow';
    };
  }): Promise<void>;
  clearBrowsingData(): Promise<void>;
  showDownloadInFolder(downloadId: string): Promise<boolean>;
  search(payload: {
    query: string;
    category: string;
    engine: string;
    page?: number;
  }): Promise<SearchResponse>;
  suggest(query: string): Promise<Array<{ text: string; source: 'live' | 'wikipedia' }>>;
  chatAi?: (messages: RavenChatMessagePayload[]) => Promise<{ reply: string }>;
  translate?: (payload: {
    text: string;
    sourceLang: string;
    targetLang: string;
  }) => Promise<RavenTranslationPayload>;
  loadPersistedState(): Promise<unknown>;
  savePersistedState(state: unknown): Promise<boolean>;
  onWindowMaximized(cb: (maximized: boolean) => void): () => void;
  onTrackerBlocked(cb: (info: { url: string; isAnonymous: boolean }) => void): () => void;
  onTabStateChanged(
    cb: (state: {
      tabId: string;
      url: string;
      title: string;
      canGoBack: boolean;
      canGoForward: boolean;
      isLoading: boolean;
    }) => void
  ): () => void;
  onTabTitleUpdated(cb: (info: { tabId: string; url: string; title: string }) => void): () => void;
  onOpenNewTabRequested(cb: (info: { url: string; isAnonymous: boolean }) => void): () => void;
  onDownloadUpdated(
    cb: (item: {
      id: string;
      filename: string;
      url: string;
      sizeBytes: number;
      receivedBytes: number;
      status: 'in_progress' | 'completed' | 'cancelled';
      startedAt: number;
      mimeType: string;
      hasLocalFile: boolean;
    }) => void
  ): () => void;
}

declare global {
  interface Window {
    ravenDesktop?: RavenDesktopAPI;
    __RAVEN_API_BASE__?: string;
  }
}

const DEFAULT_CLOUD_API_BASE =
  'https://ais-pre-amenigx4nfirgwptbkc6mo-204048031725.europe-west2.run.app';

export function getDesktopBridge(): RavenDesktopAPI | null {
  if (typeof window === 'undefined') return null;
  return window.ravenDesktop ?? null;
}

export function isElectronDesktop(): boolean {
  return getDesktopBridge() !== null;
}

export function isLocalInstalledApp(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'file:';
}

export function getRavenApiBase(): string {
  if (typeof window === 'undefined') return '';
  if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
    return '';
  }
  if (window.__RAVEN_API_BASE__) {
    return window.__RAVEN_API_BASE__.replace(/\/$/, '');
  }
  try {
    const stored = window.localStorage.getItem('raven.apiBase');
    if (stored && /^https?:\/\//i.test(stored)) {
      return stored.replace(/\/$/, '');
    }
  } catch {
    // ignore
  }
  return DEFAULT_CLOUD_API_BASE;
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#039;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}

/**
 * Multi-source public CORS fallback when running offline from the Raven backend (standalone file:// mode).
 * Searches real multi-domain web portals (DuckDuckGo, Reddit, GitHub, Hacker News, StackOverflow, Wikimedia)
 * and caps Wikipedia so results are NEVER Wikipedia-only.
 */
async function runDirectPublicSearch(
  query: string,
  category: SearchCategory,
  signal?: AbortSignal
): Promise<SearchResponse> {
  const started = performance.now();

  if (category === 'maps') {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
        query
      )}&limit=8&accept-language=cs,en`,
      { signal }
    );
    const rows = res.ok
      ? ((await res.json()) as Array<{
          display_name: string;
          lat: string;
          lon: string;
          type?: string;
          category?: string;
          boundingbox?: [string, string, string, string];
        }>)
      : [];
    const maps = rows.map((r, idx) => ({
      id: `osm-${idx}-${r.lat}-${r.lon}`,
      name: r.display_name.split(',')[0] || r.display_name,
      displayName: r.display_name,
      lat: Number(r.lat),
      lon: Number(r.lon),
      category: r.type || r.category || 'místo',
      osmUrl: `https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lon}#map=14/${r.lat}/${r.lon}`,
      googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lon}`,
      boundingBox: r.boundingbox
        ? ([
            Number(r.boundingbox[0]),
            Number(r.boundingbox[1]),
            Number(r.boundingbox[2]),
            Number(r.boundingbox[3]),
          ] as [number, number, number, number])
        : undefined,
    }));
    return {
      query,
      category,
      providerUsed: 'OpenStreetMap Nominatim',
      elapsedMs: Math.round(performance.now() - started),
      results: [],
      images: [],
      maps,
    };
  }

  if (category === 'images') {
    const [commonsRes, csImgRes, enImgRes] = await Promise.all([
      fetch(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
          query
        )}&gsrnamespace=6&gsrlimit=36&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=640&format=json&origin=*`,
        { signal }
      ).catch(() => null),
      fetch(
        `https://cs.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
          query
        )}&gsrlimit=16&prop=pageimages|info&inprop=url&piprop=thumbnail|original&pithumbsize=640&format=json&origin=*`,
        { signal }
      ).catch(() => null),
      fetch(
        `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
          query
        )}&gsrlimit=16&prop=pageimages|info&inprop=url&piprop=thumbnail|original&pithumbsize=640&format=json&origin=*`,
        { signal }
      ).catch(() => null),
    ]);

    const images: NonNullable<SearchResponse['images']> = [];
    const seen = new Set<string>();

    const parseWikiImgs = async (res: Response | null, lang: 'cs' | 'en') => {
      if (!res || !res.ok) return;
      const json = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              pageid: number;
              title: string;
              fullurl?: string;
              thumbnail?: { source: string; width?: number; height?: number };
              original?: { source: string; width?: number; height?: number };
            }
          >;
        };
      };
      for (const page of Object.values(json.query?.pages || {})) {
        const thumb = page.thumbnail?.source;
        const orig = page.original?.source || thumb;
        if (!thumb || !orig || seen.has(orig)) continue;
        seen.add(orig);
        images.push({
          id: `wpimg-${lang}-${page.pageid}`,
          title: page.title,
          thumbnailUrl: thumb,
          imageUrl: orig,
          sourceUrl:
            page.fullurl ||
            `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
          source: lang === 'cs' ? 'Wikipedie (CZ)' : 'Wikipedia (EN)',
          width: page.original?.width || page.thumbnail?.width,
          height: page.original?.height || page.thumbnail?.height,
        });
      }
    };

    await Promise.all([parseWikiImgs(csImgRes, 'cs'), parseWikiImgs(enImgRes, 'en')]);

    if (commonsRes && commonsRes.ok) {
      const json = (await commonsRes.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              imageinfo?: Array<{
                thumburl?: string;
                url?: string;
                descriptionurl?: string;
                width?: number;
                height?: number;
                mime?: string;
              }>;
            }
          >;
        };
      };
      const pages = Object.values(json.query?.pages || {});
      pages.forEach((p, idx) => {
        const info = p.imageinfo?.[0];
        if (!info?.url || seen.has(info.url)) return;
        if (info.mime && !info.mime.startsWith('image/')) return;
        seen.add(info.url);
        images.push({
          id: `wm-${idx}-${p.title || idx}`,
          title: (p.title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' '),
          thumbnailUrl: info.thumburl || info.url,
          imageUrl: info.url,
          sourceUrl: info.descriptionurl || info.url,
          source: 'Wikimedia Commons',
          width: info.width,
          height: info.height,
        });
      });
    }

    return {
      query,
      category,
      providerUsed: 'Wikimedia Commons + Web Obrázky',
      elapsedMs: Math.round(performance.now() - started),
      results: [],
      images: images.slice(0, 36),
      maps: [],
    };
  }

  // Multi-source real web APIs with CORS enabled (never Wikipedia-only!)
  const [ddgRes, hnRes, redditRes, ghRes, csWikiRes, extractRes] = await Promise.all([
    fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
      { signal }
    ).catch(() => null),
    fetch(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=6`,
      { signal }
    ).catch(() => null),
    fetch(
      `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&limit=6&sort=relevance`,
      { signal }
    ).catch(() => null),
    fetch(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=4&sort=stars`,
      { signal }
    ).catch(() => null),
    fetch(
      `https://cs.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        query
      )}&srlimit=2&utf8=1&format=json&origin=*`,
      { signal }
    ).catch(() => null),
    fetch(
      `https://cs.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        query
      )}&gsrlimit=1&prop=extracts&exintro=1&explaintext=1&exsentences=3&format=json&origin=*`,
      { signal }
    ).catch(() => null),
  ]);

  const results: WebSearchResult[] = [];
  const seenUrls = new Set<string>();
  const pushItem = (item: WebSearchResult) => {
    const key = item.url.toLowerCase();
    if (seenUrls.has(key)) return;
    seenUrls.add(key);
    results.push(item);
  };

  // Direct Czech & global full-web portals right at hand
  const portalLinks: WebSearchResult[] = [
    {
      id: `portal-google-${query}`,
      title: `${query} — Vyhledávání Google (celý internet)`,
      url: `https://www.google.com/search?q=${encodeURIComponent(query)}&hl=cs`,
      displayUrl: 'google.com › search',
      snippet: `Otevřít živé výsledky vyhledávání Google napříč miliardami webových stránek pro dotaz „${query}“.`,
      source: 'google.com',
    },
    {
      id: `portal-seznam-${query}`,
      title: `${query} — Vyhledávání Seznam.cz`,
      url: `https://search.seznam.cz/?q=${encodeURIComponent(query)}`,
      displayUrl: 'search.seznam.cz',
      snippet: `České webové stránky, firmy, články a recenze k dotazu „${query}“ na Seznam.cz.`,
      source: 'search.seznam.cz',
    },
  ];

  let summary: string | undefined;

  if (ddgRes && ddgRes.ok) {
    try {
      const ddg = (await ddgRes.json()) as {
        Heading?: string;
        AbstractText?: string;
        AbstractURL?: string;
        RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
      };
      if (ddg.AbstractText) summary = ddg.AbstractText;
      if (ddg.AbstractURL && ddg.Heading) {
        pushItem({
          id: `ddg-main-${ddg.AbstractURL}`,
          title: ddg.Heading,
          url: ddg.AbstractURL,
          displayUrl: formatHost(ddg.AbstractURL),
          snippet: ddg.AbstractText || `Hlavní přehled pro „${query}“.`,
          source: formatHost(ddg.AbstractURL),
        });
      }
      for (const topic of (ddg.RelatedTopics || []).slice(0, 5)) {
        if (topic.FirstURL && topic.Text) {
          pushItem({
            id: `ddg-rel-${topic.FirstURL}`,
            title: topic.Text.split(' - ')[0]?.slice(0, 80) || topic.Text.slice(0, 80),
            url: topic.FirstURL,
            displayUrl: formatHost(topic.FirstURL),
            snippet: topic.Text,
            source: formatHost(topic.FirstURL),
          });
        }
      }
    } catch {
      // ignore
    }
  }

  if (hnRes && hnRes.ok) {
    try {
      const hn = (await hnRes.json()) as {
        hits?: Array<{ objectID: string; title?: string; url?: string; points?: number; created_at?: string }>;
      };
      for (const hit of hn.hits || []) {
        if (!hit.title || !hit.url) continue;
        pushItem({
          id: `hn-${hit.objectID}`,
          title: hit.title,
          url: hit.url,
          displayUrl: formatHost(hit.url),
          snippet: `Webový článek a diskuze (${hit.points || 0} bodů) na doméně ${formatHost(hit.url)}.`,
          source: formatHost(hit.url),
          publishedAt: hit.created_at?.slice(0, 10),
        });
      }
    } catch {
      // ignore
    }
  }

  if (redditRes && redditRes.ok) {
    try {
      const reddit = (await redditRes.json()) as {
        data?: {
          children?: Array<{
            data?: {
              id: string;
              title?: string;
              url?: string;
              permalink?: string;
              subreddit_name_prefixed?: string;
              selftext?: string;
            };
          }>;
        };
      };
      for (const child of reddit.data?.children || []) {
        const p = child.data;
        if (!p?.title || !p.permalink) continue;
        const target = `https://www.reddit.com${p.permalink}`;
        pushItem({
          id: `reddit-${p.id}`,
          title: p.title,
          url: target,
          displayUrl: `reddit.com › ${p.subreddit_name_prefixed || 'r/all'}`,
          snippet: p.selftext?.slice(0, 180) || `Komunitní diskuze v ${p.subreddit_name_prefixed || 'Reddit'} k tématu „${query}“.`,
          source: 'reddit.com',
        });
      }
    } catch {
      // ignore
    }
  }

  if (ghRes && ghRes.ok) {
    try {
      const gh = (await ghRes.json()) as {
        items?: Array<{ id: number; full_name: string; html_url: string; description?: string; stargazers_count?: number }>;
      };
      for (const repo of gh.items || []) {
        pushItem({
          id: `gh-${repo.id}`,
          title: `${repo.full_name} — GitHub`,
          url: repo.html_url,
          displayUrl: `github.com › ${repo.full_name}`,
          snippet: repo.description || `Open-source projekt (${repo.stargazers_count || 0} hvězdiček) na GitHubu.`,
          source: 'github.com',
        });
      }
    } catch {
      // ignore
    }
  }

  if (csWikiRes && csWikiRes.ok) {
    try {
      const data = (await csWikiRes.json()) as {
        query?: { search?: Array<{ title: string; snippet: string; timestamp?: string }> };
      };
      const first = data.query?.search?.[0];
      if (first) {
        const slug = encodeURIComponent(first.title.replace(/ /g, '_'));
        pushItem({
          id: `wiki-cs-0-${slug}`,
          title: `${first.title} — Wikipedie`,
          url: `https://cs.wikipedia.org/wiki/${slug}`,
          displayUrl: `cs.wikipedia.org › wiki › ${first.title}`,
          snippet: stripHtmlTags(first.snippet || ''),
          source: 'cs.wikipedia.org',
          publishedAt: first.timestamp ? first.timestamp.slice(0, 10) : undefined,
        });
      }
    } catch {
      // ignore
    }
  }

  if (!summary && extractRes && extractRes.ok) {
    try {
      const json = (await extractRes.json()) as {
        query?: { pages?: Record<string, { extract?: string }> };
      };
      const first = Object.values(json.query?.pages || {})[0];
      if (first?.extract && first.extract.length > 40) {
        summary = first.extract.replace(/\s+/g, ' ').trim();
      }
    } catch {
      // ignore
    }
  }

  if (category === 'videos') {
    portalLinks.unshift({
      id: `yt-${query}`,
      title: `Videa „${query}“ na YouTube`,
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      displayUrl: 'youtube.com › results',
      snippet: `Otevřít reálné vyhledávání videí na youtube.com pro dotaz „${query}“.`,
      source: 'youtube.com',
    });
  } else if (category === 'shopping') {
    portalLinks.unshift(
      {
        id: `shop-heureka-${query}`,
        title: `${query} — Srovnání cen na Heureka.cz`,
        url: `https://www.heureka.cz/?h%5Bfraze%5D=${encodeURIComponent(query)}`,
        displayUrl: 'heureka.cz › vyhledávání',
        snippet: `Porovnejte ceny a recenze pro „${query}“ v českých e-shopech.`,
        source: 'heureka.cz',
      },
      {
        id: `shop-alza-${query}`,
        title: `${query} — Nabídka na Alza.cz`,
        url: `https://www.alza.cz/search.htm?exps=${encodeURIComponent(query)}`,
        displayUrl: 'alza.cz › vyhledávání',
        snippet: `Produkty, recenze a ceny pro „${query}“ na Alza.cz.`,
        source: 'alza.cz',
      }
    );
  }

  const finalResults = [...portalLinks, ...results];

  return {
    query,
    category,
    providerUsed: 'Raven Multi-Web (přímé připojení)',
    elapsedMs: Math.round(performance.now() - started),
    summary,
    summaryTitle: summary ? 'Rychlý přehled' : undefined,
    results: finalResults,
    images: [],
    maps: [],
    page: 1,
    hasMore: false,
  };
}

const CLIENT_SEARCH_CACHE_TTL_MS = 2 * 60 * 1000;
const clientSearchCache = new Map<string, { expiresAt: number; data: SearchResponse }>();

export async function runLiveSearch(
  query: string,
  category: SearchCategory,
  engine: 'hybrid' | 'wikipedia',
  signal?: AbortSignal,
  page = 1,
  skipAi = false
): Promise<SearchResponse> {
  const cacheKey = `${category}:${engine}:p${page}:${skipAi ? 'fast' : 'full'}:${query.trim().toLowerCase()}`;
  const cached = clientSearchCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return { ...cached.data, elapsedMs: 1 };
  }

  const desktop = getDesktopBridge();
  if (desktop) {
    const res = await desktop.search({ query, category, engine, page });
    clientSearchCache.set(cacheKey, { expiresAt: Date.now() + CLIENT_SEARCH_CACHE_TTL_MS, data: res });
    return res;
  }

  const apiBase = getRavenApiBase();
  const endpoint = `${apiBase}/api/search?q=${encodeURIComponent(query)}&category=${encodeURIComponent(
    category
  )}&engine=${encodeURIComponent(engine)}&page=${encodeURIComponent(String(page))}${
    skipAi ? '&ai=0' : ''
  }`;

  try {
    const res = await fetch(endpoint, { signal });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as SearchResponse;
      if (clientSearchCache.size >= 60) {
        const oldest = clientSearchCache.keys().next().value;
        if (oldest) clientSearchCache.delete(oldest);
      }
      clientSearchCache.set(cacheKey, { expiresAt: Date.now() + CLIENT_SEARCH_CACHE_TTL_MS, data });
      return data;
    }
    if (!isLocalInstalledApp()) {
      const body = contentType.includes('application/json') ? await res.json() : null;
      throw new Error(body?.error || 'Chyba vyhledávacího API.');
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    if (!isLocalInstalledApp()) throw err;
  }

  return runDirectPublicSearch(query, category, signal);
}

export interface SearchAiOverviewClientResponse {
  summary?: string;
  summaryTitle?: string;
  summaryPoints?: string[];
  summarySources?: SearchResponse['summarySources'];
  relatedQueries?: string[];
  subtitle?: string;
  facts?: Array<{ label: string; value: string }>;
  elapsedMs?: number;
}

export async function fetchSearchAiOverviewClient(
  query: string,
  category: SearchCategory,
  sources: WebSearchResult[],
  signal?: AbortSignal
): Promise<SearchAiOverviewClientResponse | null> {
  const apiBase = getRavenApiBase();
  try {
    const res = await fetch(`${apiBase}/api/search/ai-overview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query,
        category,
        sources: sources.slice(0, 10).map((s) => ({
          title: s.title,
          url: s.url,
          displayUrl: s.displayUrl,
          snippet: s.snippet,
          source: s.source,
        })),
      }),
      signal,
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    return (await res.json()) as SearchAiOverviewClientResponse;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    return null;
  }
}

export async function fetchLiveSuggestionsClient(
  query: string,
  signal?: AbortSignal
): Promise<Array<{ text: string; source: 'live' | 'wikipedia' }>> {
  const desktop = getDesktopBridge();
  if (desktop) {
    return desktop.suggest(query);
  }

  const apiBase = getRavenApiBase();
  try {
    const res = await fetch(`${apiBase}/api/suggest?q=${encodeURIComponent(query)}`, { signal });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as {
        suggestions?: Array<{ text: string; source: 'live' | 'wikipedia' }>;
      };
      return data.suggestions || [];
    }
  } catch {
    // fallback below
  }

  try {
    const res = await fetch(
      `https://cs.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        query
      )}&limit=6&format=json&origin=*`,
      { signal }
    );
    if (!res.ok) return [];
    const payload = (await res.json()) as [string, string[]];
    return (payload[1] || []).map((text) => ({ text, source: 'wikipedia' as const }));
  } catch {
    return [];
  }
}

const IDENTITY_CHECK_RE =
  /(kdo\s+(t[eě]|v[aá]s)\s+(vytvo[rř]il|vyvinul|ud[eě]lal|naprogramoval|postavil|vlastn[ií])|kdo\s+za\s+tebou\s+stoj[ií]|jak[yý]\s+jsi\s+(model|ai|syst[eé]m)|who\s+(created|made|built|developed)\s+you|jsi\s+(gemini|google|chatgpt|openai))/i;

export type RavenAiChatMode = 'fast' | 'smart';

export async function callRavenAiChat(
  messages: RavenChatMessagePayload[],
  mode: RavenAiChatMode = 'fast'
): Promise<{ reply: string }> {
  const desktop = getDesktopBridge();
  if (desktop?.chatAi) {
    return desktop.chatAi(messages);
  }

  const apiBase = getRavenApiBase();
  try {
    const res = await fetch(`${apiBase}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, mode }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await res.json()) as { reply?: string; error?: string };
      if (res.ok && data.reply) {
        return { reply: data.reply };
      }
      throw new Error(data.error || 'Nepodařilo se získat odpověď od Raven AI.');
    }
    throw new Error('Raven AI server momentálně není dostupný.');
  } catch (err) {
    const latestUser = [...messages].reverse().find((m) => m.role === 'user')?.text || '';
    if (isLocalInstalledApp()) {
      if (IDENTITY_CHECK_RE.test(latestUser)) {
        return {
          reply:
            'Vytvořil mě Tým ze společnosti Raven. Jsem Raven AI, chytrý asistent přímo v prohlížeči Raven.',
        };
      }
      throw new Error(
        'Raven AI vyžaduje aktivní připojení k Raven serveru. Otevřete Raven přes webovou aplikaci nebo publikujte aplikaci pro plnou online synchronizaci.'
      );
    }
    throw err instanceof Error ? err : new Error('Raven AI momentálně neodpovídá.');
  }
}

export async function streamRavenAiChat(
  messages: RavenChatMessagePayload[],
  mode: RavenAiChatMode,
  onDelta: (chunk: string) => void,
  signal?: AbortSignal
): Promise<string> {
  const desktop = getDesktopBridge();
  if (desktop?.chatAi) {
    const data = await desktop.chatAi(messages);
    onDelta(data.reply);
    return data.reply;
  }

  const apiBase = getRavenApiBase();
  const res = await fetch(`${apiBase}/api/ai/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, mode }),
    signal,
  });

  const ct = res.headers.get('content-type') || '';
  if (!res.ok || !res.body || !ct.includes('text/event-stream')) {
    const fallback = await callRavenAiChat(messages, mode);
    onDelta(fallback.reply);
    return fallback.reply;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex: number;
    while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
      const rawEvent = buffer.slice(0, sepIndex).trim();
      buffer = buffer.slice(sepIndex + 2);
      if (!rawEvent.startsWith('data:')) continue;
      const jsonStr = rawEvent.slice(5).trim();
      if (!jsonStr) continue;
      try {
        const evt = JSON.parse(jsonStr) as {
          type?: 'delta' | 'done' | 'error';
          text?: string;
          reply?: string;
          error?: string;
        };
        if (evt.type === 'delta' && evt.text) {
          accumulated += evt.text;
          onDelta(evt.text);
        } else if (evt.type === 'done' && evt.reply) {
          accumulated = evt.reply;
        } else if (evt.type === 'error') {
          throw new Error(evt.error || 'Raven AI momentálně neodpovídá.');
        }
      } catch (parseErr) {
        if (parseErr instanceof Error && !parseErr.message.includes('JSON')) {
          throw parseErr;
        }
      }
    }
  }

  if (!accumulated.trim()) {
    const fallback = await callRavenAiChat(messages, mode);
    onDelta(fallback.reply);
    return fallback.reply;
  }
  return accumulated;
}

export async function callRavenTranslate(
  text: string,
  sourceLang: string,
  targetLang: string,
  signal?: AbortSignal
): Promise<RavenTranslationPayload> {
  const desktop = getDesktopBridge();
  if (desktop?.translate) {
    return desktop.translate({ text, sourceLang, targetLang });
  }

  const apiBase = getRavenApiBase();
  try {
    const res = await fetch(`${apiBase}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, sourceLang, targetLang }),
      signal,
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      return (await res.json()) as RavenTranslationPayload;
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
  }

  // Direct CORS MyMemory fallback (works even offline from Raven backend)
  const src = sourceLang === 'auto' ? 'autodetect' : sourceLang;
  const mmRes = await fetch(
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text.slice(0, 500)
    )}&langpair=${encodeURIComponent(`${src}|${targetLang}`)}`,
    { signal }
  );
  if (!mmRes.ok) throw new Error('Nepodařilo se spojit s překladačem.');
  const json = (await mmRes.json()) as {
    responseData?: { translatedText?: string; detectedLanguage?: string };
    matches?: Array<{ translation?: string }>;
  };
  const translated = json.responseData?.translatedText?.trim();
  if (!translated) throw new Error('Překlad vrátil prázdnou odpověď.');
  const detCode = (json.responseData?.detectedLanguage || (sourceLang === 'auto' ? 'cs' : sourceLang))
    .split('-')[0]
    .toLowerCase();
  const alts = Array.from(
    new Set(
      (json.matches || [])
        .map((m) => m.translation?.trim() || '')
        .filter((t) => t && t.toLowerCase() !== translated.toLowerCase())
    )
  ).slice(0, 3);
  return {
    translatedText: translated,
    detectedLanguageCode: detCode,
    detectedLanguageName: detCode.toUpperCase(),
    alternatives: alts,
  };
}

export async function fetchNeutralNewsClient(
  category: NeutralNewsCategory = 'all',
  limit = 36,
  signal?: AbortSignal
): Promise<NeutralNewsResponse> {
  const apiBase = getRavenApiBase();
  const res = await fetch(
    `${apiBase}/api/news?category=${encodeURIComponent(category)}&limit=${encodeURIComponent(String(limit))}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error('Nepodařilo se načíst neutrální zprávy.');
  }
  return (await res.json()) as NeutralNewsResponse;
}
