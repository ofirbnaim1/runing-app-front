import assert from 'node:assert/strict';
import test from 'node:test';
import type { AssignedWorkout, WorkoutStep, WorkoutTemplate } from '../../api/planning-contracts.ts';
import {
  applyCodeInput,
  applyTypedBlockCode,
  applyFolderChange,
  applyTypeChange,
  builderValueFromAssignment,
  builderValueFromTemplate,
  emptyBuilderValue,
  resolveBuilderCode,
  resolveBuilderName,
  suggestLibraryCopyName,
  suggestWorkoutName,
  toPlanSteps,
  validateBuilderValue,
} from './workout-builder-state.ts';
import { defaultBlocks, stepsToBlocks } from './workout-blocks.ts';

const rep: WorkoutStep = {
  stepKey: 'rep', stepType: 'repeat', advancementType: 'automatic', durationKind: '', durationValue: null, durationUnit: '',
  plannedNotes: '', repeatCount: 6,
  children: [
    { stepKey: 'w', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 800, durationUnit: 'meters', plannedNotes: '3:30', repeatCount: null, children: [] },
    { stepKey: 'r', stepType: 'recover', advancementType: 'automatic', durationKind: 'distance', durationValue: 200, durationUnit: 'meters', plannedNotes: '', repeatCount: null, children: [] },
  ],
};

const template = {
  templateId: 't1', name: 'Track', notes: 'Be fresh', description: 'Speed work', workoutType: 'intervals', code: 'INTV·6×(800+200)·6.0KM', folderId: 'f-speed',
  steps: [rep], version: 1, status: 'active',
} as unknown as WorkoutTemplate;

test('a new workout files itself in the open folder, or nowhere', () => {
  const custom = emptyBuilderValue('f-track');
  assert.equal(custom.workoutType, '');
  assert.equal(custom.folderId, 'f-track');
  assert.equal(custom.codeManual, false);
  // A new workout opens in the block builder: 20′ warm-up with Strides, 5 × 1000 m @I, 10′ cool-down.
  assert.deepEqual(stepsToBlocks(custom.steps), defaultBlocks());

  const none = emptyBuilderValue();
  assert.equal(none.workoutType, '');
  assert.equal(none.folderId, '');
});

test('the code follows the steps until the coach overrides it', () => {
  const value = builderValueFromTemplate({ ...template, code: '' } as WorkoutTemplate);
  assert.equal(value.codeManual, false);
  assert.equal(resolveBuilderCode(value), 'INTV·6×(800@3:30+200)·6.0KM');

  const typed = applyCodeInput(value, 'MY TRACK');
  assert.equal(typed.codeManual, true);
  assert.equal(resolveBuilderCode(typed), 'MY TRACK');

  const cleared = applyCodeInput(typed, '  ');
  assert.equal(cleared.codeManual, false);
  assert.equal(resolveBuilderCode(cleared), 'INTV·6×(800@3:30+200)·6.0KM');

  const changedSteps = { ...value, steps: [{ ...rep, repeatCount: 8 }] };
  assert.equal(resolveBuilderCode(changedSteps), 'INTV·8×(800@3:30+200)·8.0KM');
});

test('a stored code that differs from the suggestion is treated as typed by the coach', () => {
  const custom = builderValueFromTemplate({ ...template, code: 'MY TRACK' } as WorkoutTemplate);
  assert.equal(custom.codeManual, true);
  assert.equal(custom.code, 'MY TRACK');
  const same = builderValueFromTemplate(template);
  assert.equal(same.codeManual, false);
});

test('changing the type leaves the folder alone', () => {
  const value = builderValueFromTemplate(template);
  const moved = applyTypeChange(value, 'long');
  assert.equal(moved.workoutType, 'long');
  assert.equal(moved.folderId, 'f-speed');

  const unfiled = applyTypeChange({ ...value, folderId: '' }, 'tempo');
  assert.equal(unfiled.folderId, '');
});

test('changing the folder leaves the type alone', () => {
  const value = builderValueFromTemplate(template);
  assert.equal(applyFolderChange(value, 'f-track').folderId, 'f-track');
  assert.equal(applyFolderChange(value, 'f-track').workoutType, 'intervals');
  assert.equal(applyFolderChange(value, '').folderId, '');
});

test('an assignment edit starts from its own content, with plan fields only', () => {
  const assignment = {
    assignedWorkoutId: 'a1', name: 'Track Tue', notes: 'Go', description: 'Why', workoutType: 'intervals', code: '',
    resolvedSteps: [{ ...rep, targetKind: 'pace', resolvedDisplayText: '3:30', stepEstimate: { estimatedDurationSeconds: 5 }, children: rep.children.map((c) => ({ ...c, resolvedPaceSecondsPerKm: 210 })) }],
  } as unknown as AssignedWorkout;
  const value = builderValueFromAssignment(assignment);
  assert.equal(value.name, 'Track Tue');
  assert.equal(value.description, 'Why');
  assert.equal(value.folderId, '');
  assert.equal(resolveBuilderCode(value), 'INTV·6×(800@3:30+200)·6.0KM');
  const json = JSON.stringify(value.steps);
  assert.ok(!json.includes('stepEstimate'));
  assert.ok(!json.includes('resolvedPaceSecondsPerKm'));
  assert.equal(value.steps[0].children[0].plannedNotes, '3:30');
});

test('toPlanSteps gives every step a new key', () => {
  const out = toPlanSteps([rep]);
  assert.notEqual(out[0].stepKey, 'rep');
  assert.equal(out[0].children.length, 2);
});

test('validation and the library copy name', () => {
  const plain = [{ ...rep, stepType: 'run', durationKind: 'distance', durationValue: 5, durationUnit: 'km', children: [] }];
  assert.equal(validateBuilderValue({ name: ' ', steps: plain as never }), 'Workout name is required.');
  // An empty name is fine when the main block can name the workout.
  assert.equal(validateBuilderValue({ name: ' ', workoutType: 'intervals', steps: [rep] }), null);
  assert.equal(validateBuilderValue({ name: 'x', steps: [] }), 'At least one step is required.');
  assert.equal(validateBuilderValue({ name: 'x', steps: [rep] }), null);
  // 2026-11-03: a long name is caught here in words, not by the server's English 400 (the name also goes to the watch).
  assert.equal(validateBuilderValue({ name: 'x'.repeat(120), steps: [rep] }), null);
  assert.equal(validateBuilderValue({ name: 'x'.repeat(121), steps: [rep] }), 'The workout name is too long: 121 characters, up to 120.');
  assert.equal(suggestLibraryCopyName(' Track '), 'Track (customized)');
  assert.equal(suggestLibraryCopyName(' '), '');
});

test('an empty name is suggested from the type and the main block, never from warm-up or cool-down', () => {
  const steps = [
    { ...rep, stepType: 'warmup', durationKind: 'distance', durationValue: 2, durationUnit: 'km', children: [] },
    { ...rep, stepType: 'repeat', repeatCount: 5, children: [
      { ...rep, stepKey: 'w', stepType: 'run', durationKind: 'distance', durationValue: 1500, durationUnit: 'meters', children: [] },
      { ...rep, stepKey: 'r', stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds', children: [] },
    ] },
    { ...rep, stepType: 'cooldown', durationKind: 'distance', durationValue: 1, durationUnit: 'km', children: [] },
  ] as never;
  assert.equal(suggestWorkoutName({ workoutType: 'intervals', steps }), 'INTV·5×(1.5K+90s)');
  // The type the coach picks drives the prefix and the label; a name that says "long" makes it a long run.
  assert.equal(resolveBuilderCode({ workoutType: 'intervals', steps, code: '', codeManual: false }), 'INTV·5×(1.5K+90s)');
  assert.equal(resolveBuilderName({ name: '  Track Tuesday ', workoutType: 'intervals', steps }), 'Track Tuesday');
  assert.equal(resolveBuilderName({ name: '', workoutType: 'intervals', steps }), 'INTV·5×(1.5K+90s)');
});

// 2026-11-03: a 16 km fartlek would not save from the board: its code, offered as the name, passed the server's
// 120-character name limit. A too-long code offers `TYPE·total`; a typed code names it.
test('a code longer than a name offers TYPE·total, and a typed code is the name', () => {
  const steps: WorkoutStep[] = Array.from({ length: 16 }, (_, index) => ({
    stepKey: `k${index}`, stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1, durationUnit: 'km',
    plannedNotes: `vdot_threshold+${(index + 1) * 3}s`, repeatCount: null, children: [],
  }));
  const value = { ...emptyBuilderValue(), workoutType: 'fartlek', steps };
  assert.ok(resolveBuilderCode(value).length > 120);
  // Typed paces that change read as the shape and the range since 2026-12-11, so they are never this long.
  const typedPaces = steps.map((item, index) => ({ ...item, plannedNotes: `4:${String(10 + index * 3).padStart(2, '0')}` }));
  assert.equal(resolveBuilderCode({ ...value, steps: typedPaces }), 'FRTK·16×1K@4:10→4:55·16.0KM');
  assert.equal(suggestWorkoutName(value), 'FRTK·16.0KM');
  assert.equal(validateBuilderValue(value), null);

  const typed = applyTypedBlockCode(value, 'FRTK·16×1K');
  assert.equal(typed.codeTyped, true);
  assert.equal(resolveBuilderName(typed), 'FRTK·16×1K');
  assert.equal(resolveBuilderCode(typed), 'FRTK·16×1K');
  // Emptied, the code follows the blocks again.
  assert.equal(applyTypedBlockCode(typed, '').codeTyped, false);
});
