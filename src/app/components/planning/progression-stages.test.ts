import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogCell } from './workout-catalog.ts';
import { catalogForm } from './workout-catalog-forms.ts';
import { m, d } from './workout-catalog.ts';
import { moveStage, nextStage, stagesCode, stagesFromSteps, stagesSummary, stagesToSteps, stairHeights, type ProgressionStage } from './progression-stages.ts';

const six: ProgressionStage[] = [
  { length: m(15), pace: 'E' }, { length: m(12), pace: 'M' }, { length: m(10), pace: 'HM' },
  { length: m(8), pace: 'T' }, { length: m(5), pace: '10K' }, { length: m(3), pace: 'I' },
];

test('six stages from easy: one run per stage inside the warm-up with Strides and the cool-down, a progression code', () => {
  const steps = stagesToSteps(six);
  assert.equal(steps.length, 9);
  assert.equal(steps[0].stepType, 'warmup');
  assert.equal(steps.at(-1)?.stepType, 'cooldown');
  assert.ok(steps.slice(2, -1).every((step) => step.stepType === 'run'));
  assert.match(stagesCode(six), /^PROG·/);
  const summary = stagesSummary(six);
  assert.equal(summary.mainMinutes, 53);
  assert.equal(summary.wrapped, true);
  const heights = stairHeights(six);
  assert.ok(heights.every((h, i) => i === 0 || h > heights[i - 1]), `rising ${heights}`);
});

test('stages that start at M get the warm-up with Strides and the cool-down, and read back', () => {
  const stages: ProgressionStage[] = [{ length: d(5000), pace: 'M' }, { length: d(3000), pace: 'HM' }, { length: m(6), pace: 'p230' }];
  const steps = stagesToSteps(stages);
  assert.equal(steps[0].stepType, 'warmup');
  assert.equal(steps.at(-1)?.stepType, 'cooldown');
  assert.deepEqual(stagesFromSteps(steps), stages);
  assert.equal(stagesSummary(stages).wrapped, true);
});

test('catalog progressions read back as stages; reps do not', () => {
  const four = catalogForm('prg-four');
  assert.ok(four);
  assert.equal(stagesFromSteps(catalogCell(four).steps)?.map((stage) => stage.pace).join(' '), 'E M HM T');
  const reps = catalogForm('int-d400');
  assert.ok(reps);
  assert.equal(stagesFromSteps(catalogCell(reps).steps), null);
});

test('stages move and the next one is a gear faster', () => {
  assert.deepEqual(moveStage(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(moveStage(['a', 'b'], 0, 5), ['a', 'b']);
  assert.equal(nextStage(six.slice(0, 2)).pace, 'HM');
  assert.equal(nextStage(six).pace, 'I');
});
