import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const flow = read('src/app/components/coach-board/AssignFlow.tsx');
const board = read('src/app/components/coach-board/CoachBoard.tsx');
const dialog = read('src/app/components/planning/CellBuilderDialog.tsx');

test('"Edit" on an unsaved cell opens the block builder (to add a set) in the board families tab; the assign flow has no browser', () => {
  assert.match(board, /onEditCell=\{\(choice\) => setBuilderCell\(choice\.family\.form \? (\{ choice \}|choice) : null\)\}/);
  assert.match(board, /<CellBuilderDialog/);
  assert.match(board, /saveLabel=\{t\('Save and continue'\)\}/);
  // It goes on to the paces with the saved workout.
  assert.match(board, /navigate\(buildAssignFlowPath\(\{ week: weekStart, templateId: saved\.templateId \}\)\)/);
  // The flow picks its workout in the Library (step 1 and "Replace workout" go back there).
  assert.doesNotMatch(flow, /<CellBuilderDialog|<FamilyBrowser/);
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
