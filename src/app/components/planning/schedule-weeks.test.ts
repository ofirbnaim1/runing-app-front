import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPickerDays,
  formatDayLabel,
  formatWeekLabel,
  isWeekStart,
  shiftWeeks,
  startOfWeek,
  weeksBetween,
} from './schedule-weeks.ts';

test('weeks start on Sunday, whatever the day or time suffix', () => {
  // 2026-10-15 is a Thursday; its week starts Sunday 2026-10-11.
  assert.equal(startOfWeek('2026-10-15'), '2026-10-11');
  assert.equal(startOfWeek('2026-10-11'), '2026-10-11');
  assert.equal(startOfWeek('2026-10-17'), '2026-10-11');
  assert.equal(startOfWeek('2026-10-18T08:00:00Z'), '2026-10-18');
  // Across a month and a year.
  assert.equal(startOfWeek('2026-11-03'), '2026-11-01');
  assert.equal(startOfWeek('2027-01-01'), '2026-12-27');
  assert.equal(startOfWeek('nope'), 'nope');
});

test('a week start is a real Sunday', () => {
  assert.equal(isWeekStart('2026-10-11'), true);
  assert.equal(isWeekStart('2026-10-12'), false);
  assert.equal(isWeekStart('2026-02-29'), false);
  assert.equal(isWeekStart('2026-10-11T00:00'), false);
  assert.equal(isWeekStart(''), false);
});

test('weeks shift and compare as whole weeks', () => {
  assert.equal(shiftWeeks('2026-10-11', 1), '2026-10-18');
  assert.equal(shiftWeeks('2026-10-15', -1), '2026-10-04');
  assert.equal(shiftWeeks('2026-12-27', 1), '2027-01-03');
  assert.equal(weeksBetween('2026-10-11', '2026-10-25'), 2);
  assert.equal(weeksBetween('2026-10-25', '2026-10-15'), -2);
  assert.equal(weeksBetween('2026-10-11', '2026-10-17'), 0);
  assert.equal(weeksBetween('x', '2026-10-11'), null);
  // Daylight-saving changes do not matter (UTC arithmetic).
  assert.equal(weeksBetween('2026-03-22', '2026-04-05'), 2);
});

test('labels read like a calendar', () => {
  assert.equal(formatDayLabel('2026-10-16'), 'Fri, Oct 16');
  assert.equal(formatDayLabel('2026-02-30'), '');
  assert.equal(formatWeekLabel('2026-10-15'), 'Oct 11 – 17');
  assert.equal(formatWeekLabel('2026-09-27'), 'Sep 27 – Oct 3');
});

test('the picker shows seven days from Sunday, marking today, the selection and past days', () => {
  const days = buildPickerDays('2026-10-14', { today: '2026-10-15', selected: '2026-10-17' });
  assert.deepEqual(days.map((day) => day.date), [
    '2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17',
  ]);
  assert.deepEqual(days.map((day) => day.weekday), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  assert.deepEqual(days.filter((day) => day.isToday).map((day) => day.label), ['Thu, Oct 15 (today)']);
  assert.deepEqual(days.filter((day) => day.isSelected).map((day) => day.date), ['2026-10-17']);
  assert.deepEqual(days.filter((day) => day.isPast).map((day) => day.day), [11, 12, 13, 14]);
  assert.equal(buildPickerDays('2026-10-11', { today: '2026-10-15' }).some((day) => day.isSelected), false);
});
