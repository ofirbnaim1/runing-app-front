import assert from 'node:assert/strict';
import test from 'node:test';
import { boardWeekKmText, dayFill, gridColumns, NAME_COLUMN, scheduledKm, stepDay, swipeStep, typeColor, TYPE_COLORS, weekKmText } from './mobile-board.ts';

test('only the focused day is wide in the grid', () => {
  const columns = gridColumns(2).split(' ');
  assert.equal(columns.length, 8);
  assert.equal(columns.filter((value) => value.startsWith('minmax')).length, 1);
  assert.match(columns[3], /^minmax/);
  assert.equal(columns[0], NAME_COLUMN);
});

test('week km: planned against the target, planned alone without one, nothing without a week', () => {
  const week = { targetKm: 45, plannedQualityKm: 8.04, plannedAutofillKm: 7, unplannedKm: 0 };
  assert.match(weekKmText(week), /15\/45/);
  assert.match(weekKmText({ ...week, targetKm: null }), /^15 /);
  assert.equal(weekKmText(undefined), '');
  assert.match(weekKmText({ ...week, targetIsProposal: true }), /^15 /, 'a proposed volume is not a target');
});

test('board km: run of the target like the computer, no target the system only proposed', () => {
  const week = { targetKm: 45, plannedQualityKm: 8, plannedAutofillKm: 7, unplannedKm: 0 };
  assert.match(boardWeekKmText(12.4, week), /12\/45/);
  assert.match(boardWeekKmText(12.4, { ...week, targetKm: null }), /12\/15/);
  assert.match(boardWeekKmText(12.4, { ...week, targetIsProposal: true }), /^12 /);
  assert.equal(boardWeekKmText(12, undefined), '');
});

test('scheduled km: quality + approved easy runs + unplanned runs, to one decimal', () => {
  assert.equal(scheduledKm({ plannedQualityKm: 11.5, plannedAutofillKm: 14.2, unplannedKm: 6.04 }), 31.7);
  assert.equal(scheduledKm({ plannedQualityKm: 0, plannedAutofillKm: 0, unplannedKm: 0 }), 0);
});

test('the day fill stays between 0 and 1', () => {
  assert.equal(dayFill(3, 6), 0.5);
  assert.equal(dayFill(9, 6), 1);
  assert.equal(dayFill(1, 0), 0);
});

test('a swipe is long and mostly horizontal; right to left a move to the right is the next day', () => {
  assert.equal(swipeStep(80, 10), 1);
  assert.equal(swipeStep(-80, 10), -1);
  assert.equal(swipeStep(-80, 10, false), 1);
  assert.equal(swipeStep(30, 0), 0);
  assert.equal(swipeStep(80, 70), 0);
});

test('stepping past the week edge moves to the neighbouring week', () => {
  assert.deepEqual(stepDay(3, 1), { index: 4, week: 0 });
  assert.deepEqual(stepDay(6, 1), { index: 0, week: 1 });
  assert.deepEqual(stepDay(0, -1), { index: 6, week: -1 });
});

test('every type has its own colour; unknown types fall back', () => {
  const quality = ['intervals', 'tempo', 'progression', 'fartlek', 'hills', 'long', 'easy'] as const;
  assert.equal(new Set(quality.map((type) => TYPE_COLORS[type])).size, quality.length);
  assert.equal(typeColor('nope'), TYPE_COLORS.other);
  assert.equal(typeColor(null), TYPE_COLORS.other);
});
