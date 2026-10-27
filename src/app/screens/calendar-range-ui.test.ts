import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('Workouts keeps the view and the selected day in the URL and Back links carry them', () => {
  const calendar = read('src/app/screens/TrainingCalendar.tsx');
  assert.match(calendar, /readCalendarUrlState\(searchParams, todayKey\)/);
  assert.match(calendar, /writeCalendarUrlState\(current, \{ \.\.\.readCalendarUrlState\(current, todayKey\), \.\.\.patch \}, todayKey\),\s*\{ replace: true \}/);
  assert.doesNotMatch(calendar, /useState<CalendarViewMode>|setAnchorDate|setSelectedDate/);
  assert.equal(calendar.split("withCurrentSearch({ to: '/workouts', label: t('Workouts') }, location.search)").length - 1, 1);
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

test('one screen (M2): quiet header icons, the period name opens a picker, no arrows', () => {
  const calendar = read('src/app/screens/TrainingCalendar.tsx');
  const bar = read('src/app/components/training-calendar/PeriodBar.tsx');
  const month = read('src/app/components/training-calendar/WorkoutsMonth.tsx');
  // The title row holds only ghost icons: today's date, history search and away.
  assert.match(calendar, /<PageHeader\s+title=\{t\('Workouts'\)\}\s+actions=/);
  assert.match(calendar, /className="g-today-ico g-num"/);
  assert.equal(calendar.split('className="g-ghost-btn"').length - 1, 3);
  assert.doesNotMatch(calendar, /g-icon-btn|g-away-btn|<SegmentedControl|<DateNavigator/);
  assert.doesNotMatch(calendar, /value: 'list'/);
  // History is a search action, not a third view tab.
  assert.match(calendar, /handleViewModeChange\(isList \? 'month' : 'list'\)/);
  assert.match(calendar, /t\('Search history'\)/);
  assert.match(calendar, /<Workouts embedded \/>/);
  // One period row for both views: on top of the week, in the month card's head.
  assert.match(calendar, /viewMode === 'week' \? periodBar : null/);
  assert.match(calendar, /nav=\{periodBar\}/);
  assert.match(calendar, /data-testid="calendar-week-view" \{\.\.\.weekSwipe\}/);
  assert.match(bar, /className="g-period-btn"/);
  assert.match(bar, /<ChevronDown/);
  // The app's standard week | month switch, not the in-chart mini one.
  assert.match(bar, /<SegmentedControl\s+ariaLabel/);
  assert.doesNotMatch(bar, /g-seg-mini/);
  assert.match(bar, /value: 'week'/);
  assert.match(bar, /value: 'month'/);
  assert.match(bar, /weeksOfMonth\(year, weekMonth\)/);
  assert.doesNotMatch(month, /ChevronLeft|onPrev|g-mhead-nav/);
  // The month carries its period row and summary in the calendar card; the legend sits in its foot.
  assert.match(calendar, /head=\{\(\s*<MonthHead/);
  assert.match(calendar, /foot=\{showSummaries \? <MonthLegend/);
  assert.doesNotMatch(calendar, /MonthOverview/);
  assert.doesNotMatch(calendar, /CalendarAgendaList|Status legend|LEGEND_STATUSES|calendar-week-link|See this week day by day/);
  assert.doesNotMatch(calendar, /<WeekSummary|<TrainingCalendarGrid|<CalendarWeekList/);
});

test('the month (W2) is one calendar: day number + a dot per workout, the selected day listed under it', () => {
  const month = read('src/app/components/training-calendar/WorkoutsMonth.tsx');
  assert.match(month, /getMonthDayDots\(day\)/);
  assert.match(month, /className="g-mcal"/);
  assert.match(month, /className="g-mc-dots"/);
  // Never text in a cell (cut at 100% zoom): no type chip, no km, no "Rest" label, no per-week header.
  assert.doesNotMatch(month, /g-wd-chip|g-wd-rest|g-wcard-row|g-wcard-bar|KIND_SHORT/);
  assert.match(month, /event\.type === 'race'/);
  // The day heading carries the Hebrew count ("2 אימונים") and the day's km.
  assert.match(month, /formatDayCount\(day\?\.entries\.length \?\? 0\)/);
  assert.match(month, /className="g-mday-km"/);
  // Several workouts on a day: no day total beside the date.
  assert.match(month, /cell\.km > 0 && \(day\?\.entries\.length \?\? 0\) <= 1/);
  assert.match(month, /t\('Same day you also ran'\)/);
  assert.doesNotMatch(month, /StatusChip|ToneBadge|g-chip|\{count\} workouts'/);
  assert.doesNotMatch(read('src/app/screens/TrainingCalendar.tsx'), /CalendarEventsPanel|MonthWeekCards/);
});

test('the list is a quiet history of completed runs by month, filtered by period, type and distance', () => {
  const workouts = read('src/app/screens/Workouts.tsx');
  const sheet = read('src/app/components/workouts/WorkoutsFilterSheet.tsx');
  assert.match(workouts, /&& \(!embedded \|\| hasActualMetrics\(card\)\)/);
  assert.match(workouts, /matchesDistanceBand\(card\.distanceMeters, distance\)/);
  assert.match(workouts, /className="g-lr-month"/);
  assert.match(workouts, /'--mc': monthAccent\(group\.monthKey\)/);
  assert.match(workouts, /className="g-lr-week"/);
  assert.match(workouts, /showStatus=\{!embedded\}/);
  assert.match(sheet, /DISTANCE_BANDS\.map/);
  assert.match(read('src/app/routes.tsx'), /normalizeNavRole\(authContext\?\.role\) === 'athlete' \? <TrainingCalendar \/> : <Workouts \/>/);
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
