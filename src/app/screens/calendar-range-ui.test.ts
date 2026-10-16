import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('Calendar keeps the view and the selected day in the URL and Back links carry them', () => {
  const calendar = read('src/app/screens/TrainingCalendar.tsx');
  assert.match(calendar, /readCalendarUrlState\(searchParams, todayKey\)/);
  assert.match(calendar, /writeCalendarUrlState\(current, \{ \.\.\.readCalendarUrlState\(current, todayKey\), \.\.\.patch \}, todayKey\),\s*\{ replace: true \}/);
  assert.doesNotMatch(calendar, /useState<CalendarViewMode>|setAnchorDate|setSelectedDate/);
  assert.equal(calendar.split("withCurrentSearch({ to: '/calendar', label: t('Calendar') }, location.search)").length - 1, 2);
});

test('Calendar loads only the visible range, with dateFrom / dateTo, and caches it', () => {
  const calendar = read('src/app/screens/TrainingCalendar.tsx');
  assert.match(calendar, /getCalendarFetchWindow\(emptyGrid\.rangeStart, emptyGrid\.rangeEnd\)/);
  assert.match(calendar, /fetchAthleteWorkouts\(fetchWindow\)/);
  assert.match(calendar, /fetchWorkouts\(\{ athleteEmail, \.\.\.fetchWindow \}\)/);
  assert.match(calendar, /cacheRef\.current\.set\(fetchKey, normalized\)/);
  assert.doesNotMatch(calendar, /fetchAthleteWorkouts\(\)/);
});

test('the empty message waits for loading to finish', () => {
  const calendar = read('src/app/screens/TrainingCalendar.tsx');
  const day = read('src/app/components/training-calendar/SelectedCalendarDay.tsx');
  const agenda = read('src/app/components/training-calendar/CalendarAgendaList.tsx');
  assert.match(day, /getSelectedDayEmptyMessage\(\{ loading, error, dayCount: workouts\.length, periodHasWorkouts \}\)/);
  assert.doesNotMatch(day, /'No workouts in this range yet\.'/);
  assert.match(agenda, /getAgendaEmptyMessage\(\{ loading, error, count: items\.length, emptyLabel \}\)/);
  assert.equal(calendar.split('loading={loading}').length - 1, 2);
});

test('weeks show km and done / planned, and day pills open their workout with km', () => {
  const grid = read('src/app/components/training-calendar/TrainingCalendarGrid.tsx');
  const cell = read('src/app/components/training-calendar/TrainingCalendarCell.tsx');
  assert.match(grid, /chunkCalendarWeeks\(cells\)/);
  assert.match(grid, /formatCalendarWeekSummary\(summarizeCalendarWeek\(week, todayKey\)\)/);
  assert.match(grid, /data-week-summary/);
  assert.match(cell, /getDayDistanceLabel\(cell\.items\)/);
  assert.match(cell, /getPillDistanceLabel\(item\)/);
  assert.match(cell, /data-calendar-pill/);
  assert.match(cell, /event\.stopPropagation\(\);\s*onOpenWorkout\(item\);/);
  // No button nested inside the day button: the day button is a sibling under the pills.
  assert.match(cell, /className="absolute inset-0 h-full w-full/);
  assert.match(grid, /Weeks start on Sunday/);
});
