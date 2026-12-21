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

test('step 3: a tap on an athlete opens their paces, and "Edit only for" opens the one editor as a layer', () => {
  const review = read('src/app/components/coach-board/AssignFlowReview.tsx');
  const layer = read('src/app/components/coach-board/AssignEditLayer.tsx');
  // The old inline steppers are gone; the checkbox only checks and the card is one button.
  assert.doesNotMatch(review, /AdjustEditor|Stepper|applyAdjustment/);
  assert.match(review, /className="g-af-card-hit" onClick=\{peek\.onToggle\} aria-expanded=\{peek\.open\}/);
  assert.match(review, /setPeek\(\(current\) => \(current === athlete\.athleteId \? '' : athlete\.athleteId\)\)/);
  assert.match(review, /t\('Edit only for \{name\}', \{ name: athlete\.name \}\)/);
  assert.match(review, /`\$\{t\('Paces of \{name\}', \{ name: athlete\.name \}\)\} · \$\{t\('after the edit'\)\}`/);
  // Saving the general workout back clears the athlete's own version.
  assert.match(review, /onAdjust\(layer\.athleteId, JSON\.stringify\(next\) === JSON\.stringify\(blocks\) \? null : next\)/);
  assert.match(review, /scope=\{t\('Only for \{name\} · the other athletes do not change'/);
  // The layer: the same editor, notes only when given (a suggestion, 2026-11-21; never the flow's athlete version),
  // nothing in the header, cancel with changes asks first.
  assert.match(layer, /<AssignFlowEdit/);
  assert.match(layer, /onNotesChange=\{notes === undefined \? undefined : setNotesDraft\}/);
  assert.doesNotMatch(review, /notes=/);
  assert.match(layer, /dismissible=\{false\}/);
  assert.match(layer, /if \(changed\) setConfirm\(true\); else onCancel\(\);/);
  assert.match(layer, /title=\{t\('Discard your changes\?'\)\}/);
  // The flow: an athlete's version is blocks, checked and told on save.
  assert.match(flow, /useState<Map<string, WorkoutBlock\[\]>>/);
  assert.match(flow, /notify\(t\('Saved only for \{name\}'/);
  assert.match(flow, /steps: toPlanSteps\(blocksToSteps\(own\)\)/);
});

test('a scheduled workout opens the one workout card (lens table + the one editor), not the builder', () => {
  assert.doesNotMatch(board, /<AdjustEditor|<AssignmentContentEditor|builderFor/);
  assert.match(board, /planTable=\{cardChip \? planTableFor\(cardChip\) : null\}/);
  const lens = read('src/app/components/coach-board/BoardFitLens.tsx');
  assert.doesNotMatch(lens, /board-edit-builder|builder\?: \(\) => void/);
  const card = read('src/app/components/coach-board/BoardWorkoutCard.tsx');
  // One athlete in a sheet: the cards layout (2026-10-31: the wide table was cut in the sheet).
  assert.match(card, /<PlanTable table=\{planTable\} cards \/>/);
  assert.match(card, /<AssignEditLayer/);
});

test('the one editor turns fixed paces into VDOT paces measured on the athlete it edits for', () => {
  const edit = read('src/app/components/coach-board/AssignFlowEdit.tsx');
  assert.match(edit, /const canConvert = Boolean\(blocks && pace\.anchors && paceName\) && hasFixedPace\(steps\);/);
  assert.match(edit, /const next = stepsToBlocks\(result\.steps\);/);
  assert.match(edit, /data-testid="builder-convert-relative"/);
  // Every per-athlete layer names the athlete; the flow only when it opened for one athlete.
  assert.match(read('src/app/components/coach-board/AssignFlowReview.tsx'), /paceName=\{layerAthlete\?\.name\}/);
  assert.equal(read('src/app/components/coach-board/BoardWorkoutCard.tsx').match(/paceName=\{athleteName\}/g)?.length, 2);
  assert.match(flow, /paceName=\{fixed \? presetName : undefined\}/);
});

test('the one editor names an unchanged workout as its card does, and by its blocks once they change', () => {
  const layer = read('src/app/components/coach-board/AssignEditLayer.tsx');
  assert.match(layer, /code=\{!blocksChanged && code \? code : blocksCode\(workoutType, draft\)\}/);
  assert.equal(read('src/app/components/coach-board/BoardWorkoutCard.tsx').match(/code=\{code\}/g)?.length, 2);
  assert.match(read('src/app/components/coach-board/AssignFlowReview.tsx'), /code=\{adjustments\.has\(layer\.athleteId\) \? undefined : liveWorkoutCode\(template\)\}/);
});

test('notes start empty: the Library notes are a draft suggestion with a small approve button, every assign sends its notes', () => {
  const edit = read('src/app/components/coach-board/AssignFlowEdit.tsx');
  // שכפול starts empty too, with no suggestion: the original's notes were for its own athlete (owner 2026-12-18).
  assert.match(flow, /const baseNotes = '';/);
  assert.doesNotMatch(flow, /ownNotes \? libraryNotes/);
  assert.match(flow, /const suggestedNotes = ownNotes \? '' : libraryNotes;/);
  assert.match(flow, /const notesOverride = \{ notes: notesText\.trim\(\), \.\.\.\(descriptionChanged \? \{ description: descriptionText\.trim\(\) \} : \{\}\) \};/);
  // The Library keeps its own notes; the coach's notes for this assign stay on the assignment.
  assert.match(flow, /code, notes: libraryNotes, steps/);
  assert.match(edit, /suggestedNotes && !\(notes \?\? ''\)\.trim\(\)/);
  assert.match(edit, /onClick=\{\(\) => onNotesChange\(suggestedNotes\)\} data-testid="assign-flow-notes-approve"/);
});
