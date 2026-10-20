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

test('comparison preserves optional-series fallback and adds origin labels', () => {
  const source = read('src/app/screens/WorkoutComparison.tsx');
  assert.match(source, /comparison\.lapSeries \?\? \[\]/);
  assert.match(source, /comparison\.stepSeries \?\? \[\]/);
  assert.match(source, /getRunOriginLabel\(getRunOrigin\(item\)\)/);
});
