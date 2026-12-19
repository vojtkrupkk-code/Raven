import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedNavigationUrl,
  isTrackerHost,
  shouldBlockTrackerRequest,
} from './trackerBlocker';

test('isTrackerHost matches listed tracker domains and subdomains cleanly', () => {
  assert.equal(isTrackerHost('google-analytics.com'), true);
  assert.equal(isTrackerHost('stats.g.doubleclick.net'), true);
  assert.equal(isTrackerHost('ssp.imedia.cz'), true);
  assert.equal(isTrackerHost('cs.wikipedia.org'), false);
  assert.equal(isTrackerHost('mail.google.com'), false);
});

test('shouldBlockTrackerRequest blocks third-party trackers but preserves mainFrame and first-party', () => {
  assert.equal(
    shouldBlockTrackerRequest({
      url: 'https://www.google-analytics.com/g/collect?v=2',
      resourceType: 'script',
      pageUrl: 'https://www.example.cz/',
      enabled: true,
    }),
    true
  );

  // Disabled -> allow
  assert.equal(
    shouldBlockTrackerRequest({
      url: 'https://www.google-analytics.com/g/collect?v=2',
      resourceType: 'script',
      pageUrl: 'https://www.example.cz/',
      enabled: false,
    }),
    false
  );

  // Main frame navigation -> allow
  assert.equal(
    shouldBlockTrackerRequest({
      url: 'https://www.doubleclick.net/',
      resourceType: 'mainFrame',
      pageUrl: 'https://www.example.cz/',
      enabled: true,
    }),
    false
  );

  // Legitimate third-party CDN -> allow
  assert.equal(
    shouldBlockTrackerRequest({
      url: 'https://upload.wikimedia.org/wikipedia/commons/a.jpg',
      resourceType: 'image',
      pageUrl: 'https://cs.wikipedia.org/wiki/Praha',
      enabled: true,
    }),
    false
  );
});

test('isAllowedNavigationUrl permits only HTTP and HTTPS schemes', () => {
  assert.equal(isAllowedNavigationUrl('https://mail.google.com'), true);
  assert.equal(isAllowedNavigationUrl('http://example.org'), true);
  assert.equal(isAllowedNavigationUrl('file:///C:/Windows/System32/cmd.exe'), false);
  assert.equal(isAllowedNavigationUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedNavigationUrl('chrome://settings'), false);
});
