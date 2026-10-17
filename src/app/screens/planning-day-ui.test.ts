import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Coach Training Day (/planning/day): route, API wrapper, screen states, hub teaser and navigation.

const read = (path: string) => readFileSync(path, 'utf8');

test('the route is exactly /planning/day behind the coach guard', () => {
  const routes = read('src/app/routes.tsx');
  assert.match(routes, /path: "\/planning\/day",\s*element: <CoachRoute><PlanningDay \/><\/CoachRoute>/);
});

test('the wrapper calls GET /api/coach/day-report with the date only when given', () => {
  const coach = read('src/app/api/coach.ts');
  assert.match(coach, /export async function getCoachDayReport\(date\?: string\)/);
  assert.match(coach, /apiClient\.get<CoachDayReportResponse>\('\/api\/coach\/day-report', \{\s*params: date \? \{ date \} : undefined,/);
});

test('the screen has explicit loading, unavailable, error and empty states', () => {
  const screen = read('src/app/screens/PlanningDay.tsx');
  assert.match(screen, /status: 'loading'/);
  assert.match(screen, /GlassLoadingState/);
  assert.match(screen, /isEndpointUnavailable\(error\)/);
  assert.match(screen, /toApiError\(error\)/);
  assert.match(screen, /t\('Try again'\)/);
  assert.match(screen, /t\('No athletes match this filter'\)/);
  assert.match(screen, /t\('No athletes in the club yet'\)/);
});

test('the screen reads and writes the date query param, with prev/next/today and the evening title', () => {
  const screen = read('src/app/screens/PlanningDay.tsx');
  assert.match(screen, /useSearchParams\(\)/);
  assert.match(screen, /normalizeDayParam\(searchParams\.get\('date'\), todayIso\)/);
  assert.match(screen, /setSearchParams\(next === todayIso \? \{\} : \{ date: next \}, \{ replace: true \}\)/);
  assert.match(screen, /t\('Previous day'\)/);
  assert.match(screen, /t\('Next day'\)/);
  assert.match(screen, /isEveningSummary\(isToday, now\)/);
  assert.match(screen, /title=\{getDayTitle\(evening\)\}/);
});

test('filters, group filter and sort are wired; a run opens through the existing workout routes', () => {
  const screen = read('src/app/screens/PlanningDay.tsx');
  assert.match(screen, /DAY_FILTERS\.map/);
  assert.match(screen, /aria-pressed=\{filter === key\}/);
  assert.match(screen, /filterDayRows\(rows, filter, groupId\)/);
  assert.match(screen, /sortDayRows\(/);
  assert.match(screen, /navigate\(`\/workout\/\$\{workout\.activityId\}`/);
  assert.match(screen, /navigate\(`\/workouts\/scheduled\/\$\{workout\.assignedWorkoutId\}`/);
  assert.match(screen, /withBackNavigation\(/);
});

test('cards colour the deviation chip and expose pace accuracy, RPE and pain', () => {
  const card = read('src/app/components/coach/DayAthleteCard.tsx');
  assert.match(card, /getDeviationTone\(percent, status\)/);
  assert.match(card, /t\('Pace accuracy'\)/);
  assert.match(card, /formatRpeLabel\(feedback\.rpe\)/);
  assert.match(card, /feedback\?\.pain/);
  assert.match(card, /dir="ltr"/);
});

test('the hub card is a compact teaser that links to the day page, not a second upcoming list', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.match(hub, /summarizeTodayFromUpcoming\(data\?\.upcoming, toLocalIsoDay\(\)\)/);
  assert.match(hub, /to=\{DAY_ROUTE\}/);
  assert.doesNotMatch(hub, /Upcoming · next 3 days/);
});

test('the dock keeps its items; the hub is the entry to the training day', () => {
  const nav = read('src/app/navigation/primaryNavigation.ts');
  assert.doesNotMatch(nav, /planning\/day'\s*\}/);
  assert.match(nav, /pathname === '\/planning\/day'/);
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.match(hub, /actions={<><Link className="g-btn g-btn-accent g-btn-sm" to=\{DAY_ROUTE\}/);
  assert.match(hub, /t\('Training day'\)/);
});

test('the hub has no duplicate "open the training day" button', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.doesNotMatch(hub, /Open the training day/);
  assert.equal((hub.match(/className="g-btn[^"]*"\s+to=\{DAY_ROUTE\}/g) || []).length, 1);
});

test('the unseen dot, the seen call and the Hebrew label are wired', () => {
  const coach = read('src/app/api/coach.ts');
  assert.match(coach, /'\/api\/coach\/workout-seen'/);
  assert.match(read('src/app/screens/PlanningDay.tsx'), /markCoachWorkoutSeen\(/);
  assert.match(read('src/app/screens/WorkoutDetails.tsx'), /markCoachWorkoutSeen\(/);
  assert.match(read('src/app/components/coach/DayAthleteCard.tsx'), /aria-label=\{t\('Not seen'\)\}/);
  assert.match(read('src/app/i18n/he/day.ts'), /'Not seen': 'לא נצפה'/);
});
