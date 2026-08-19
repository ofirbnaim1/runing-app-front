import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { buildAthleteWorkoutStepItems, buildWorkoutPreviewItems } from './workout-preview.ts';

function step(overrides: Partial<WorkoutStep>): WorkoutStep {
  return {
    stepKey: 'step',
    stepType: 'active',
    advancementType: 'duration',
    durationKind: 'time',
    durationValue: 5,
    durationUnit: 'minutes',
    plannedNotes: '',
    repeatCount: null,
    children: [],
    ...overrides,
  };
}

test('athlete step rows omit calculated estimate text but keep actionable instructions', () => {
  const items = buildAthleteWorkoutStepItems([
    {
      ...step({ durationKind: 'distance', durationValue: 800, durationUnit: 'meters', plannedNotes: '04:30 /km' }),
      stepEstimate: {
        estimatedDurationSeconds: 216,
        estimatedDistanceMeters: 800,
        estimatedPaceSecondsPerKm: 270,
      },
      resolvedDisplayText: '04:30 /km',
      children: [],
    },
  ]);

  assert.equal(items[0].details, '800 meters · 04:30 /km');
  assert.equal(items[0].details.includes('est.'), false);
});

function repeatWorkoutWithResolvedParentPace() {
  return [
    step({
      stepType: 'repeat',
      repeatCount: 4,
      durationKind: '',
      durationValue: null,
      durationUnit: '',
      resolvedDisplayText: '03:30 /km',
      stepEstimate: {
        estimatedDurationSeconds: 910,
        estimatedDistanceMeters: 4400,
        estimatedPaceSecondsPerKm: 210,
      },
      children: [
        step({
          stepKey: 'run',
          stepType: 'active',
          durationKind: 'distance',
          durationValue: 1,
          durationUnit: 'km',
          plannedNotes: '03:25 /km',
          resolvedDisplayText: '03:25 /km',
        }),
        step({
          stepKey: 'cooldown',
          stepType: 'cooldown',
          durationValue: 75,
          durationUnit: 'seconds',
          plannedNotes: 'Easy',
          resolvedDisplayText: 'Easy',
        }),
      ],
    }),
  ];
}

test('coach preview omits derived repeat pace and estimates while preserving child instructions', () => {
  const items = buildWorkoutPreviewItems(repeatWorkoutWithResolvedParentPace());

  assert.equal(items[0].details, 'Repeat x4');
  assert.equal(items[0].details.includes('03:30'), false);
  assert.equal(items[0].details.includes('est.'), false);
  assert.equal(items[1].details, '1 km · 03:25 /km · est. 00:03:25');
  assert.equal(items[2].details, '75 seconds · Easy');
});

test('athlete repeat blocks and children expose only actionable instructions', () => {
  const items = buildAthleteWorkoutStepItems(repeatWorkoutWithResolvedParentPace());

  assert.deepEqual(
    items.map(({ orderLabel, title, details, depth }) => ({ orderLabel, title, details, depth })),
    [
      { orderLabel: '1', title: 'Repeat 4 times', details: '', depth: 0 },
      { orderLabel: '1.1', title: 'Active', details: '1 km · 03:25 /km', depth: 1 },
      { orderLabel: '1.2', title: 'Cooldown', details: '75 seconds · Easy', depth: 1 },
    ],
  );
});
