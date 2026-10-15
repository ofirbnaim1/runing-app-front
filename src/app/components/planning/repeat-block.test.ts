import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import {
  DEFAULT_RECOVERY_METERS,
  DEFAULT_REPEAT_COUNT,
  DEFAULT_WORK_METERS,
  createDefaultRepeatBlock,
  describeRepeatBlock,
  normalizeRepeatCount,
  readRepeatQuickFields,
  setRepeatChildDuration,
  setRepeatCount,
} from './repeat-block.ts';

let counter = 0;
const key = (stepType: string) => `${stepType}-${(counter += 1)}`;

test('a new repeat block is 6 × (800 m run + 400 m recovery) with fresh keys', () => {
  const block = createDefaultRepeatBlock(key);
  assert.equal(block.stepType, 'repeat');
  assert.equal(block.repeatCount, DEFAULT_REPEAT_COUNT);
  assert.equal(DEFAULT_REPEAT_COUNT, 6);
  assert.deepEqual(
    block.children.map((child) => [child.stepType, child.durationKind, child.durationValue, child.durationUnit, child.advancementType]),
    [
      ['run', 'distance', DEFAULT_WORK_METERS, 'meters', 'automatic'],
      ['recover', 'distance', DEFAULT_RECOVERY_METERS, 'meters', 'automatic'],
    ],
  );
  assert.deepEqual([DEFAULT_WORK_METERS, DEFAULT_RECOVERY_METERS], [800, 400]);
  // Pace targets stay free text and start empty.
  assert.deepEqual(block.children.map((child) => child.plannedNotes), ['', '']);
  const keys = [block.stepKey, ...block.children.map((child) => child.stepKey)];
  assert.equal(new Set(keys).size, 3);
  assert.notEqual(createDefaultRepeatBlock(key).stepKey, block.stepKey);
  // The default key factory works without arguments too.
  assert.match(createDefaultRepeatBlock().children[1].stepKey, /^recover-/);
});

test('the inline fields read count, work and recovery in each step’s own unit', () => {
  const fields = readRepeatQuickFields(createDefaultRepeatBlock(key));
  assert.equal(fields.count, 6);
  assert.deepEqual(fields.work, { childIndex: 0, value: 800, unitLabel: 'm', typeWord: 'run', editable: true });
  assert.deepEqual(fields.recovery, { childIndex: 1, value: 400, unitLabel: 'm', typeWord: 'recovery', editable: true });
  assert.equal(fields.extraChildren, 0);

  const timed: WorkoutStep = {
    ...createDefaultRepeatBlock(key),
    children: [
      { ...createDefaultRepeatBlock(key).children[0], durationKind: 'time', durationValue: 3, durationUnit: 'minutes' },
      { ...createDefaultRepeatBlock(key).children[1], advancementType: 'lap_button_press', durationValue: null, durationUnit: '' },
      { ...createDefaultRepeatBlock(key).children[0], stepType: 'rest' },
    ],
  };
  const timedFields = readRepeatQuickFields(timed);
  assert.equal(timedFields.work?.unitLabel, 'min');
  assert.equal(timedFields.work?.value, 3);
  assert.equal(timedFields.recovery?.editable, false);
  assert.equal(timedFields.recovery?.value, null);
  assert.equal(timedFields.extraChildren, 1);

  const empty = readRepeatQuickFields({ ...createDefaultRepeatBlock(key), children: [], repeatCount: null });
  assert.deepEqual([empty.count, empty.work, empty.recovery], [null, null, null]);
});

test('inline edits change only the targeted value and keep the rest of the block', () => {
  const block = createDefaultRepeatBlock(key);
  const edited = setRepeatChildDuration(setRepeatChildDuration(setRepeatCount(block, 5), 0, 1000), 1, 200);
  assert.equal(edited.repeatCount, 5);
  assert.deepEqual(edited.children.map((child) => child.durationValue), [1000, 200]);
  assert.deepEqual(edited.children.map((child) => child.stepKey), block.children.map((child) => child.stepKey));
  // The original is untouched and an unknown child index is a no-op.
  assert.deepEqual(block.children.map((child) => child.durationValue), [800, 400]);
  assert.equal(setRepeatChildDuration(block, 5, 1), block);
  // Clearing a field while typing is allowed; the count floor applies on blur.
  assert.equal(setRepeatCount(block, null).repeatCount, null);
  assert.equal(setRepeatChildDuration(block, 0, null).children[0].durationValue, null);
  assert.deepEqual([null, 0, 1, 2, 7.8, Number.NaN].map(normalizeRepeatCount), [2, 2, 2, 2, 7, 2]);
});

test('the block summary reads like the session', () => {
  const block = createDefaultRepeatBlock(key);
  assert.equal(describeRepeatBlock(block), '6 × (800 m run + 400 m recovery)');
  assert.equal(describeRepeatBlock(setRepeatChildDuration(setRepeatCount(block, 10), 0, 1)), '10 × (1 m run + 400 m recovery)');
  assert.equal(describeRepeatBlock({ ...block, children: [{ ...block.children[0], durationUnit: 'km', durationValue: 1 }] }), '6 × (1 km run)');
  assert.equal(describeRepeatBlock({ ...block, children: [], repeatCount: null }), '2 × (no steps)');
  assert.equal(
    describeRepeatBlock({ ...block, children: [...block.children, { ...block.children[0], stepType: 'rest' }] }),
    '6 × (800 m run + 400 m recovery + 1 more)',
  );
  assert.equal(
    describeRepeatBlock({ ...block, children: [{ ...block.children[0], advancementType: 'lap_button_press' }] }),
    '6 × (run to lap press)',
  );
});
