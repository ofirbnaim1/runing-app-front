import assert from 'node:assert/strict';
import test from 'node:test';
import { fallbackFastKm, longPreviewText, readShape, shapePace, shapeStrip, vdotLongPaces } from './longRunShapes.ts';

test('old long kinds become the shape and pace they meant', () => {
  assert.deepEqual(readShape('part_15k'), { shape: 'fast_finish', pace: 'HM' });
  assert.deepEqual(readShape('marathon_part'), { shape: 'fast_finish', pace: 'M' });
  assert.deepEqual(readShape('marathon_part', 'M_HM'), { shape: 'fast_finish', pace: 'M_HM' });
  assert.deepEqual(readShape('nonsense'), { shape: null, pace: null });
});

test('a pace that does not fit the shape falls back to the race\'s', () => {
  assert.equal(shapePace('fast_finish', 'every_km', 42.2), 'M');
  assert.equal(shapePace('surges', 'hills', 21.1), 'hills');
  assert.equal(shapePace('easy', 'M', 42.2), null);
});

test('fast km when the server sent none: a share of the long, leaving an easy start', () => {
  assert.equal(fallbackFastKm('HM', 20), 3);
  assert.equal(fallbackFastKm('M', 20), 5);
  assert.equal(fallbackFastKm('M', 3), 1);
  assert.equal(fallbackFastKm('hills', 20), null);
});

test('the strip holds the whole long, the fast part at its height', () => {
  const parts = shapeStrip('fast_finish', 'HM', 18, 5);
  assert.equal(parts.reduce((sum, part) => sum + part.km, 0), 18);
  assert.deepEqual(parts.map((part) => part.level), ['easy', 'HM']);
});

test('the preview reads the long as the athlete runs it, with their paces', () => {
  const paces = vdotLongPaces(45);
  assert.ok(paces && paces.E > paces.M && paces.M > paces.HM && paces.HM > paces.T);
  const text = longPreviewText('fast_finish', 'HM', 18, 5, paces, false);
  assert.match(text, /^18 km: 13 easy \(\d:\d\d\) · 5 km at HM \(\d:\d\d\)$/);
  assert.equal(longPreviewText('fast_finish', 'M_HM', 22, 8, null), '22 km: 14 easy · 6 km at M · 2 km at HM');
});
