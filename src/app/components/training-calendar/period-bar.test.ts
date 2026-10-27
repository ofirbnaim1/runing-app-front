import assert from 'node:assert/strict';
import test from 'node:test';
import { formatWeekLabel, landingDay, weeksOfMonth } from './period-picker.ts';

test('the picker lists the Sunday-first weeks that touch the month', () => {
  const weeks = weeksOfMonth(2026, 9);
  assert.deepEqual(weeks[0], { start: '2026-09-27', end: '2026-10-03' });
  assert.deepEqual(weeks.at(-1), { start: '2026-10-25', end: '2026-10-31' });
  assert.equal(weeks.length, 5);
});

test('a picked period lands on today when it holds today, otherwise on its first day', () => {
  assert.equal(landingDay('2026-10-01', '2026-10-31', '2026-10-27'), '2026-10-27');
  assert.equal(landingDay('2026-11-01', '2026-11-30', '2026-10-27'), '2026-11-01');
});

test('a week reads as one short range, with the year only outside this year', () => {
  const thisYear = formatWeekLabel('2026-10-25', '2026-10-31', '2026-10-27');
  assert.match(thisYear, /25.*31/);
  assert.doesNotMatch(thisYear, /2026/);
  assert.match(formatWeekLabel('2026-12-27', '2027-01-02', '2026-10-27'), /2026.*2027/);
});
