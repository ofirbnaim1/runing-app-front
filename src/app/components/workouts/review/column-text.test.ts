import assert from 'node:assert/strict';
import test from 'node:test';
import { columnLabel, columnLabelLines, columnNumberFit, columnNumberSize, isTwoLineLabel } from './column-text.ts';

// 2026-11-30: on the phone the km labels ("ק"מ 1", "ק"מ 2") of a 12 km run ran into each other. The number goes under the word.
test('a km label is two lines, the word over its number; other labels stay one line', () => {
  assert.deepEqual(columnLabelLines('ק"מ 12', '12', 26, 11), ['ק"מ', '12']);
  assert.deepEqual(columnLabelLines('ק"מ 4', '4', 8, 11), ['4']);
  assert.deepEqual(columnLabelLines("670 מ'", '3', 60, 11), ["670 מ'"]);
  assert.deepEqual(columnLabelLines('800m', '800m', 60, 11), ['800m']);
  assert.equal(isTwoLineLabel('ק"מ 4'), true);
  assert.equal(isTwoLineLabel("670 מ'"), false);
});

// 2026-11-11: on the phone the short last warm-up km read "6:06" on its side and its label lost "ק"מ" (just "4").
test('a narrow column keeps its pace upright and smaller, never on its side', () => {
  assert.equal(columnNumberSize('6:06', 60, 14, 9.5), 14);
  const size = columnNumberSize('6:06', 30, 12.5, 9.5);
  assert.ok(size >= 9.5 && size < 12.5, `got ${size}`);
});

test('a column too thin for the digits at the smallest size shows no number', () => {
  assert.equal(columnNumberSize('6:06', 14, 12.5, 9.5), 0);
});

test('the full km label stays while it fits the column and its gap', () => {
  assert.equal(columnLabel('ק"מ 4', '4', 32, 11), 'ק"מ 4');
  assert.equal(columnLabel('ק"מ 4', '4', 12, 11), '4');
});

// 2026-11-18: the 1K reps of a long fartlek read "5:" over "23" on the phone. A pace is one line or none.
test('a pace is never split over two lines: a rep too thin for one line shows none', () => {
  assert.deepEqual(columnNumberFit('4:22', 19, 12.5, 9.5), { size: 0, lines: ['4:22'] });
  assert.deepEqual(columnNumberFit('5:23', 15, 12.5, 9.5).lines, ['5:23']);
  assert.deepEqual(columnNumberFit('6:06', 60, 14, 9.5), { size: 14, lines: ['6:06'] });
});
