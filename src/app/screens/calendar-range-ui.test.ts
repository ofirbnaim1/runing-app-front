import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('Calendar keeps the view and the selected day in the URL and Back links carry them', () => {
  const calendar = read('src/app/screens/TrainingCalendar.tsx');
  assert.match(calendar, /readCalendarUrlState\(searchParams, todayKey\)/);
  assert.match(calendar, /writeCalendarUrlState\(current, \{ \.\.\.readCalendarUrlState\(current, todayKey\), \.\.\.patch \}, todayKey\),\s*\{ replace: true \}/);
  assert.doesNotMatch(calendar, /useState<CalendarViewMode>|setAnchorDate|setSelectedDate/);
  assert.equal(calendar.split("withCurrentSearch({ to: '/calendar', label: t('Calendar') }, location.search)").length - 1, 1);
  assert.match(calendar, /\/workouts\/scheduled\/\$\{entry\.assignedWorkoutId\}/);
  assert.match(calendar, /\/workout\/\$\{targetId\}/);
});

test('Calendar loads only the visible range, with dateFrom / dateTo, and caches it', () => {
  const calendar = read('src/app/screens/TrainingCalendar.tsx');
  assert.match(calendar, /getCalendarFetchWindow\(emptyGrid\.rangeStart, emptyGrid\.rangeEnd\)/);
  assert.match(calendar, /fetchAthleteWorkouts\(fetchWindow\)/);
  assert.match(calendar, /fetchWorkouts\(\{ athleteEmail, \.\.\.fetchWindow \}\)/);
  assert.match(calendar, /cacheRef\.current\.set\(fetchKey, range\)/);
  assert.doesNotMatch(calendar, /fetchAthleteWorkouts\(\)/);
});

test('one screen, two views: a "week | month" switch, no list mode, no legend, no week/km description', () => {
  const calendar = read('src/app/screens/TrainingCalendar.tsx');
  assert.match(calendar, /<SegmentedControl/);
  assert.match(calendar, /value: 'week'/);
  assert.match(calendar, /value: 'month'/);
  assert.doesNotMatch(calendar, /value: 'list'/);
  assert.doesNotMatch(calendar, /CalendarAgendaList|Status legend|LEGEND_STATUSES|calendar-week-link|See this week day by day/);
  // The old "week and km" line is gone; the one summary row is "21 of 48 km".
  assert.match(calendar, /<WeekSummary/);
});

test('the empty message waits for loading to finish', () => {
  const day = read('src/app/components/training-calendar/CalendarDayPanel.tsx');
  assert.match(day, /getSelectedDayEmptyMessage\(\{ loading, error, dayCount: 0, periodHasWorkouts \}\)/);
  assert.doesNotMatch(day, /'No workouts in this range yet\.'/);
});

test('the month shows a dot per workout, a weekly summary column and readable text in the cell', () => {
  const grid = read('src/app/components/training-calendar/TrainingCalendarGrid.tsx');
  const cell = read('src/app/components/training-calendar/TrainingCalendarCell.tsx');
  assert.match(grid, /formatWeekKm\(week\.totals\)/);
  assert.match(grid, /data-week-summary/);
  assert.match(grid, /Weeks start on Sunday/);
  assert.match(grid, /lg:grid-cols-\[repeat\(7,minmax\(0,1fr\)\)_minmax\(104px,128px\)\]/);
  assert.match(cell, /data-dot=\{filled \? 'filled' : 'outline'\}/);
  assert.match(cell, /getDayDots\(day\)/);
  // The 100%-zoom bug: the name and the km were truncated or hidden below xl. They wrap and always show from lg.
  assert.doesNotMatch(cell, /truncate/);
  assert.doesNotMatch(cell, /hidden[^"']*xl:inline/);
  assert.match(cell, /overflow-wrap:break-word/);
  assert.match(cell, /data-day-row/);
  // No button nested inside the day button: the day button is a sibling under the content.
  assert.match(cell, /className="absolute inset-0 h-full w-full/);
});

test('a day with several workouts has a Hebrew right-aligned heading and one tag per workout', () => {
  const panel = read('src/app/components/training-calendar/CalendarDayPanel.tsx');
  const card = read('src/app/components/week/WeekEntryCard.tsx');
  assert.match(panel, /formatDayCount\(count\)/);
  assert.match(panel, /text-start/);
  assert.doesNotMatch(panel, /\{count\} workouts'/);
  assert.match(card, /<StatusChip status=\{getEntryStatus\(entry\)\} \/>/);
  assert.doesNotMatch(card, /ToneBadge|StateBadge/);
  assert.match(card, /<Flag /);
  assert.match(card, /t\('Workout details'\)/);
});
