import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../../api/contracts.ts';
import { buildCalendarWorkoutItems } from './calendar-utils.ts';

function completed(activityId: string, sport: string, overrides: Partial<WorkoutSummaryListItemDto> = {}): WorkoutSummaryListItemDto {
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

test('calendar merges a linked run, appends a Garmin-only run, and excludes cycling', () => {
  const planned: AthleteWorkoutListItemDto = {
    id: 'assignment-1',
    type: 'planned',
    status: 'completed',
    title: 'Tempo',
    scheduledDate: '2026-08-24',
    completedAt: '2026-08-24',
    activityId: 'run-1',
    assignedWorkoutId: 'assignment-1',
    plannedWorkoutKey: 'plan-1',
    distanceMeters: null,
    durationSeconds: null,
    targetSummary: '',
    source: 'planned',
    comparisonAvailable: true,
  };

  const result = buildCalendarWorkoutItems(
    [planned],
    [
      completed('run-1', 'RUNNING', { isPlanned: true, assignedWorkoutId: 'assignment-1' }),
      completed('run-2', 'INDOOR_RUNNING', { source: 'garmin' }),
      completed('ride-1', 'CYCLING'),
    ],
    '2026-08-24',
  );

  assert.equal(result.length, 2);
  assert.equal(result.filter((item) => item.activityId === 'run-1').length, 1);
  assert.equal(result.find((item) => item.activityId === 'run-1')?.origin, 'planned');
  assert.equal(result.find((item) => item.activityId === 'run-2')?.origin, 'garmin');
  assert.equal(result.some((item) => item.activityId === 'ride-1'), false);
});
