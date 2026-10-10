import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutSummaryListItemDto } from '../api/contracts.ts';
import {
  getRunOrigin,
  isRunningActivityType,
  matchesWorkoutFilters,
  matchesWorkoutSource,
  mergeRunningActivities,
} from './runningActivities.ts';

function summary(activityId: string, sport: string, overrides: Partial<WorkoutSummaryListItemDto> = {}): WorkoutSummaryListItemDto {
  return {
    activityId,
    workoutName: activityId,
    sport,
    date: '2026-08-24',
    activityDate: '2026-08-24',
    totalTime: '00:30:00',
    totalTimeSeconds: 1800,
    totalDistanceKm: 5,
    avgHr: 140,
    avgPace: '06:00',
    ...overrides,
  };
}

test('running classifier includes outdoor, treadmill, indoor, and trail runs', () => {
  for (const value of ['RUNNING', 'run', 'treadmill', 'treadmill_running', 'Indoor Run', 'trail-running']) {
    assert.equal(isRunningActivityType(value), true, value);
  }
});

test('running classifier excludes non-running and unknown activity types safely', () => {
  for (const value of ['cycling', 'swimming', 'walking', 'hiking', 'strength', 'yoga', 'pilates', 'elliptical', 'rowing', '', 'other']) {
    assert.equal(isRunningActivityType(value), false, value);
  }
});

test('origin prefers explicit planned linkage and otherwise identifies a Garmin run', () => {
  assert.equal(getRunOrigin(summary('planned', 'RUNNING', { isPlanned: true })), 'planned');
  assert.equal(getRunOrigin(summary('linked', 'RUNNING', { assignedWorkoutId: 'assignment-1' })), 'planned');
  assert.equal(getRunOrigin(summary('garmin', 'TREADMILL_RUNNING', { source: 'garmin' })), 'garmin');
});

test('source filter keeps planned workouts under Coach Workouts regardless of completion', () => {
  assert.equal(matchesWorkoutSource('planned', 'coach'), true);
  assert.equal(matchesWorkoutSource('garmin', 'coach'), false);
});

test('source filter keeps standalone Garmin runs separate and All includes both origins', () => {
  assert.equal(matchesWorkoutSource('garmin', 'garmin'), true);
  assert.equal(matchesWorkoutSource('planned', 'garmin'), false);
  assert.equal(matchesWorkoutSource('planned', 'all'), true);
  assert.equal(matchesWorkoutSource('garmin', 'all'), true);
});

test('source and existing workout-name filters compose', () => {
  assert.equal(matchesWorkoutFilters('Tempo intervals', 'planned', 'coach', 'tempo'), true);
  assert.equal(matchesWorkoutFilters('Tempo intervals', 'garmin', 'coach', 'tempo'), false);
  assert.equal(matchesWorkoutFilters('Easy morning run', 'garmin', 'garmin', 'easy'), true);
  assert.equal(matchesWorkoutFilters('Easy morning run', 'garmin', 'garmin', 'tempo'), false);
});

test('merge enriches linked rows, appends Garmin-only runs, deduplicates, and excludes non-runs', () => {
  type Row = { id: string; activityId: string | null; distanceKm: number };
  const rows: Row[] = [
    { id: 'scheduled', activityId: null, distanceKm: 0 },
    { id: 'linked', activityId: 'run-1', distanceKm: 0 },
  ];
  const completed = [
    summary('run-1', 'RUNNING', { totalDistanceKm: 8 }),
    summary('run-2', 'TREADMILL_RUNNING', { totalDistanceKm: 6 }),
    summary('run-2', 'TREADMILL_RUNNING', { totalDistanceKm: 6 }),
    summary('ride-1', 'CYCLING', { totalDistanceKm: 30 }),
  ];

  const result = mergeRunningActivities(
    rows,
    completed,
    (row) => row.activityId,
    (row, activity) => ({ ...row, distanceKm: activity.totalDistanceKm }),
    (activity) => ({ id: activity.activityId, activityId: activity.activityId, distanceKm: activity.totalDistanceKm }),
  );

  assert.deepEqual(result, [
    { id: 'scheduled', activityId: null, distanceKm: 0 },
    { id: 'linked', activityId: 'run-1', distanceKm: 8 },
    { id: 'run-2', activityId: 'run-2', distanceKm: 6 },
  ]);
});
