import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { recipeLine, recipeRows } from './workout-recipe.ts';

let counter = 0;
function step(overrides: Partial<WorkoutStep>): WorkoutStep {
  counter += 1;
  return {
    stepKey: `s${counter}`, stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1,
    durationUnit: 'km', plannedNotes: '', repeatCount: null, children: [], ...overrides,
  };
}

const strip = (text: string) => text.replace(/[⁦-⁩‎‏]/g, '').replace(/\s/g, ' ');

const intervals = [
  step({ stepType: 'warmup', durationValue: 2, plannedNotes: 'vdot_easy' }),
  step({
    stepType: 'repeat', repeatCount: 5, children: [
      step({ durationValue: 1500, durationUnit: 'meters', plannedNotes: 'vdot_10k-5s' }),
      step({ stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds' }),
    ],
  }),
  step({ stepType: 'cooldown', durationValue: 2 }),
];

test('recipe rows: one per step, repeat count on its steps, the hard run is the main block', () => {
  const rows = recipeRows(intervals);
  assert.deepEqual(rows.map((row) => [row.part, row.repeats, row.main]), [
    ['warmup', 1, false],
    ['main', 5, true],
    ['recovery', 5, false],
    ['cooldown', 1, false],
  ]);
  assert.equal(strip(rows[1].intensityPercent), '94%');
  assert.match(strip(rows[1].target), /^10K · /);
  assert.equal(rows[2].segment, '1:30');
  assert.equal(rows[3].target, '');
});

test('nested repeats multiply their counts', () => {
  const rows = recipeRows([
    step({ stepType: 'repeat', repeatCount: 2, children: [step({ stepType: 'repeat', repeatCount: 3, children: [step({ plannedNotes: 'vdot_interval' })] })] }),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].repeats, 6);
});

test('recipe line reads the whole workout in one line', () => {
  const line = strip(recipeLine(intervals));
  assert.equal(line, 'Warm-up 2.00 km · 5×(1.50 km @10K −5s · Rest 1:30) · Cool-down 2.00 km');
  assert.equal(recipeLine([]), '');
});

test('recipe rows: strides (runs of 100 m or less) are their own part, never the main block', () => {
  const rows = recipeRows([
    step({ stepType: 'warmup', durationKind: 'time', durationValue: 20, durationUnit: 'minutes' }),
    step({
      stepType: 'repeat', repeatCount: 4, children: [
        step({ durationValue: 100, durationUnit: 'meters', plannedNotes: 'vdot_rep' }),
        step({ stepType: 'recover', durationKind: 'time', durationValue: 60, durationUnit: 'seconds' }),
      ],
    }),
  ]);
  assert.deepEqual(rows.map((row) => [row.part, row.repeats, row.main]), [
    ['warmup', 1, false],
    ['strides', 4, false],
    ['recovery', 4, false],
  ]);
});
