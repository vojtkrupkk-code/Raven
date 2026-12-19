import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProxyErrorHtml,
  detectBotChallenge,
  isSensitiveAuthHost,
  rewriteHtmlForRavenFrame,
} from '../webProxy';

test('isSensitiveAuthHost protects webmail and login hosts while allowing regular websites', () => {
  assert.equal(isSensitiveAuthHost('mail.google.com'), true);
  assert.equal(isSensitiveAuthHost('email.seznam.cz'), true);
  assert.equal(isSensitiveAuthHost('login.seznam.cz'), true);
  assert.equal(isSensitiveAuthHost('outlook.live.com'), true);
  assert.equal(isSensitiveAuthHost('accounts.google.com'), true);
  assert.equal(isSensitiveAuthHost('www.seznam.cz'), false);
  assert.equal(isSensitiveAuthHost('www.novinky.cz'), false);
  assert.equal(isSensitiveAuthHost('github.com'), false);
  assert.equal(isSensitiveAuthHost('www.idnes.cz'), false);
});

test('detectBotChallenge flags 403/503, Cloudflare, and human-check interstitial HTML', () => {
  assert.equal(detectBotChallenge(403, '<html>Forbidden</html>'), true);
  assert.equal(detectBotChallenge(200, '<html><title>Just a moment...</title></html>'), true);
  assert.equal(detectBotChallenge(200, '<html>Please confirm you are human.</html>'), true);
  assert.equal(detectBotChallenge(200, '<html><head><title>Seznam.cz</title></head><body>OK</body></html>'), false);
});

test('rewriteHtmlForRavenFrame injects base href, bridge script, and strips frame-blocking/refresh meta tags', () => {
  const input = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="frame-ancestors 'none'"><meta http-equiv="refresh" content="0;url=https://evil.example"><title>Test</title></head><body><a href="/clanek">Článek</a></body></html>`;
  const output = rewriteHtmlForRavenFrame(input, 'https://www.idnes.cz/');

  assert.equal(output.includes('content-security-policy'), false);
  assert.equal(output.includes('http-equiv="refresh"'), false);
  assert.equal(output.includes('<base href="https://www.idnes.cz/" target="_self" />'), true);
  assert.equal(output.includes('raven:proxy-navigate'), true);
  assert.equal(output.includes('<a href="/clanek">Článek</a>'), true);
});

test('buildProxyErrorHtml escapes reason text and emits raven:proxy-failed postMessage', () => {
  const html = buildProxyErrorHtml('https://example.com', '<script>alert(1)</script>', 'bot-protection');
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.equal(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
  assert.equal(html.includes('raven:proxy-failed'), true);
});
