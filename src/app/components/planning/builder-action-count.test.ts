import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import {
  BUILDER_ACTION_COST,
  FIVE_BY_1000_AFTER,
  SIX_BY_800_ACTION_BUDGET,
  SIX_BY_800_AFTER,
  SIX_BY_800_BEFORE,
  countBuilderActions,
} from './builder-action-count.ts';
import { createDefaultRepeatBlock, setRepeatChildDuration, setRepeatCount } from './repeat-block.ts';

// The Library builder opens with one starter step: Run, 60 s.
function starterSteps(): WorkoutStep[] {
  return [{
    stepKey: 'starter',
    stepType: 'run',
    advancementType: 'automatic',
    durationKind: 'time',
    durationValue: 60,
    durationUnit: 'seconds',
    plannedNotes: '',
    repeatCount: null,
    children: [],
  }];
}

function shape(steps: WorkoutStep[]) {
  return steps.map((step) => ({
    stepType: step.stepType,
    repeatCount: step.repeatCount,
    children: step.children.map((child) => [child.stepType, child.durationKind, child.durationValue, child.durationUnit]),
  }));
}

const SIX_BY_800 = [{
  stepType: 'repeat',
  repeatCount: 6,
  children: [['run', 'distance', 800, 'meters'], ['recover', 'distance', 400, 'meters']],
}];

test('the cost model counts a select as open + pick', () => {
  assert.deepEqual(BUILDER_ACTION_COST, { tap: 1, type: 1, choose: 2 });
  assert.equal(countBuilderActions([]), 0);
  assert.equal(countBuilderActions([{ kind: 'tap', what: 'a' }, { kind: 'choose', what: 'b' }, { kind: 'type', what: 'c' }]), 4);
});

test('6 × (800 m + 400 m jog) fits the 9-action budget: 12 before, 2 after', () => {
  assert.equal(countBuilderActions(SIX_BY_800_BEFORE), 12);
  assert.equal(countBuilderActions(SIX_BY_800_AFTER), 2);
  assert.ok(countBuilderActions(SIX_BY_800_AFTER) <= SIX_BY_800_ACTION_BUDGET);
  assert.ok(countBuilderActions(SIX_BY_800_BEFORE) > SIX_BY_800_ACTION_BUDGET);
  // A session that changes every number still fits.
  assert.equal(countBuilderActions(FIVE_BY_1000_AFTER), 5);
  assert.ok(countBuilderActions(FIVE_BY_1000_AFTER) <= SIX_BY_800_ACTION_BUDGET);
});

test('the counted "after" actions really build the session with the builder’s own operations', () => {
  // Tap "Add repeat block", then tap delete on the starter step.
  let steps = [...starterSteps(), createDefaultRepeatBlock()];
  steps = steps.filter((step) => step.stepKey !== 'starter');
  assert.deepEqual(shape(steps), SIX_BY_800);

  // 5 × (1000 m + 200 m): add the block, three inline values, delete the starter.
  let five = [...starterSteps(), createDefaultRepeatBlock()];
  five = five.map((step) => (step.stepType === 'repeat'
    ? setRepeatChildDuration(setRepeatChildDuration(setRepeatCount(step, 5), 0, 1000), 1, 200)
    : step));
  five = five.filter((step) => step.stepKey !== 'starter');
  assert.deepEqual(shape(five), [{
    stepType: 'repeat',
    repeatCount: 5,
    children: [['run', 'distance', 1000, 'meters'], ['recover', 'distance', 200, 'meters']],
  }]);
});
