import type { ReaderViewBlock, ReaderViewLink, ReaderViewResponse } from './types.ts';
import { validateSafePublicUrl } from './urlSafety.ts';

const READER_TIMEOUT_MS = 6500;
const MAX_HTML_BYTES = 750_000;

const AUTH_WEBMAIL_HOSTS = new Set([
  'mail.google.com',
  'accounts.google.com',
  'email.seznam.cz',
  'login.szn.cz',
  'outlook.live.com',
  'outlook.office.com',
  'outlook.office365.com',
  'login.microsoftonline.com',
  'login.live.com',
  'webmail.centrum.cz',
  'mail.proton.me',
  'account.proton.me',
]);

export function isAuthRestrictedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^www\./, '');
  if (AUTH_WEBMAIL_HOSTS.has(lower)) return true;
  if (lower.endsWith('.bank.cz') || lower.includes('ibanking') || lower.includes('internetbanking')) {
    return true;
  }
  return false;
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&hellip;/gi, '…')
    .replace(/&laquo;|&raquo;/gi, '"')
    .replace(/&bdquo;|&ldquo;|&rdquo;/gi, '"')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTagsToPlainText(fragment: string): string {
  return decodeHtmlEntities(
    fragment
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  );
}

function resolveSafeHttpUrl(rawHref: string, baseUrl: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:')
  ) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

/**
 * Pure HTML-to-structured-plain-text extractor (zero raw HTML returned to the client).
 */
export function extractReaderDocument(html: string, baseUrl: string): Omit<ReaderViewResponse, 'url' | 'finalUrl'> {
  const hostname = (() => {
    try {
      return new URL(baseUrl).hostname.replace(/^www\./, '');
    } catch {
      return baseUrl;
    }
  })();

  const titleMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i) ||
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const descMatch =
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i) ||
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);

  const siteMatch =
    html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i);

  const imgMatch =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);

  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : hostname;
  const description = descMatch ? decodeHtmlEntities(descMatch[1]) : '';
  const siteName = siteMatch ? decodeHtmlEntities(siteMatch[1]) : hostname;
  const heroImage = imgMatch ? resolveSafeHttpUrl(decodeHtmlEntities(imgMatch[1]), baseUrl) ?? undefined : undefined;

  // Strip non-content regions first
  let cleaned = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|canvas|template|form|button|nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  // Prefer <article> or <main> if it contains enough content
  const articleMatch = cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const bodyMatch = cleaned.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);

  let contentHtml = bodyMatch ? bodyMatch[1] : cleaned;
  if (articleMatch && stripTagsToPlainText(articleMatch[1]).length > 260) {
    contentHtml = articleMatch[1];
  } else if (mainMatch && stripTagsToPlainText(mainMatch[1]).length > 260) {
    contentHtml = mainMatch[1];
  }

  const blocks: ReaderViewBlock[] = [];
  const seenBlocks = new Set<string>();
  const blockRegex = /<(h1|h2|h3|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(contentHtml)) !== null && blocks.length < 70) {
    const tag = match[1].toLowerCase();
    const text = stripTagsToPlainText(match[2]);
    if (!text) continue;

    // Skip boilerplate short nav fragments or cookie noise
    const minLen = tag === 'h1' || tag === 'h2' || tag === 'h3' ? 4 : tag === 'li' ? 18 : 35;
    if (text.length < minLen || text.length > 1800) continue;

    const lower = text.toLowerCase();
    if (
      lower.includes('soubory cookie') && text.length < 140 ||
      lower.includes('přihlásit se') && text.length < 40 ||
      lower === title.toLowerCase()
    ) {
      continue;
    }

    const dedupeKey = text.slice(0, 80).toLowerCase();
    if (seenBlocks.has(dedupeKey)) continue;
    seenBlocks.add(dedupeKey);

    const type: ReaderViewBlock['type'] =
      tag === 'h1' || tag === 'h2' ? 'h2' : tag === 'h3' ? 'h3' : tag === 'li' ? 'li' : 'p';
    blocks.push({ type, text });
  }

  // Extract clean navigation/reference links from the content area
  const links: ReaderViewLink[] = [];
  const seenUrls = new Set<string>();
  const linkRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  while ((match = linkRegex.exec(contentHtml)) !== null && links.length < 18) {
    const resolved = resolveSafeHttpUrl(decodeHtmlEntities(match[1]), baseUrl);
    if (!resolved || seenUrls.has(resolved) || resolved === baseUrl) continue;
    const text = stripTagsToPlainText(match[2]);
    if (text.length < 4 || text.length > 110) continue;
    seenUrls.add(resolved);
    links.push({ text, url: resolved });
  }

  const wordCount = blocks.reduce((sum, b) => sum + b.text.split(/\s+/).filter(Boolean).length, 0);

  return {
    siteName: siteName || hostname,
    title: title || hostname,
    description,
    heroImage,
    blocks,
    links,
    wordCount,
  };
}

export async function fetchReaderView(rawUrl: string): Promise<ReaderViewResponse> {
  const check = await validateSafePublicUrl(rawUrl);
  if (!check.ok) {
    return {
      url: rawUrl,
      finalUrl: rawUrl,
      siteName: rawUrl,
      title: rawUrl,
      description: '',
      blocks: [],
      links: [],
      wordCount: 0,
      reason: check.reason,
    };
  }

  if (isAuthRestrictedHost(check.url.hostname)) {
    const host = check.url.hostname.replace(/^www\./, '');
    return {
      url: rawUrl,
      finalUrl: check.url.toString(),
      siteName: host,
      title: host,
      description: 'Tato služba používá přihlašovací relaci chráněnou přímo prohlížečem.',
      blocks: [],
      links: [],
      wordCount: 0,
      isAuthRestricted: true,
      reason: 'E-mailové a přihlašovací služby neprocházejí čtečkou z důvodu ochrany vašeho účtu.',
    };
  }

  let currentUrl = check.url;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), READER_TIMEOUT_MS);

  try {
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      const hostLower = currentUrl.hostname.toLowerCase();
      const userAgent =
        hostLower.endsWith('wikipedia.org') || hostLower.endsWith('wikimedia.org')
          ? 'RavenBrowser/1.0 (https://raven.local)'
          : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Raven/1.0';
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          'Accept-Language': 'cs-CZ,cs;q=0.9,en;q=0.8',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) break;
        const nextResolved = new URL(location, currentUrl).toString();
        const nextCheck = await validateSafePublicUrl(nextResolved);
        if (!nextCheck.ok) {
          return {
            url: rawUrl,
            finalUrl: currentUrl.toString(),
            siteName: currentUrl.hostname,
            title: currentUrl.hostname,
            description: '',
            blocks: [],
            links: [],
            wordCount: 0,
            reason: nextCheck.reason,
          };
        }
        if (isAuthRestrictedHost(nextCheck.url.hostname)) {
          return {
            url: rawUrl,
            finalUrl: nextCheck.url.toString(),
            siteName: nextCheck.url.hostname,
            title: nextCheck.url.hostname,
            description: '',
            blocks: [],
            links: [],
            wordCount: 0,
            isAuthRestricted: true,
            reason: 'Stránka přesměrovala na přihlašovací službu.',
          };
        }
        currentUrl = nextCheck.url;
        continue;
      }
      break;
    }

    if (!res) {
      throw new Error('Žádná odpověď ze serveru.');
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml+xml') &&
      !contentType.includes('text/plain')
    ) {
      return {
        url: rawUrl,
        finalUrl: currentUrl.toString(),
        siteName: currentUrl.hostname.replace(/^www\./, ''),
        title: currentUrl.hostname.replace(/^www\./, ''),
        description: '',
        blocks: [],
        links: [],
        wordCount: 0,
        reason: 'Tento typ obsahu nelze zobrazit v režimu čtečky.',
      };
    }

    if (res.status === 403 || res.status === 429 || res.status === 503) {
      return {
        url: rawUrl,
        finalUrl: currentUrl.toString(),
        siteName: currentUrl.hostname.replace(/^www\./, ''),
        title: currentUrl.hostname.replace(/^www\./, ''),
        description: '',
        blocks: [],
        links: [],
        wordCount: 0,
        reason: `Web ${currentUrl.hostname.replace(/^www\./, '')} používá ochranu proti automatickému načítání. Otevřete reálnou stránku přímo tlačítkem níže.`,
      };
    }

    const reader = res.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder('utf-8', { fatal: false });
      let total = 0;
      while (total < MAX_HTML_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        html += decoder.decode(value, { stream: true });
      }
      reader.cancel().catch(() => {});
    }

    const headLower = html.slice(0, 12000).toLowerCase();
    if (
      headLower.includes('please confirm you are human') ||
      headLower.includes('just a moment...') ||
      headLower.includes('cf-browser-verification') ||
      headLower.includes('/.within.website/x/cmd/anubis')
    ) {
      return {
        url: rawUrl,
        finalUrl: currentUrl.toString(),
        siteName: currentUrl.hostname.replace(/^www\./, ''),
        title: currentUrl.hostname.replace(/^www\./, ''),
        description: '',
        blocks: [],
        links: [],
        wordCount: 0,
        reason: `Web ${currentUrl.hostname.replace(/^www\./, '')} vyžaduje ověření prohlížeče. Otevřete reálnou stránku přímo jedním kliknutím níže.`,
      };
    }

    const extracted = extractReaderDocument(html, currentUrl.toString());
    return {
      url: rawUrl,
      finalUrl: currentUrl.toString(),
      ...extracted,
    };
  } catch {
    return {
      url: rawUrl,
      finalUrl: currentUrl.toString(),
      siteName: currentUrl.hostname.replace(/^www\./, ''),
      title: currentUrl.hostname.replace(/^www\./, ''),
      description: '',
      blocks: [],
      links: [],
      wordCount: 0,
      reason: 'Stránku se nepodařilo načíst v režimu čtečky.',
    };
  } finally {
    clearTimeout(timer);
  }
}
