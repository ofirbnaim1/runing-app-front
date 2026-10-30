import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampLabelCenter,
  columnGap,
  columnRadius,
  labelWidth,
  layoutColumns,
  nearestColumn,
  placePaceValues,
  placeLabels,
  profileDensity,
  repNumberTicks,
  type LabelCandidate,
} from './executionProfileLayout.ts';

const PHONE_CHART = 296; // the chart width inside the card at 360px

/** Warm-up, `reps` reps (with recoveries when asked), cool-down. */
function workout(reps: number, withRecovery: boolean, repWeight = 1) {
  const weights: number[] = [3];
  const repIndexes: number[] = [];
  for (let n = 1; n <= reps; n++) {
    repIndexes.push(weights.length);
    weights.push(repWeight);
    if (withRecovery && n < reps) weights.push(0.6);
  }
  weights.push(2.2);
  return { weights, repIndexes };
}

function overlaps(labels: ReadonlyArray<{ index: number; text: string }>, boxes: ReturnType<typeof layoutColumns>) {
  const spans = labels.map((label) => [boxes[label.index].c - labelWidth(label.text) / 2, boxes[label.index].c + labelWidth(label.text) / 2]);
  return spans.some(([a0, a1], i) => spans.some(([b0, b1], j) => i < j && a0 < b1 && b0 < a1));
}

test('columns fill the width, keep the gap and follow the weights', () => {
  const boxes = layoutColumns([2, 1, 1], 100, 3);
  assert.equal(boxes.length, 3);
  assert.ok(Math.abs(boxes[2].x + boxes[2].w - 100) < 1e-9);
  assert.ok(Math.abs(boxes[0].w - 2 * boxes[1].w) < 1e-9);
  assert.ok(Math.abs(boxes[1].x - (boxes[0].x + boxes[0].w + 3)) < 1e-9);
  assert.deepEqual(layoutColumns([], 100, 3), []);
  const equal = layoutColumns([0, 0], 50, 2);
  assert.equal(equal[0].w, equal[1].w);
});

test('gap narrows past 24 columns and the radius follows the column width', () => {
  assert.equal(columnGap(24), 3);
  assert.equal(columnGap(25), 2);
  assert.equal(columnRadius(40), 7);
  assert.equal(columnRadius(4), 2);
});

test('density follows the narrowest rep column', () => {
  assert.equal(profileDensity(40), 'wide');
  assert.equal(profileDensity(28), 'wide');
  assert.equal(profileDensity(20), 'mid');
  assert.equal(profileDensity(13.9), 'dense');
});

for (const [reps, withRecovery] of [[1, false], [5, true], [12, true], [20, false], [40, false], [60, false]] as const) {
  test(`${reps} reps on a phone: labels never overlap and the chosen rep keeps its label`, () => {
    const { weights, repIndexes } = workout(reps, withRecovery);
    const boxes = layoutColumns(weights, PHONE_CHART, columnGap(weights.length));
    const density = profileDensity(Math.min(...repIndexes.map((index) => boxes[index].w)));
    const candidates: LabelCandidate[] = repIndexes.map((index, k) => {
      const deviation = k % 3 === 0 ? 0 : (k % 7) + 2;
      return { index, text: deviation === 0 ? '✓' : `▲${deviation}s`, good: deviation === 0, magnitude: deviation };
    });
    const selected = repIndexes[Math.floor(repIndexes.length / 2)];
    const labels = placeLabels(candidates, boxes, selected, density);
    assert.equal(overlaps(labels, boxes), false);
    assert.equal(labels.filter((label) => label.selected).length, 1);
    assert.equal(labels.find((label) => label.selected)?.index, selected);
    if (density === 'wide') assert.equal(labels.length, candidates.length);
    if (density !== 'wide') assert.ok(labels.every((label) => label.selected || !label.good));
    if (density !== 'wide') assert.ok(labels.length > 1, 'deviated reps keep labels at any width');
  });
}

test('five 1500 m reps keep a label on every rep, as before', () => {
  const { weights, repIndexes } = workout(5, true, 1.8);
  const boxes = layoutColumns(weights, PHONE_CHART, columnGap(weights.length));
  assert.equal(profileDensity(Math.min(...repIndexes.map((index) => boxes[index].w))), 'wide');
});

test('forty reps on a phone are the dense case (labels only where deviated)', () => {
  const { weights, repIndexes } = workout(40, false);
  const boxes = layoutColumns(weights, PHONE_CHART, columnGap(weights.length));
  assert.equal(profileDensity(Math.min(...repIndexes.map((index) => boxes[index].w))), 'dense');
});

test('mid density places the biggest deviation first', () => {
  const boxes = layoutColumns([1, 1, 1], 60, 3);
  const labels = placeLabels(
    [{ index: 0, text: '▲4s', good: false, magnitude: 4 }, { index: 1, text: '▲12s', good: false, magnitude: 12 }, { index: 2, text: '▼3s', good: false, magnitude: 3 }],
    boxes, null, 'mid',
  );
  assert.equal(labels[0].index, 1);
  assert.equal(overlaps(labels, boxes), false);
});

test('labels stay inside the chart', () => {
  assert.equal(clampLabelCenter(2, 30, 300), 15);
  assert.equal(clampLabelCenter(299, 30, 300), 285);
  assert.equal(clampLabelCenter(150, 30, 300), 150);
});

test('rep numbers thin out with density and always include the chosen rep', () => {
  const { weights, repIndexes } = workout(40, false);
  const boxes = layoutColumns(weights, PHONE_CHART, columnGap(weights.length));
  const reps = repIndexes.map((index, k) => ({ index, repNumber: k + 1 }));
  const chosen = repIndexes[16]; // rep 17
  const ticks = repNumberTicks(reps, boxes, chosen, 'dense');
  assert.ok(ticks.some((tick) => tick.index === chosen));
  assert.ok(ticks.some((tick) => tick.repNumber === 1));
  assert.ok(ticks.some((tick) => tick.repNumber === 40));
  for (let i = 1; i < ticks.length; i++) assert.ok(boxes[ticks[i].index].c - boxes[ticks[i - 1].index].c >= 16);
  const wide = repNumberTicks([1, 2, 3, 4, 5].map((n) => ({ index: n - 1, repNumber: n })), layoutColumns([1, 1, 1, 1, 1], 300, 3), null, 'wide');
  assert.equal(wide.length, 5);
});

test('mid density still numbers an even rep that has room', () => {
  // 2026-10-30: a wide rep 4 between narrow reps lost its number on phones.
  const boxes = layoutColumns([0.6, 2, 0.8, 0.4, 0.4], 330, 6);
  const ticks = repNumberTicks([1, 2, 3, 4, 5].map((n) => ({ index: n - 1, repNumber: n })), boxes, null, 'mid');
  assert.ok(ticks.some((tick) => tick.repNumber === 2));
  for (let i = 1; i < ticks.length; i++) assert.ok(boxes[ticks[i].index].c - boxes[ticks[i - 1].index].c >= 16);
});

test('a pointer picks the nearest column', () => {
  const boxes = layoutColumns([1, 1, 1], 99, 0);
  assert.equal(nearestColumn(boxes, 0), 0);
  assert.equal(nearestColumn(boxes, 50), 1);
  assert.equal(nearestColumn(boxes, 1000), 2);
});

test('on a phone every rep keeps its pace value, spilling over the recoveries without overlap', () => {
  const { weights, repIndexes } = workout(10, true);
  const boxes = layoutColumns(weights, PHONE_CHART - 46, columnGap(weights.length));
  const candidates = [0, ...repIndexes, weights.length - 1].map((index) => ({ index, text: '5:33' }));
  const { indexes: placed } = placePaceValues(candidates, boxes, repIndexes[5], PHONE_CHART - 46);
  for (const index of repIndexes) assert.ok(placed.includes(index), `rep column ${index} lost its pace`);
  assert.equal(placed[0], repIndexes[5]);
});

test('pace values that cannot fit side by side are dropped, never overlapped', () => {
  const boxes = layoutColumns(Array(30).fill(1), 120, 2);
  const { indexes: placed, mode } = placePaceValues(boxes.map((_, index) => ({ index, text: '5:33' })), boxes, 7, 120);
  assert.notEqual(mode, 'regular');
  assert.ok(placed.includes(7));
  const centers = placed.map((index) => boxes[index].c).sort((a, b) => a - b);
  for (let i = 1; i < centers.length; i++) assert.ok(centers[i] - centers[i - 1] >= 12);
});
