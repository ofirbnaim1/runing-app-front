import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('Workouts puts the Garmin-only label in Status and not Workout', () => {
  const workouts = read('src/app/screens/Workouts.tsx');
  const overview = read('src/app/components/workouts/WorkoutOverviewList.tsx');

  // Glass card list: the status badge reads executionStatus; the Garmin-only label is the fallback
  // badge and never part of the workout title.
  assert.match(workouts, /if \(status\) \{\s*return <StatusBadge status=\{status\}/);
  assert.match(workouts, /workout\.origin === 'garmin' \? getRunOriginLabel\(workout\.origin\)/);
  assert.doesNotMatch(workouts, /<span className="g-h3 truncate">[^<]*getRunOriginLabel/);

  const workoutCell = overview.match(/<td className="min-w-44[\s\S]*?<\/td>/)?.[0] ?? '';
  const statusCell = overview.match(/<td className="px-2\.5 py-2\.5 sm:px-4 sm:py-3">[\s\S]*?<\/td>/)?.[0] ?? '';

  assert.doesNotMatch(workoutCell, /row\.statusLabel/);
  // A custom label is a neutral Glass badge; otherwise the tone follows the status meaning.
  assert.match(statusCell, /row\.statusLabel \? 'g-badge-neutral' : getWorkoutOverviewStatusClass\(row\.status\)/);
  assert.match(statusCell, /row\.statusLabel \?\? getWorkoutOverviewStatusLabel\(row\.status\)/);
  assert.match(statusCell, /whitespace-nowrap/);
});

test('Workouts keeps coach lifecycle statuses, removes Planned tags, and retains all running rows', () => {
  const workouts = read('src/app/screens/Workouts.tsx');
  const overview = read('src/app/components/workouts/WorkoutOverviewList.tsx');

  assert.match(workouts, /mergeRunningActivities/);
  assert.match(overview, /return t\('Completed'\)/);
  assert.match(overview, /return t\('Scheduled'\)/);
  assert.doesNotMatch(workouts, /showStatus: workout\.origin !== 'garmin'/);
  assert.doesNotMatch(workouts, /showOrigin: workout\.origin === 'garmin'/);
});
