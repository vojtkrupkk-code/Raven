import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeUrlSecurity,
  buildSearchUrl,
  normalizeExternalUrl,
  parseSearchUrl,
  resolveOmniboxInput,
  stripTrackingParams,
} from './urlUtils';

test('resolveOmniboxInput distinguishes URLs, internal pages, search queries, and dangerous schemes', () => {
  const domainRes = resolveOmniboxInput('seznam.cz');
  assert.deepEqual(domainRes, { url: 'https://seznam.cz/', kind: 'web' });

  const searchRes = resolveOmniboxInput('počasí praha');
  assert.equal('url' in searchRes && searchRes.kind, 'search');
  assert.equal('url' in searchRes && searchRes.url, 'raven://search?q=po%C4%8Das%C3%AD+praha');

  const internalRes = resolveOmniboxInput('raven://settings');
  assert.deepEqual(internalRes, { url: 'raven://settings', kind: 'internal' });

  const dangerous = resolveOmniboxInput('javascript:alert(1)');
  assert.ok('error' in dangerous);
});

test('buildSearchUrl and parseSearchUrl roundtrip query and category cleanly', () => {
  const url = buildSearchUrl('Karlův most', 'images');
  const parsed = parseSearchUrl(url);
  assert.deepEqual(parsed, { query: 'Karlův most', category: 'images' });
});

test('stripTrackingParams removes known tracking parameters while preserving functional ones', () => {
  const result = stripTrackingParams(
    'https://example.cz/clanek?id=42&utm_source=newsletter&fbclid=abc123&lang=cs',
    true
  );
  assert.equal(result.strippedCount, 2);
  assert.equal(result.cleanUrl, 'https://example.cz/clanek?id=42&lang=cs');

  const disabled = stripTrackingParams('https://example.cz/?utm_source=x', false);
  assert.equal(disabled.strippedCount, 0);
  assert.equal(disabled.cleanUrl, 'https://example.cz/?utm_source=x');
});

test('analyzeUrlSecurity accurately classifies internal, HTTPS, HTTP, and phishing URLs', () => {
  assert.equal(analyzeUrlSecurity('raven://home', true).level, 'internal');
  assert.equal(analyzeUrlSecurity('https://www.seznam.cz', true).level, 'secure');
  assert.equal(analyzeUrlSecurity('http://example.org', true).level, 'insecure');

  // Phishing lookalike domain
  const phishingLookalike = analyzeUrlSecurity('http://seznam-login-verify.xyz/auth', true);
  assert.equal(phishingLookalike.level, 'phishing');
  assert.ok(phishingLookalike.reasons.length >= 1);

  // Punycode homograph
  const punycode = analyzeUrlSecurity('https://xn--gogle-1qa.com', true);
  assert.equal(punycode.level, 'phishing');

  // Credential in URL trick
  const credTrick = analyzeUrlSecurity('https://seznam.cz@evil.example.com', true);
  assert.equal(credTrick.level, 'phishing');

  // When protection disabled, phishing heuristics do not block
  assert.equal(analyzeUrlSecurity('http://seznam-login-verify.xyz/auth', false).level, 'insecure');
});

test('normalizeExternalUrl validates and rejects unsafe schemes', () => {
  assert.equal(normalizeExternalUrl('wikipedia.org'), 'https://wikipedia.org/');
  assert.equal(normalizeExternalUrl('javascript:void(0)'), null);
  assert.equal(normalizeExternalUrl('data:text/html,hi'), null);
});
