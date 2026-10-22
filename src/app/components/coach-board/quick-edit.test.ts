import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { applyQuickEdit, canQuickStep, findQuickEdit, renameForQuickEdit } from './quick-edit.ts';

const step = (overrides: Partial<WorkoutStep>): WorkoutStep => ({
  stepKey: 'k', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1, durationUnit: 'km',
  plannedNotes: '', repeatCount: null, children: [], ...overrides,
});

const intervals = [
  step({ stepKey: 'wu', stepType: 'warmup', durationValue: 2 }),
  step({ stepKey: 'r', stepType: 'repeat', repeatCount: 5, children: [step({ durationValue: 1500, durationUnit: 'meters' }), step({ stepType: 'recovery', durationKind: 'time', durationValue: 90, durationUnit: 'seconds' })] }),
  step({ stepKey: 'cd', stepType: 'cooldown', durationValue: 2 }),
];

test('the main repeat block takes one more repeat; warm-up and cool-down stay', () => {
  const edit = findQuickEdit(intervals);
  assert.deepEqual(edit, { kind: 'repeat', index: 1, value: 5 });
  const next = applyQuickEdit(intervals, edit!, 1)!;
  assert.equal(next[1].repeatCount, 6);
  assert.equal(next[0], intervals[0]);
  assert.equal(next[1].children, intervals[1].children);
});

test('repeats stop at two', () => {
  const two = intervals.map((s) => (s.stepType === 'repeat' ? { ...s, repeatCount: 2 } : s));
  const edit = findQuickEdit(two)!;
  assert.equal(canQuickStep(edit, -1), false);
  assert.equal(applyQuickEdit(two, edit, -1), null);
});

test('a single run changes by a whole unit and snaps off-grid values', () => {
  const easy = [step({ durationValue: 8.5 })];
  const edit = findQuickEdit(easy)!;
  assert.deepEqual(edit, { kind: 'length', index: 0, value: 8.5, unit: 'km' });
  assert.equal(applyQuickEdit(easy, edit, 1)![0].durationValue, 9);
  assert.equal(applyQuickEdit(easy, edit, -1)![0].durationValue, 8);
  const timed = [step({ durationKind: 'time', durationValue: 45, durationUnit: 'minutes' })];
  assert.equal(applyQuickEdit(timed, findQuickEdit(timed)!, 1)![0].durationValue, 50);
});

test('no quick edit for lap-press or warm-up-only workouts', () => {
  assert.equal(findQuickEdit([step({ advancementType: 'lap_button_press' })]), null);
  assert.equal(findQuickEdit([step({ stepType: 'warmup' })]), null);
});

test('names and codes follow the new count', () => {
  const edit = findQuickEdit(intervals)!;
  assert.equal(renameForQuickEdit('Intervals 5×1500', edit, 6), 'Intervals 6×1500');
  assert.equal(renameForQuickEdit('INT · 5×(1.5K+90\')', edit, 6), 'INT · 6×(1.5K+90\')');
  assert.equal(renameForQuickEdit('15×200', edit, 6), '15×200');
  const easy = findQuickEdit([step({ durationValue: 10 })])!;
  assert.equal(renameForQuickEdit('קל 10 ק"מ', easy, 11), 'קל 11 ק"מ');
});
