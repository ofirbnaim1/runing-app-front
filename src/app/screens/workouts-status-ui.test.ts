import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('an unscheduled run is one "Unplanned" tag on the list, never a Garmin label', () => {
  const workouts = read('src/app/screens/Workouts.tsx');
  const table = read('src/app/components/workouts/WorkoutsTable.tsx');
  assert.match(workouts, /workout\.status === 'completed' \? 'unplanned' : 'planned'/);
  assert.doesNotMatch(workouts, /getRunOriginLabel|Garmin run/);
  assert.match(table, /shouldShowRowChip\(row\.name, row\.status\)/);
  assert.match(table, /getWorkoutRowName\(row\.name, row\.status\)/);
});

test('the list keeps all running rows and has no result/plan buttons', () => {
  const workouts = read('src/app/screens/Workouts.tsx');
  assert.match(workouts, /mergeRunningActivities/);
  assert.doesNotMatch(workouts, /Planned vs actual|View result/);
});
