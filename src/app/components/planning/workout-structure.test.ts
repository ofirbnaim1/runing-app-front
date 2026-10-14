import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWorkoutStructureSegments,
  countExpandedSteps,
  estimateStepSeconds,
  findMainTargetPace,
  getStructureSegmentKind,
} from './workout-structure.ts';

type Step = Parameters<typeof countExpandedSteps>[0][number];

function step(overrides: Partial<Step>): Step {
  return {
    stepKey: 'step',
    stepType: 'run',
    durationKind: 'distance',
    durationValue: 1,
    durationUnit: 'km',
    repeatCount: null,
    resolvedPaceSecondsPerKm: null,
    effortLabel: '',
    resolvedDisplayText: '',
    stepEstimate: null,
    children: [],
    ...overrides,
  };
}

const tempo: Step[] = [
  step({ stepKey: 'wu', stepType: 'warmup', durationValue: 2, resolvedPaceSecondsPerKm: 330 }),
  step({
    stepKey: 'rep',
    stepType: 'repeat',
    repeatCount: 3,
    durationValue: null,
    children: [
      step({ stepKey: 'run', stepType: 'run', durationValue: 2, resolvedPaceSecondsPerKm: 260, effortLabel: 'Threshold' }),
      step({ stepKey: 'rec', stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds' }),
    ],
  }),
  step({ stepKey: 'cd', stepType: 'cooldown', durationValue: 1.6, resolvedPaceSecondsPerKm: 340 }),
];

test('step kinds group warm-up and cool-down as easy, recover and rest as recovery', () => {
  assert.equal(getStructureSegmentKind('warmup'), 'easy');
  assert.equal(getStructureSegmentKind('cooldown'), 'easy');
  assert.equal(getStructureSegmentKind('recover'), 'recovery');
  assert.equal(getStructureSegmentKind('rest'), 'recovery');
  assert.equal(getStructureSegmentKind('run'), 'work');
});

test('repeats are expanded in the step count and the structure bar', () => {
  assert.equal(countExpandedSteps(tempo), 8);
  const segments = buildWorkoutStructureSegments(tempo);
  assert.equal(segments.length, 8);
  assert.deepEqual(segments.map((segment) => segment.kind), ['easy', 'work', 'recovery', 'work', 'recovery', 'work', 'recovery', 'easy']);
  const total = segments.reduce((sum, segment) => sum + segment.percent, 0);
  assert.ok(Math.abs(total - 100) < 0.5);
});

test('step seconds prefer the backend estimate, then the duration', () => {
  assert.equal(estimateStepSeconds(step({ stepEstimate: { estimatedDurationSeconds: 600, estimatedDistanceMeters: null, estimatedPaceSecondsPerKm: null } })), 600);
  assert.equal(estimateStepSeconds(step({ durationKind: 'time', durationValue: 10, durationUnit: 'minutes' })), 600);
  assert.equal(estimateStepSeconds(step({ durationValue: 2, resolvedPaceSecondsPerKm: 300 })), 600);
});

test('main target pace is the fastest work step with its effort label', () => {
  const main = findMainTargetPace(tempo);
  assert.ok(main);
  assert.equal(main.paceSecondsPerKm, 260);
  assert.equal(main.label, 'Threshold');
  assert.equal(main.easyPaceSecondsPerKm, 340);
  assert.ok(main.workSharePercent > 0 && main.workSharePercent < 100);
});

test('no main target pace without a paced work step', () => {
  assert.equal(findMainTargetPace([step({ stepType: 'warmup', resolvedPaceSecondsPerKm: 330 })]), null);
  assert.equal(findMainTargetPace([]), null);
  assert.deepEqual(buildWorkoutStructureSegments([]), []);
});
