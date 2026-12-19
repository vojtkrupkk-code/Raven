/**
 * Real network-layer tracker & analytics domain ruleset for Raven Desktop (Chromium webRequest).
 * Pure module so it can be unit-tested cleanly with node:test.
 */

export const TRACKER_DOMAINS: ReadonlySet<string> = new Set([
  'google-analytics.com',
  'www.google-analytics.com',
  'ssl.google-analytics.com',
  'googletagmanager.com',
  'www.googletagmanager.com',
  'doubleclick.net',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  'connect.facebook.net',
  'pixel.facebook.com',
  'analytics.tiktok.com',
  'mc.yandex.ru',
  'static.hotjar.com',
  'script.hotjar.com',
  'cdn.segment.com',
  'api.segment.io',
  'api.mixpanel.com',
  'cdn.mxpnl.com',
  'bat.bing.com',
  'clarity.ms',
  'snap.licdn.com',
  'px.ads.linkedin.com',
  't.co',
  'analytics.twitter.com',
  'ads-twitter.com',
  'c.amazon-adsystem.com',
  's.amazon-adsystem.com',
  'scorecardresearch.com',
  'sb.scorecardresearch.com',
  'quantserve.com',
  'gemius.pl',
  'hit.gemius.pl',
  'c.seznam.cz',
  'ssp.imedia.cz',
  'i.imedia.cz',
  'adform.net',
  'track.adform.net',
  'criteo.com',
  'static.criteo.net',
  'taboola.com',
  'cdn.taboola.com',
  'outbrain.com',
  'widgets.outbrain.com',
]);

export function extractHostname(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isTrackerHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (TRACKER_DOMAINS.has(host)) return true;

  // Match subdomains of listed tracker domains (e.g. stats.g.doubleclick.net)
  const parts = host.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    const candidate = parts.slice(i).join('.');
    if (TRACKER_DOMAINS.has(candidate)) return true;
  }
  return false;
}

/**
 * Decides whether a subresource network request should be blocked as a third-party tracker.
 * Never blocks top-level mainFrame navigation so users can still visit any site intentionally.
 */
export function shouldBlockTrackerRequest(params: {
  url: string;
  resourceType: string;
  pageUrl?: string;
  enabled: boolean;
}): boolean {
  if (!params.enabled) return false;
  if (params.resourceType === 'mainFrame') return false;

  const targetHost = extractHostname(params.url);
  if (!targetHost) return false;

  // Do not block first-party requests on the exact same root host
  if (params.pageUrl) {
    const pageHost = extractHostname(params.pageUrl);
    if (pageHost && (targetHost === pageHost || targetHost.endsWith(`.${pageHost}`))) {
      return false;
    }
  }

  return isTrackerHost(targetHost);
}

export function isAllowedNavigationUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
