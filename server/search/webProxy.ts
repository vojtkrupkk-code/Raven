import { validateSafePublicUrl } from './urlSafety.ts';

const SENSITIVE_AUTH_HOSTS = new Set([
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
  'id.apple.com',
  'icloud.com',
]);

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function isSensitiveAuthHost(hostname: string): boolean {
  const host = hostname.replace(/^www\./, '').toLowerCase();
  if (SENSITIVE_AUTH_HOSTS.has(host)) return true;
  if (/(^|\.)(login|signin|auth|oauth|accounts|ibank|ebanking|internetbanking)\./i.test(host)) {
    return true;
  }
  return false;
}

export function detectBotChallenge(status: number, htmlSample: string): boolean {
  if (status === 403 || status === 429 || status === 503) {
    return true;
  }
  const head = htmlSample.slice(0, 12000).toLowerCase();
  if (
    head.includes('cf-browser-verification') ||
    head.includes('just a moment...') ||
    head.includes('enable javascript and cookies to continue') ||
    head.includes('checking your browser before accessing') ||
    head.includes('attention required! | cloudflare') ||
    head.includes('please confirm you are human') ||
    head.includes('making sure you') ||
    head.includes('/.within.website/x/cmd/anubis') ||
    head.includes('ddos-guard')
  ) {
    return true;
  }
  return false;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildProxyErrorHtml(targetUrl: string, reason: string, code: string): string {
  const safeReason = escapeHtmlText(reason);
  const safePayload = JSON.stringify({
    type: 'raven:proxy-failed',
    url: targetUrl,
    reason,
    code,
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Stránka vyžaduje přímé otevření</title>
<style>
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #f3f4fa; color: #1b1d30; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; box-sizing: border-box; }
  .card { max-width: 480px; background: #fff; border: 1px solid #e2e5f1; border-radius: 20px; padding: 28px; box-shadow: 0 12px 32px rgba(30,27,75,0.08); }
  h1 { font-size: 18px; margin: 0 0 10px; }
  p { font-size: 14px; line-height: 1.55; color: #475569; margin: 0; }
</style>
<script>try{window.parent.postMessage(${safePayload},'*');}catch(e){}</script>
</head>
<body>
  <div class="card">
    <h1>Tuto stránku nelze zobrazit v náhledu</h1>
    <p>${safeReason}</p>
  </div>
</body>
</html>`;
}

function detectCharset(contentType: string, rawBytes: Uint8Array): string {
  const ctMatch = contentType.match(/charset=([^\s;]+)/i);
  if (ctMatch) return ctMatch[1].replace(/["']/g, '').trim().toLowerCase();

  const latinPreview = new TextDecoder('latin1').decode(rawBytes.slice(0, 4096));
  const metaMatch =
    latinPreview.match(/<meta[^>]+charset=["']?\s*([a-zA-Z0-9_-]+)/i) ||
    latinPreview.match(/<meta[^>]+content=["'][^"']*charset=([a-zA-Z0-9_-]+)/i);
  if (metaMatch) return metaMatch[1].trim().toLowerCase();

  return 'utf-8';
}

function decodeHtmlBuffer(rawBytes: Uint8Array, contentType: string): string {
  const charset = detectCharset(contentType, rawBytes);
  try {
    return new TextDecoder(charset, { fatal: false }).decode(rawBytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(rawBytes);
  }
}

export function rewriteHtmlForRavenFrame(rawHtml: string, finalUrl: string): string {
  // Remove client-side CSP / X-Frame-Options / meta-refresh tags that break frame rendering
  let html = rawHtml
    .replace(/<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi, '')
    .replace(/<meta[^>]+http-equiv=["']?x-frame-options["']?[^>]*>/gi, '')
    .replace(/<meta[^>]+http-equiv=["']?refresh["']?[^>]*>/gi, '');

  const safeBaseHref = escapeHtmlAttr(finalUrl);
  const safeJsonUrl = JSON.stringify(finalUrl).replace(/</g, '\\u003c');

  const bridgeTag = `<base href="${safeBaseHref}" target="_self" /><script data-raven-bridge="1">
(function(){
  var FINAL_URL = ${safeJsonUrl};
  function notifyReady(){
    try {
      window.parent.postMessage({ type: 'raven:proxy-ready', title: document.title || '', url: FINAL_URL }, '*');
    } catch(e) {}
  }
  document.addEventListener('DOMContentLoaded', notifyReady);
  window.addEventListener('load', notifyReady);
  document.addEventListener('click', function(e){
    var target = e.target;
    if (!target || !target.closest) return;
    var a = target.closest('a[href]');
    if (!a) return;
    var rawHref = (a.getAttribute('href') || '').trim();
    if (!rawHref || rawHref.startsWith('#') || /^(javascript|mailto|tel|data|blob):/i.test(rawHref)) return;
    try {
      var resolved = new URL(rawHref, document.baseURI || FINAL_URL);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
      e.preventDefault();
      window.parent.postMessage({
        type: 'raven:proxy-navigate',
        url: resolved.href,
        newTab: Boolean(e.ctrlKey || e.metaKey || e.shiftKey || a.getAttribute('target') === '_blank')
      }, '*');
    } catch(err) {}
  }, true);
  document.addEventListener('submit', function(e){
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    if (method !== 'get') return;
    try {
      var action = form.getAttribute('action') || FINAL_URL;
      var targetUrl = new URL(action, document.baseURI || FINAL_URL);
      if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') return;
      var fd = new FormData(form);
      fd.forEach(function(val, key){
        if (typeof val === 'string') targetUrl.searchParams.set(key, val);
      });
      e.preventDefault();
      window.parent.postMessage({ type: 'raven:proxy-navigate', url: targetUrl.href, newTab: false }, '*');
    } catch(err) {}
  }, true);
})();
</script>`;

  // Replace existing <base ...> if present so our absolute base takes precedence cleanly
  html = html.replace(/<base\b[^>]*>/gi, '');

  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (match) => `${match}\n${bridgeTag}\n`);
  }
  if (/<html\b[^>]*>/i.test(html)) {
    return html.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>${bridgeTag}</head>\n`);
  }
  return `<!doctype html><html><head><meta charset="utf-8">${bridgeTag}</head><body>${html}</body></html>`;
}

export type WebProxyResult =
  | {
      ok: true;
      finalUrl: string;
      contentType: string;
      html: string;
    }
  | {
      ok: false;
      status: number;
      code: 'invalid' | 'auth-protected' | 'bot-protection' | 'non-html' | 'network';
      reason: string;
      finalUrl?: string;
    };

export async function fetchProxiedWebPage(rawUrl: string): Promise<WebProxyResult> {
  const initialCheck = await validateSafePublicUrl(rawUrl);
  if (!initialCheck.ok) {
    return { ok: false, status: 400, code: 'invalid', reason: initialCheck.reason };
  }

  if (isSensitiveAuthHost(initialCheck.url.hostname)) {
    return {
      ok: false,
      status: 422,
      code: 'auth-protected',
      reason: 'Přihlašovací a e-mailové stránky se z bezpečnostních důvodů otevírají přímo bez proxy.',
      finalUrl: initialCheck.url.toString(),
    };
  }

  let currentUrl = initialCheck.url;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    let res: Response | null = null;
    for (let hop = 0; hop < 8; hop++) {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'cs-CZ,cs;q=0.9,en-US;q=0.8,en;q=0.7',
          'Upgrade-Insecure-Requests': '1',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) break;
        const nextUrl = new URL(loc, currentUrl).toString();
        const nextCheck = await validateSafePublicUrl(nextUrl);
        if (!nextCheck.ok) {
          return { ok: false, status: 400, code: 'invalid', reason: nextCheck.reason };
        }
        // Only follow stateless redirects; final destination is checked below so news portals
        // (e.g. novinky.cz / sport.cz) that bounce through autologin and return to public HTML work cleanly.
        currentUrl = nextCheck.url;
        continue;
      }
      break;
    }

    if (!res) {
      return { ok: false, status: 502, code: 'network', reason: 'Server stránky neodpověděl.' };
    }

    const finalUrl = currentUrl.toString();

    if (isSensitiveAuthHost(currentUrl.hostname)) {
      return {
        ok: false,
        status: 422,
        code: 'auth-protected',
        reason: 'Stránka přesměrovala na přihlašovací bránu, kterou je bezpečnější otevřít přímo.',
        finalUrl,
      };
    }

    const contentType = res.headers.get('content-type') || 'text/html; charset=utf-8';
    const isHtml =
      contentType.toLowerCase().includes('text/html') ||
      contentType.toLowerCase().includes('application/xhtml+xml');

    if (!isHtml) {
      return {
        ok: false,
        status: 415,
        code: 'non-html',
        reason: 'Tento obsah není webová HTML stránka.',
        finalUrl,
      };
    }

    // Bounded read (max 2.5 MB) to keep memory safe
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    const MAX_BYTES = 2_500_000;
    if (reader) {
      while (totalBytes < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        totalBytes += value.byteLength;
      }
      reader.cancel().catch(() => {});
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const decodedHtml = decodeHtmlBuffer(merged, contentType);
    if (detectBotChallenge(res.status, decodedHtml)) {
      return {
        ok: false,
        status: 502,
        code: 'bot-protection',
        reason: `Web ${currentUrl.hostname} používá ochranu proti automatickému přístupu. Otevřete jej přímo tlačítkem níže.`,
        finalUrl,
      };
    }

    const rewritten = rewriteHtmlForRavenFrame(decodedHtml, finalUrl);
    return {
      ok: true,
      finalUrl,
      contentType: 'text/html; charset=utf-8',
      html: rewritten,
    };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'network',
      reason: 'Stránku se nepodařilo načíst v živém náhledu.',
      finalUrl: currentUrl.toString(),
    };
  } finally {
    clearTimeout(timeout);
  }
}
