import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import {
  MAX_EXPANDED_REPEATS,
  buildStructureSegments,
  classifyStepIntensity,
  formatApproxTotal,
  formatVdotZoneChip,
  summarizeWorkoutStructure,
} from './builder-structure.ts';

function step(partial: Partial<WorkoutStep>): WorkoutStep {
  return {
    stepKey: partial.stepKey ?? `k-${Math.random().toString(36).slice(2)}`,
    stepType: 'run',
    advancementType: 'automatic',
    durationKind: 'time',
    durationValue: 60,
    durationUnit: 'seconds',
    plannedNotes: '',
    repeatCount: null,
    children: [],
    ...partial,
  };
}

const tempo: WorkoutStep[] = [
  step({ stepKey: 'wu', stepType: 'warmup', durationKind: 'distance', durationValue: 2, durationUnit: 'km', plannedNotes: 'vdot_easy' }),
  step({
    stepKey: 'rep',
    stepType: 'repeat',
    repeatCount: 3,
    children: [
      step({ stepKey: 'on', durationKind: 'distance', durationValue: 2, durationUnit: 'km', plannedNotes: 'vdot_threshold' }),
      step({ stepKey: 'off', stepType: 'recover', durationValue: 90, durationUnit: 'seconds' }),
    ],
  }),
  step({ stepKey: 'cd', stepType: 'cooldown', durationKind: 'distance', durationValue: 1.6, durationUnit: 'km', plannedNotes: 'easy' }),
];

test('step intensity follows step type and target', () => {
  assert.equal(classifyStepIntensity({ stepType: 'warmup', plannedNotes: 'vdot_threshold' }), 'recovery');
  assert.equal(classifyStepIntensity({ stepType: 'recover', plannedNotes: '' }), 'recovery');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: '' }), 'easy');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: 'vdot_easy' }), 'easy');
  for (const target of ['vdot_marathon', 'vdot_half', 'vdot_threshold', 'vdot_10k', 'vdot_interval', 'vdot_repetition']) {
    assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: target }), 'hard', target);
  }
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: 'fast' }), 'hard');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: 'medium' }), 'hard');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: 'walk' }), 'easy');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: '4:15' }), 'hard');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: 'pace -10s' }), 'hard');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: 'pace +20s' }), 'easy');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: '10% easier' }), 'easy');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: '5% faster' }), 'hard');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: 'hr 90%' }), 'hard');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: 'hr 70%' }), 'easy');
  assert.equal(classifyStepIntensity({ stepType: 'run', plannedNotes: 'hr 150 bpm' }), 'easy');
});

test('VDOT targets map to the backend pace-table zones', () => {
  assert.equal(formatVdotZoneChip('vdot_easy'), 'E · Z2');
  assert.equal(formatVdotZoneChip('vdot_marathon'), 'M · Z3');
  assert.equal(formatVdotZoneChip(' VDOT_THRESHOLD '), 'T · Z4');
  assert.equal(formatVdotZoneChip('vdot_half'), 'HM · Z3');
  assert.equal(formatVdotZoneChip('vdot_10k'), '10K · Z4');
  assert.equal(formatVdotZoneChip('vdot_interval'), 'I · Z5');
  assert.equal(formatVdotZoneChip('vdot_repetition'), 'R · Z5');
  assert.equal(formatVdotZoneChip('4:15'), null);
  assert.equal(formatVdotZoneChip(undefined), null);
});

test('structure segments expand repeats in order', () => {
  const segments = buildStructureSegments(tempo);
  assert.deepEqual(
    segments.map((segment) => segment.intensity),
    ['recovery', 'hard', 'recovery', 'hard', 'recovery', 'hard', 'recovery', 'recovery'],
  );
  assert.equal(new Set(segments.map((segment) => segment.key)).size, segments.length);
  assert.equal(segments[0].weight, 600);
  assert.equal(segments[2].weight, 90);
});

test('very long repeats are capped in the bar but counted in totals', () => {
  const many = [step({ stepType: 'repeat', repeatCount: 50, children: [step({ plannedNotes: 'fast' })] })];
  assert.equal(buildStructureSegments(many).length, MAX_EXPANDED_REPEATS);
  assert.equal(summarizeWorkoutStructure(many).stepCount, 50);
});

test('summary reports executed steps, hard share and planned totals', () => {
  const summary = summarizeWorkoutStructure(tempo);
  assert.equal(summary.stepCount, 8);
  // hard = 3 × 600, total = 600 + 3 × (600 + 90) + 480
  assert.equal(summary.hardSharePercent, Math.round((1800 / 3150) * 100));
  assert.equal(summary.totalMeters, 9600);
  assert.ok(summary.totalSeconds >= 270);
});

test('partial totals are flagged per total so they can be marked with ≈', () => {
  // Distance steps without a pace: the distance is exact, the time is unknown.
  const intervals = [step({
    stepType: 'repeat',
    repeatCount: 6,
    children: [
      step({ durationKind: 'distance', durationValue: 800, durationUnit: 'meters' }),
      step({ stepType: 'recover', durationKind: 'distance', durationValue: 400, durationUnit: 'meters' }),
    ],
  })];
  const exactDistance = summarizeWorkoutStructure(intervals);
  assert.equal(exactDistance.totalMeters, 7200);
  assert.equal(exactDistance.totalSeconds, 0);
  assert.deepEqual([exactDistance.partial, exactDistance.distancePartial, exactDistance.timePartial], [true, false, false]);

  // A 60 s starter step adds time but no distance: both totals now leave something out.
  const mixed = summarizeWorkoutStructure([step({}), ...intervals]);
  assert.deepEqual([mixed.partial, mixed.distancePartial, mixed.timePartial], [true, true, true]);
  assert.equal(formatApproxTotal('7.2 km', mixed.distancePartial), '≈ 7.2 km');

  // Fixed paces resolve everything: nothing is marked.
  const paced = summarizeWorkoutStructure([step({ durationKind: 'distance', durationValue: 1, durationUnit: 'km', plannedNotes: '4:00' })]);
  assert.deepEqual([paced.partial, paced.distancePartial, paced.timePartial, paced.totalSeconds], [false, false, false, 240]);
  assert.equal(formatApproxTotal('04:00', paced.timePartial), '04:00');
});

test('empty and lap-button workouts are safe', () => {
  assert.deepEqual(summarizeWorkoutStructure([]), {
    segments: [],
    stepCount: 0,
    hardSharePercent: 0,
    totalSeconds: 0,
    totalMeters: 0,
    partial: false,
    distancePartial: false,
    timePartial: false,
  });
  const lap = summarizeWorkoutStructure([step({ advancementType: 'lap_button_press', durationValue: null, durationUnit: '' })]);
  assert.equal(lap.segments[0].weight, 60);
  assert.equal(lap.stepCount, 1);
});
