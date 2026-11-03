import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Coach "Today's workouts" (the old /planning/day, now its own page at /planning?tab=day): redirect, API wrapper, panel states, navigation.

const read = (path: string) => readFileSync(path, 'utf8');

test('/planning/day is a redirect into the Today tab, not a screen of its own', () => {
  const routes = read('src/app/routes.tsx');
  assert.doesNotMatch(routes, /path: "\/planning\/day"/);
  assert.doesNotMatch(routes, /PlanningDay/);
  assert.match(read('src/app/navigation/legacyRoutes.ts'), /from: '\/planning\/day', to: '\/planning\?tab=day', status: 'wired'/);
});

test('the wrapper calls GET /api/coach/day-report with the date only when given', () => {
  const coach = read('src/app/api/coach.ts');
  assert.match(coach, /export async function getCoachDayReport\(date\?: string\)/);
  assert.match(coach, /apiClient\.get<CoachDayReportResponse>\('\/api\/coach\/day-report', \{\s*params: date \? \{ date \} : undefined,/);
});

test('the screen has explicit loading, unavailable, error and empty states', () => {
  const screen = read('src/app/components/coach/DayReportPanel.tsx');
  assert.match(screen, /status: 'loading'/);
  assert.match(screen, /GlassLoadingState/);
  assert.match(screen, /isEndpointUnavailable\(error\)/);
  assert.match(screen, /toApiError\(error\)/);
  assert.match(screen, /t\('Try again'\)/);
  assert.match(screen, /t\('No athletes match this filter'\)/);
  assert.match(screen, /t\('No athletes in the club yet'\)/);
});

test('the screen reads and writes the date query param, with prev/next/today and the evening title', () => {
  const screen = read('src/app/components/coach/DayReportPanel.tsx');
  assert.match(screen, /useSearchParams\(\)/);
  assert.match(screen, /normalizeDayParam\(searchParams\.get\('date'\), todayIso\)/);
  assert.match(screen, /params\.set\('date', next\)/);
  assert.match(screen, /t\('Previous day'\)/);
  assert.match(screen, /t\('Next day'\)/);
  assert.match(screen, /isEveningSummary\(isToday, now\)/);
  assert.match(screen, /evening \? t\('Day summary'\) : t\("Today's workouts"\)/);
});

test('filters, group filter and sort are wired; a run opens through the existing workout routes', () => {
  const screen = read('src/app/components/coach/DayReportPanel.tsx');
  assert.match(screen, /DAY_FILTERS\.map/);
  assert.match(screen, /aria-pressed=\{filter === key\}/);
  assert.match(screen, /filterDayRows\(rows, filter, groupId\)/);
  assert.match(screen, /sortDayRows\(/);
  assert.match(screen, /navigate\(`\/workout\/\$\{workout\.activityId\}`/);
  assert.match(screen, /navigate\(`\/workouts\/scheduled\/\$\{workout\.assignedWorkoutId\}`/);
  assert.match(screen, /withBackNavigation\(/);
});

test('the day list is one row per workout or unplanned run: a list on a phone, a table with headings on a computer', () => {
  const rows = read('src/app/components/coach/DayAthleteRows.tsx');
  assert.match(rows, /role="table"/);
  assert.match(rows, /<div className="g-day-head" role="row">/);
  assert.match(rows, /t\('Athlete'\)[\s\S]*?t\('km'\)[\s\S]*?t\('Pace'\)[\s\S]*?t\('Compliance'\)[\s\S]*?t\('Status'\)/);
  assert.match(rows, /athlete\.unplannedRuns\.map/);
  assert.match(rows, /onClick=\{\(\) => onOpen\(entry\.action!\)\}/);
  assert.match(rows, /workout\.feedback\?\.pain/);
  assert.match(rows, /getDayStatusLabel\(entry\.status\)/);
  assert.match(rows, /dir="ltr"/);
  const css = read('src/styles/glass.css');
  assert.match(css, /\.g-day-head \{ display: none; \}/);
  assert.match(css, /@media \(min-width: 768px\) \{\s*\.g-day-head, \.g-day-row \{ grid-template-columns:/);
});

test('the day page has its own title and back link, and one chip row for status, group and sort', () => {
  const panel = read('src/app/components/coach/DayReportPanel.tsx');
  assert.match(panel, /<PageHeader[\s\S]*?leading=\{<PageBackNavigation fallback=\{\{ to: '\/planning', label: t\('Today'\) \}\} \/>\}/);
  assert.equal(panel.match(/className="g-glass g-chips/g)?.length, 1);
  assert.match(panel, /<span className="g-chips-sep" aria-hidden="true" \/>/);
  assert.match(panel, /<DayAthleteRows athletes=\{visible\} athleteLink=\{athleteLink\} onOpen=\{openAction\} \/>/);
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.match(hub, /searchParams\.get\('tab'\) === 'day'/);
  assert.match(hub, /<DayReportPanel \/>/);
  assert.doesNotMatch(hub, /Training day|Open the training day|summarizeTodayFromUpcoming/);
  const nav = read('src/app/navigation/primaryNavigation.ts');
  assert.doesNotMatch(nav, /planning\/day'\s*\}/);
});

test('the unseen dot, the seen call and the Hebrew label are wired', () => {
  const coach = read('src/app/api/coach.ts');
  assert.match(coach, /'\/api\/coach\/workout-seen'/);
  assert.match(read('src/app/components/coach/DayReportPanel.tsx'), /markCoachWorkoutSeen\(/);
  assert.match(read('src/app/screens/WorkoutDetails.tsx'), /markCoachWorkoutSeen\(/);
  assert.match(read('src/app/components/coach/DayAthleteRows.tsx'), /aria-label=\{t\('Not seen'\)\}/);
  assert.match(read('src/app/i18n/he/day.ts'), /'Not seen': 'לא נצפה'/);
});
