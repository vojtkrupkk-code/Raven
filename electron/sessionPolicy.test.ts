import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCleanChromeUserAgent,
  isGoogleSessionUrl,
  shouldAllowAuthPopup,
} from './sessionPolicy.ts';

test('buildCleanChromeUserAgent strips Electron and Raven tokens', () => {
  const raw =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) raven-browser/1.0.0 Chrome/136.0.7103.0 Electron/45.8.2 Safari/537.36';
  const cleaned = buildCleanChromeUserAgent(raw);
  assert.equal(cleaned.includes('Electron/'), false);
  assert.equal(cleaned.includes('raven-browser/'), false);
  assert.equal(cleaned.includes('Chrome/136.0.7103.0'), true);
  assert.equal(cleaned.includes('Safari/537.36'), true);
});

test('isGoogleSessionUrl detects Google auth and workspace sites', () => {
  assert.equal(isGoogleSessionUrl('https://accounts.google.com/ServiceLogin'), true);
  assert.equal(isGoogleSessionUrl('https://mail.google.com/mail/u/0/#inbox'), true);
  assert.equal(isGoogleSessionUrl('https://drive.google.com'), true);
  assert.equal(isGoogleSessionUrl('https://example.com'), false);
  assert.equal(isGoogleSessionUrl('not-a-url'), false);
});

test('shouldAllowAuthPopup allows HTTPS SSO popups and blocks random popups', () => {
  assert.equal(shouldAllowAuthPopup('https://accounts.google.com/o/oauth2/auth'), true);
  assert.equal(shouldAllowAuthPopup('https://login.szn.cz/'), true);
  assert.equal(shouldAllowAuthPopup('https://github.com/login/oauth/authorize'), true);
  assert.equal(shouldAllowAuthPopup('https://github.com/openai/whisper'), false);
  assert.equal(shouldAllowAuthPopup('http://accounts.google.com/'), false);
  assert.equal(shouldAllowAuthPopup('https://ads.example.xyz/popup'), false);
});
