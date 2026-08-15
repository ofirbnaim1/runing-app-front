import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { buildAthleteWorkoutStepItems } from './workout-preview.ts';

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

test('repeat blocks and children expose clear hierarchical execution labels', () => {
  const items = buildAthleteWorkoutStepItems([
    step({
      stepType: 'repeat',
      repeatCount: 4,
      durationKind: '',
      durationValue: null,
      durationUnit: '',
      children: [
        step({ stepKey: 'run', stepType: 'active', durationKind: 'distance', durationValue: 400, durationUnit: 'meters' }),
        step({ stepKey: 'recover', stepType: 'recovery', durationValue: 90, durationUnit: 'seconds' }),
      ],
    }),
  ]);

  assert.deepEqual(
    items.map(({ orderLabel, title, depth }) => ({ orderLabel, title, depth })),
    [
      { orderLabel: '1', title: 'Repeat 4 times', depth: 0 },
      { orderLabel: '1.1', title: 'Active', depth: 1 },
      { orderLabel: '1.2', title: 'Recovery', depth: 1 },
    ],
  );
  assert.equal(items[1].details, '400 meters');
  assert.equal(items[2].details, '90 seconds');
});
