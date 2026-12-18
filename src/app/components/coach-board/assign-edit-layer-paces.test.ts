import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const layer = read('src/app/components/coach-board/AssignEditLayer.tsx');
const panel = read('src/app/components/coach-board/AthletePacesPanel.tsx');
const card = read('src/app/components/coach-board/BoardWorkoutCard.tsx');
const review = read('src/app/components/coach-board/AssignFlowReview.tsx');
const dialog = read('src/app/components/planning/WorkoutBuilderDialog.tsx');
const phone = read('src/app/components/planning/PhoneWorkoutBuilder.tsx');
const cell = read('src/app/components/planning/CellBuilderDialog.tsx');
const board = read('src/app/components/coach-board/CoachBoard.tsx');

// Reported 2026-12-18: editing Aviv's proposed TMPO on the board showed only the anchors (3K@M), not her own paces.
// Then: "the change has to be in every builder in the app".
test('the panel is the assign flow\'s table for one athlete, named after them', () => {
  assert.match(panel, /t\('Paces of \{name\}', \{ name \}\)/);
  assert.match(panel, /<AssignPartsTable/);
  assert.match(panel, /data-testid="assign-flow-edit-paces"/);
});

test('the edit layer shows the athlete\'s paces, following the blocks as edited', () => {
  assert.match(layer, /const steps = useMemo\(\(\) => blocksToSteps\(draft\), \[draft\]\)/);
  assert.match(layer, /athletePaces=\{pace\.anchors && paceName \? <AthletePacesPanel name=\{paceName\} steps=\{steps\} pace=\{pace\} \/>/);
});

test('every way into the edit layer names the athlete, so the paces show in each', () => {
  const calls = [...card.matchAll(/<AssignEditLayer[\s\S]*?\/>/g), ...review.matchAll(/<AssignEditLayer[\s\S]*?\/>/g)];
  assert.equal(calls.length, 3);
  for (const call of calls) assert.match(call[0], /paceName=\{/);
});

test('the Library builder and "edit for this workout" show the picked athlete\'s paces beside the blocks', () => {
  assert.match(dialog, /athlete\?\.context\.anchors \? <AthletePacesPanel name=\{athlete\.name\} steps=\{value\.steps\} pace=\{athlete\.context\} \/>/);
  assert.match(dialog, /const pacesPanel = <BuilderPacesPanel athlete=\{pickPaceAthlete\(paceAthletes, paceAthleteId\)\} value=\{value\} \/>/);
  assert.match(dialog, /<BlockBuilder [^>]*aside=\{pacesPanel\}/);
  // The picker and the panel follow the same athlete.
  assert.match(dialog, /<BuilderPaceTools paceAthletes=\{paceAthletes\} paceAthleteId=\{paceAthleteId\} onPaceAthleteId=\{setPaceAthleteId\}/);
});

test('the phone builder and the board\'s cell builder show them too', () => {
  assert.match(phone, /<BuilderPacesPanel athlete=\{pickPaceAthlete\(paceAthletes, paceAthleteId\)\} value=\{value\} \/>/);
  assert.equal((cell.match(/paceAthletes=\{paceAthletes\}/g) ?? []).length, 2);
  assert.match(board, /<CellBuilderDialog[\s\S]*?paceAthletes=\{athletes\.flatMap/);
});
