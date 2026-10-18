import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('/week is a legacy redirect to the calendar week view and no longer a screen of its own', () => {
  const routes = read('src/app/routes.tsx');
  assert.doesNotMatch(routes, /path: "\/week"/);
  assert.doesNotMatch(routes, /AthleteWeek/);
  assert.match(read('src/app/navigation/legacyRoutes.ts'), /from: '\/week', to: '\/calendar', status: 'wired'/);
  assert.match(read('src/app/navigation/primaryNavigation.ts'), /pathname === path \|\| pathname === '\/week'/);
});

test('the calendar week view keeps what "My week" showed: plan, runs, target, details, states', () => {
  const screen = read('src/app/screens/TrainingCalendar.tsx');
  assert.match(screen, /fetchAthleteWorkouts\(fetchWindow\)/);
  assert.match(screen, /fetchWorkouts\(\{ athleteEmail, \.\.\.fetchWindow \}\)/);
  assert.match(screen, /fetchMyWeeklyRunningTarget/);
  assert.doesNotMatch(screen, /fetchMyGoal/, 'the goal/race countdown lives on Me only');
  assert.match(screen, /getAthletePlannedWorkoutDetail/);
  assert.match(screen, /GlassErrorState/);
  assert.match(screen, /GlassLoadingState/);
  assert.match(screen, /scrollIntoView/);
  const list = read('src/app/components/training-calendar/CalendarWeekList.tsx');
  assert.match(list, /aria-current=\{day\.isToday/);
  assert.match(list, /t\('Rest day'\)/);
  assert.match(list, /<WorkoutRow/);
});

test('the week never shows VDOT', () => {
  for (const file of [
    'src/app/screens/TrainingCalendar.tsx',
    'src/app/components/week/WeekEntryCard.tsx',
    'src/app/components/training-calendar/CalendarDayPanel.tsx',
    'src/app/components/training-calendar/CalendarWeekList.tsx',
    'src/app/utils/athleteWeek.ts',
  ]) {
    assert.doesNotMatch(read(file), /vdot/i, file);
  }
});

test('the cards show structure, paces, notes and the run; numbers are LTR-isolated', () => {
  const card = read('src/app/components/week/WeekEntryCard.tsx');
  assert.match(card, /buildWorkoutStructureSegments/);
  assert.match(card, /findMainTargetPace/);
  assert.match(card, /data-testid="week-entry-notes"/);
  assert.match(card, /week-entry-actual/);
  assert.match(card, /week-entry-more-run/);
  assert.match(card, /dir="ltr"/);
  // The one card-level action: the shared corner link (44px target lives inside the component), no local g-btn.
  assert.match(card, /<CardHeaderAction/);
  assert.doesNotMatch(card, /g-btn/);
  assert.match(read('src/app/components/glass/CardHeaderAction.tsx'), /min-h-\[44px\]/);
});

test('Home keeps its link (the redirect carries it) and detail screens accept /week as a back origin', () => {
  assert.match(read('src/app/components/home/ThisWeekCard.tsx'), /to="\/week"/);
  assert.match(read('src/app/screens/ScheduledWorkoutDetails.tsx'), /to: '\/week'/);
  assert.match(read('src/app/screens/WorkoutDetails.tsx'), /to: '\/week'/);
});
