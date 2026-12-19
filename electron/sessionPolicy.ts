const GOOGLE_AUTH_AND_WORKSPACE_SUFFIXES = [
  'accounts.google.com',
  'accounts.youtube.com',
  'mail.google.com',
  'myaccount.google.com',
  'oauth2.googleapis.com',
  'drive.google.com',
  'docs.google.com',
  'calendar.google.com',
  'youtube.com',
  'google.com',
  'google.cz',
  'firebaseapp.com',
  'web.app',
];

const OAUTH_POPUP_HOSTS = [
  'accounts.google.com',
  'accounts.youtube.com',
  'login.microsoftonline.com',
  'login.live.com',
  'appleid.apple.com',
  'github.com',
  'login.szn.cz',
  'firebaseapp.com',
  'web.app',
];

/**
 * Strips Electron and custom app tokens from Chromium's User-Agent string so
 * Google Accounts and Gmail recognize Raven as standard Chromium/Chrome and
 * allow persistent sign-in without "This browser or app may not be secure".
 */
export function buildCleanChromeUserAgent(rawUserAgent: string): string {
  const cleaned = rawUserAgent
    .replace(/\s*Electron\/[^\s]+/gi, '')
    .replace(/\s*raven-browser\/[^\s]+/gi, '')
    .replace(/\s*Raven\/[^\s]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (cleaned) return cleaned;
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';
}

function hostnameMatches(hostname: string, suffixes: string[]): boolean {
  const host = hostname.toLowerCase();
  return suffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

export function isGoogleSessionUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    return hostnameMatches(parsed.hostname, GOOGLE_AUTH_AND_WORKSPACE_SUFFIXES);
  } catch {
    return false;
  }
}

/**
 * Determines whether a popup window should open natively in the same persistent
 * Chromium session partition (preserving window.opener for Google OAuth / SSO).
 */
export function shouldAllowAuthPopup(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'https:') return false;
    if (hostnameMatches(parsed.hostname, OAUTH_POPUP_HOSTS)) {
      const pathLower = parsed.pathname.toLowerCase();
      if (parsed.hostname.endsWith('github.com')) {
        return pathLower.startsWith('/login');
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
