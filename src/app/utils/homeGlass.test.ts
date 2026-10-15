import assert from 'node:assert/strict';
import test from 'node:test';
import { averageCompliance, buildStepBarSegments, formatSyncWhen, formatWeekPlanCounts, isInWeek, sumWeekPlannedKm, resolveGarminSyncChip, summarizeWeekPlan } from './homeGlass.ts';

test('week plan counts planned workouts by backend status only', () => {
  const summary = summarizeWeekPlan([
    { scheduledDate: '2026-10-11', assignedWorkoutId: 'a', executionStatus: 'completed' },
    { scheduledDate: '2026-10-12', assignedWorkoutId: 'b', executionStatus: 'partial' },
    { scheduledDate: '2026-10-13', assignedWorkoutId: 'c', executionStatus: 'missed' },
    { scheduledDate: '2026-10-16', assignedWorkoutId: 'd', executionStatus: 'planned' },
    { scheduledDate: '2026-10-17', assignedWorkoutId: 'e', executionStatus: 'cancelled' },
    { scheduledDate: '2026-10-14', assignedWorkoutId: null, executionStatus: 'unplanned' },
    { scheduledDate: '2026-10-18', assignedWorkoutId: 'f', executionStatus: 'planned' },
    { scheduledDate: '2026-10-15T00:00:00', assignedWorkoutId: 'g', executionStatus: null },
  ], '2026-10-11', '2026-10-17');
  assert.deepEqual(summary, { total: 5, done: 2, completed: 1, partial: 1, missed: 1, upcoming: 1 });
});

test('week bounds are inclusive day keys', () => {
  assert.equal(isInWeek('2026-10-17T23:00:00', '2026-10-11', '2026-10-17'), true);
  assert.equal(isInWeek('2026-10-10', '2026-10-11', '2026-10-17'), false);
  assert.equal(isInWeek('', '2026-10-11', '2026-10-17'), false);
});

test('compliance averages ignore items without a result', () => {
  const averages = averageCompliance([
    { compliance: { score: 0.9, paceAccuracy: 0.9, distanceAccuracy: 1, stepsHit: 5, stepsTotal: 6 } },
    { compliance: { scorePercent: 70, paceAccuracy: 0.6, stepsHit: 3, stepsTotal: 4 } },
    { compliance: null },
    { compliance: { status: 'partial' } },
    {},
  ]);
  assert.equal(averages.evaluated, 2);
  assert.equal(averages.scorePercent, 80);
  assert.equal(averages.paceAccuracyPercent, 75);
  assert.equal(averages.distanceAccuracyPercent, 100);
  assert.equal(averages.stepsHit, 8);
  assert.equal(averages.stepsTotal, 10);
  const empty = averageCompliance([]);
  assert.equal(empty.evaluated, 0);
  assert.equal(empty.scorePercent, null);
  assert.equal(empty.stepsTotal, null);
});

test('step bar expands repeats and sizes segments by duration', () => {
  const segments = buildStepBarSegments([
    { stepType: 'warmup', durationKind: 'time', durationValue: 10, durationUnit: 'minutes' },
    {
      stepType: 'repeat',
      repeatCount: 3,
      children: [
        { stepType: 'run', durationKind: 'time', durationValue: 300, durationUnit: 'seconds' },
        { stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds' },
      ],
    },
    { stepType: 'cooldown', durationKind: 'distance', durationValue: 1, durationUnit: 'km', stepEstimate: { estimatedDurationSeconds: 390 } },
  ]);
  assert.equal(segments.length, 8);
  assert.deepEqual(segments.map((segment) => segment.kind), ['easy', 'work', 'easy', 'work', 'easy', 'work', 'easy', 'easy']);
  assert.equal(segments[0].label, 'Warm-up');
  assert.equal(segments[7].label, 'Cool-down');
  const total = segments.reduce((sum, segment) => sum + segment.percent, 0);
  assert.ok(Math.abs(total - 100) < 0.5);
  assert.ok(segments[0].percent > segments[1].percent);
  assert.deepEqual(buildStepBarSegments([]), []);
  assert.deepEqual(buildStepBarSegments(null), []);
});

test('the week counts line names missed and upcoming workouts only when there are some', () => {
  assert.equal(formatWeekPlanCounts({ missed: 1, upcoming: 2 }), '1 missed · 2 to come');
  assert.equal(formatWeekPlanCounts({ missed: 0, upcoming: 3 }), '3 to come');
  assert.equal(formatWeekPlanCounts({ missed: 0, upcoming: 0 }), '');
});

test('the Garmin chip says when it last synced, in words', () => {
  const now = new Date(2026, 9, 15, 9, 0);
  assert.equal(formatSyncWhen(new Date(2026, 9, 15, 7, 12).toISOString(), now), 'today 07:12');
  assert.equal(formatSyncWhen(new Date(2026, 9, 14, 22, 5).toISOString(), now), 'yesterday 22:05');
  assert.equal(formatSyncWhen(new Date(2026, 9, 12, 6, 30).toISOString(), now), 'Mon 06:30');
  assert.equal(formatSyncWhen(new Date(2026, 9, 3, 6, 30).toISOString(), now), '03/10');
  assert.equal(formatSyncWhen('', now), '');
  assert.equal(formatSyncWhen('not a date', now), '');

  assert.deepEqual(
    resolveGarminSyncChip({ connected: true, syncStatus: 'ready', lastSyncAt: new Date(2026, 9, 15, 7, 12).toISOString(), now }),
    { tone: 'planned', text: 'Garmin synced today 07:12' },
  );
  assert.deepEqual(resolveGarminSyncChip({ connected: true, syncStatus: 'syncing', lastSyncAt: null, now }), { tone: 'neutral', text: 'Garmin syncing…' });
  assert.deepEqual(resolveGarminSyncChip({ connected: true, lastSyncAt: null, now }), { tone: 'planned', text: 'Garmin connected' });
  assert.equal(resolveGarminSyncChip({ connected: false, lastSyncAt: now.toISOString(), now }), null);
});

test("the week's planned km leave out cancelled workouts, runs without a plan and other weeks", () => {
  assert.equal(sumWeekPlannedKm([
    { scheduledDate: '2026-10-11', assignedWorkoutId: 'a', executionStatus: 'completed', distanceMeters: 8000 },
    { scheduledDate: '2026-10-13', assignedWorkoutId: 'b', executionStatus: 'planned', distanceMeters: 12345 },
    { scheduledDate: '2026-10-14', assignedWorkoutId: 'c', executionStatus: 'cancelled', distanceMeters: 5000 },
    { scheduledDate: '2026-10-14', assignedWorkoutId: null, executionStatus: 'unplanned', distanceMeters: 7000 },
    { scheduledDate: '2026-10-18', assignedWorkoutId: 'd', executionStatus: 'planned', distanceMeters: 9000 },
    { scheduledDate: '2026-10-15', assignedWorkoutId: 'e', executionStatus: 'planned', distanceMeters: null },
  ], '2026-10-11', '2026-10-17'), 20.3);
  assert.equal(sumWeekPlannedKm([], '2026-10-11', '2026-10-17'), 0);
});
