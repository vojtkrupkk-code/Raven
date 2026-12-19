import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  ExternalLink,
  Globe,
  Lock,
  Mail,
  MapPin,
  Monitor,
  Play,
  ShieldAlert,
} from 'lucide-react';
import { getRavenApiBase, isLocalInstalledApp, runLiveSearch } from '../core/desktopBridge';
import type {
  MapSearchResult,
  ReaderViewResponse,
  SecurityAssessment,
  UrlInspectionResult,
} from '../core/types';
import {
  buildSearchUrl,
  formatDomain,
  RAVEN_HOME_URL,
  RAVEN_MAIL_URL,
  RAVEN_SETTINGS_URL,
} from '../core/urlUtils';

interface WebPageViewProps {
  url: string;
  reloadNonce: number;
  security: SecurityAssessment;
  phishingBypassed: boolean;
  onBypassPhishing: (url: string) => void;
  onGoBackOrHome: () => void;
  onTitleDiscovered: (url: string, title: string) => void;
  onNavigate: (url: string, title?: string) => void;
  onOpenInNewTab: (url: string) => void;
}

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

function parseYouTubeVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return YOUTUBE_ID_PATTERN.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (u.pathname === '/watch') {
        const id = u.searchParams.get('v') || '';
        return YOUTUBE_ID_PATTERN.test(id) ? id : null;
      }
      const shortsMatch = u.pathname.match(/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})/);
      if (shortsMatch) return shortsMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

function parseMapsTarget(rawUrl: string): { isMaps: boolean; query: string; lat?: number; lon?: number } {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const isGoogleMaps =
      host === 'maps.google.com' ||
      ((host === 'google.com' || host === 'google.cz') && u.pathname.startsWith('/maps'));
    if (!isGoogleMaps) return { isMaps: false, query: '' };

    const q = u.searchParams.get('query') || u.searchParams.get('q') || '';
    const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      return { isMaps: true, query: q, lat: Number(coordMatch[1]), lon: Number(coordMatch[2]) };
    }
    const atMatch = u.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (atMatch) {
      return { isMaps: true, query: q, lat: Number(atMatch[1]), lon: Number(atMatch[2]) };
    }
    return { isMaps: true, query: q || 'Praha' };
  } catch {
    return { isMaps: false, query: '' };
  }
}

const INTERACTIVE_WEB_APPS: Array<{
  id: string;
  name: string;
  hostMatch: string[];
  url: string;
  subtitle: string;
  isWebmail?: boolean;
}> = [
  {
    id: 'gmail',
    name: 'Gmail',
    hostMatch: ['mail.google.com', 'gmail.com'],
    url: 'https://mail.google.com',
    subtitle: 'E-mailová schránka Google',
    isWebmail: true,
  },
  {
    id: 'seznam',
    name: 'Seznam Email',
    hostMatch: ['email.seznam.cz', 'login.szn.cz'],
    url: 'https://email.seznam.cz',
    subtitle: 'Česká e-mailová schránka Seznam.cz',
    isWebmail: true,
  },
  {
    id: 'outlook',
    name: 'Outlook',
    hostMatch: ['outlook.live.com', 'outlook.office.com', 'outlook.office365.com'],
    url: 'https://outlook.live.com',
    subtitle: 'E-mail a kalendář Microsoft Outlook',
    isWebmail: true,
  },
  {
    id: 'youtube',
    name: 'YouTube',
    hostMatch: ['youtube.com', 'm.youtube.com'],
    url: 'https://www.youtube.com',
    subtitle: 'Reálná stránka youtube.com',
  },
];

const KNOWN_DIRECT_EMBED_SUFFIXES = [
  'wikipedia.org',
  'wikimedia.org',
  'wiktionary.org',
  'wikivoyage.org',
  'openstreetmap.org',
  'archive.org',
  'example.com',
];

function isKnownDirectEmbedHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return KNOWN_DIRECT_EMBED_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`));
  } catch {
    return false;
  }
}

function detectInteractiveWebApp(rawUrl: string) {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, '').toLowerCase();
    return INTERACTIVE_WEB_APPS.find((s) => s.hostMatch.includes(host)) || null;
  } catch {
    return null;
  }
}

function InTabMapsView({
  initialQuery,
  initialLat,
  initialLon,
  originalUrl,
}: {
  initialQuery: string;
  initialLat?: number;
  initialLon?: number;
  originalUrl: string;
}) {
  const [queryText, setQueryText] = useState(initialQuery);
  const [place, setPlace] = useState<MapSearchResult | null>(
    initialLat !== undefined && initialLon !== undefined
      ? {
          id: 'coord',
          name: initialQuery || `${initialLat.toFixed(4)}, ${initialLon.toFixed(4)}`,
          displayName: `${initialLat.toFixed(5)}, ${initialLon.toFixed(5)}`,
          lat: initialLat,
          lon: initialLon,
          osmUrl: `https://www.openstreetmap.org/?mlat=${initialLat}&mlon=${initialLon}#map=14/${initialLat}/${initialLon}`,
          googleMapsUrl: originalUrl,
        }
      : null
  );

  const searchPlace = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    runLiveSearch(trimmed, 'maps', 'hybrid')
      .then((res) => {
        if (res.maps && res.maps[0]) {
          setPlace(res.maps[0]);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (initialLat === undefined || initialLon === undefined) {
      searchPlace(initialQuery || 'Praha');
    }
  }, [initialQuery, initialLat, initialLon]);

  const lat = place?.lat ?? 50.0755;
  const lon = place?.lon ?? 14.4378;
  const delta = 0.045;
  const embedSrc = place?.boundingBox
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${place.boundingBox[2]},${place.boundingBox[0]},${place.boundingBox[3]},${place.boundingBox[1]}&layer=mapnik&marker=${lat},${lon}`
    : `https://www.openstreetmap.org/export/embed.html?bbox=${lon - delta},${lat - delta},${lon + delta},${lat + delta}&layer=mapnik&marker=${lat},${lon}`;

  return (
    <main className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#0B0F17]">
      <div className="px-4 py-2.5 bg-white/80 dark:bg-[#15182C] border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 min-w-0">
          <MapPin className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span className="font-semibold truncate">{place?.name || 'Interaktivní mapa Raven'}</span>
          <span className="text-slate-400 font-mono-tabular hidden sm:inline">
            {lat.toFixed(4)}, {lon.toFixed(4)}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-1 max-w-sm justify-end">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              searchPlace(queryText);
            }}
            className="flex items-center gap-1.5 flex-1"
          >
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Najít místo na mapě…"
              className="flex-1 h-8 px-3 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-xs focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              className="h-8 px-3.5 rounded-full bg-[#4338CA] text-white text-xs font-medium cursor-pointer"
            >
              Hledat
            </button>
          </form>
          <a
            href={originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8 px-3 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1 shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Google Mapy
          </a>
        </div>
      </div>
      <iframe
        key={`${lat}-${lon}`}
        title={place?.name || 'Interaktivní mapa Raven'}
        src={embedSrc}
        referrerPolicy="strict-origin-when-cross-origin"
        className="flex-1 w-full border-0 bg-slate-100"
      />
    </main>
  );
}

export function WebPageView({
  url,
  reloadNonce,
  security,
  phishingBypassed,
  onBypassPhishing,
  onGoBackOrHome,
  onTitleDiscovered,
  onNavigate,
  onOpenInNewTab,
}: WebPageViewProps) {
  const [inspection, setInspection] = useState<UrlInspectionResult | null>(null);
  const [readerDoc, setReaderDoc] = useState<ReaderViewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'auto' | 'iframe' | 'proxy' | 'reader'>('auto');
  const proxyIframeRef = useRef<HTMLIFrameElement | null>(null);

  const isPhishingBlocked = security.level === 'phishing' && !phishingBypassed;
  const youtubeVideoId = useMemo(() => parseYouTubeVideoId(url), [url]);
  const mapsTarget = useMemo(() => parseMapsTarget(url), [url]);
  const interactiveApp = useMemo(() => detectInteractiveWebApp(url), [url]);
  const localAppMode = isLocalInstalledApp();

  // Receive in-tab link & form navigation messages from the sandboxed /api/browse iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!proxyIframeRef.current || event.source !== proxyIframeRef.current.contentWindow) {
        return;
      }
      const data = event.data as
        | { type?: string; url?: string; newTab?: boolean; title?: string }
        | null
        | undefined;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'raven:proxy-navigate' && typeof data.url === 'string') {
        try {
          const parsed = new URL(data.url);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
          if (data.newTab) {
            onOpenInNewTab(parsed.href);
          } else {
            onNavigate(parsed.href);
          }
        } catch {
          // ignore malformed URL
        }
      } else if (data.type === 'raven:proxy-ready' && typeof data.title === 'string' && data.title.trim()) {
        onTitleDiscovered(url, data.title.trim());
      } else if (data.type === 'raven:proxy-failed') {
        const failReason =
          typeof (data as { reason?: string }).reason === 'string'
            ? (data as { reason?: string }).reason
            : undefined;
        setInspection((prev) =>
          prev
            ? {
                ...prev,
                proxyable: false,
                embedBlockedReason: failReason || prev.embedBlockedReason,
              }
            : prev
        );
        setViewMode('reader');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [url, onNavigate, onOpenInNewTab, onTitleDiscovered]);

  useEffect(() => {
    setViewMode('auto');
    setReaderDoc(null);

    if (isPhishingBlocked || youtubeVideoId || mapsTarget.isMaps) {
      setLoading(false);
      setInspection(null);
      return;
    }

    // Auth-protected webmail & YouTube root need real native browser cookies/login (never HTML-proxied for credential safety)
    if (interactiveApp) {
      setInspection({
        url,
        finalUrl: url,
        protocol: url.startsWith('https:') ? 'https:' : 'http:',
        title: interactiveApp.name,
        description: interactiveApp.subtitle,
        embeddable: false,
        proxyable: false,
        reachable: true,
        embedBlockedReason: `Webová služba ${interactiveApp.name} nepovoluje vložení do webového rámu (X-Frame-Options).`,
      });
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const apiBase = getRavenApiBase();
    const timeoutId = localAppMode ? window.setTimeout(() => controller.abort(), 3000) : null;

    fetch(`${apiBase}/api/inspect-url?url=${encodeURIComponent(url)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(async (data: UrlInspectionResult | null) => {
        if (timeoutId) window.clearTimeout(timeoutId);
        if (!data) {
          // Offline / local file:// fallback: only embed hosts known to allow framing, never render broken sad-face iframes
          setInspection({
            url,
            finalUrl: url,
            protocol: url.startsWith('https:') ? 'https:' : 'http:',
            title: formatDomain(url),
            description: '',
            embeddable: isKnownDirectEmbedHost(url),
            proxyable: false,
            reachable: true,
          });
          return;
        }

        setInspection(data);
        if (data.title && data.title !== url) {
          onTitleDiscovered(url, data.title);
        }

        // Only fetch Reader View automatically if neither direct iframe nor live /api/browse viewer can render it
        if (!data.embeddable && !data.proxyable) {
          const readerRes = await fetch(`${apiBase}/api/reader-view?url=${encodeURIComponent(url)}`, {
            signal: controller.signal,
          }).catch(() => null);
          if (readerRes && readerRes.ok) {
            const doc = (await readerRes.json()) as ReaderViewResponse;
            setReaderDoc(doc);
            if (doc.title && doc.title !== url) {
              onTitleDiscovered(url, doc.title);
            }
          }
        }
      })
      .catch(() => {
        if (timeoutId) window.clearTimeout(timeoutId);
        setInspection({
          url,
          finalUrl: url,
          protocol: url.startsWith('https:') ? 'https:' : 'http:',
          title: formatDomain(url),
          description: '',
          embeddable: isKnownDirectEmbedHost(url),
          proxyable: false,
          reachable: true,
        });
      })
      .finally(() => {
        setLoading(false);
      });

    return () => {
      if (timeoutId) window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [url, reloadNonce, isPhishingBlocked, youtubeVideoId, mapsTarget.isMaps, localAppMode, interactiveApp]);

  const handleSwitchToReader = () => {
    setViewMode('reader');
    if (readerDoc) return;
    setLoading(true);
    const apiBase = getRavenApiBase();
    fetch(`${apiBase}/api/reader-view?url=${encodeURIComponent(url)}`)
      .then((r) => (r.ok ? (r.json() as Promise<ReaderViewResponse>) : null))
      .then((doc) => {
        if (doc) setReaderDoc(doc);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  // 1. Phishing Interstitial
  if (isPhishingBlocked) {
    return (
      <main className="flex-1 flex items-center justify-center p-6 bg-[#FEF2F2] dark:bg-[#1A0D10] text-slate-900 dark:text-slate-100 overflow-y-auto">
        <div className="w-full max-w-[560px] p-8 rounded-3xl bg-white dark:bg-[#141B29] border border-red-200 dark:border-red-900/70 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/70 text-red-600 dark:text-red-400 inline-flex items-center justify-center mb-5">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-semibold">Raven zablokoval podezřelou stránku</h1>
          <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Ochrana před phishingem vyhodnotila adresu{' '}
            <span className="font-mono-tabular text-red-700 dark:text-red-300 break-all">{url}</span>{' '}
            jako rizikovou.
          </p>
          {security.reasons.length > 0 && (
            <ul className="mt-4 p-4 rounded-2xl bg-red-50/70 dark:bg-red-950/35 border border-red-100 dark:border-red-900/50 space-y-1.5 text-xs text-red-900/90 dark:text-red-200">
              {security.reasons.map((reason, idx) => (
                <li key={idx}>• {reason}</li>
              ))}
            </ul>
          )}
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onGoBackOrHome}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-full inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Zpět do bezpečí
            </button>
            <button
              type="button"
              onClick={() => onBypassPhishing(url)}
              className="px-4 py-2.5 text-xs font-medium text-slate-500 hover:text-red-700 cursor-pointer"
            >
              Přesto pokračovat (na vlastní riziko)
            </button>
          </div>
        </div>
      </main>
    );
  }

  // 2. Direct YouTube Video Link (/watch?v=...) -> Official YouTube Player + direct link to youtube.com
  if (youtubeVideoId) {
    return (
      <main className="flex-1 flex flex-col bg-[#0B0F17] min-h-0">
        <div className="px-4 py-2 bg-[#141729] border-b border-white/10 flex items-center justify-between gap-3 text-xs text-slate-300">
          <div className="flex items-center gap-2 min-w-0">
            <Play className="w-3.5 h-3.5 text-red-400 shrink-0" />
            <span className="font-medium truncate">YouTube · {url}</span>
          </div>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-300 hover:underline inline-flex items-center gap-1 shrink-0"
          >
            Otevřít na youtube.com
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
        <iframe
          key={`${youtubeVideoId}-${reloadNonce}`}
          title="YouTube video"
          src={`https://www.youtube-nocookie.com/embed/${youtubeVideoId}?rel=0`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          className="flex-1 w-full border-0 bg-black"
        />
      </main>
    );
  }

  // 3. Interactive Maps directly in tab
  if (mapsTarget.isMaps) {
    return (
      <InTabMapsView
        initialQuery={mapsTarget.query}
        initialLat={mapsTarget.lat}
        initialLon={mapsTarget.lon}
        originalUrl={url}
      />
    );
  }

  // 4. Loading State
  if (loading) {
    return (
      <main className="flex-1 flex flex-col items-center justify-center p-8 bg-gradient-to-br from-[#C4CBFB] via-[#ECEAF7] to-[#FDE7DC] dark:from-[#121528] dark:via-[#171A30] dark:to-[#221B32] text-slate-600 dark:text-slate-300">
        <div className="w-6 h-6 border-2 border-indigo-300 dark:border-white/20 border-t-[#4338CA] dark:border-t-indigo-400 rounded-full animate-spin mb-3" />
        <p className="text-sm font-medium">Načítám {formatDomain(url)}…</p>
      </main>
    );
  }

  const apiBase = getRavenApiBase();
  const shouldShowDirectIframe =
    viewMode === 'iframe' || (viewMode === 'auto' && Boolean(inspection?.embeddable));
  const shouldShowProxyIframe =
    !shouldShowDirectIframe &&
    (viewMode === 'proxy' || (viewMode === 'auto' && Boolean(inspection?.proxyable)));
  const hasReadableContent = Boolean(
    readerDoc && (readerDoc.blocks.length > 0 || readerDoc.description) && !interactiveApp
  );
  const shouldShowReader =
    !shouldShowDirectIframe && !shouldShowProxyIframe && (viewMode === 'reader' || hasReadableContent);
  const domain = formatDomain(url);

  // 5A. Live Full-Bleed Real Website Iframe (Direct for embeddable hosts, or Sandboxed /api/browse Live Renderer for X-Frame-Options public websites!)
  if (shouldShowDirectIframe || shouldShowProxyIframe) {
    const iframeSrc = shouldShowProxyIframe
      ? `${apiBase}/api/browse?url=${encodeURIComponent(url)}`
      : url;

    return (
      <main className="flex-1 flex flex-col bg-white dark:bg-[#0B0F17] min-h-0">
        <div className="px-4 py-1.5 bg-white/90 dark:bg-[#15182C] border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-slate-700 dark:text-slate-200">
            {security.level === 'secure' ? (
              <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span className="truncate font-medium">{inspection?.title || domain}</span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="font-mono-tabular text-slate-400 truncate hidden sm:inline">{domain}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#4338CA] dark:text-indigo-300 hover:underline font-medium whitespace-nowrap"
            >
              Otevřít naplno
              <ExternalLink className="w-3 h-3" />
            </a>
            {!interactiveApp && (
              <button
                type="button"
                onClick={handleSwitchToReader}
                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-[#4338CA] dark:hover:text-indigo-300 font-medium cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Čtečka
              </button>
            )}
          </div>
        </div>
        {shouldShowProxyIframe ? (
          <iframe
            ref={proxyIframeRef}
            key={`proxy-${url}-${reloadNonce}`}
            title={inspection?.title || domain}
            src={iframeSrc}
            sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
            referrerPolicy="strict-origin-when-cross-origin"
            className="flex-1 w-full border-0 bg-white"
          />
        ) : (
          <iframe
            key={`direct-${url}-${reloadNonce}`}
            title={inspection?.title || domain}
            src={iframeSrc}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; microphone; camera"
            referrerPolicy="strict-origin-when-cross-origin"
            className="flex-1 w-full border-0 bg-white"
          />
        )}
      </main>
    );
  }

  // 6. Real Interactive Websites & Webmail (YouTube, Gmail, Seznam Email, Outlook, GitHub, Reddit)
  // Honest, zero-fake launcher when browser X-Frame-Options prevents embedding in web preview.
  if (interactiveApp || readerDoc?.isAuthRestricted) {
    const webmailList = INTERACTIVE_WEB_APPS.filter((a) => a.isWebmail);
    const isMail = Boolean(interactiveApp?.isWebmail || readerDoc?.isAuthRestricted);

    return (
      <main className="flex-1 flex items-center justify-center p-6 bg-gradient-to-br from-[#C4CBFB] via-[#ECEAF7] to-[#FDE7DC] dark:from-[#121528] dark:via-[#171A30] dark:to-[#221B32] text-[#1B1D30] dark:text-slate-100 overflow-y-auto">
        <div className="w-full max-w-[600px] p-7 sm:p-8 rounded-3xl bg-white/82 dark:bg-[#181C32]/92 backdrop-blur-xl border border-white/85 dark:border-white/15 shadow-xl">
          <div className="flex items-center gap-3.5 mb-4">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 text-[#4338CA] dark:text-indigo-300 inline-flex items-center justify-center shrink-0">
              {isMail ? <Mail className="w-5 h-5" /> : <Globe className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold truncate">
                {interactiveApp ? interactiveApp.name : domain}
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="font-mono-tabular truncate">{url}</span>
              </div>
            </div>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            Stránka <strong>{interactiveApp ? interactiveApp.name : domain}</strong> blokuje vkládání do webového
            rámu (<span className="font-mono-tabular text-xs">X-Frame-Options</span> / přihlašovací cookies).
            Otevřete reálnou stránku přímo jedním kliknutím níže — v plném desktopovém prohlížeči{' '}
            <strong>Raven Chromium (Electron)</strong> se pak všechny weby, YouTube i e-maily načítají přímo
            uvnitř karet bez omezení.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            {interactiveApp?.id === 'gmail' && (
              <button
                type="button"
                onClick={() => onNavigate(RAVEN_MAIL_URL, 'Gmail')}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#5B4CE6] hover:bg-[#4E3FD9] rounded-full inline-flex items-center gap-2 shadow-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                <Mail className="w-4 h-4" />
                Otevřít Gmail přímo v Ravenu
              </button>
            )}
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={`px-5 py-2.5 text-sm font-medium rounded-full inline-flex items-center gap-2 shadow-sm transition-colors whitespace-nowrap ${
                interactiveApp?.id === 'gmail'
                  ? 'text-slate-700 dark:text-slate-100 bg-white/85 dark:bg-white/10 border border-white/80 dark:border-white/15 hover:bg-white'
                  : 'text-white bg-[#4338CA] hover:bg-[#3730A3]'
              }`}
            >
              Otevřít reálnou stránku {interactiveApp ? interactiveApp.name : domain}
              <ExternalLink className="w-4 h-4" />
            </a>
            {interactiveApp?.id === 'youtube' && (
              <button
                type="button"
                onClick={() => onNavigate(buildSearchUrl('nejlepší videa', 'videos'))}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white/80 dark:bg-white/10 border border-white/80 dark:border-white/15 hover:bg-white rounded-full inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-red-500" />
                Přehrávat videa v Raven
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate(`${RAVEN_SETTINGS_URL}?section=desktop`)}
              className="px-3.5 py-2.5 text-xs font-medium text-[#4338CA] dark:text-indigo-300 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5" />
              Plný desktop Electron (Windows)
            </button>
          </div>

          {isMail && (
            <div className="mt-6 pt-5 border-t border-slate-300/35 dark:border-white/10">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2.5">
                Rychlé otevření e-mailových schránek
              </div>
              <div className="flex flex-wrap gap-2">
                {webmailList.map((svc) => (
                  <a
                    key={svc.id}
                    href={svc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-1.5 rounded-full text-xs font-medium border bg-white/80 dark:bg-white/10 border-white/80 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-indigo-400 inline-flex items-center gap-1.5 transition-colors"
                  >
                    {svc.name}
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    );
  }

  // 7. Automatic In-Tab Raven Reader View for articles whose hosts block iframe embedding
  if (shouldShowReader && readerDoc) {
    return (
      <main className="flex-1 flex flex-col bg-gradient-to-br from-[#DCE0FC] via-[#F4F2FA] to-[#FDF0E8] dark:from-[#121528] dark:via-[#171A30] dark:to-[#221B32] text-[#1B1D30] dark:text-slate-100 min-h-0 overflow-y-auto">
        <div className="sticky top-0 z-10 px-4 py-2 bg-white/75 dark:bg-[#15182C]/90 backdrop-blur-xl border-b border-white/70 dark:border-white/10 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-slate-700 dark:text-slate-200">
            <BookOpen className="w-3.5 h-3.5 text-[#4338CA] dark:text-indigo-300 shrink-0" />
            <span className="font-semibold">Čtečka Raven</span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="font-mono-tabular text-slate-500 dark:text-slate-400 truncate">{domain}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#4338CA] dark:text-indigo-300 hover:underline font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              Otevřít originální web
              <ExternalLink className="w-3 h-3" />
            </a>
            {(inspection?.proxyable || inspection?.embeddable) && (
              <button
                type="button"
                onClick={() => setViewMode(inspection?.proxyable ? 'proxy' : 'iframe')}
                className="text-slate-600 dark:text-slate-300 hover:text-[#4338CA] dark:hover:text-indigo-300 font-medium cursor-pointer whitespace-nowrap"
              >
                Živý web
              </button>
            )}
          </div>
        </div>

        <article className="max-w-[760px] w-full mx-auto px-5 sm:px-8 py-8">
          <div className="p-6 sm:p-8 rounded-3xl bg-white/80 dark:bg-white/6 backdrop-blur-xl border border-white/80 dark:border-white/12 shadow-[0_12px_32px_rgba(30,27,75,0.06)]">
            <header className="mb-6">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
                <span className="font-semibold text-[#4338CA] dark:text-indigo-300">
                  {readerDoc.siteName}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{domain}</span>
                {readerDoc.wordCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>~{Math.max(1, Math.round(readerDoc.wordCount / 200))} min čtení</span>
                  </>
                )}
              </div>
              <h1 className="text-2xl sm:text-[28px] font-semibold leading-tight tracking-[-0.02em]">
                {readerDoc.title}
              </h1>
              {readerDoc.description && (
                <p className="mt-3 text-[15.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {readerDoc.description}
                </p>
              )}
            </header>

            {readerDoc.heroImage && (
              <div className="mb-6 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-900 border border-white/70 dark:border-white/10">
                <img
                  src={readerDoc.heroImage}
                  alt={readerDoc.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[380px] object-cover"
                />
              </div>
            )}

            <div className="space-y-4 text-[15.5px] leading-[1.75] text-slate-800 dark:text-slate-200">
              {readerDoc.blocks.map((block, idx) => {
                if (block.type === 'h2') {
                  return (
                    <h2 key={idx} className="pt-3 text-xl font-semibold">
                      {block.text}
                    </h2>
                  );
                }
                if (block.type === 'h3') {
                  return (
                    <h3 key={idx} className="pt-2 text-lg font-semibold">
                      {block.text}
                    </h3>
                  );
                }
                if (block.type === 'li') {
                  return (
                    <div key={idx} className="flex items-start gap-2.5 pl-1">
                      <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
                      <span>{block.text}</span>
                    </div>
                  );
                }
                return <p key={idx}>{block.text}</p>;
              })}
            </div>

            {readerDoc.links.length > 0 && (
              <section
                aria-label="Odkazy ze stránky"
                className="mt-8 pt-6 border-t border-slate-300/35 dark:border-white/10"
              >
                <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-slate-500 mb-3">
                  Související odkazy
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {readerDoc.links.slice(0, 10).map((lnk, idx) => (
                    <button
                      key={`${lnk.url}-${idx}`}
                      type="button"
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey) {
                          onOpenInNewTab(lnk.url);
                        } else {
                          onNavigate(lnk.url, lnk.text);
                        }
                      }}
                      onAuxClick={(e) => {
                        if (e.button === 1) {
                          e.preventDefault();
                          onOpenInNewTab(lnk.url);
                        }
                      }}
                      className="px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-white/8 border border-white/80 dark:border-white/12 hover:border-indigo-400 text-left text-xs font-medium text-[#1A4FD8] dark:text-[#81A4FF] truncate cursor-pointer"
                    >
                      {lnk.text}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </article>
      </main>
    );
  }

  // 8. Clean Fallback when server inspection & reader both cannot embed the site
  return (
    <main className="flex-1 flex items-center justify-center p-6 bg-gradient-to-br from-[#C4CBFB] via-[#ECEAF7] to-[#FDE7DC] dark:from-[#121528] dark:via-[#171A30] dark:to-[#221B32] text-[#1B1D30] dark:text-slate-100 overflow-y-auto">
      <div className="w-full max-w-[540px] p-7 rounded-3xl bg-white/82 dark:bg-[#181C32]/92 backdrop-blur-xl border border-white/80 dark:border-white/15 shadow-xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 text-[#4338CA] dark:text-indigo-300 inline-flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold truncate">{inspection?.title || domain}</h1>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular truncate">
              {url}
            </div>
          </div>
        </div>

        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          {readerDoc?.reason ||
            inspection?.embedBlockedReason ||
            `Stránka ${domain} nepovoluje vkládání v režimu webové ukázky. Otevřete reálnou stránku přímo tlačítkem níže.`}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-full inline-flex items-center gap-2 transition-colors"
          >
            Otevřít reálnou stránku
            <ExternalLink className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={() => onNavigate(buildSearchUrl(domain, 'all'))}
            className="px-3.5 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-white/10 border border-white/80 dark:border-white/15 hover:bg-white rounded-full cursor-pointer"
          >
            Vyhledat {domain}
          </button>
          <button
            type="button"
            onClick={() => onNavigate(RAVEN_HOME_URL)}
            className="px-3 py-2.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-full cursor-pointer"
          >
            Domů
          </button>
        </div>
      </div>
    </main>
  );
}
