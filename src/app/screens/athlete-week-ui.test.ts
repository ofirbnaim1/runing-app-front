import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('/week is an athlete route in the protected shell and sits under Calendar in the nav', () => {
  assert.match(read('src/app/routes.tsx'), /path: "\/week",\s*element: <ProtectedRoute><AthleteWeek \/><\/ProtectedRoute>/);
  assert.match(read('src/app/navigation/primaryNavigation.ts'), /pathname === path \|\| pathname === '\/week'/);
});

test('the week screen loads plan, runs, target and goal, with skeleton, error, empty and anchor states', () => {
  const screen = read('src/app/screens/AthleteWeek.tsx');
  assert.match(screen, /fetchAthleteWorkouts\(range\)/);
  assert.match(screen, /fetchWorkouts\(\{ athleteEmail, \.\.\.range \}\)/);
  assert.match(screen, /fetchMyWeeklyRunningTarget/);
  assert.match(screen, /fetchMyGoal/);
  assert.match(screen, /getAthletePlannedWorkoutDetail/);
  assert.match(screen, /data-testid="week-skeleton"/);
  assert.match(screen, /GlassErrorState/);
  assert.match(screen, /Your coach has not planned this week yet/);
  assert.match(screen, /scrollIntoView/);
  assert.match(screen, /prefers-reduced-motion/);
  assert.match(screen, /aria-current=\{day\.isToday/);
  assert.match(screen, /t\('Rest day'\)/);
  assert.match(screen, /\/workouts\/scheduled\/\$\{entry\.assignedWorkoutId\}/);
  assert.match(screen, /\/workout\/\$\{targetId\}/);
});

test('the week never shows VDOT', () => {
  for (const file of ['src/app/screens/AthleteWeek.tsx', 'src/app/components/week/WeekEntryCard.tsx', 'src/app/components/week/WeekHero.tsx', 'src/app/utils/athleteWeek.ts']) {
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
  assert.match(card, /min-h-\[44px\]/);
});

test('Home and the calendar link to the week without removing the old links', () => {
  const home = read('src/app/components/home/ThisWeekCard.tsx');
  assert.match(home, /to="\/week"/);
  assert.match(home, /to="\/weekly"/);
  assert.match(read('src/app/screens/TrainingCalendar.tsx'), /\/week\?week=\$\{toDayKey\(rangeGrid\.rangeStart\)\}/);
});

test('detail screens accept /week as a back origin', () => {
  assert.match(read('src/app/screens/ScheduledWorkoutDetails.tsx'), /to: '\/week'/);
  assert.match(read('src/app/screens/WorkoutDetails.tsx'), /to: '\/week'/);
});
