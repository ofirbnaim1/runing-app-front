import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

function read(relativePath: string) {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

test('Home uses authoritative dashboard period totals including run count', () => {
  const source = read('src/app/screens/Home.tsx');
  assert.match(source, /const weeklyTotals = dashboard\.currentPeriod/);
  assert.match(source, /weeklyTotals\.totalDistanceKm/);
  // Home shows the week's km only (strip + one progress line); time and run count live on Progress.
  assert.match(source, /weeklyTotals\.startDate/);
  assert.doesNotMatch(source, /calculateWeeklyTotals/);
});

test('athlete workout list uses the shared merge and renders origin metadata', () => {
  const source = read('src/app/screens/Workouts.tsx');
  assert.match(source, /mergeRunningActivities/);
  assert.match(source, /data-origin=\{workout\.origin\}/);
});

test('Garmin-only workout details render recorded laps instead of empty planned steps', () => {
  const source = read('src/app/screens/WorkoutDetails.tsx');
  const card = read('src/app/components/workouts/ActivitySegmentsCard.tsx');
  assert.match(source, /isActualOnly && streamState\.status !== 'loading' \? \(\s*<ActivitySegmentsCard/);
  assert.match(card, /'recorded-laps-table'/);
  assert.match(card, /No recorded laps are available for this Garmin run/);
});

test('comparison normalizes optional series before building rep rows', () => {
  const source = read('src/app/utils/compareReps.ts');
  assert.match(source, /comparison\.splitSeries \?\? \[\]/);
  assert.match(source, /comparison\.lapSeries \?\? \[\]/);
});

// Chen 31.10.2026: her unplanned run was missing from the coach's athlete screen because the history list opened
// on "coach workouts" only; and the recorded-laps card hid each lap's duration on the phone, so "2×15 minutes"
// could not be read off it.
test('coach athlete screen lists every run by default, unplanned runs included', () => {
  const source = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(source, /useState<WorkoutSourceFilter>\('all'\)/);
  assert.doesNotMatch(source, /useState<WorkoutSourceFilter>\('coach'\)/);
});

test('recorded laps show their duration on the phone too', () => {
  const card = read('src/app/components/workouts/ActivitySegmentsCard.tsx');
  assert.match(card, /<th className=\{th\}>\{t\('Duration'\)\}<\/th>/);
  assert.doesNotMatch(card, /hidden sm:table-cell'\)\}><bdi dir="ltr">\{formatWorkoutLapDuration\(lap\)\}/);
  assert.doesNotMatch(card, /hidden sm:table-cell'\)\}><bdi dir="ltr">\{formatDuration\(km\.timeSeconds\)\}/);
});
