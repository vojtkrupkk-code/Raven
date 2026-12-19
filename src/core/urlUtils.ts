import type { SearchCategory, SearchEngineOption, SecurityAssessment } from './types';

export const RAVEN_HOME_URL = 'raven://home';
export const RAVEN_SETTINGS_URL = 'raven://settings';
export const RAVEN_BOOKMARKS_URL = 'raven://settings?section=bookmarks';
export const RAVEN_HISTORY_URL = 'raven://settings?section=history';
export const RAVEN_DOWNLOADS_URL = 'raven://settings?section=downloads';
export const RAVEN_PRIVACY_URL = 'raven://settings?section=privacy';
export const RAVEN_WEATHER_URL = 'raven://weather';
export const RAVEN_AI_URL = 'raven://ai';
export const RAVEN_CALENDAR_URL = 'raven://calendar';
export const RAVEN_DRIVE_URL = 'raven://drive';
export const RAVEN_TRANSLATE_URL = 'raven://translate';
export const RAVEN_NEWS_URL = 'raven://news';
export const RAVEN_MAIL_URL = 'raven://mail';
export const RAVEN_ACCOUNT_URL = 'raven://settings?section=account';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'yclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'sclid',
  '_hsenc',
  '_hsmi',
  'vero_id',
  'mkt_tok',
]);

const PROTECTED_BRANDS: Array<{ keyword: string; officialDomains: string[] }> = [
  { keyword: 'seznam', officialDomains: ['seznam.cz', 'szn.cz'] },
  { keyword: 'gmail', officialDomains: ['google.com', 'gmail.com'] },
  { keyword: 'google', officialDomains: ['google.com', 'google.cz', 'googleapis.com', 'googleusercontent.com'] },
  { keyword: 'outlook', officialDomains: ['live.com', 'outlook.com', 'microsoft.com', 'office.com'] },
  { keyword: 'microsoft', officialDomains: ['microsoft.com', 'live.com', 'office.com', 'msft.net'] },
  { keyword: 'paypal', officialDomains: ['paypal.com'] },
  { keyword: 'csas', officialDomains: ['csas.cz'] },
  { keyword: 'csob', officialDomains: ['csob.cz'] },
  { keyword: 'airbank', officialDomains: ['airbank.cz'] },
  { keyword: 'moneta', officialDomains: ['moneta.cz'] },
  { keyword: 'fio', officialDomains: ['fio.cz'] },
  { keyword: 'bankid', officialDomains: ['bankid.cz'] },
];

const SUSPICIOUS_TLDS = new Set(['xyz', 'top', 'tk', 'ml', 'ga', 'cf', 'gq', 'click', 'zip', 'mov', 'work']);
const CREDENTIAL_BAIT_KEYWORDS = ['login', 'verify', 'overeni', 'secure', 'auth', 'account', 'prihlaseni', 'heslo', 'update', 'wallet'];

const VALID_CATEGORIES = new Set<SearchCategory>([
  'all',
  'images',
  'videos',
  'news',
  'maps',
  'shopping',
  'web',
]);

export function buildSearchUrl(query: string, category: SearchCategory = 'all'): string {
  const params = new URLSearchParams();
  params.set('q', query.trim());
  if (category !== 'all') {
    params.set('cat', category);
  }
  return `raven://search?${params.toString()}`;
}

export function buildGoogleDisplayUrl(query: string, category: SearchCategory = 'all'): string {
  const params = new URLSearchParams();
  params.set('q', query.trim());
  if (category === 'images') params.set('udm', '2');
  else if (category === 'videos') params.set('tbm', 'vid');
  else if (category === 'news') params.set('tbm', 'nws');
  else if (category === 'shopping') params.set('tbm', 'shop');
  return `https://www.google.com/search?${params.toString()}`;
}

export function parseSearchUrl(url: string): { query: string; category: SearchCategory } | null {
  if (url.startsWith('raven://search')) {
    const queryStart = url.indexOf('?');
    if (queryStart === -1) return { query: '', category: 'all' };
    const params = new URLSearchParams(url.slice(queryStart + 1));
    const query = (params.get('q') || '').trim();
    const rawCat = params.get('cat') || 'all';
    const category: SearchCategory = VALID_CATEGORIES.has(rawCat as SearchCategory)
      ? (rawCat as SearchCategory)
      : 'all';
    return { query, category };
  }

  // Also intercept Google Search URLs so Google Search renders directly inside Raven tabs
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if ((host === 'google.com' || host === 'google.cz') && parsed.pathname === '/search') {
      const query = (parsed.searchParams.get('q') || '').trim();
      if (!query) return null;
      const tbm = parsed.searchParams.get('tbm');
      const udm = parsed.searchParams.get('udm');
      let category: SearchCategory = 'all';
      if (tbm === 'isch' || udm === '2') category = 'images';
      else if (tbm === 'vid') category = 'videos';
      else if (tbm === 'nws') category = 'news';
      else if (tbm === 'shop') category = 'shopping';
      return { query, category };
    }
  } catch {
    return null;
  }

  return null;
}

export function parseSettingsSection(url: string): string | null {
  if (!url.startsWith('raven://settings')) return null;
  const queryStart = url.indexOf('?');
  if (queryStart === -1) return 'appearance';
  const params = new URLSearchParams(url.slice(queryStart + 1));
  return params.get('section') || 'appearance';
}

export function isInternalRavenUrl(url: string): boolean {
  return url.startsWith('raven://');
}

export function isSafeWebUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:') || lower.startsWith('file:')) {
    return null;
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function looksLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (/^raven:\/\//i.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  // Bare domain like "seznam.cz" or "cs.wikipedia.org/wiki/Praha"
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]{1,5})?(\/.*)?$/i.test(trimmed);
}

export function resolveOmniboxInput(
  rawInput: string,
  searchEngine: SearchEngineOption = 'raven-hybrid'
): { url: string; kind: 'internal' | 'web' | 'search' } | { error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { url: RAVEN_HOME_URL, kind: 'internal' };
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return { error: 'Tento protokol není z bezpečnostních důvodů podporován.' };
  }

  if (lower.startsWith('raven://')) {
    return { url: trimmed, kind: 'internal' };
  }

  if (looksLikeUrl(trimmed)) {
    const normalized = normalizeExternalUrl(trimmed);
    if (normalized) {
      return { url: normalized, kind: 'web' };
    }
  }

  // Treat as search query
  if (searchEngine === 'google') {
    return { url: `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`, kind: 'web' };
  }
  if (searchEngine === 'seznam') {
    return { url: `https://search.seznam.cz/?q=${encodeURIComponent(trimmed)}`, kind: 'web' };
  }
  if (searchEngine === 'duckduckgo') {
    return { url: `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`, kind: 'web' };
  }

  return { url: buildSearchUrl(trimmed, 'all'), kind: 'search' };
}

export function stripTrackingParams(
  rawUrl: string,
  enabled: boolean
): { cleanUrl: string; strippedCount: number; strippedParams: string[] } {
  if (!enabled || !isSafeWebUrl(rawUrl)) {
    return { cleanUrl: rawUrl, strippedCount: 0, strippedParams: [] };
  }

  try {
    const parsed = new URL(rawUrl);
    const strippedParams: string[] = [];
    const keys = Array.from(parsed.searchParams.keys());
    for (const key of keys) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
        strippedParams.push(key);
      }
    }
    return {
      cleanUrl: parsed.toString(),
      strippedCount: strippedParams.length,
      strippedParams,
    };
  } catch {
    return { cleanUrl: rawUrl, strippedCount: 0, strippedParams: [] };
  }
}

function domainMatchesOfficial(hostname: string, officialDomains: string[]): boolean {
  const host = hostname.toLowerCase();
  return officialDomains.some((dom) => host === dom || host.endsWith(`.${dom}`));
}

export function analyzeUrlSecurity(
  rawUrl: string,
  phishingProtectionEnabled: boolean
): SecurityAssessment {
  if (isInternalRavenUrl(rawUrl)) {
    return {
      level: 'internal',
      label: 'Interní stránka Raven',
      detail: 'Tato stránka je součástí lokálního rozhraní prohlížeče Raven.',
      reasons: [],
      hostname: 'raven',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      level: 'invalid',
      label: 'Neplatná adresa',
      detail: 'Adresu nebylo možné zpracovat.',
      reasons: ['Neplatný formát URL'],
      hostname: rawUrl,
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  const reasons: string[] = [];

  if (phishingProtectionEnabled) {
    // 1. Credential-in-URL obfuscation (@ trick)
    if (parsed.username || parsed.password) {
      reasons.push('Adresa obsahuje vložené přihlašovací údaje (@), což je častá phishingová technika.');
    }

    // 2. Punycode / IDN homograph check
    if (hostname.includes('xn--')) {
      reasons.push('Doména používá Punycode (IDN), který může napodobovat jinou důvěryhodnou adresu.');
    }

    // 3. Raw IP address host
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
      reasons.push('Stránka používá přímou IP adresu místo ověřené domény.');
    }

    // 4. Brand impersonation on non-official domain
    const tld = hostname.split('.').pop() || '';
    const fullTarget = `${hostname}${parsed.pathname.toLowerCase()}`;
    const hasBaitKeyword = CREDENTIAL_BAIT_KEYWORDS.some((kw) => fullTarget.includes(kw));

    for (const brand of PROTECTED_BRANDS) {
      if (hostname.includes(brand.keyword) && !domainMatchesOfficial(hostname, brand.officialDomains)) {
        if (hasBaitKeyword || SUSPICIOUS_TLDS.has(tld) || hostname.includes('-')) {
          reasons.push(
            `Doména „${hostname}“ obsahuje název známé služby (${brand.keyword}), ale nepatří oficiálnímu provozovateli.`
          );
          break;
        }
      }
    }

    // 5. Suspicious TLD combined with login/verify path on HTTP
    if (SUSPICIOUS_TLDS.has(tld) && hasBaitKeyword && parsed.protocol === 'http:') {
      reasons.push('Nešifrovaná adresa na rizikové doméně požadující přihlášení nebo ověření.');
    }

    if (reasons.length > 0) {
      return {
        level: 'phishing',
        label: 'Podezřelá adresa — ochrana před phishingem',
        detail: 'Raven detekoval znaky podvodné stránky a zablokoval její automatické načtení.',
        reasons,
        hostname,
      };
    }
  }

  if (parsed.protocol === 'https:') {
    return {
      level: 'secure',
      label: 'Zabezpečené připojení (HTTPS)',
      detail: 'Adresa používá šifrovaný protokol HTTPS. Plnou validaci TLS certifikátů zajišťuje jádro Chromium v desktopové verzi.',
      reasons: [],
      hostname,
    };
  }

  return {
    level: 'insecure',
    label: 'Nezabezpečené připojení (HTTP)',
    detail: 'Spojení není šifrované. Na této stránce nezadávejte hesla ani platební údaje.',
    reasons: ['Protokol HTTP nešifruje přenášená data.'],
    hostname,
  };
}

export function getFriendlyTitleForUrl(url: string): string {
  if (url === RAVEN_HOME_URL) return 'Nová karta';
  if (url.startsWith(RAVEN_WEATHER_URL)) return 'Raven Počasí';
  if (url.startsWith(RAVEN_AI_URL)) return 'Raven AI';
  if (url.startsWith(RAVEN_CALENDAR_URL)) return 'Raven Kalendář';
  if (url.startsWith(RAVEN_DRIVE_URL)) return 'Raven Disk';
  if (url.startsWith(RAVEN_TRANSLATE_URL)) return 'Raven Překladač';
  if (url.startsWith(RAVEN_NEWS_URL)) return 'Zprávy';
  if (url.startsWith(RAVEN_MAIL_URL)) return 'Gmail';
  const searchParsed = parseSearchUrl(url);
  if (searchParsed) {
    return searchParsed.query ? `${searchParsed.query} – Vyhledávání na webu` : 'Vyhledávání na webu';
  }
  if (url.startsWith('raven://settings')) {
    const section = parseSettingsSection(url);
    const map: Record<string, string> = {
      account: 'Účet Raven a Google',
      appearance: 'Nastavení — Vzhled',
      search: 'Nastavení — Vyhledávání',
      home: 'Nastavení — Domovská stránka',
      bookmarks: 'Záložky',
      history: 'Historie',
      privacy: 'Soukromí a bezpečnost',
      shortcuts: 'Klávesové zkratky',
      downloads: 'Stahování',
      desktop: 'Windows (.exe)',
    };
    return map[section || 'appearance'] || 'Nastavení';
  }
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function formatDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
