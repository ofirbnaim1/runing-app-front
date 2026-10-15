import assert from 'node:assert/strict';
import test from 'node:test';
import { averageCompliance, buildStepBarSegments, isInWeek, summarizeWeekPlan } from './homeGlass.ts';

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
