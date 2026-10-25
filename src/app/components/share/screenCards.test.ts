import assert from 'node:assert/strict';
import test from 'node:test';
import { STACK_GAP, STACK_HEADER, STACK_MAX_SIDE, STACK_PADDING, orderedScreenCards, stackLayout, toggleScreenCard } from './screenCards.ts';

test('the whole page stands alone; picking a card drops it', () => {
  assert.deepEqual(toggleScreenCard(['map', 'zones'], 'page'), ['page']);
  assert.deepEqual(toggleScreenCard(['page'], 'map'), ['map']);
  assert.deepEqual(toggleScreenCard(['map', 'zones'], 'map'), ['zones']);
});

test('cards come out in page order and only when the page has them', () => {
  assert.deepEqual(orderedScreenCards(['zones', 'map', 'planned'], ['map', 'chart', 'zones']), ['map', 'zones']);
});

test('the cards stack under the title at the widest width', () => {
  const layout = stackLayout([{ width: 358, height: 200 }, { width: 300, height: 100 }], 2);
  assert.equal(layout.ratio, 2);
  assert.equal(layout.width, (358 + STACK_PADDING * 2) * 2);
  assert.equal(layout.height, (STACK_PADDING * 2 + STACK_HEADER + 300 + STACK_GAP) * 2);
  assert.equal(layout.items[0].y, (STACK_PADDING + STACK_HEADER) * 2);
  assert.equal(layout.items[1].y, (STACK_PADDING + STACK_HEADER + 200 + STACK_GAP) * 2);
  // A narrower card is centred.
  assert.equal(layout.items[1].x, (STACK_PADDING + 29) * 2);
});

test('a very long page lowers the pixel ratio to fit a canvas', () => {
  const layout = stackLayout([{ width: 390, height: 12000 }], 2);
  assert.ok(layout.ratio < 2);
  assert.ok(layout.height <= STACK_MAX_SIDE);
});
