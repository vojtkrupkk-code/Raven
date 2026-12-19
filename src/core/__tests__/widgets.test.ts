import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addWidget,
  DEFAULT_HOME_WIDGETS,
  HOME_WIDGET_REGISTRY,
  moveWidget,
  normalizeWidgetList,
  removeWidget,
} from '../widgets.ts';

describe('Home Widgets System', () => {
  it('defaults to screenshot widgets (news, weather, downloads)', () => {
    assert.deepEqual(DEFAULT_HOME_WIDGETS, ['news', 'weather', 'downloads']);
    assert.ok(HOME_WIDGET_REGISTRY.length >= 12);
  });

  it('adds, removes, and deduplicates widgets cleanly', () => {
    const added = addWidget(DEFAULT_HOME_WIDGETS, 'calculator');
    assert.deepEqual(added, ['news', 'weather', 'downloads', 'calculator']);
    assert.deepEqual(addWidget(added, 'calculator'), added);
    assert.deepEqual(removeWidget(added, 'weather'), ['news', 'downloads', 'calculator']);
  });

  it('reorders widgets left and right safely', () => {
    assert.deepEqual(moveWidget(['news', 'weather', 'downloads'], 'weather', 'left'), [
      'weather',
      'news',
      'downloads',
    ]);
    assert.deepEqual(moveWidget(['news', 'weather', 'downloads'], 'weather', 'right'), [
      'news',
      'downloads',
      'weather',
    ]);
    assert.deepEqual(moveWidget(['news', 'weather', 'downloads'], 'news', 'left'), [
      'news',
      'weather',
      'downloads',
    ]);
  });

  it('filters invalid IDs and preserves empty list if user removed all widgets', () => {
    assert.deepEqual(normalizeWidgetList(['news', 'bogus', 'news', 'clock']), ['news', 'clock']);
    assert.deepEqual(normalizeWidgetList([]), []);
    assert.deepEqual(normalizeWidgetList(undefined), ['news', 'weather', 'downloads']);
  });
});
