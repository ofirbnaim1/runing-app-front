import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('Workouts keeps coach statuses and leaves Garmin-only status blank', () => {
  const workouts = read('src/app/screens/Workouts.tsx');
  const overview = read('src/app/components/workouts/WorkoutOverviewList.tsx');

  assert.match(workouts, /showStatus: workout\.origin !== 'garmin'/);
  assert.match(overview, /row\.showStatus !== false/);
  assert.match(overview, /return 'Completed'/);
  assert.match(overview, /return 'Scheduled'/);
});

test('Workouts removes Planned origin tags while retaining Garmin run source labels and rows', () => {
  const workouts = read('src/app/screens/Workouts.tsx');
  const overview = read('src/app/components/workouts/WorkoutOverviewList.tsx');

  assert.match(workouts, /showOrigin: workout\.origin === 'garmin'/);
  assert.match(overview, /row\.showOrigin !== false/);
  assert.match(workouts, /mergeRunningActivities/);
  assert.match(overview, /getRunOriginLabel\(row\.origin\)/);
});
