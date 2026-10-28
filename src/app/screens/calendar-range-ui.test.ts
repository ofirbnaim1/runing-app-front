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

test('the diary loads month by month, with dateFrom / dateTo, and caches each month', () => {
  const calendar = read('src/app/screens/TrainingCalendar.tsx');
  assert.match(calendar, /getCalendarFetchWindow\(first, endOfMonth\(first\)\)/);
  assert.match(calendar, /fetchAthleteWorkouts\(fetchWindow\)/);
  assert.match(calendar, /cacheRef\.current\.set\(month, \{ planned: planned\.items, runs: runs\.items \}\)/);
  assert.match(calendar, /mergeLoadedMonths\(/);
  assert.doesNotMatch(calendar, /fetchAthleteWorkouts\(\)/);
});

test('one screen: quiet header icons, the month pinned whole, the days scrolling under it', () => {
  const calendar = read('src/app/screens/TrainingCalendar.tsx');
  const bar = read('src/app/components/training-calendar/PeriodBar.tsx');
  const month = read('src/app/components/training-calendar/WorkoutsMonth.tsx');
  const css = read('src/styles/glass.css');
  // The title row holds only ghost icons: today's date, history search and away.
  assert.match(calendar, /<PageHeader\s+title=\{t\('Workouts'\)\}\s+actions=/);
  assert.match(calendar, /className="g-today-ico g-num"/);
  assert.equal(calendar.split('className="g-ghost-btn"').length - 1, 3);
  assert.doesNotMatch(calendar, /g-icon-btn|g-away-btn|<SegmentedControl|<DateNavigator|onModeChange/);
  // History is a search action, not a view tab.
  assert.match(calendar, /updateUrl\(\{ view: isList \? 'week' : 'list', date: todayKey \}\)/);
  assert.match(calendar, /t\('Search history'\)/);
  assert.match(calendar, /<Workouts embedded \/>/);
  // No week | month switch: the month name opens the picker; a sideways swipe steps a month.
  assert.match(calendar, /<PeriodBar\s+mode="month"/);
  assert.match(bar, /\{onModeChange \? \(/);
  assert.match(bar, /className="g-period-btn"/);
  assert.match(calendar, /onSwipe=\{handleSwipe\}/);
  assert.doesNotMatch(month, /ChevronLeft|onPrev|g-mhead-nav|MonthDayList|MonthLegend|MonthHead/);
  // Phone: title + month pinned on top; computer: the month sticky beside the days.
  assert.match(calendar, /className="g-ag-pin" ref=\{pinRef\}/);
  assert.match(css, /\.g-ag-pin \{\s+position: sticky;\s+top: 0;/);
  assert.match(css, /\.g-ag-side \{ position: sticky; top: 24px; grid-column: 1; \}/);
  // The day at the top of the list lights up in the calendar; a tapped day scrolls into place.
  assert.match(calendar, /querySelectorAll<HTMLElement>\('\[data-agenda-day\]'\)/);
  assert.match(calendar, /pendingJumpRef\.current = \{ key: dayKey, smooth:/);
  // Coming back to the calendar always opens on today: the scrolled day stays out of the URL, a ?date= link
  // opens once, and closing the "I won't be available" sheet returns to today.
  assert.doesNotMatch(calendar, /updateUrl\(\{ date: selected \}\)/);
  assert.match(calendar, /if \(openedOnDate\) updateUrl\(\{ date: todayKey \}\);/);
  assert.match(calendar, /if \(!next\) \{ setAwaySheet\(null\); jumpTo\(todayKey\); \}/);
});

test('the pinned month is one calendar: day number + a dot per workout, always six weeks', () => {
  const month = read('src/app/components/training-calendar/WorkoutsMonth.tsx');
  assert.match(month, /getMonthDayDots\(day\)/);
  assert.match(month, /className="g-mcal"/);
  assert.match(month, /className="g-mc-dots"/);
  // Never text in a cell (cut at 100% zoom): no type chip, no km, no "Rest" label, no per-week header.
  assert.doesNotMatch(month, /g-wd-chip|g-wd-rest|g-wcard-row|g-wcard-bar|KIND_SHORT/);
  assert.match(month, /event\.type === 'race'/);
  assert.match(read('src/app/screens/TrainingCalendar.tsx'), /weeks\.slice\(firstIndex, firstIndex \+ 6\)/);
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

test('tapping a calendar day scrolls the days to it, even inside the loaded months', () => {
  const screen = read('src/app/screens/TrainingCalendar.tsx');
  assert.match(screen, /setJumpTick\(\(value\) => value \+ 1\)/);
  assert.match(screen, /\}, \[rows, isList, jumpTick\]\);/);
  // A re-render mid-glide aims the glide again rather than nudging it short.
  assert.match(screen, /Date\.now\(\) < lockUntilRef\.current\) window\.scrollTo\(\{ top: window\.scrollY \+ delta, behavior: 'smooth' \}\)/);
});
