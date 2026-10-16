import assert from 'node:assert/strict';
import test from 'node:test';
import type { AssignedWorkout, WorkoutStep, WorkoutTemplate } from '../../api/planning-contracts.ts';
import {
  applyCodeInput,
  applyFolderChange,
  applyTypeChange,
  builderValueFromAssignment,
  builderValueFromTemplate,
  emptyBuilderValue,
  resolveBuilderCode,
  suggestLibraryCopyName,
  toPlanSteps,
  validateBuilderValue,
} from './workout-builder-state.ts';

const rep: WorkoutStep = {
  stepKey: 'rep', stepType: 'repeat', advancementType: 'automatic', durationKind: '', durationValue: null, durationUnit: '',
  plannedNotes: '', repeatCount: 6,
  children: [
    { stepKey: 'w', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 800, durationUnit: 'meters', plannedNotes: '3:30', repeatCount: null, children: [] },
    { stepKey: 'r', stepType: 'recover', advancementType: 'automatic', durationKind: 'distance', durationValue: 200, durationUnit: 'meters', plannedNotes: '', repeatCount: null, children: [] },
  ],
};

const template = {
  templateId: 't1', name: 'Track', notes: 'Be fresh', description: 'Speed work', workoutType: 'intervals', code: 'INT · 6×800 · 6K', folderId: 'sys:intervals',
  steps: [rep], version: 1, status: 'active',
} as unknown as WorkoutTemplate;

test('a new workout starts typed by the open folder and files itself there', () => {
  const blank = emptyBuilderValue('sys:hills');
  assert.equal(blank.workoutType, 'hills');
  assert.equal(blank.folderId, 'sys:hills');
  assert.equal(blank.codeManual, false);
  assert.equal(blank.steps.length, 1);

  const custom = emptyBuilderValue('f-track');
  assert.equal(custom.workoutType, 'other');
  assert.equal(custom.folderId, 'f-track');

  const none = emptyBuilderValue();
  assert.equal(none.workoutType, 'other');
  assert.equal(none.folderId, 'sys:other');
});

test('the code follows the steps until the coach overrides it', () => {
  const value = builderValueFromTemplate({ ...template, code: '' } as WorkoutTemplate);
  assert.equal(value.codeManual, false);
  assert.equal(resolveBuilderCode(value), 'INT · 6×800 · 6K');

  const typed = applyCodeInput(value, 'MY TRACK');
  assert.equal(typed.codeManual, true);
  assert.equal(resolveBuilderCode(typed), 'MY TRACK');

  const cleared = applyCodeInput(typed, '  ');
  assert.equal(cleared.codeManual, false);
  assert.equal(resolveBuilderCode(cleared), 'INT · 6×800 · 6K');

  const changedSteps = { ...value, steps: [{ ...rep, repeatCount: 8 }] };
  assert.equal(resolveBuilderCode(changedSteps), 'INT · 8×800 · 8K');
});

test('a stored code that differs from the suggestion is treated as typed by the coach', () => {
  const custom = builderValueFromTemplate({ ...template, code: 'MY TRACK' } as WorkoutTemplate);
  assert.equal(custom.codeManual, true);
  assert.equal(custom.code, 'MY TRACK');
  const same = builderValueFromTemplate(template);
  assert.equal(same.codeManual, false);
});

test('changing the type moves a system folder, not a custom one', () => {
  const value = builderValueFromTemplate(template);
  const moved = applyTypeChange(value, 'long');
  assert.equal(moved.workoutType, 'long');
  assert.equal(moved.folderId, 'sys:long');

  const custom = applyTypeChange({ ...value, folderId: 'f-track' }, 'long');
  assert.equal(custom.folderId, 'f-track');

  const unfiled = applyTypeChange({ ...value, folderId: '' }, 'tempo');
  assert.equal(unfiled.folderId, 'sys:tempo');
});

test('choosing a system folder sets its type, a custom folder keeps it', () => {
  const value = builderValueFromTemplate(template);
  assert.equal(applyFolderChange(value, 'sys:race').workoutType, 'race');
  assert.equal(applyFolderChange(value, 'f-track').workoutType, 'intervals');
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
  assert.equal(resolveBuilderCode(value), 'INT · 6×800 · 6K');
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
  assert.equal(validateBuilderValue({ name: ' ', steps: [rep] }), 'Workout name is required.');
  assert.equal(validateBuilderValue({ name: 'x', steps: [] }), 'At least one step is required.');
  assert.equal(validateBuilderValue({ name: 'x', steps: [rep] }), null);
  assert.equal(suggestLibraryCopyName(' Track '), 'Track (customized)');
  assert.equal(suggestLibraryCopyName(' '), '');
});
