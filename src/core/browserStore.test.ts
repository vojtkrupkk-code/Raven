import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addFavoriteInState,
  canGoBack,
  canGoForward,
  closeTabInState,
  createInitialBrowserState,
  getActiveTab,
  getCurrentEntry,
  goBackInTab,
  goForwardInTab,
  navigateTabInState,
  openNewTabInState,
  removeFavoriteInState,
  toggleBookmarkInState,
} from './browserStore';

test('tab navigation updates history stack and supports back and forward traversal', () => {
  let state = createInitialBrowserState();
  const tabId = state.activeTabId;

  assert.equal(canGoBack(getActiveTab(state)), false);
  state = navigateTabInState(state, tabId, 'https://cs.wikipedia.org/?utm_source=test', 'Wikipedie', 1000);
  assert.equal(state.privacyStats.trackingParamsStripped, 1);
  assert.equal(getCurrentEntry(getActiveTab(state)).url, 'https://cs.wikipedia.org/');
  assert.equal(canGoBack(getActiveTab(state)), true);
  assert.equal(state.history.length, 1);

  state = navigateTabInState(state, tabId, 'https://www.seznam.cz/', 'Seznam', 2000);
  assert.equal(state.history.length, 2);

  state = goBackInTab(state, tabId);
  assert.equal(getCurrentEntry(getActiveTab(state)).url, 'https://cs.wikipedia.org/');
  assert.equal(canGoForward(getActiveTab(state)), true);

  state = goForwardInTab(state, tabId);
  assert.equal(getCurrentEntry(getActiveTab(state)).url, 'https://www.seznam.cz/');
});

test('anonymous tab does not persist browsing history', () => {
  let state = createInitialBrowserState();
  state = openNewTabInState(state, 'raven://home', { isAnonymous: true });
  const anonTab = getActiveTab(state);
  assert.equal(anonTab.isAnonymous, true);

  state = navigateTabInState(state, anonTab.id, 'https://cs.wikipedia.org/', 'Wikipedie', 3000);
  assert.equal(state.history.length, 0);
});

test('closing last tab opens a clean home tab instead of leaving zero tabs', () => {
  let state = createInitialBrowserState();
  const initialId = state.activeTabId;
  state = closeTabInState(state, initialId);
  assert.equal(state.tabs.length, 1);
  assert.notEqual(state.activeTabId, initialId);
  assert.equal(getCurrentEntry(getActiveTab(state)).url, 'raven://home');
});

test('bookmarks and favorites add and remove cleanly', () => {
  let state = createInitialBrowserState();
  const initialBookmarks = state.bookmarks.length;

  state = toggleBookmarkInState(state, 'https://raven.example.cz', 'Raven Web');
  assert.equal(state.bookmarks.length, initialBookmarks + 1);

  state = toggleBookmarkInState(state, 'https://raven.example.cz', 'Raven Web');
  assert.equal(state.bookmarks.length, initialBookmarks);

  const initialFavs = state.favorites.length;
  assert.equal(initialFavs, 5);
  state = addFavoriteInState(state, 'ČT24', 'https://ct24.ceskatelevize.cz');
  assert.equal(state.favorites.length, 6);

  const added = state.favorites.find((f) => f.name === 'ČT24');
  assert.ok(added);
  state = removeFavoriteInState(state, added.id);
  assert.equal(state.favorites.length, 5);
});
