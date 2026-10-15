import assert from 'node:assert/strict';
import test from 'node:test';
import { assignCompareColorSlots, getCompareColor, getCompareSeriesStyle } from './compareColors.ts';

test('series colours follow a fixed order and dash after five', () => {
  assert.equal(getCompareSeriesStyle(0).color, '#E58BFF');
  assert.equal(getCompareSeriesStyle(1).color, '#F5C76B');
  assert.equal(getCompareSeriesStyle(4).dashed, false);
  assert.deepEqual(getCompareSeriesStyle(5), { color: '#E58BFF', dashed: true });
  assert.deepEqual(getCompareSeriesStyle(-3), { color: '#E58BFF', dashed: false });
});

test('a fresh assignment follows the pick order', () => {
  assert.deepEqual(assignCompareColorSlots(['a', 'b', 'c']), { a: 0, b: 1, c: 2 });
});

test('a run keeps its colour when another run is removed or the order changes', () => {
  const first = assignCompareColorSlots(['a', 'b', 'c']);
  const afterRemove = assignCompareColorSlots(['b', 'c'], first);
  assert.deepEqual(afterRemove, { b: 1, c: 2 });
  const afterReorder = assignCompareColorSlots(['c', 'b'], afterRemove);
  assert.deepEqual(afterReorder, { c: 2, b: 1 });
});

test('a new run takes the lowest free colour', () => {
  const slots = assignCompareColorSlots(['b', 'c', 'd'], { b: 1, c: 2 });
  assert.deepEqual(slots, { b: 1, c: 2, d: 0 });
  assert.deepEqual(assignCompareColorSlots(['b', 'c', 'd', 'e'], slots), { b: 1, c: 2, d: 0, e: 3 });
});

test('duplicate ids, empty ids and clashing previous slots are handled', () => {
  assert.deepEqual(assignCompareColorSlots(['a', 'a', '', 'b']), { a: 0, b: 1 });
  assert.deepEqual(assignCompareColorSlots(['a', 'b'], { a: 0, b: 0 }), { a: 0, b: 1 });
});

test('the chart, chips and picker read the same colour for a run', () => {
  const slots = assignCompareColorSlots(['x1', 'x2', 'x3', 'x4', 'x5', 'x6']);
  assert.deepEqual(getCompareColor(slots, 'x2'), { color: '#F5C76B', dashed: false });
  assert.deepEqual(getCompareColor(slots, 'x6'), { color: '#E58BFF', dashed: true });
  assert.deepEqual(getCompareColor(slots, 'unknown'), { color: '#E58BFF', dashed: false });
});
