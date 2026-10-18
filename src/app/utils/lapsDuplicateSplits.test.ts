import test from 'node:test';
import assert from 'node:assert/strict';
import { lapsDuplicateKmSplits } from './lapsDuplicateSplits.ts';

const split = (distanceMeters: number, timeSeconds: number) => ({ distanceMeters, timeSeconds });
const lap = (distanceKm: number, timeSeconds: number) => ({ distanceKm, timeSeconds });

test('auto 1 km laps duplicate the km splits, including a short last lap', () => {
  assert.equal(lapsDuplicateKmSplits([lap(1, 300), lap(1.001, 310), lap(0.45, 140)], [split(1000, 300), split(1000, 309), split(452, 141)]), true);
});

test('manual laps with different distances do not duplicate', () => {
  assert.equal(lapsDuplicateKmSplits([lap(2.4, 700), lap(0.4, 120), lap(1.5, 420)], [split(1000, 300), split(1000, 300), split(1000, 300)]), false);
});

test('different counts, no laps or no splits do not duplicate', () => {
  assert.equal(lapsDuplicateKmSplits([lap(1, 300)], [split(1000, 300), split(500, 150)]), false);
  assert.equal(lapsDuplicateKmSplits([], []), false);
  assert.equal(lapsDuplicateKmSplits([lap(1, 300)], []), false);
});

test('same distances but clearly different times are real laps', () => {
  assert.equal(lapsDuplicateKmSplits([lap(1, 240), lap(1, 400)], [split(1000, 300), split(1000, 300)]), false);
});
