import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../../api/contracts.ts';
import {
  buildCalendarRangeGrid,
  buildCalendarWorkoutItems,
  getDayExecutionStatuses,
  getRunDayKey,
  groupWorkoutsByDay,
  startOfWeek,
  toCompliancePercent,
} from './calendar-utils.ts';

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

function plannedItem(overrides: Partial<AthleteWorkoutListItemDto> = {}): AthleteWorkoutListItemDto {
  return {
    id: 'assignment-9',
    type: 'planned',
    status: 'scheduled',
    title: 'Tempo 3 x 2 km',
    scheduledDate: '2026-10-15',
    completedAt: null,
    activityId: null,
    assignedWorkoutId: 'assignment-9',
    plannedWorkoutKey: 'plan-9',
    distanceMeters: 11000,
    durationSeconds: 3240,
    targetSummary: '2 km easy / 3 x 2 km @ 4:20',
    source: 'coach',
    comparisonAvailable: false,
    ...overrides,
  };
}

test('calendar reads executionStatus and compliance from the API instead of deriving them', () => {
  const result = buildCalendarWorkoutItems(
    [
      plannedItem({ executionStatus: 'missed' }),
      plannedItem({
        id: 'assignment-10',
        assignedWorkoutId: 'assignment-10',
        status: 'completed',
        activityId: 'run-10',
        completedAt: '2026-10-14',
        scheduledDate: '2026-10-14',
        executionStatus: 'partial',
        compliance: { scorePercent: 74, stepsHit: 4, stepsTotal: 6 },
      }),
    ],
    [completed('run-11', 'RUNNING', { executionStatus: 'unplanned', complianceScore: null })],
    '2026-10-15',
  );

  assert.equal(result.find((item) => item.id === 'assignment-9')?.executionStatus, 'missed');
  assert.equal(result.find((item) => item.id === 'assignment-9')?.targetSummary, '2 km easy / 3 x 2 km @ 4:20');
  assert.equal(result.find((item) => item.id === 'assignment-10')?.executionStatus, 'partial');
  assert.equal(result.find((item) => item.id === 'assignment-10')?.compliancePercent, 74);
  assert.equal(result.find((item) => item.id === 'run-11')?.executionStatus, 'unplanned');
});

test('runs are placed on their local day when the API sends localDate', () => {
  const run = completed('run-late', 'RUNNING', { date: '2026-10-14', activityDate: '2026-10-14', localDate: '2026-10-15' });
  assert.equal(getRunDayKey(run), '2026-10-15');
  assert.equal(getRunDayKey(completed('run-legacy', 'RUNNING', { activityDate: '2026-10-13' })), '2026-10-13');

  const [item] = buildCalendarWorkoutItems([], [run], '2026-10-15');
  assert.equal(item.displayDate, '2026-10-15');
});

test('a linked run keeps the plan status and moves the plan to the local day of the run', () => {
  const result = buildCalendarWorkoutItems(
    [plannedItem({ status: 'completed', activityId: 'run-1', completedAt: '2026-10-14', executionStatus: 'completed' })],
    [completed('run-1', 'RUNNING', { date: '2026-10-14', activityDate: '2026-10-14', localDate: '2026-10-15', executionStatus: 'completed' })],
    '2026-10-15',
  );

  assert.equal(result.length, 1);
  assert.equal(result[0].displayDate, '2026-10-15');
  assert.equal(result[0].executionStatus, 'completed');
});

test('day statuses are distinct and ordered completed, partial, missed, planned, unplanned', () => {
  assert.deepEqual(
    getDayExecutionStatuses([
      { executionStatus: 'planned' },
      { executionStatus: null },
      { executionStatus: 'unplanned' },
      { executionStatus: 'completed' },
      { executionStatus: 'planned' },
      { executionStatus: 'missed' },
    ]),
    ['completed', 'missed', 'planned', 'unplanned'],
  );
});

test('compliance percent accepts scorePercent or a 0-1 score', () => {
  assert.equal(toCompliancePercent(86, null), 86);
  assert.equal(toCompliancePercent(null, 0.742), 74);
  assert.equal(toCompliancePercent(null, null), null);
  assert.equal(toCompliancePercent(140, null), 100);
});

test('weeks start on Sunday and grid cells carry the day items with planned first', () => {
  const thursday = new Date(2026, 9, 15);
  assert.equal(startOfWeek(thursday).getDay(), 0);

  const items = buildCalendarWorkoutItems(
    [plannedItem({ executionStatus: 'planned' })],
    [completed('run-15', 'RUNNING', { date: '2026-10-15', activityDate: '2026-10-15', executionStatus: 'unplanned', workoutName: 'Afternoon run' })],
    '2026-10-15',
  );
  const grid = buildCalendarRangeGrid(thursday, 'week', groupWorkoutsByDay(items), '2026-10-15', '2026-10-15');

  assert.equal(grid.cells.length, 7);
  assert.equal(grid.cells[0].dayKey, '2026-10-11');
  const cell = grid.cells.find((entry) => entry.dayKey === '2026-10-15');
  assert.ok(cell);
  assert.deepEqual(cell.items.map((item) => item.id), ['assignment-9', 'run-15']);
  assert.deepEqual(cell.statuses, ['planned', 'unplanned']);
});
