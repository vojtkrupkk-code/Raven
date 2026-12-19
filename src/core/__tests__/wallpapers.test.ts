import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findWallpaperById,
  WALLPAPER_CATEGORY_LABELS,
  WALLPAPER_LIBRARY,
} from '../../data/wallpapers.ts';

test('WALLPAPER_LIBRARY contains 100+ unique wallpapers across all categories', () => {
  assert.ok(
    WALLPAPER_LIBRARY.length >= 100,
    `Expected at least 100 wallpapers, found ${WALLPAPER_LIBRARY.length}`
  );

  const ids = new Set(WALLPAPER_LIBRARY.map((w) => w.id));
  assert.equal(ids.size, WALLPAPER_LIBRARY.length, 'Wallpaper IDs must be unique');

  for (const cat of WALLPAPER_CATEGORY_LABELS) {
    if (cat.id === 'all') continue;
    const count = WALLPAPER_LIBRARY.filter((w) => w.category === cat.id).length;
    assert.ok(count >= 10, `Category ${cat.id} should have at least 10 wallpapers, got ${count}`);
  }
});

test('findWallpaperById returns exact match or safe fallback', () => {
  const first = WALLPAPER_LIBRARY[0];
  assert.equal(findWallpaperById(first.id).id, first.id);
  assert.equal(findWallpaperById('non-existent-id').id, first.id);
});
