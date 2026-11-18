import assert from 'node:assert/strict';
import test from 'node:test';
import { columnSeconds, timeWidths } from './column-widths.ts';

// 2026-11-18, option ג: a column is as wide as the time it took, so a 4:00 rep is twice a 2:00 one.
test('widths follow the time of each column', () => {
  const [a, b, c] = timeWidths([240, 120, 120], 480, 3);
  assert.equal(Math.round(a), 240);
  assert.equal(Math.round(b), 120);
  assert.equal(Math.round(c), 120);
});

test('a very short column keeps a sliver and the others share the rest by time', () => {
  const widths = timeWidths([1200, 10, 1200], 300, 3);
  assert.equal(widths[1], 3);
  assert.ok(Math.abs(widths[0] - 148.5) < 0.01, `got ${widths[0]}`);
  assert.ok(Math.abs(widths.reduce((sum, width) => sum + width, 0) - 300) < 0.01);
});

const block = (planned: { time?: number; km?: number }) => ({ plannedTimeSeconds: planned.time ?? null, plannedDistanceKm: planned.km ?? null }) as never;

test('a column takes the time it ran, else the planned time, else planned km at the target pace', () => {
  assert.equal(columnSeconds({ timeSeconds: 245, distanceKm: 1, paceSeconds: 245, targetPace: 240, weight: 1, block: block({ time: 300 }) }), 245);
  assert.equal(columnSeconds({ timeSeconds: null, distanceKm: null, paceSeconds: null, targetPace: 240, weight: 1, block: block({ time: 90 }) }), 90);
  assert.equal(columnSeconds({ timeSeconds: null, distanceKm: null, paceSeconds: null, targetPace: 240, weight: 1, block: block({ km: 1.5 }) }), 360);
});
