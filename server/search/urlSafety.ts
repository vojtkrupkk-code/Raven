import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  '0.0.0.0',
  '::1',
  'metadata.google.internal',
  'metadata',
]);

export function isPrivateIpAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateIpAddress(lower.slice(7));
    }
    return false;
  }

  return true;
}

export async function validateSafePublicUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; reason: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Neplatný formát URL adresy.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Povoleny jsou pouze protokoly HTTP a HTTPS.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return { ok: false, reason: 'Přístup k lokálním nebo interním adresám je blokován.' };
  }

  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) {
      return { ok: false, reason: 'Privátní nebo smyčkové IP adresy nejsou povoleny.' };
    }
    return { ok: true, url: parsed };
  }

  try {
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved.length) {
      return { ok: false, reason: 'Doménu se nepodařilo přeložit.' };
    }
    for (const record of resolved) {
      if (isPrivateIpAddress(record.address)) {
        return { ok: false, reason: 'Doména směruje na interní síťovou adresu.' };
      }
    }
  } catch {
    return { ok: false, reason: 'Doména není dostupná nebo neexistuje.' };
  }

  return { ok: true, url: parsed };
}

export interface UrlInspectionResult {
  url: string;
  finalUrl: string;
  protocol: string;
  title: string;
  description: string;
  embeddable: boolean;
  proxyable?: boolean;
  embedBlockedReason?: string;
  statusCode?: number;
  reachable: boolean;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function inspectExternalUrl(rawUrl: string): Promise<UrlInspectionResult> {
  const check = await validateSafePublicUrl(rawUrl);
  if (!check.ok) {
    return {
      url: rawUrl,
      finalUrl: rawUrl,
      protocol: 'unknown',
      title: rawUrl,
      description: check.reason,
      embeddable: false,
      embedBlockedReason: check.reason,
      reachable: false,
    };
  }

  let currentUrl = check.url;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    let res: Response | null = null;
    for (let hop = 0; hop < 8; hop++) {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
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
            protocol: currentUrl.protocol.replace(':', ''),
            title: currentUrl.hostname,
            description: nextCheck.reason,
            embeddable: false,
            embedBlockedReason: nextCheck.reason,
            reachable: false,
          };
        }
        currentUrl = nextCheck.url;
        continue;
      }
      break;
    }

    if (!res) {
      throw new Error('No response');
    }

    const finalUrl = currentUrl.toString();
    const xfo = (res.headers.get('x-frame-options') || '').toLowerCase();
    const csp = (res.headers.get('content-security-policy') || '').toLowerCase();

    let embeddable = true;
    let embedBlockedReason: string | undefined;

    if (xfo.includes('deny') || xfo.includes('sameorigin') || xfo.includes('allow-from')) {
      embeddable = false;
      embedBlockedReason = 'Webová stránka zakazuje vložení do webového rámce (hlavička X-Frame-Options).';
    } else if (csp.includes('frame-ancestors')) {
      const match = csp.match(/frame-ancestors\s+([^;]+)/);
      if (match && !match[1].includes('*')) {
        embeddable = false;
        embedBlockedReason = 'Webová stránka omezuje vložení pravidlem Content-Security-Policy (frame-ancestors).';
      }
    }

    // Read up to 64KB of HTML to safely extract <title> and meta description
    const reader = res.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder('utf-8', { fatal: false });
      let total = 0;
      while (total < 65536) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (html.includes('</head>')) break;
      }
      reader.cancel().catch(() => {});
    }

    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) ||
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);

    const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : currentUrl.hostname;
    const description = descMatch ? decodeHtmlEntities(descMatch[1]) : '';
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const isHtml = contentType.includes('text/html') || contentType.includes('application/xhtml+xml');
    const hostLower = currentUrl.hostname.replace(/^www\./, '').toLowerCase();
    const isAuthOrHeavySpa =
      [
        'mail.google.com',
        'accounts.google.com',
        'email.seznam.cz',
        'login.szn.cz',
        'login.seznam.cz',
        'outlook.live.com',
        'outlook.office.com',
        'outlook.office365.com',
        'login.live.com',
        'login.microsoftonline.com',
        'youtube.com',
        'm.youtube.com',
      ].includes(hostLower) ||
      /(^|\.)(login|signin|auth|oauth|accounts)\./i.test(hostLower);
    const htmlLower = html.slice(0, 12000).toLowerCase();
    const isBotWall =
      res.status === 403 ||
      res.status === 429 ||
      res.status === 503 ||
      htmlLower.includes('just a moment...') ||
      htmlLower.includes('cf-browser-verification') ||
      htmlLower.includes('please confirm you are human') ||
      htmlLower.includes('making sure you') ||
      htmlLower.includes('/.within.website/x/cmd/anubis');

    if (res.status >= 300 || isAuthOrHeavySpa || isBotWall) {
      embeddable = false;
      if (!embedBlockedReason) {
        embedBlockedReason = isBotWall
          ? `Web ${currentUrl.hostname} vyžaduje ověření prohlížeče a nelze jej vložit do webového rámu.`
          : `Stránka ${currentUrl.hostname} vyžaduje přímé otevření v prohlížeči.`;
      }
    }

    const proxyable = !embeddable && res.ok && isHtml && !isAuthOrHeavySpa && !isBotWall;

    return {
      url: rawUrl,
      finalUrl,
      protocol: new URL(finalUrl).protocol.replace(':', ''),
      title: title || currentUrl.hostname,
      description,
      embeddable,
      proxyable,
      embedBlockedReason,
      statusCode: res.status,
      reachable: res.ok || res.status < 500,
    };
  } catch {
    return {
      url: rawUrl,
      finalUrl: currentUrl.toString(),
      protocol: currentUrl.protocol.replace(':', ''),
      title: currentUrl.hostname,
      description: '',
      embeddable: false,
      embedBlockedReason: 'Stránku nelze načíst v náhledu webového prototypu. Otevřete ji přímo v novém okně.',
      reachable: false,
    };
  } finally {
    clearTimeout(timeout);
  }
}
