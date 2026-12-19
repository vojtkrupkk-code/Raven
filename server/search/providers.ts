import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type {
  ImageSearchResult,
  KnowledgePanelData,
  MapSearchResult,
  NewsCardItem,
  ProductCardItem,
  SearchCategory,
  SearchResponse,
  SuggestionItem,
  SummarySource,
  WebSearchResult,
} from './types.ts';

const PUBLIC_API_TIMEOUT_MS = 3200;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;

interface CacheEntry {
  expiresAt: number;
  data: SearchResponse;
}

const searchCache = new Map<string, CacheEntry>();
const aiOverviewCache = new Map<
  string,
  { expiresAt: number; data: Omit<GeminiGroundedOutput, 'results' | 'usedGoogleSearchGrounding'> }
>();
let groundingQuotaCooldownUntil = 0;

function getCachedSearch(key: string): SearchResponse | null {
  const entry = searchCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCachedSearch(key: string, data: SearchResponse): void {
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data,
  });
}

function formatDisplayUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
    const cleanHost = u.hostname.replace(/^www\./, '');
    const segments = path.split('/').filter(Boolean).slice(0, 2);
    return segments.length ? `${cleanHost} › ${segments.join(' › ')}` : cleanHost;
  } catch {
    return rawUrl;
  }
}

function canonicalizeUrlKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/$/, '').toLowerCase()}${u.search}`;
  } catch {
    return rawUrl.toLowerCase();
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;|&apos;|&#x27;/g, "'")
    .replace(/&hellip;/g, '…')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/<(?:path|svg|circle|rect|g|polygon|line|span|div|a|img|br)\b[\s\S]*$/i, '')
    .replace(/\s*<\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtmlTags(html: string): string {
  return decodeXmlEntities(html);
}

async function fetchJsonWithTimeout<T>(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = PUBLIC_API_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'RavenBrowser/1.0 (https://raven.local)',
        Accept: 'application/json',
        ...headers,
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = PUBLIC_API_TIMEOUT_MS
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'RavenBrowser/1.0 (https://raven.local)',
        ...headers,
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Optional pluggable Brave Search API adapter (used automatically if BRAVE_SEARCH_API_KEY is set).
 */
async function searchBrave(query: string, category: SearchCategory): Promise<WebSearchResult[] | null> {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) return null;

  const endpoint =
    category === 'news'
      ? `https://api.search.brave.com/res/v1/news/search?q=${encodeURIComponent(query)}&count=15&search_lang=cs`
      : category === 'videos'
        ? `https://api.search.brave.com/res/v1/videos/search?q=${encodeURIComponent(query)}&count=15`
        : `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=15&search_lang=cs`;

  const data = await fetchJsonWithTimeout<{
    web?: { results?: Array<{ title: string; url: string; description?: string; age?: string }> };
    results?: Array<{ title: string; url: string; description?: string; age?: string }>;
  }>(endpoint, {
    'X-Subscription-Token': apiKey,
  });

  const rawItems = data.web?.results || data.results || [];
  return rawItems.map((item, idx) => ({
    id: `brave-${idx}-${item.url}`,
    title: item.title,
    url: item.url,
    displayUrl: formatDisplayUrl(item.url),
    snippet: stripHtmlTags(item.description || ''),
    source: 'Brave Search API',
    publishedAt: item.age,
  }));
}

interface ParsedGeminiText {
  subtitle?: string;
  summary?: string;
  summaryPoints: string[];
  facts: Array<{ label: string; value: string }>;
  relatedQueries: string[];
  descriptionHints: Array<{ label: string; desc: string }>;
}

function parseStructuredGeminiOutput(rawText: string, query: string): ParsedGeminiText {
  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let subtitle: string | undefined;
  const summaryParts: string[] = [];
  const summaryPoints: string[] = [];
  const facts: Array<{ label: string; value: string }> = [];
  const relatedQueries: string[] = [];
  const descriptionHints: Array<{ label: string; desc: string }> = [];

  for (const line of lines) {
    const clean = line.replace(/\*\*/g, '').trim();
    if (/^PODTITUL:/i.test(clean)) {
      const sub = clean.replace(/^PODTITUL:\s*/i, '').trim();
      if (sub && sub.length <= 80) subtitle = sub;
    } else if (/^SHRNUT[IÍ]:/i.test(clean)) {
      summaryParts.push(clean.replace(/^SHRNUT[IÍ]:\s*/i, '').trim());
    } else if (/^FAKT:/i.test(clean)) {
      const payload = clean.replace(/^FAKT:\s*/i, '');
      const sepIdx = payload.indexOf('|');
      if (sepIdx !== -1) {
        const label = payload.slice(0, sepIdx).replace(/^[-•*\s]+/, '').trim();
        const value = payload.slice(sepIdx + 1).trim();
        if (label && value && facts.length < 5) {
          facts.push({ label, value });
        }
      }
    } else if (/^BOD:/i.test(clean)) {
      const point = clean.replace(/^BOD:\s*/i, '').replace(/^[-•*]\s*/, '').trim();
      if (point && summaryPoints.length < 4) summaryPoints.push(point);
    } else if (/^DOTAZ:/i.test(clean)) {
      const rq = clean.replace(/^DOTAZ:\s*/i, '').replace(/^[-•*]\s*/, '').trim();
      if (rq && rq.toLowerCase() !== query.toLowerCase() && relatedQueries.length < 4) {
        relatedQueries.push(rq);
      }
    } else if (/^ZDROJ:/i.test(clean) || clean.includes(' | ')) {
      const payload = clean.replace(/^ZDROJ:\s*/i, '');
      const pipeIdx = payload.indexOf('|');
      if (pipeIdx !== -1) {
        const label = payload.slice(0, pipeIdx).replace(/^[-*\d.)\s]+/, '').trim().toLowerCase();
        const desc = payload.slice(pipeIdx + 1).trim();
        if (label && desc) {
          descriptionHints.push({ label, desc });
        }
      }
    }
  }

  let summary = summaryParts.join(' ').trim();
  if (!summary) {
    const plainLines = lines
      .map((l) => l.replace(/\*\*/g, '').trim())
      .filter((l) => !l.includes(' | ') && !/^(PODTITUL|FAKT|BOD|DOTAZ|ZDROJ):/i.test(l));
    summary = plainLines.slice(0, 3).join(' ').trim();
  }

  return {
    subtitle,
    summary: summary || undefined,
    summaryPoints,
    facts,
    relatedQueries,
    descriptionHints,
  };
}

interface GeminiGroundedOutput {
  results: WebSearchResult[];
  subtitle?: string;
  summary?: string;
  summaryPoints: string[];
  facts: Array<{ label: string; value: string }>;
  summarySources: SummarySource[];
  relatedQueries: string[];
  usedGoogleSearchGrounding: boolean;
}

/**
 * Gemini + Google Search Grounding provider (server-side only).
 * Attempts `gemini-4-hydrogen` with `{ googleSearch: {} }` first; if grounding quota is exhausted,
 * `generateGeminiOverviewFromSources` synthesizes the live multi-source web results seamlessly.
 */
async function searchGoogleGrounded(
  query: string,
  category: SearchCategory
): Promise<GeminiGroundedOutput | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (Date.now() < groundingQuotaCooldownUntil) return null;

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const categoryDirective =
    category === 'news'
      ? 'Vyhledej nejnovější zprávy a aktuální události k tématu z českých i světových zpravodajských webů.'
      : category === 'videos'
        ? 'Vyhledej nejrelevantnější videa, YouTube záznamy, dokumenty nebo návody k tématu.'
        : category === 'shopping'
          ? 'Vyhledej nejlepší nabídky, recenze a srovnání cen v českých e-shopech k tomuto produktu nebo tématu.'
          : 'Vyhledej širokou sadu relevantních, kvalitních a aktuálních webových stránek k tématu a připrav jasný přehled.';

  const prompt = `${categoryDirective}
Dotaz uživatele: "${query}"

Jsi Raven AI — chytrý vyhledávací asistent prohlížeče Raven. Dej uživateli OKAMŽITOU, PRAKTICKOU a SKUTEČNĚ UŽITEČNOU odpověď (ne suchou slovníkovou definici slova!).
- Pokud se dotaz ptá "jak...", dej konkrétní praktický postup nebo doporučení.
- Pokud jde o produkt, službu nebo rozhodnutí, shrň nejdůležitější parametry a tipy na co si dát pozor.
- Pokud jde o místo, osobu nebo téma, vypíchni nejzajímavější a nejpraktičtější věci, které uživateli skutečně pomohou.
- Nikdy nezmiňuj Google ani Gemini.

Odpověz výhradně v češtině přesně podle této struktury (bez markdown nadpisů, bez hvězdiček a bez číslování):
PODTITUL: <krátký výstižný podtitul tématu v 2 až 5 slovech>
SHRNUTI: <přirozená, praktická a skutečně nápomocná odpověď ve 2 až 4 větách přímo k dotazu uživatele>
FAKT: <štítek 1> | <konkrétní hodnota>
FAKT: <štítek 2> | <konkrétní hodnota>
FAKT: <štítek 3> | <konkrétní hodnota>
FAKT: <štítek 4> | <konkrétní hodnota>
BOD: <konkrétní praktický tip nebo klíčová informace 1>
BOD: <konkrétní praktický tip nebo klíčová informace 2>
BOD: <konkrétní praktický tip nebo klíčová informace 3>
DOTAZ: <související užitečné podtéma 1>
DOTAZ: <související užitečné podtéma 2>
DOTAZ: <související užitečné podtéma 3>
DOTAZ: <související užitečné podtéma 4>
ZDROJ: <název nalezeného webu nebo článku> | <konkrétní popis obsahu v 1–2 větách>`;

  let response;
  try {
    response = await ai.models.generateContent({
      model: 'gemini-helium',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
      groundingQuotaCooldownUntil = Date.now() + 15 * 60 * 1000;
    }
    throw err;
  }

  const candidate = response.candidates?.[0];
  const chunks = candidate?.groundingMetadata?.groundingChunks || [];
  const parsed = parseStructuredGeminiOutput(response.text || '', query);

  const seenUrls = new Set<string>();
  const results: WebSearchResult[] = [];
  const summarySources: SummarySource[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const web = chunks[i]?.web;
    if (!web?.uri) continue;
    const uri = web.uri;
    const key = canonicalizeUrlKey(uri);
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);

    const displayUrl = formatDisplayUrl(uri);
    const title = (web.title || displayUrl).trim();
    const titleLower = title.toLowerCase();

    const matchedHint = parsed.descriptionHints.find(
      (h) =>
        (h.label.length >= 4 && titleLower.includes(h.label.slice(0, 14))) ||
        (titleLower.length >= 4 && h.label.includes(titleLower.slice(0, 14)))
    );

    results.push({
      id: `web-g-${i}-${key}`,
      title,
      url: uri,
      displayUrl,
      snippet:
        matchedHint?.desc ||
        parsed.descriptionHints[i]?.desc ||
        `Relevantní webový zdroj k dotazu „${query}“.`,
      source: formatDisplayUrl(uri).split(' › ')[0] || 'Web',
    });

    if (summarySources.length < 5) {
      summarySources.push({
        title: title.length > 48 ? `${title.slice(0, 45)}…` : title,
        url: uri,
        displayUrl,
      });
    }
  }

  return {
    results,
    subtitle: parsed.subtitle,
    summary: parsed.summary,
    summaryPoints: parsed.summaryPoints,
    facts: parsed.facts,
    summarySources,
    relatedQueries: parsed.relatedQueries,
    usedGoogleSearchGrounding: true,
  };
}

/**
 * Genuinely helpful Raven AI Overview synthesis over live web results.
 */
async function generateGeminiOverviewFromSources(
  query: string,
  category: SearchCategory,
  liveResults: WebSearchResult[]
): Promise<Omit<GeminiGroundedOutput, 'results' | 'usedGoogleSearchGrounding'> | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const contextLines = liveResults
    .slice(0, 10)
    .map((r, i) => `${i + 1}. [${r.source}] ${r.title}: ${r.snippet}`)
    .join('\n');

  const categoryLabel =
    category === 'news'
      ? 'aktuálních zpráv'
      : category === 'videos'
        ? 'videí a návodů'
        : category === 'shopping'
          ? 'nákupních nabídek a produktů'
          : 'nalezených webových stránek z celého internetu';

  const prompt = `Jsi Raven AI — praktický a lidský vyhledávací asistent prohlížeče Raven.
Na základě svých znalostí a níže uvedených živých výsledků (${categoryLabel}) připrav pro dotaz "${query}" SKUTEČNĚ UŽITEČNOU, přímou a praktickou odpověď v češtině.

DŮLEŽITÉ ZÁSADY:
- NIKDY nepiš suchou robotickou definici slova jako z výkladového slovníku (např. vyhni se „X je pojem označující...“).
- Místo toho rovnou pomoz uživateli: vysvětli podstatu lidsky, dej konkrétní kroky, praktické tipy, doporučení, srovnání nebo to nejdůležitější, co uživatel hledající „${query}“ právě potřebuje vědět.
- Pokud se uživatel ptá na návod/výběr/řešení problému, dej konkrétní parametry a rady.
- Nikdy nezmiňuj Google ani Gemini.

Nalezené živé zdroje:
${contextLines || '(bez úryvků)'}

Odpověz výhradně v češtině přesně v této struktuře (bez markdown nadpisů, bez hvězdiček a bez číslování):
PODTITUL: <výstižný podtitul tématu ve 2 až 5 slovech>
SHRNUTI: <přirozená, praktická a skutečně užitečná odpověď ve 2 až 4 větách>
FAKT: <štítek 1> | <krátká konkrétní hodnota>
FAKT: <štítek 2> | <krátká konkrétní hodnota>
FAKT: <štítek 3> | <krátká konkrétní hodnota>
FAKT: <štítek 4> | <krátká konkrétní hodnota>
BOD: <konkrétní praktický tip nebo klíčová rada 1>
BOD: <konkrétní praktický tip nebo klíčová rada 2>
BOD: <konkrétní praktický tip nebo klíčová rada 3>
DOTAZ: <užitečný navazující dotaz 1>
DOTAZ: <užitečný navazující dotaz 2>
DOTAZ: <užitečný navazující dotaz 3>
DOTAZ: <užitečný navazující dotaz 4>`;

  const modelsToTry: Array<{ model: string; thinkingLevel: 'minimal' | 'low'; timeoutMs: number }> = [
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', timeoutMs: 5500 },
    { model: 'gemini-helium', thinkingLevel: 'minimal', timeoutMs: 11000 },
  ];

  for (const candidate of modelsToTry) {
    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model: candidate.model,
          input: prompt,
          generation_config: { thinking_level: candidate.thinkingLevel },
          store: false,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), candidate.timeoutMs)
        ),
      ]);

      const parsed = parseStructuredGeminiOutput(
        'output_text' in interaction ? interaction.output_text || '' : '',
        query
      );
      if (parsed.summary) {
        const diverse: WebSearchResult[] = [];
        const seenHosts = new Set<string>();
        for (const r of liveResults) {
          const host = r.source;
          if (!seenHosts.has(host) && diverse.length < 5) {
            seenHosts.add(host);
            diverse.push(r);
          }
        }
        for (const r of liveResults) {
          if (diverse.length >= 5) break;
          if (!diverse.includes(r)) diverse.push(r);
        }
        const summarySources: SummarySource[] = diverse.map((r) => ({
          title: r.title.length > 48 ? `${r.title.slice(0, 45)}…` : r.title,
          url: r.url,
          displayUrl: r.displayUrl,
        }));
        return {
          subtitle: parsed.subtitle,
          summary: parsed.summary,
          summaryPoints: parsed.summaryPoints,
          facts: parsed.facts,
          summarySources,
          relatedQueries: parsed.relatedQueries,
        };
      }
    } catch {
      // Try next valid free-tier model
    }
  }

  return null;
}

export interface SearchAiOverviewResponse {
  summary?: string;
  summaryTitle?: string;
  summaryPoints?: string[];
  summarySources?: SummarySource[];
  relatedQueries?: string[];
  subtitle?: string;
  facts?: Array<{ label: string; value: string }>;
  elapsedMs: number;
}

/**
 * Fast dedicated Phase-2 Raven AI Overview endpoint (cached, ~0.6–0.9s with gemini-3.5-flash-lite).
 */
export async function generateSearchAiOverview(
  query: string,
  category: SearchCategory,
  sources: Array<{ title: string; url: string; displayUrl?: string; snippet?: string; source?: string }>
): Promise<SearchAiOverviewResponse> {
  const start = Date.now();
  const trimmed = query.trim();
  const cacheKey = `ai:${category}:${trimmed.toLowerCase()}`;
  const hit = aiOverviewCache.get(cacheKey);
  if (hit && Date.now() < hit.expiresAt) {
    return {
      summary: hit.data.summary,
      summaryTitle: 'Raven AI přehled',
      summaryPoints: hit.data.summaryPoints,
      summarySources: hit.data.summarySources,
      relatedQueries: hit.data.relatedQueries,
      subtitle: hit.data.subtitle,
      facts: hit.data.facts,
      elapsedMs: Math.max(1, Date.now() - start),
    };
  }

  const normalizedSources: WebSearchResult[] = sources.slice(0, 12).map((s, idx) => ({
    id: `ctx-${idx}`,
    title: String(s.title || '').slice(0, 120),
    url: String(s.url || ''),
    displayUrl: String(s.displayUrl || formatDisplayUrl(s.url || '')),
    snippet: String(s.snippet || '').slice(0, 260),
    source: String(s.source || formatDisplayUrl(s.url || '').split(' › ')[0] || 'Web'),
  }));

  const synthesized = await generateGeminiOverviewFromSources(trimmed, category, normalizedSources).catch(
    () => null
  );
  if (synthesized?.summary) {
    if (aiOverviewCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = aiOverviewCache.keys().next().value;
      if (oldest) aiOverviewCache.delete(oldest);
    }
    aiOverviewCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: synthesized,
    });
    return {
      summary: synthesized.summary,
      summaryTitle: 'Raven AI přehled',
      summaryPoints: synthesized.summaryPoints,
      summarySources: synthesized.summarySources,
      relatedQueries: synthesized.relatedQueries,
      subtitle: synthesized.subtitle,
      facts: synthesized.facts,
      elapsedMs: Date.now() - start,
    };
  }

  const wikiSummary = await fetchWikipediaSummaryFallback(trimmed).catch(() => undefined);
  return {
    summary: wikiSummary,
    summaryTitle: wikiSummary ? 'Rychlý přehled' : undefined,
    elapsedMs: Date.now() - start,
  };
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function decodeBingRedirectUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('bing.com') && u.pathname.startsWith('/ck/a')) {
      const encoded = u.searchParams.get('u');
      if (encoded && encoded.startsWith('a1')) {
        const b64 = encoded.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        const decoded = Buffer.from(b64, 'base64').toString('utf8');
        if (/^https?:\/\//i.test(decoded)) return decoded;
      }
    }
  } catch {
    // keep rawUrl
  }
  return rawUrl;
}

/**
 * Real live Seznam.cz Full-Web Czech Search — top Czech & global web results with pagination (`from=0, 10, 20...`).
 */
async function searchSeznamWeb(query: string, fromOffset = 0): Promise<WebSearchResult[]> {
  const url = `https://search.seznam.cz/?q=${encodeURIComponent(query)}&from=${Math.max(0, fromOffset)}`;
  const html = await fetchTextWithTimeout(
    url,
    {
      'User-Agent': BROWSER_UA,
      'Accept-Language': 'cs-CZ,cs;q=0.9,en;q=0.8',
      Accept: 'text/html,application/xhtml+xml',
    },
    5000
  );

  const matches = Array.from(
    html.matchAll(
      /<h3[^>]*><a\b[^>]*data-e-a="heading"[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a><\/h3>/g
    )
  );

  const results: WebSearchResult[] = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const targetUrl = decodeXmlEntities(m[1] || '');
    const title = decodeXmlEntities(m[2] || '');
    if (!title || !/^https?:\/\//i.test(targetUrl)) continue;
    if (targetUrl.includes('sklik.cz') || targetUrl.includes('sclick.seznam.cz')) continue;

    const startIdx = (m.index || 0) + m[0].length;
    const rawTail = (html.slice(startIdx, startIdx + 1500).split(/<h3\b/i)[0] || '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<a\b[^>]*data-e-a="reference"[\s\S]*?<\/a>/gi, '');
    const cleanTail = decodeXmlEntities(rawTail).slice(0, 240);
    const host = formatDisplayUrl(targetUrl).split(' › ')[0] || 'Web';

    results.push({
      id: `seznam-${fromOffset}-${i}-${canonicalizeUrlKey(targetUrl).slice(0, 48)}`,
      title,
      url: targetUrl,
      displayUrl: formatDisplayUrl(targetUrl),
      snippet: cleanTail.length > 24 ? cleanTail : `Stránka na doméně ${host} k dotazu „${query}“.`,
      source: host,
    });
  }

  return results;
}

/**
 * Real live Bing Czech HTML Web Search — decodes ck/a base64 URLs directly to clean destination URLs.
 */
async function searchBingHtml(query: string, firstOffset = 1): Promise<WebSearchResult[]> {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(
    query
  )}&mkt=cs-CZ&setlang=cs-CZ&cc=CZ&first=${firstOffset}`;

  const html = await fetchTextWithTimeout(
    url,
    {
      'User-Agent': BROWSER_UA,
      'Accept-Language': 'cs-CZ,cs;q=0.9,en;q=0.8',
      Accept: 'text/html,application/xhtml+xml',
    },
    5000
  );

  const blocks = html.split(/<li\s+class="b_algo\b/).slice(1);
  const results: WebSearchResult[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    const h2Match = blk.match(/<h2[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!h2Match) continue;
    const realUrl = decodeBingRedirectUrl(decodeXmlEntities(h2Match[1] || ''));
    const title = decodeXmlEntities(h2Match[2] || '');
    const pMatch = blk.match(/<p[^>]*>([\s\S]*?)<\/p>/);
    const snippet = decodeXmlEntities(pMatch?.[1] || '');

    if (!title || !/^https?:\/\//i.test(realUrl)) continue;
    if (realUrl.includes('bing.com/aclick')) continue;

    const host = formatDisplayUrl(realUrl).split(' › ')[0] || 'Web';
    results.push({
      id: `binghtml-${firstOffset}-${i}-${canonicalizeUrlKey(realUrl).slice(0, 48)}`,
      title,
      url: realUrl,
      displayUrl: formatDisplayUrl(realUrl),
      snippet: snippet || `Výsledek z webu ${host} k dotazu „${query}“.`,
      source: host,
    });
  }

  return results;
}

/**
 * Real live Bing Web Search RSS feed — full internet index with pagination (`first=1, 11, 21...`).
 */
async function searchBingRss(query: string, firstOffset = 1): Promise<WebSearchResult[]> {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(
    query
  )}&format=rss&setlang=cs-CZ&cc=CZ&first=${firstOffset}`;

  const xml = await fetchTextWithTimeout(
    url,
    {
      'User-Agent': BROWSER_UA,
      'Accept-Language': 'cs-CZ,cs;q=0.9,en;q=0.8',
      Accept: 'application/rss+xml, application/xml, text/xml',
    },
    5000
  );

  const results: WebSearchResult[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '');
    const link = decodeXmlEntities(block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '');
    const description = decodeXmlEntities(block.match(/<description>([\s\S]*?)<\/description>/)?.[1] || '');

    if (!title || !link || !/^https?:\/\//i.test(link)) continue;
    const host = formatDisplayUrl(link).split(' › ')[0] || 'Web';

    results.push({
      id: `bing-${firstOffset}-${results.length}-${canonicalizeUrlKey(link).slice(0, 48)}`,
      title,
      url: link,
      displayUrl: formatDisplayUrl(link),
      snippet: description || `Výsledek z webu ${host} k dotazu „${query}“.`,
      source: host,
    });
  }

  return results;
}

/**
 * Real live DuckDuckGo HTML Web Search — decodes uddg target URLs across the full internet.
 */
async function searchDuckDuckGoHtml(query: string): Promise<WebSearchResult[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=cz-cz`;
  const html = await fetchTextWithTimeout(
    url,
    {
      'User-Agent': BROWSER_UA,
      'Accept-Language': 'cs-CZ,cs;q=0.9,en;q=0.8',
      Accept: 'text/html,application/xhtml+xml',
    },
    5000
  );

  const linkMatches = Array.from(
    html.matchAll(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)
  );
  const snippetMatches = Array.from(
    html.matchAll(/<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)
  );

  const results: WebSearchResult[] = [];
  for (let i = 0; i < linkMatches.length; i++) {
    const rawHref = decodeXmlEntities(linkMatches[i][1] || '');
    const title = decodeXmlEntities(linkMatches[i][2] || '');
    const snippet = decodeXmlEntities(snippetMatches[i]?.[1] || '');

    let targetUrl = rawHref;
    if (rawHref.includes('uddg=')) {
      try {
        const parsed = new URL(rawHref.startsWith('//') ? `https:${rawHref}` : rawHref);
        const uddg = parsed.searchParams.get('uddg');
        if (uddg) targetUrl = decodeURIComponent(uddg);
      } catch {
        // fallback below
      }
    } else if (rawHref.startsWith('//')) {
      targetUrl = `https:${rawHref}`;
    }

    if (!title || !/^https?:\/\//i.test(targetUrl)) continue;
    if (targetUrl.includes('duckduckgo.com/y.js')) continue; // skip ad redirects

    const host = formatDisplayUrl(targetUrl).split(' › ')[0] || 'Web';
    results.push({
      id: `ddgweb-${i}-${canonicalizeUrlKey(targetUrl).slice(0, 48)}`,
      title,
      url: targetUrl,
      displayUrl: formatDisplayUrl(targetUrl),
      snippet: snippet || `Stránka na doméně ${host} k tématu „${query}“.`,
      source: host,
    });
  }

  return results;
}

/**
 * Real live Wikipedia Search API — used as a clean encyclopedic complement (capped in web results).
 */
async function searchWikipedia(query: string, csLimit = 3, enLimit = 1): Promise<WebSearchResult[]> {
  const fetchLang = async (lang: 'cs' | 'en', limit: number): Promise<WebSearchResult[]> => {
    if (limit <= 0) return [];
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=${limit}&utf8=&format=json`;
    const data = await fetchJsonWithTimeout<{
      query?: {
        search?: Array<{ pageid: number; title: string; snippet: string; timestamp?: string }>;
      };
    }>(url);

    return (data.query?.search || []).map((item) => {
      const pageUrl = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`;
      const rawSnippet = stripHtmlTags(item.snippet);
      const startsMidSentence = /^[a-záčďéěíňóřšťúůýž]/.test(rawSnippet);
      const cleanSnippet = rawSnippet
        ? `${startsMidSentence ? '…' : ''}${rawSnippet}…`
        : `Článek ${item.title} v otevřené encyklopedii Wikipedie.`;
      return {
        id: `wiki-${lang}-${item.pageid}`,
        title: `${item.title} — ${lang === 'cs' ? 'Wikipedie' : 'Wikipedia'}`,
        url: pageUrl,
        displayUrl: formatDisplayUrl(pageUrl),
        snippet: cleanSnippet,
        source: lang === 'cs' ? 'Wikipedie (CZ)' : 'Wikipedia (EN)',
        publishedAt: item.timestamp ? item.timestamp.slice(0, 10) : undefined,
      };
    });
  };

  const [csSettled, enSettled] = await Promise.allSettled([
    fetchLang('cs', csLimit),
    fetchLang('en', enLimit),
  ]);

  const csResults = csSettled.status === 'fulfilled' ? csSettled.value : [];
  const enResults = enSettled.status === 'fulfilled' ? enSettled.value : [];

  return [...csResults, ...enResults];
}

/**
 * Real live Czech Google News RSS feed (fresh headlines, real publishers & timestamps).
 */
async function searchGoogleNewsRss(query: string, limit = 16): Promise<WebSearchResult[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    query
  )}&hl=cs&gl=CZ&ceid=CZ:cs`;

  const xml = await fetchTextWithTimeout(url, { Accept: 'application/rss+xml, text/xml' }, 4500);
  const results: WebSearchResult[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null && results.length < limit) {
    const block = match[1];
    const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
    const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '';
    const pubDateRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '';
    const sourceRaw = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || '';
    const sourceUrlRaw = block.match(/<source[^>]+url=["']([^"']+)["']/)?.[1] || '';

    const fullTitle = decodeXmlEntities(titleRaw);
    const link = decodeXmlEntities(linkRaw);
    const publisher = decodeXmlEntities(sourceRaw) || 'Zprávy';
    if (!fullTitle || !link) continue;

    const cleanTitle = fullTitle.endsWith(` - ${publisher}`)
      ? fullTitle.slice(0, -(publisher.length + 3)).trim()
      : fullTitle;

    let publishedAt: string | undefined;
    if (pubDateRaw) {
      const parsedDate = new Date(pubDateRaw);
      if (!Number.isNaN(parsedDate.getTime())) {
        publishedAt = parsedDate.toISOString().slice(0, 10);
      }
    }

    const displayHost = sourceUrlRaw ? formatDisplayUrl(sourceUrlRaw) : 'news.google.com';

    results.push({
      id: `gnews-${results.length}-${canonicalizeUrlKey(link).slice(0, 48)}`,
      title: cleanTitle,
      url: link,
      displayUrl: `${displayHost} › zprávy`,
      snippet: `Aktuální zpravodajský článek z redakce ${publisher} k tématu „${query}“.`,
      source: publisher,
      publishedAt,
    });
  }

  return results;
}

/**
 * Real live YouTube video search (extracts verified 11-char videoIds for instant in-tab playback).
 */
async function searchYouTubeVideos(query: string, limit = 16): Promise<WebSearchResult[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const html = await fetchTextWithTimeout(
    url,
    {
      'User-Agent': BROWSER_UA,
      'Accept-Language': 'cs-CZ,cs;q=0.9,en;q=0.8',
    },
    4500
  );

  const results: WebSearchResult[] = [];
  const seenIds = new Set<string>();
  const vidRegex =
    /"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"([\s\S]{0,1600}?)"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)+)"\}/g;
  let match: RegExpExecArray | null;

  while ((match = vidRegex.exec(html)) !== null && results.length < limit) {
    const videoId = match[1];
    if (seenIds.has(videoId)) continue;
    seenIds.add(videoId);

    let title = match[3];
    try {
      title = JSON.parse(`"${title}"`);
    } catch {
      title = title.replace(/\\u0026/g, '&');
    }

    const tail = html.slice(match.index, match.index + 2400);
    const channelMatch = tail.match(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)+)"/);
    const lengthMatch = tail.match(/"lengthText":\{[^}]*"simpleText":"([^"]+)"/);
    const channel = channelMatch ? channelMatch[1] : 'YouTube';
    const duration = lengthMatch ? ` (${lengthMatch[1]})` : '';

    const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
    results.push({
      id: `yt-${videoId}`,
      title,
      url: videoUrl,
      displayUrl: `youtube.com › watch?v=${videoId}`,
      snippet: `Video na kanálu ${channel}${duration}. Kliknutím přehrajete přímo uvnitř panelu Raven.`,
      source: `YouTube · ${channel}`,
    });
  }

  return results;
}

/**
 * Fallback real Wikipedia lead extract if AI key is unavailable.
 */
async function fetchWikipediaSummaryFallback(query: string): Promise<string | undefined> {
  const url = `https://cs.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    query
  )}&gsrlimit=1&prop=extracts&exintro=1&explaintext=1&exsentences=3&format=json`;

  const data = await fetchJsonWithTimeout<{
    query?: { pages?: Record<string, { extract?: string }> };
  }>(url, {}, 3500);

  const page = Object.values(data.query?.pages || {})[0];
  const extract = page?.extract?.replace(/\s+/g, ' ').trim();
  return extract && extract.length > 40 ? extract : undefined;
}

/**
 * High-volume multi-source live image search:
 * Combines Wikimedia Commons (up to 45) + Czech Wikipedia PageImages (20) + English Wikipedia PageImages (20).
 */
async function searchRichImages(query: string, maxResults = 40): Promise<ImageSearchResult[]> {
  const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    query
  )}&gsrlimit=45&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=640&format=json`;

  const wikiPageImagesUrl = (lang: 'cs' | 'en') =>
    `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      query
    )}&gsrlimit=20&prop=pageimages|info&inprop=url&piprop=thumbnail|original&pithumbsize=640&format=json`;

  const [commonsSettled, csWikiSettled, enWikiSettled] = await Promise.allSettled([
    fetchJsonWithTimeout<{
      query?: {
        pages?: Record<
          string,
          {
            pageid: number;
            title: string;
            imageinfo?: Array<{
              url: string;
              thumburl?: string;
              descriptionurl?: string;
              width?: number;
              height?: number;
              mime?: string;
            }>;
          }
        >;
      };
    }>(commonsUrl),
    fetchJsonWithTimeout<{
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
    }>(wikiPageImagesUrl('cs')),
    fetchJsonWithTimeout<{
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
    }>(wikiPageImagesUrl('en')),
  ]);

  const photos: ImageSearchResult[] = [];
  const diagrams: ImageSearchResult[] = [];
  const seenKeys = new Set<string>();

  const pushImage = (img: ImageSearchResult, isSvgOrDiagram: boolean) => {
    const key = img.imageUrl.split('/').pop()?.toLowerCase() || img.imageUrl.toLowerCase();
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    if (isSvgOrDiagram) {
      diagrams.push(img);
    } else {
      photos.push(img);
    }
  };

  const collectWikiImages = (
    settled: PromiseSettledResult<{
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
    }>,
    lang: 'cs' | 'en'
  ) => {
    if (settled.status !== 'fulfilled') return;
    const pages = Object.values(settled.value.query?.pages || {});
    for (const page of pages) {
      const thumb = page.thumbnail?.source;
      const orig = page.original?.source || thumb;
      if (!thumb || !orig) continue;
      const lower = orig.toLowerCase();
      if (lower.endsWith('.ogg') || lower.endsWith('.webm') || lower.endsWith('.pdf') || lower.endsWith('.tif')) {
        continue;
      }
      const isSvg = lower.endsWith('.svg') || lower.includes('.svg.');
      const sourceUrl =
        page.fullurl ||
        `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`;
      pushImage(
        {
          id: `wpimg-${lang}-${page.pageid}`,
          title: page.title,
          imageUrl: orig,
          thumbnailUrl: thumb,
          sourceUrl,
          width: page.original?.width || page.thumbnail?.width,
          height: page.original?.height || page.thumbnail?.height,
          source: lang === 'cs' ? 'Wikipedie (CZ)' : 'Wikipedia (EN)',
        },
        isSvg
      );
    }
  };

  collectWikiImages(csWikiSettled, 'cs');
  collectWikiImages(enWikiSettled, 'en');

  if (commonsSettled.status === 'fulfilled') {
    const pages = Object.values(commonsSettled.value.query?.pages || {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info || !info.mime?.startsWith('image/')) continue;
      if (
        info.mime === 'image/tiff' ||
        info.mime === 'image/x-xcf' ||
        info.mime === 'image/vnd.djvu'
      ) {
        continue;
      }
      const cleanTitle = page.title
        .replace(/^File:/i, '')
        .replace(/\.[^.]+$/, '')
        .replace(/_/g, ' ');
      const isSvg = info.mime === 'image/svg+xml';
      pushImage(
        {
          id: `commons-${page.pageid}`,
          title: cleanTitle,
          imageUrl: info.url,
          thumbnailUrl: info.thumburl || info.url,
          sourceUrl: info.descriptionurl || info.url,
          width: info.width,
          height: info.height,
          source: 'Wikimedia Commons',
        },
        isSvg
      );
    }
  }

  return [...photos, ...diagrams].slice(0, maxResults);
}

/**
 * Real live OpenStreetMap Nominatim Geocoding / Maps Search API.
 */
async function searchNominatimMaps(query: string): Promise<MapSearchResult[]> {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
    query
  )}&format=jsonv2&addressdetails=1&limit=10&accept-language=cs`;

  const data = await fetchJsonWithTimeout<
    Array<{
      place_id: number;
      name?: string;
      display_name: string;
      lat: string;
      lon: string;
      boundingbox?: [string, string, string, string];
      type?: string;
      class?: string;
    }>
  >(url);

  return data.map((place) => {
    const lat = Number(place.lat);
    const lon = Number(place.lon);
    const bbox =
      place.boundingbox && place.boundingbox.length === 4
        ? ([
            Number(place.boundingbox[0]),
            Number(place.boundingbox[1]),
            Number(place.boundingbox[2]),
            Number(place.boundingbox[3]),
          ] as [number, number, number, number])
        : undefined;

    return {
      id: `osm-${place.place_id}`,
      name: place.name || place.display_name.split(',')[0],
      displayName: place.display_name,
      lat,
      lon,
      boundingBox: bbox,
      category: place.type || place.class,
      osmUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=14/${lat}/${lon}`,
      googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
    };
  });
}

/**
 * Real live autocomplete suggestions (DuckDuckGo + Czech Wikipedia OpenSearch).
 */
export async function fetchLiveSuggestions(query: string): Promise<SuggestionItem[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const [ddgRes, wikiRes] = await Promise.allSettled([
    fetchJsonWithTimeout<Array<{ phrase: string }>>(
      `https://duckduckgo.com/ac/?q=${encodeURIComponent(trimmed)}&kl=cz-cz`,
      {},
      3000
    ),
    fetchJsonWithTimeout<[string, string[]]>(
      `https://cs.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        trimmed
      )}&limit=6&namespace=0&format=json`,
      {},
      3000
    ),
  ]);

  const seen = new Set<string>();
  const suggestions: SuggestionItem[] = [];

  if (ddgRes.status === 'fulfilled' && Array.isArray(ddgRes.value)) {
    for (const item of ddgRes.value) {
      const text = (item?.phrase || '').trim();
      if (text && !seen.has(text.toLowerCase())) {
        seen.add(text.toLowerCase());
        suggestions.push({ text, source: 'live' });
      }
    }
  }

  if (wikiRes.status === 'fulfilled' && Array.isArray(wikiRes.value?.[1])) {
    for (const title of wikiRes.value[1]) {
      const text = (title || '').trim();
      if (text && !seen.has(text.toLowerCase())) {
        seen.add(text.toLowerCase());
        suggestions.push({ text, source: 'wikipedia' });
      }
    }
  }

  return suggestions.slice(0, 8);
}

const FURNITURE_HOME_RE =
  /(židl|křesl|stůl|stolek|stol[ky]|pohovk|gauč|sedačk|postel|matrac|skří[nň]|komod|knihovn|polic|lamp|svítidl|koberec|nábyt|kuchyn|ložnic|kancelářsk)/i;

const SHOPPING_INTENT_RE =
  /(koupit|cena|ceny|levn[éěýá]|e-?shop|eshop|recenze|srovnán[íi]|heureka|zboží|alza|ikea|biano|favi|obchod|akce|sleva|židl|křesl|stůl|pohovk|gauč|postel|skří[nň]|nábyt|telefon|mobil|iphone|samsung|notebook|laptop|sluchátk|televiz|tv\b|ledničk|pračk|myčk|vysavač|kávovar|klávesnic|monitor|myš|hodink|boty|tenisk|bund|kabát|tričk|mikina|kalhoty|batoh|tašk|kolo\b|elektrokolo|kočárek|hračk|lego|parfém|kosmetik|knih[ay]|nářadí|vrtačk|sekačk|gril|stan\b|spací)/i;

const KNOWN_ESHOP_DOMAINS = [
  'heureka.cz',
  'zbozi.cz',
  'alza.cz',
  'czc.cz',
  'datart.cz',
  'mall.cz',
  'allegro.cz',
  'ikea.com',
  'biano.cz',
  'favi.cz',
  'jysk.cz',
  'sconto.cz',
  'moebelix.cz',
  'asko-nabytek.cz',
  'xxxlutz.cz',
  'bonami.cz',
  'kika.cz',
  'hornbach.cz',
  'obi.cz',
  'bauhaus.cz',
  'lidl-shop.cz',
  'notino.cz',
  'sportisimo.cz',
  'decathlon.cz',
  'zalando.cz',
  'aboutyou.cz',
  'rohlik.cz',
  'kosik.cz',
  'nay.cz',
  'mp.cz',
  'smarty.cz',
  'tsbohemia.cz',
  'mironet.cz',
  'okay.cz',
  'knihydobrovsky.cz',
  'luxor.cz',
  'megapixel.cz',
  'drmax.cz',
  'pilulka.cz',
  'muziker.cz',
  'kancelarskezidle.com',
  'zidle.cz',
  'nabytek-helcel.cz',
  'jamall.cz',
  'mt-nabytek.cz',
  'drevona.cz',
  'vybavenikancelare.cz',
];

function extractRealPriceFromText(text: string): string | undefined {
  const match = text.match(/(\d{1,3}(?:[\s\u00a0.]\d{3})*|\d{2,6})(?:[.,]\d{1,2})?\s*(?:Kč|CZK)/i);
  if (!match) return undefined;
  return match[0].replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function buildCuratedShopLinks(query: string): ProductCardItem[] {
  const enc = encodeURIComponent(query);
  const isFurniture = FURNITURE_HOME_RE.test(query);

  const base: ProductCardItem[] = [
    {
      id: `prod-heureka-${query}`,
      title: `${query} — Srovnání cen a recenzí`,
      url: `https://www.heureka.cz/?h%5Bfraze%5D=${enc}`,
      shopName: 'Heureka.cz',
      displayUrl: 'heureka.cz',
      snippet: `Porovnejte stovky nabídek z českých e-shopů a ověřené recenze zákazníků.`,
      isComparator: true,
    },
    {
      id: `prod-zbozi-${query}`,
      title: `${query} — Aktuální nabídky obchodů`,
      url: `https://www.zbozi.cz/hledani/?q=${enc}`,
      shopName: 'Zboží.cz',
      displayUrl: 'zbozi.cz',
      snippet: `Aktuální ceny, dostupnost skladem a dopravu zdarma pro „${query}“.`,
      isComparator: true,
    },
  ];

  if (isFurniture) {
    base.push(
      {
        id: `prod-ikea-${query}`,
        title: `${query} — Katalog IKEA`,
        url: `https://www.ikea.com/cz/cs/search/?q=${enc}`,
        shopName: 'IKEA.cz',
        displayUrl: 'ikea.com/cz',
        snippet: `Prohlédněte si varianty, rozměry a dostupnost v obchodních domech IKEA.`,
      },
      {
        id: `prod-favi-${query}`,
        title: `${query} — Inspirace a e-shopy`,
        url: `https://favi.cz/hledat/${enc}`,
        shopName: 'Favi.cz',
        displayUrl: 'favi.cz',
        snippet: `Tisíce modelů z desítek českých e-shopů s nábytkem na jednom místě.`,
      },
      {
        id: `prod-biano-${query}`,
        title: `${query} — Nábytek z českých obchodů`,
        url: `https://www.biano.cz/hledat/${enc}`,
        shopName: 'Biano.cz',
        displayUrl: 'biano.cz',
        snippet: `Filtrování podle ceny, barvy, materiálu i slevových akcí.`,
      },
      {
        id: `prod-jysk-${query}`,
        title: `${query} — Nabídka JYSK`,
        url: `https://jysk.cz/search?query=${enc}`,
        shopName: 'JYSK.cz',
        displayUrl: 'jysk.cz',
        snippet: `Aktuální ceny a slevy na „${query}“ s možností vyzvednutí na prodejně.`,
      }
    );
  } else {
    base.push(
      {
        id: `prod-alza-${query}`,
        title: `${query} — Nabídka na Alza.cz`,
        url: `https://www.alza.cz/search.htm?exps=${enc}`,
        shopName: 'Alza.cz',
        displayUrl: 'alza.cz',
        snippet: `Detailní parametry, recenze a rychlé doručení pro „${query}“.`,
      },
      {
        id: `prod-allegro-${query}`,
        title: `${query} — Výběr na Allegro.cz`,
        url: `https://allegro.cz/vyhledavani?string=${enc}`,
        shopName: 'Allegro.cz',
        displayUrl: 'allegro.cz',
        snippet: `Široký výběr produktů od stovek prodejců s ochranou nákupu.`,
      },
      {
        id: `prod-datart-${query}`,
        title: `${query} — Prohlédnout na Datart.cz`,
        url: `https://www.datart.cz/vyhledavani?q=${enc}`,
        shopName: 'Datart.cz',
        displayUrl: 'datart.cz',
        snippet: `Oficiální distribuce, dostupnost na prodejnách a prodloužená záruka.`,
      }
    );
  }

  return base;
}

function isEshopResult(item: WebSearchResult): boolean {
  const lowerUrl = item.url.toLowerCase();
  const lowerText = `${item.title} ${item.snippet}`.toLowerCase();
  if (KNOWN_ESHOP_DOMAINS.some((dom) => lowerUrl.includes(dom))) return true;
  if (/(\b\d[\d\s.,]*\s*kč\b|do košíku|skladem|e-?shop|koupit|objednat|sleva)/i.test(lowerText)) return true;
  return false;
}

function buildProductCards(
  query: string,
  liveResults: WebSearchResult[],
  shopSpecificResults: WebSearchResult[],
  previewImages: ImageSearchResult[],
  isShoppingMode: boolean
): ProductCardItem[] | undefined {
  const hasShoppingIntent = isShoppingMode || SHOPPING_INTENT_RE.test(query);
  if (!hasShoppingIntent) return undefined;

  const cards: ProductCardItem[] = [];
  const seen = new Set<string>();

  const curated = buildCuratedShopLinks(query);
  const candidates = [...shopSpecificResults, ...liveResults].filter((item) => {
    const lowerUrl = item.url.toLowerCase();
    if (lowerUrl.includes('demo.') || lowerUrl.includes('.lol/')) return false;
    return isEshopResult(item);
  });

  // First include real live Czech e-shop offers parsed directly from search results (with real prices when present)
  for (const r of candidates) {
    const host = formatDisplayUrl(r.url).split(' › ')[0].toLowerCase();
    if (seen.has(host) && !isShoppingMode) continue;
    if (seen.has(r.url.toLowerCase())) continue;
    seen.add(r.url.toLowerCase());
    if (!isShoppingMode) seen.add(host);

    const realPrice = extractRealPriceFromText(`${r.title} ${r.snippet}`);

    cards.push({
      id: `live-prod-${cards.length}-${r.id}`,
      title: r.title.slice(0, 88),
      url: r.url,
      shopName: formatDisplayUrl(r.url).split(' › ')[0],
      displayUrl: r.displayUrl,
      priceText: realPrice,
      snippet: r.snippet.slice(0, 140),
    });

    if (cards.length >= (isShoppingMode ? 12 : 6)) break;
  }

  // Fill remaining slots with direct verified Czech e-shop / price-comparator links for the exact query
  for (const shop of curated) {
    if (seen.has(shop.displayUrl.toLowerCase())) continue;
    if (cards.length >= (isShoppingMode ? 16 : 8)) break;
    cards.push(shop);
  }

  return cards.length > 0 ? cards : undefined;
}

/**
 * Unified Raven Search Orchestrator — searches the full live web (Seznam + Bing + DuckDuckGo +
 * News + YouTube + E-shops + Maps + Images) with pagination and practical Raven AI overview.
 */
export async function executeRavenSearch(
  query: string,
  category: SearchCategory,
  preferredEngine: 'hybrid' | 'wikipedia' = 'hybrid',
  page = 1,
  skipAi = false
): Promise<SearchResponse> {
  const start = Date.now();
  const trimmed = query.trim();
  const safePage = Math.max(1, Math.min(10, Math.floor(page)));
  const cacheKey = `${category}:${preferredEngine}:p${safePage}:${skipAi ? 'fast' : 'full'}:${trimmed.toLowerCase()}`;

  const cached = getCachedSearch(cacheKey);
  if (cached) {
    return {
      ...cached,
      elapsedMs: Math.max(1, Date.now() - start),
    };
  }

  if (category === 'images') {
    const images = await searchRichImages(trimmed, 40);
    const payload: SearchResponse = {
      query: trimmed,
      category,
      providerUsed: 'Wikimedia Commons + Web Obrázky',
      elapsedMs: Date.now() - start,
      results: [],
      images,
      page: safePage,
      hasMore: false,
      notice:
        images.length === 0
          ? 'Pro tento dotaz se nenašly žádné obrázky. Zkuste obecnější nebo anglický výraz.'
          : undefined,
    };
    setCachedSearch(cacheKey, payload);
    return payload;
  }

  if (category === 'maps') {
    const maps = await searchNominatimMaps(trimmed);
    const payload: SearchResponse = {
      query: trimmed,
      category,
      providerUsed: 'OpenStreetMap Nominatim',
      elapsedMs: Date.now() - start,
      results: [],
      maps,
      page: safePage,
      hasMore: false,
      notice:
        maps.length === 0
          ? 'Mapy nenašly pro tento dotaz žádné místo. Zkuste zadat město nebo adresu.'
          : undefined,
    };
    setCachedSearch(cacheKey, payload);
    return payload;
  }

  // Subsequent pages (page >= 2) fetch deep web results cleanly via Seznam + Bing offsets
  if (safePage > 1 && (category === 'all' || category === 'web' || category === 'shopping')) {
    const pageQuery = category === 'shopping' ? `${trimmed} cena koupit` : trimmed;
    const seznamFrom = (safePage - 1) * 10;
    const bingOffsetA = (safePage - 1) * 16 + 1;
    const bingOffsetB = bingOffsetA + 10;
    const [s1, bHtml, b1, b2] = await Promise.allSettled([
      searchSeznamWeb(pageQuery, seznamFrom),
      searchBingHtml(pageQuery, bingOffsetA),
      searchBingRss(pageQuery, bingOffsetA),
      searchBingRss(pageQuery, bingOffsetB),
    ]);
    const pageResults: WebSearchResult[] = [];
    const seen = new Set<string>();
    const hostCounts = new Map<string, number>();
    const add = (list: WebSearchResult[]) => {
      for (const item of list) {
        if (item.url.includes('wikipedia.org')) continue;
        const k = canonicalizeUrlKey(item.url);
        const host = item.source.toLowerCase();
        if (seen.has(k) || (hostCounts.get(host) || 0) >= 2) continue;
        seen.add(k);
        hostCounts.set(host, (hostCounts.get(host) || 0) + 1);
        pageResults.push(item);
      }
    };
    if (s1.status === 'fulfilled') add(s1.value);
    if (bHtml.status === 'fulfilled') add(bHtml.value);
    if (b1.status === 'fulfilled') add(b1.value);
    if (b2.status === 'fulfilled') add(b2.value);

    const payload: SearchResponse = {
      query: trimmed,
      category,
      providerUsed: 'Raven Web Index (Seznam · Bing · živý internet)',
      elapsedMs: Date.now() - start,
      results: pageResults.slice(0, 22),
      page: safePage,
      hasMore: pageResults.length >= 5 && safePage < 10,
      totalEstimate: 'Miliony webových stránek',
    };
    setCachedSearch(cacheKey, payload);
    return payload;
  }

  // Page 1: Run real multi-engine full-web search providers in parallel (Seznam + Bing + DuckDuckGo + News + YouTube + E-shops)
  const hasShoppingIntent = category === 'shopping' || SHOPPING_INTENT_RE.test(trimmed);
  const webQuery = category === 'shopping' ? `${trimmed} cena koupit eshop` : trimmed;
  const shopQuery = hasShoppingIntent ? `${trimmed} koupit eshop cena Kč` : '';
  const runFullWeb = preferredEngine === 'hybrid' && (category === 'all' || category === 'web' || category === 'shopping');
  const [
    braveSettled,
    groundedSettled,
    seznamP1Settled,
    seznamP2Settled,
    seznamShopSettled,
    bingHtmlSettled,
    bingP1Settled,
    bingP2Settled,
    ddgWebSettled,
    wikiSettled,
    newsSettled,
    ytSettled,
    previewImgSettled,
    mapsPreviewSettled,
  ] = await Promise.allSettled([
    preferredEngine === 'hybrid' ? searchBrave(trimmed, category) : Promise.resolve(null),
    // In fast two-phase mode, never block web results on slow LLM grounding
    !skipAi && preferredEngine === 'hybrid' ? searchGoogleGrounded(trimmed, category) : Promise.resolve(null),
    // Send 1 single Seznam request per search to prevent 429 throttling and maximize speed
    runFullWeb ? searchSeznamWeb(category === 'shopping' ? shopQuery : webQuery, 0) : Promise.resolve([]),
    Promise.resolve([] as WebSearchResult[]),
    Promise.resolve([] as WebSearchResult[]),
    runFullWeb ? searchBingHtml(webQuery, 1) : Promise.resolve([]),
    runFullWeb ? searchBingRss(webQuery, 1) : Promise.resolve([]),
    Promise.resolve([] as WebSearchResult[]),
    runFullWeb ? searchDuckDuckGoHtml(webQuery) : Promise.resolve([]),
    preferredEngine === 'wikipedia'
      ? searchWikipedia(trimmed, 10, 4)
      : searchWikipedia(trimmed, 1, 0),
    category === 'news'
      ? searchGoogleNewsRss(trimmed, 20)
      : category === 'all'
        ? searchGoogleNewsRss(trimmed, 6)
        : Promise.resolve([]),
    category === 'videos'
      ? searchYouTubeVideos(trimmed, 20)
      : category === 'all'
        ? searchYouTubeVideos(trimmed, 3)
        : Promise.resolve([]),
    category === 'all' || category === 'shopping' ? searchRichImages(trimmed, 10) : Promise.resolve([]),
    category === 'all' && hasShoppingIntent ? searchNominatimMaps(trimmed) : Promise.resolve([]),
  ]);

  const braveResults = braveSettled.status === 'fulfilled' ? braveSettled.value : null;
  const grounded = groundedSettled.status === 'fulfilled' ? groundedSettled.value : null;
  const seznamP1 = seznamP1Settled.status === 'fulfilled' ? seznamP1Settled.value : [];
  const seznamP2 = seznamP2Settled.status === 'fulfilled' ? seznamP2Settled.value : [];
  const seznamShop = seznamShopSettled.status === 'fulfilled' ? seznamShopSettled.value : [];
  const bingHtml = bingHtmlSettled.status === 'fulfilled' ? bingHtmlSettled.value : [];
  const bingP1 = bingP1Settled.status === 'fulfilled' ? bingP1Settled.value : [];
  const bingP2 = bingP2Settled.status === 'fulfilled' ? bingP2Settled.value : [];
  const ddgWeb = ddgWebSettled.status === 'fulfilled' ? ddgWebSettled.value : [];
  const wikiResults = wikiSettled.status === 'fulfilled' ? wikiSettled.value : [];
  const newsResults = newsSettled.status === 'fulfilled' ? newsSettled.value : [];
  const ytResults = ytSettled.status === 'fulfilled' ? ytSettled.value : [];
  const previewImages = previewImgSettled.status === 'fulfilled' ? previewImgSettled.value : [];
  const previewMaps = mapsPreviewSettled.status === 'fulfilled' ? mapsPreviewSettled.value : [];

  const combined: WebSearchResult[] = [];
  const seenUrls = new Set<string>();
  const hostCounts = new Map<string, number>();
  let wikiAddedCount = 0;
  const maxWikiAllowed = preferredEngine === 'wikipedia' ? 14 : 1;
  const maxPerHost = preferredEngine === 'wikipedia' ? 14 : 2;

  const pushUnique = (items: WebSearchResult[], ignoreHostCap = false) => {
    for (const item of items) {
      const isWiki = item.url.includes('wikipedia.org');
      if (isWiki && wikiAddedCount >= maxWikiAllowed) continue;
      const key = canonicalizeUrlKey(item.url);
      if (seenUrls.has(key)) continue;
      const host = item.source.toLowerCase();
      if (!ignoreHostCap && !isWiki && (hostCounts.get(host) || 0) >= maxPerHost) continue;

      seenUrls.add(key);
      if (isWiki) wikiAddedCount++;
      else hostCounts.set(host, (hostCounts.get(host) || 0) + 1);
      combined.push(item);
    }
  };

  if (category === 'shopping') {
    const shoppingLinks: WebSearchResult[] = [
      {
        id: `shop-heureka-${trimmed}`,
        title: `${trimmed} — Srovnání cen a recenzí na Heureka.cz`,
        url: `https://www.heureka.cz/?h%5Bfraze%5D=${encodeURIComponent(trimmed)}`,
        displayUrl: 'heureka.cz › vyhledávání',
        snippet: `Porovnejte ceny a uživatelské recenze pro „${trimmed}“ napříč českými e-shopy.`,
        source: 'Heureka.cz',
      },
      {
        id: `shop-zbozi-${trimmed}`,
        title: `${trimmed} — Nabídky e-shopů na Zboží.cz`,
        url: `https://www.zbozi.cz/hledani/?q=${encodeURIComponent(trimmed)}`,
        displayUrl: 'zbozi.cz › hledání',
        snippet: `Aktuální nabídky, dostupnost skladem a ceny pro „${trimmed}“ na Zboží.cz.`,
        source: 'Zboží.cz',
      },
      {
        id: `shop-alza-${trimmed}`,
        title: `${trimmed} — Vyhledat na Alza.cz`,
        url: `https://www.alza.cz/search.htm?exps=${encodeURIComponent(trimmed)}`,
        displayUrl: 'alza.cz › vyhledávání',
        snippet: `Prohlédnout produkty, parametry a hodnocení pro „${trimmed}“ na Alza.cz.`,
        source: 'Alza.cz',
      },
    ];
    pushUnique(shoppingLinks);
    pushUnique(seznamShop);
    pushUnique(seznamP1);
    pushUnique(bingHtml);
    pushUnique(bingP1);
    pushUnique(bingP2);
    pushUnique(ddgWeb);
    if (grounded?.results?.length) pushUnique(grounded.results);
  } else if (category === 'videos') {
    pushUnique(ytResults, true);
    if (grounded?.results?.length) pushUnique(grounded.results);
    pushUnique(seznamP1.slice(0, 4));
    pushUnique(bingP1.slice(0, 4));
  } else if (category === 'news') {
    pushUnique(newsResults, true);
    if (grounded?.results?.length) pushUnique(grounded.results);
    pushUnique(seznamP1.slice(0, 4));
    pushUnique(bingP1.slice(0, 4));
  } else if (preferredEngine === 'wikipedia') {
    pushUnique(wikiResults, true);
    pushUnique(seznamP1.slice(0, 6));
  } else {
    // Google-scale diverse full-web ranking: Seznam Czech Web + Bing Web + DuckDuckGo Web FIRST (max 2 per host, max 1 Wikipedia!)
    if (braveResults?.length) pushUnique(braveResults);
    if (grounded?.results?.length) pushUnique(grounded.results);

    const maxLen = Math.max(seznamP1.length, bingHtml.length, bingP1.length, ddgWeb.length);
    for (let i = 0; i < maxLen; i++) {
      if (seznamP1[i]) pushUnique([seznamP1[i]]);
      if (bingHtml[i]) pushUnique([bingHtml[i]]);
      if (bingP1[i]) pushUnique([bingP1[i]]);
      if (ddgWeb[i]) pushUnique([ddgWeb[i]]);
    }
    pushUnique(seznamP2);
    pushUnique(bingP2);
    pushUnique(newsResults.slice(0, 3));
    pushUnique(ytResults.slice(0, 2));
    // At most 1 Wikipedia article as secondary reference (never flooding search results)
    pushUnique(wikiResults.slice(0, 1));
  }

  // Generate genuinely helpful Raven AI Overview
  let subtitle = grounded?.subtitle;
  let summary = grounded?.summary;
  let summaryPoints = grounded?.summaryPoints;
  let facts = grounded?.facts;
  let summarySources = grounded?.summarySources;
  let relatedQueries = grounded?.relatedQueries;
  let summaryTitle = summary ? 'Raven AI přehled' : undefined;
  let usedAi = Boolean(summary);

  if (!skipAi && !summary) {
    const synthesized = await generateGeminiOverviewFromSources(trimmed, category, combined).catch(
      () => null
    );
    if (synthesized?.summary) {
      subtitle = synthesized.subtitle;
      summary = synthesized.summary;
      summaryPoints = synthesized.summaryPoints;
      facts = synthesized.facts;
      summarySources = synthesized.summarySources;
      relatedQueries = synthesized.relatedQueries;
      summaryTitle = 'Raven AI přehled';
      usedAi = true;
    }
  }

  if (!skipAi && !summary) {
    const wikiSummary = await fetchWikipediaSummaryFallback(trimmed).catch(() => undefined);
    if (wikiSummary) {
      summary = wikiSummary;
      summaryTitle = 'Rychlý přehled';
    }
  }

  // Build Knowledge Panel for 'all' category when we have entity facts or summary
  const isHowToOrQuestionQuery =
    /^(jak|co\s+je|proč|kdy|kde|kolik|kter[ýáé]|jak[ýáé]|nejlepš[íi]|recenze|návod|srovnán[íi]|tipy)\b/i.test(
      trimmed
    );
  const verifiedWikiImages = previewImages.filter((img) => img.source.startsWith('Wikiped'));
  let knowledgePanel: KnowledgePanelData | undefined;
  if (category === 'all' && ((facts && facts.length > 0) || (!isHowToOrQuestionQuery && wikiResults.length > 0))) {
    const primaryWiki = wikiResults[0];
    const hasEntityWikiMatch = Boolean(
      primaryWiki &&
        !isHowToOrQuestionQuery &&
        primaryWiki.title.toLowerCase().includes(trimmed.toLowerCase().split(' ')[0] || '')
    );
    const cleanEntityTitle = hasEntityWikiMatch && primaryWiki
      ? primaryWiki.title.replace(/\s+[—–-]\s+Wikipedi[ae]$/i, '').trim()
      : trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    const kpImage = !isHowToOrQuestionQuery
      ? verifiedWikiImages[0]?.thumbnailUrl || verifiedWikiImages[1]?.thumbnailUrl
      : undefined;
    const shortLeadSentence = summary ? summary.split(/(?<=[.!?])\s+/)[0] : '';
    knowledgePanel = {
      title: cleanEntityTitle,
      subtitle: subtitle || (isHowToOrQuestionQuery ? 'Klíčové parametry' : 'Přehled tématu'),
      description: hasEntityWikiMatch && primaryWiki?.snippet
        ? primaryWiki.snippet
        : isHowToOrQuestionQuery
          ? ''
          : shortLeadSentence,
      imageUrl: kpImage,
      wikiUrl: hasEntityWikiMatch ? primaryWiki?.url : undefined,
      facts:
        facts && facts.length > 0
          ? facts.slice(0, 4)
          : (summaryPoints || []).slice(0, 3).map((pt, i) => ({
              label: i === 0 ? 'Tip' : i === 1 ? 'Důležité' : 'Detail',
              value: pt,
            })),
    };
  }

  const newsCards: NewsCardItem[] | undefined =
    category === 'all' && newsResults.length > 0
      ? newsResults.slice(0, 3).map((item, idx) => ({
          id: item.id,
          title: item.title,
          url: item.url,
          source: item.source,
          publishedAt: item.publishedAt,
          thumbnailUrl: !isHowToOrQuestionQuery
            ? verifiedWikiImages[(idx + 1) % Math.max(1, verifiedWikiImages.length)]?.thumbnailUrl
            : undefined,
        }))
      : undefined;

  const providers: string[] = [];
  if (seznamP1.length || bingHtml.length || bingP1.length || ddgWeb.length) {
    providers.push('Raven Web Index');
  }
  if (usedAi) providers.push('Raven AI');
  if (braveResults?.length) providers.push('Brave Search');
  if (newsResults.length) providers.push('Zprávy');
  if (ytResults.length) providers.push('YouTube');

  const productCards =
    category === 'all' || category === 'shopping'
      ? buildProductCards(trimmed, combined, seznamShop, previewImages, category === 'shopping')
      : undefined;

  const payload: SearchResponse = {
    query: trimmed,
    category,
    providerUsed: providers.length ? providers.join(' · ') : 'Webové vyhledávání',
    elapsedMs: Date.now() - start,
    summary,
    summaryTitle,
    summaryPoints: summaryPoints?.length ? summaryPoints : undefined,
    summarySources: summarySources?.length ? summarySources : undefined,
    knowledgePanel,
    newsCards,
    productCards,
    previewImages: previewImages.length ? previewImages : undefined,
    maps: previewMaps.length ? previewMaps.slice(0, 4) : undefined,
    relatedQueries: relatedQueries?.length ? relatedQueries : undefined,
    results: combined.slice(0, 28),
    page: 1,
    hasMore: (category === 'all' || category === 'web' || category === 'shopping') && combined.length >= 8,
    totalEstimate: combined.length >= 8 ? 'Tisíce webových výsledků' : undefined,
    notice:
      combined.length === 0
        ? 'Vyhledávací API nevrátilo žádné výsledky pro tento dotaz.'
        : undefined,
  };

  setCachedSearch(cacheKey, payload);
  return payload;
}

export function getConfiguredProviders() {
  return {
    ravenWebIndex: true,
    googleSearchGrounding: Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ),
    braveSearchApi: Boolean(process.env.BRAVE_SEARCH_API_KEY),
    wikipediaApi: true,
    googleNewsRss: true,
    youtubeLiveSearch: true,
    wikimediaCommonsImages: true,
    openStreetMapNominatim: true,
    duckDuckGoAutocomplete: true,
  };
}
