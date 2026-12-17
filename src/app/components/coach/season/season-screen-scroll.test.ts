import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seasonScreenKey, seasonScreenScrollTop } from './season-screen-scroll.ts';

test('every wizard step and every open week is its own screen', () => {
  assert.equal(seasonScreenKey(0, null), 'step:0');
  assert.equal(seasonScreenKey(1, null), 'step:1');
  assert.equal(seasonScreenKey(2, { weekStart: '2026-12-21' }), 'week:2026-12-21');
});

test('a new step or a week opens at its top; back from a week returns to the review where it was', () => {
  assert.equal(seasonScreenScrollTop('step:0', 'step:1', 500), 0);
  assert.equal(seasonScreenScrollTop('step:1', 'step:2', 500), 0);
  assert.equal(seasonScreenScrollTop('step:2', 'week:2026-12-21', 500), 0);
  assert.equal(seasonScreenScrollTop('week:2026-12-21', 'step:2', 500), 500);
  assert.equal(seasonScreenScrollTop('step:2', 'step:0', 500), 0);
});
