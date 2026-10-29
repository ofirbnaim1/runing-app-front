import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const flow = read('src/app/components/coach-board/AssignFlow.tsx');
const board = read('src/app/components/coach-board/CoachBoard.tsx');
const dialog = read('src/app/components/planning/CellBuilderDialog.tsx');

test('"Edit" on an unsaved cell opens the block builder (to add a set) in assign step 1 and in the board families tab', () => {
  for (const source of [flow, board]) {
    assert.match(source, /onEditCell=\{\(choice\) => setBuilderCell\(choice\.family\.form \? (\{ choice \}|choice) : null\)\}/);
    assert.match(source, /<CellBuilderDialog/);
    assert.match(source, /saveLabel=\{(phone \? t\('Save and continue · athletes'\) : )?t\('Save and continue'\)\}/);
  }
  // Both go on to the paces with the saved workout.
  const saved = flow.slice(flow.indexOf('const builderSaved'), flow.indexOf("// The stage editor's"));
  assert.match(saved, /pick\(saved\);[\s\S]*setStep\(2\)/);
  assert.match(board, /navigate\(buildAssignFlowPath\(\{ week: weekStart, templateId: saved\.templateId \}\)\)/);
});

test('the cell builder starts from the cell, validates, and files the workout in its type folder', () => {
  assert.match(dialog, /steps: toPlanSteps\(choice\.cell\.steps\)/);
  assert.match(dialog, /validateBuilderValue\(value\)/);
  assert.match(dialog, /folderId: value\.folderId \|\| typeFolderId\(folders, value\.workoutType\)/);
  assert.match(dialog, /<WorkoutBuilderDialog/);
});

test('✎ (assign step 2) has "Add a set"; only an added set can be removed', () => {
  const review = read('src/app/components/coach-board/AssignFlowReview.tsx');
  const editor = review.slice(review.indexOf('export function AdjustEditor'), review.indexOf('// ---- the parts table'));
  assert.match(editor, /editableShape\(withSets\(template\.steps, count\)\)/);
  assert.match(editor, /const canAdd = !stages && shape\.sets\.length > 0 && count < MAX_SETS/);
  assert.match(editor, /data-testid="assign-flow-editor-add-set"/);
  assert.match(editor, /index === count - 1 && index >= shape\.sets\.length/);
});

test('the board lens and the phone sheet open a scheduled workout in the builder, through one table', () => {
  assert.doesNotMatch(board, /<AdjustEditor/);
  assert.match(board, /<AssignmentContentEditor/);
  assert.match(board, /planTableFor=\{planTableFor\}/);
  const lens = read('src/app/components/coach-board/BoardFitLens.tsx');
  assert.match(lens, /data-testid="board-edit-builder"/);
  const sheet = read('src/app/components/coach-board/MobileWeekBoard.tsx');
  assert.match(sheet, /<PlanTable table=\{planTable\} \/>/);
});
