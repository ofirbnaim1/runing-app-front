import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWeekOptions, MAX_COMPARED_WEEKS, WEEKLY_RANGE_OPTIONS } from './weeklyComparisonWeeks.ts';

// Wednesday 15 Oct 2026; its week starts on Sunday 11 Oct.
const today = new Date(2026, 9, 15);
const run = (date: string) => ({ activityDate: date, date });

test('the range picker offers 4, 8 and 12 weeks and no "All weeks"', () => {
  assert.deepEqual(WEEKLY_RANGE_OPTIONS.map((option) => option.value), ['4', '8', '12']);
  assert.ok(WEEKLY_RANGE_OPTIONS.every((option) => !/all/i.test(option.label)));
  assert.equal(MAX_COMPARED_WEEKS, 12);
});

test('weeks run from the first run to this week, newest first, Sunday to Saturday', () => {
  const weeks = buildWeekOptions([run('2026-10-01'), run('2026-09-24')], today);
  assert.deepEqual(weeks.map((week) => [week.dateFrom, week.dateTo]), [
    ['2026-10-11', '2026-10-17'],
    ['2026-10-04', '2026-10-10'],
    ['2026-09-27', '2026-10-03'],
    ['2026-09-20', '2026-09-26'],
  ]);
  assert.equal(weeks[0].id, '2026-10-11');
  assert.ok(weeks[0].label);
});

test('a long history is capped at the last 12 weeks', () => {
  const weeks = buildWeekOptions([run('2024-01-03'), run('2026-10-14')], today);
  assert.equal(weeks.length, 12);
  assert.equal(weeks[0].dateFrom, '2026-10-11');
  assert.equal(weeks[11].dateFrom, '2026-07-26');
});

test('day-first dates are read and no runs gives only this week', () => {
  assert.equal(buildWeekOptions([run('30/09/2026')], today).at(-1)?.dateFrom, '2026-09-27');
  assert.deepEqual(buildWeekOptions([], today).map((week) => week.dateFrom), ['2026-10-11']);
  assert.deepEqual(buildWeekOptions([run('not a date')], today).map((week) => week.dateFrom), ['2026-10-11']);
});

test('a custom cap is respected', () => {
  assert.equal(buildWeekOptions([run('2026-01-01')], today, 4).length, 4);
  assert.deepEqual(buildWeekOptions([run('2026-01-01')], today, 0), []);
});
