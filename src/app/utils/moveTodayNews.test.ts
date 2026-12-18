import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMoveTodayNewsDue, MOVE_TODAY_NEWS_KEY, newsFromIndex } from './moveTodayNews.ts';
import { skipNewsWindowsForNewAthlete } from './strengthNews.ts';


test('the move-to-today window shows once, and only after the other news windows', () => {
  assert.equal(isMoveTodayNewsDue('club', false, false, true), true);
  assert.equal(isMoveTodayNewsDue('club', false, true, true), false, 'seen once on this device');
  assert.equal(isMoveTodayNewsDue('club', true, false, true), false, 'the strength window goes first');
  assert.equal(isMoveTodayNewsDue('club', false, false, false), false, 'the warm-up window goes first');
  assert.equal(isMoveTodayNewsDue('', false, false, true), false, 'no club, no window');
});

test('a new athlete never sees it', () => {
  const store = new Map<string, string>();
  (globalThis as { window?: unknown }).window = { localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  } };
  skipNewsWindowsForNewAthlete();
  assert.equal(store.has(MOVE_TODAY_NEWS_KEY), true);
  assert.equal(isMoveTodayNewsDue('club', false), false);
});

test('the chip always starts on a different day than today', () => {
  for (let today = 0; today < 7; today += 1) assert.notEqual(newsFromIndex(today), today);
});
