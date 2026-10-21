import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('/week is a legacy redirect to the Workouts week view and no longer a screen of its own', () => {
  const routes = read('src/app/routes.tsx');
  assert.doesNotMatch(routes, /path: "\/week"/);
  assert.doesNotMatch(routes, /AthleteWeek/);
  assert.match(read('src/app/navigation/legacyRoutes.ts'), /from: '\/week', to: '\/workouts', status: 'wired'/);
  assert.match(read('src/app/navigation/legacyRoutes.ts'), /from: '\/calendar', to: '\/workouts', status: 'wired'/);
  assert.doesNotMatch(routes, /path: "\/calendar"/);
  assert.match(read('src/app/navigation/primaryNavigation.ts'), /pathname === '\/calendar' \|\| pathname === '\/week'/);
});

test('the week view keeps what "My week" showed: plan, runs, progress, the note for today, states', () => {
  const screen = read('src/app/screens/TrainingCalendar.tsx');
  assert.match(screen, /fetchAthleteWorkouts\(fetchWindow\)/);
  assert.match(screen, /fetchWorkouts\(\{ athleteEmail, \.\.\.fetchWindow \}\)/);
  assert.match(screen, /<WeekRings week=\{selectedWeek\} \/>/);
  assert.match(screen, /<WeekTimeline /);
  assert.doesNotMatch(screen, /fetchMyGoal/, 'the goal/race countdown lives on Me only');
  assert.match(screen, /getAthletePlannedWorkoutDetail/);
  assert.match(screen, /GlassErrorState/);
  assert.match(screen, /GlassLoadingState/);
  assert.doesNotMatch(screen, /scrollIntoView/, 'the screen always opens at the top: header, view switch and rings in sight');
  const week = read('src/app/components/training-calendar/WorkoutsWeek.tsx');
  assert.match(week, /aria-current=\{today \? 'date'/);
  assert.match(week, /t\('Rest'\)/);
  assert.match(week, /t\('Workout details'\)/);
  assert.match(week, /id=\{`week-day-\$\{day\.dayKey\}`\}/);
  // Three parts under quiet dividers (run so far · today · still planned); today is a divider, not a card.
  assert.match(week, /groupWeekDays\(week\)/);
  assert.match(week, /className="g-lr-week g-wg-head" data-part=\{group\.key\}/);
  assert.doesNotMatch(week, /g-today-card/);
  // Status circles are empty glyph nodes, never tags.
  assert.doesNotMatch(week, /StatusChip|ToneBadge|g-chip/);
});

test('the week never shows VDOT', () => {
  for (const file of [
    'src/app/screens/TrainingCalendar.tsx',
    'src/app/components/week/WeekEntryCard.tsx',
    'src/app/components/training-calendar/CalendarDayPanel.tsx',
    'src/app/components/training-calendar/CalendarWeekList.tsx',
    'src/app/components/training-calendar/WorkoutsWeek.tsx',
    'src/app/components/training-calendar/WorkoutsMonth.tsx',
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
  assert.match(card, /<CardFooter>\{footerLink\}<\/CardFooter>/);
  assert.match(card, /<CardHeaderAction/);
  assert.doesNotMatch(card, /g-btn/);
  assert.match(read('src/app/components/glass/CardHeaderAction.tsx'), /min-h-\[44px\]/);
  // The action sits in a footer row at the end side (bottom-left in RTL), never in the header.
  assert.match(read('src/app/components/glass/CardHeaderAction.tsx'), /export function CardFooter[\s\S]*flex min-w-0 justify-end/);
});

test('Home keeps its link (the redirect carries it) and detail screens accept /week as a back origin', () => {
  assert.match(read('src/app/components/home/ThisWeekCard.tsx'), /to="\/week"/);
  assert.match(read('src/app/screens/ScheduledWorkoutDetails.tsx'), /to: '\/week'/);
  assert.match(read('src/app/screens/WorkoutDetails.tsx'), /to: '\/week'/);
});

test('a week row shows only the title and its summary line: no coach note, not even today', () => {
  const week = read('src/app/components/training-calendar/WorkoutsWeek.tsx');
  assert.doesNotMatch(week, /week-coach-note|\.description|\.notes\b/);
});
