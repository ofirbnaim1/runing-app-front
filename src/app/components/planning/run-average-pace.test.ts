import assert from 'node:assert/strict';
import test from 'node:test';
import type { ResolvedWorkoutStep, WorkoutStep } from '../../api/planning-contracts.ts';
import { calculateRunAveragePace } from './run-average-pace.ts';
import { calculateStepSummaries, formatPace } from './workout-step-utils.ts';

const step = (overrides: Partial<WorkoutStep> = {}): WorkoutStep => ({
  stepKey: 'test-step', stepType: 'run', advancementType: 'automatic',
  durationKind: 'distance', durationValue: 1, durationUnit: 'km',
  plannedNotes: '5:00', repeatCount: null, children: [], ...overrides,
});
const repeat = (count: number, children: WorkoutStep[]) => step({ stepType: 'repeat', repeatCount: count, children });

test('Run average weights different distances and formats to m:ss /km', () => {
  const pace = calculateRunAveragePace([
    step({ durationValue: 2 }),
    step({ durationValue: 3, plannedNotes: '4:50' }),
    step({ durationValue: 9, plannedNotes: '4:45' }),
  ]);
  assert.equal(pace, (600 + 870 + 2565) / 14);
  assert.notEqual(pace, (300 + 290 + 285) / 3);
  assert.equal(formatPace(pace!), '4:48\u00a0/km');
});

test('all non-Run types are excluded even when their estimates are valid', () => {
  const excluded = ['warmup', 'cooldown', 'recover', 'recovery', 'rest', 'walk', 'Extra KM', 'Not planned', 'unknown'];
  for (const stepType of excluded) {
    assert.equal(calculateRunAveragePace([step(), step({ stepType, durationValue: 50, plannedNotes: '10:00' })]), 300, stepType);
  }
  assert.equal(calculateRunAveragePace([
    step({ stepType: 'warmup', durationKind: 'time', durationValue: 25, durationUnit: 'minutes' }),
    step({ durationValue: 2 }),
    step({ stepType: 'recover', durationKind: 'time', durationValue: 2, durationUnit: 'minutes' }),
    step({ durationValue: 3, plannedNotes: '4:50' }),
    step({ stepType: 'cooldown', durationValue: 5, plannedNotes: '5:40' }),
  ]), 294);
});

test('repeat leaves contribute once per occurrence and control totals are excluded', () => {
  const steps = [repeat(5, [
    step({ durationValue: 1.5 }),
    step({ stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds' }),
  ]), step({ durationValue: 2.5, plannedNotes: '4:00' })];
  assert.equal(calculateRunAveragePace(steps), (7.5 * 300 + 2.5 * 240) / 10);
});

test('resolved VDOT Run leaves drive the average while non-Run leaves stay excluded', () => {
  const resolved = (overrides: Partial<ResolvedWorkoutStep>): ResolvedWorkoutStep => ({
    ...step(),
    targetKind: 'vdot_repetition',
    resolvedDisplayText: 'Repetition',
    resolvedPaceSecondsPerKm: 210,
    resolvedHeartRateBpm: null,
    effortLabel: 'Repetition',
    isNumericComparable: true,
    stepEstimate: null,
    children: [],
    ...overrides,
  });
  const steps = [
    resolved({ stepType: 'warmup', durationValue: 2, resolvedPaceSecondsPerKm: 360 }),
    resolved({ stepType: 'repeat', repeatCount: 10, children: [
      resolved({ durationValue: 800, durationUnit: 'meters', resolvedPaceSecondsPerKm: 210 }),
      resolved({ stepType: 'recover', durationValue: 200, durationUnit: 'meters', resolvedPaceSecondsPerKm: 420 }),
    ] }),
    resolved({ stepType: 'cooldown', durationValue: 2, resolvedPaceSecondsPerKm: 360 }),
  ];
  assert.equal(calculateRunAveragePace(steps), 210);
});

test('nested repeats multiply all ancestors without double counting', () => {
  assert.equal(calculateRunAveragePace([
    repeat(2, [repeat(3, [step()]), step({ plannedNotes: '4:00' })]),
    step({ plannedNotes: '6:00' }),
  ]), (6 * 300 + 2 * 240 + 360) / 9);
});

test('effort pace uses canonical estimates and changes with athlete base pace', () => {
  const steps = ['Easy', 'Medium', 'Fast'].map((plannedNotes) => step({ plannedNotes }));
  for (const base10kPaceSeconds of [300, 360]) {
    const context = { base10kPaceSeconds };
    const summaries = calculateStepSummaries(steps, context);
    const expected = summaries.reduce((sum, s) => sum + s.finalTimeSeconds, 0)
      / summaries.reduce((sum, s) => sum + s.finalDistanceMeters, 0) * 1000;
    assert.equal(calculateRunAveragePace(steps, context), expected);
  }
  assert.equal(calculateRunAveragePace(steps), null);
});

test('explicit pace overrides base pace and also resolves without a base', () => {
  assert.equal(calculateRunAveragePace([step()], { base10kPaceSeconds: 420 }), 300);
  assert.equal(calculateRunAveragePace([step()]), 300);
});

test('duration-based Runs use canonical inferred distance rather than averaging pace strings', () => {
  assert.equal(calculateRunAveragePace([
    step({ durationKind: 'time', durationValue: 10, durationUnit: 'minutes' }),
    step({ durationValue: 3, plannedNotes: '4:00' }),
  ]), (600 + 720) / 5);
});

test('Run type normalization and Walk effort exclusion are explicit', () => {
  assert.equal(calculateRunAveragePace([step({ stepType: ' Run ' })]), 300);
  assert.equal(calculateRunAveragePace([step({ plannedNotes: ' WALK ' })]), null);
  assert.equal(calculateRunAveragePace([step(), step({ plannedNotes: 'walk' })]), 300);
  assert.equal(calculateRunAveragePace([step({ children: [step()] })]), null);
});

test('no Run or no valid Run distance yields unavailable', () => {
  assert.equal(calculateRunAveragePace([]), null);
  assert.equal(calculateRunAveragePace([step({ stepType: 'warmup' }), step({ stepType: 'cooldown' })]), null);
  for (const durationValue of [null, 0, -1, NaN, Infinity]) {
    assert.equal(calculateRunAveragePace([step({ durationValue })]), null);
  }
  assert.equal(calculateRunAveragePace([step({ durationKind: 'open', durationValue: null })]), null);
});

test('incomplete Runs are skipped without changing a valid contribution', () => {
  assert.equal(calculateRunAveragePace([step(), step({ plannedNotes: 'Easy' })]), 300);
  assert.equal(calculateRunAveragePace([step({ plannedNotes: 'No target' })]), null);
  assert.equal(calculateRunAveragePace([step(), step({ durationValue: Infinity })]), 300);
});
