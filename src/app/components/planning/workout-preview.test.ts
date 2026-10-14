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

  assert.equal(items[0].details, '800 meters · 4:30\u00a0/km');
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

  assert.equal(items[0].label, '1. Repeat x4');
  assert.equal(items[0].details, '');
  assert.equal(`${items[0].label} ${items[0].details}`.includes('Repeat x4 Repeat x4'), false);
  assert.equal(items[0].details.includes('3:30'), false);
  assert.equal(items[0].details.includes('est.'), false);
  assert.equal(items[1].details, '1 km · 3:25\u00a0/km · est. 3:25');
  assert.equal(items[2].details, '75 seconds · Easy');
});

test('athlete repeat blocks keep children grouped without numeric path labels', () => {
  const items = buildAthleteWorkoutStepItems(repeatWorkoutWithResolvedParentPace());

  assert.equal(items[0].title, 'Repeat 4 times');
  assert.equal(items[0].details, '');
  assert.equal(items[0].children.length, 2);
  assert.equal(items[0].children[0].title, 'Active');
  assert.equal(items[0].children[0].details, '1 km · 3:25\u00a0/km');
  assert.equal(items[0].children[1].title, 'Cooldown');
  assert.equal(items[0].children[1].details, '75 seconds · Easy');
  assert.equal('orderLabel' in items[0], false);
  assert.equal(JSON.stringify(items).includes('1.1'), false);
});

test('regular athlete steps remain visible outside repeat groups', () => {
  const items = buildAthleteWorkoutStepItems([
    step({ stepKey: 'warmup', stepType: 'warmup', durationValue: 10, plannedNotes: 'Easy' }),
  ]);

  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Warmup');
  assert.equal(items[0].details, '10 minutes · Easy');
  assert.equal(items[0].isRepeat, false);
  assert.deepEqual(items[0].children, []);
});

test('athlete steps recover structured pace, heart-rate, and effort instructions', () => {
  const items = buildAthleteWorkoutStepItems([
    {
      ...step({ stepKey: 'pace', durationKind: 'time', durationValue: 60, durationUnit: 'seconds' }),
      resolvedDisplayText: '',
      resolvedPaceSecondsPerKm: 205,
      children: [],
    },
    {
      ...step({ stepKey: 'hr', durationValue: 5 }),
      resolvedDisplayText: '',
      resolvedHeartRateBpm: 152,
      children: [],
    },
    {
      ...step({ stepKey: 'effort', stepType: 'cooldown', durationValue: 75, durationUnit: 'seconds' }),
      resolvedDisplayText: '',
      effortLabel: 'Easy',
      children: [],
    },
  ]);

  assert.equal(items[0].details, '60 seconds · 3:25\u00a0/km');
  assert.equal(items[1].details, '5 minutes · HR 152 bpm');
  assert.equal(items[2].details, '75 seconds · Easy');
});

test('athlete preview safely preserves a legacy Hard effort value', () => {
  const items = buildAthleteWorkoutStepItems([
    step({ stepKey: 'legacy-hard', stepType: 'run', durationValue: 10, plannedNotes: 'Hard' }),
  ]);

  assert.equal(items.length, 1);
  assert.equal(items[0].details, '10 minutes · Hard');
});

test('athlete preview keeps effort labels when an estimated pace is available', () => {
  const items = buildAthleteWorkoutStepItems([
    step({
      stepKey: 'easy-estimate',
      stepType: 'run',
      durationValue: 25,
      plannedNotes: 'Easy',
      resolvedDisplayText: '',
      effortLabel: 'Easy',
      resolvedPaceSecondsPerKm: 360,
    }),
    step({
      stepKey: 'explicit-pace',
      stepType: 'run',
      durationValue: 10,
      plannedNotes: '05:30 /km',
      resolvedDisplayText: '',
      resolvedPaceSecondsPerKm: 330,
    }),
  ]);

  assert.equal(items[0].details, '25 minutes · Easy');
  assert.equal(items[1].details, '10 minutes · 5:30\u00a0/km');
});

test('repeat parents suppress structured derived pace while children keep structured targets', () => {
  const repeat = repeatWorkoutWithResolvedParentPace()[0];
  const items = buildAthleteWorkoutStepItems([
    {
      ...repeat,
      resolvedDisplayText: '',
      resolvedPaceSecondsPerKm: 210,
      children: [
        {
          ...repeat.children[0],
          resolvedDisplayText: '',
          plannedNotes: '',
          resolvedPaceSecondsPerKm: 205,
        },
      ],
    },
  ]);

  assert.equal(items[0].details, '');
  assert.equal(items[0].children[0].details, '1 km · 3:25\u00a0/km');
});

test('coach sees semantic VDOT target and numeric pace while athlete sees only the actionable pace', () => {
  const vdotStep = {
    ...step({ stepKey: 'vdot', stepType: 'run', plannedNotes: 'vdot_threshold' }),
    targetKind: 'vdot_threshold',
    resolvedDisplayText: 'VDOT Threshold',
    resolvedPaceSecondsPerKm: 252,
    children: [],
  };
  const coachItems = buildWorkoutPreviewItems([vdotStep]);
  const athleteItems = buildAthleteWorkoutStepItems([vdotStep]);
  assert.match(coachItems[0].details, /VDOT Threshold · 4:12\u00a0\/km/);
  assert.equal(athleteItems[0].details, '5 minutes · 4:12\u00a0/km');
  assert.equal(athleteItems[0].details.includes('VDOT'), false);
});

test('unresolved VDOT semantics are not exposed in athlete instructions', () => {
  const items = buildAthleteWorkoutStepItems([
    step({ stepKey: 'unresolved-vdot', stepType: 'run', plannedNotes: 'vdot_easy' }),
  ]);
  assert.equal(items[0].details, '5 minutes');
  assert.equal(JSON.stringify(items).includes('VDOT'), false);
});
