import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { setLang } from '../i18n/i18n.ts';
import { formatLongDate, monthWeeks, shiftMonth, weekdayNames } from './monthCalendar.ts';

test('month weeks start on Sunday and pad the month with blanks', () => {
  const weeks = monthWeeks(2027, 1); // February 2027 starts on a Monday
  assert.deepEqual(weeks[0].slice(0, 2), [null, '2027-02-01']);
  assert.equal(weeks.flat().filter(Boolean).length, 28);
  assert.ok(weeks.every((week) => week.length === 7));
  assert.equal(weeks.at(-1)?.[0], '2027-02-28');
});

test('months shift across years', () => {
  assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, monthIndex: 0 });
  assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, monthIndex: 11 });
});

test('the long date reads with the weekday in Hebrew', () => {
  setLang('he');
  assert.equal(formatLongDate('2027-02-21'), 'יום א׳, 21 בפבר׳ 2027');
  assert.equal(formatLongDate(''), '');
  assert.equal(weekdayNames()[0], 'א׳');
  setLang('en');
});

test('date fields open the app calendar, never the native picker; grouped rows get the bare calendar', () => {
  const field = readFileSync(resolve(process.cwd(), 'src/app/components/DateRangeFields.tsx'), 'utf8');
  assert.equal(field.includes('type="date"'), false);
  assert.match(field, /<MonthCalendar/);
  for (const file of ['calendar-events/CalendarEventDialog.tsx', 'calendar-events/AwayDaysSheet.tsx']) {
    const source = readFileSync(resolve(process.cwd(), 'src/app/components', file), 'utf8');
    for (const match of source.matchAll(/<DateInputField[^>]*>/g)) assert.match(match[0], /\bbare\b/, file);
  }
});
