import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { canSendToGarmin } from './board-actions.ts';
import { heDictionary as he } from '../../i18n/he/index.ts';

// The one workout card on the board (approved sketch GETmkfsT…, 2026-10-31): the same card on the phone and on
// desktop, opened by a click, a right-click or a tap; עריכה is the one editor; הסרה undoes from the toast.

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const board = read('src/app/components/coach-board/CoachBoard.tsx');
const mobile = read('src/app/components/coach-board/MobileWeekBoard.tsx');
const card = read('src/app/components/coach-board/BoardWorkoutCard.tsx');

test('שליחה ל-Garmin shows for an assigned workout still ahead that is not on the watch (or failed)', () => {
  const base = { status: 'assigned', scheduledDate: '2026-11-03T00:00:00Z', deliveryStatus: 'not_sent' } as const;
  assert.equal(canSendToGarmin(base, '2026-11-01'), true);
  assert.equal(canSendToGarmin({ ...base, deliveryStatus: 'failed' }, '2026-11-01'), true);
  assert.equal(canSendToGarmin({ ...base, deliveryStatus: 'sent' }, '2026-11-01'), false);
  assert.equal(canSendToGarmin({ ...base, status: 'completed' }, '2026-11-01'), false);
  assert.equal(canSendToGarmin(base, '2026-11-04'), false);
  assert.equal(canSendToGarmin({ ...base, scheduledDate: '2026-11-01' }, '2026-11-01'), true);
});

test('one card for the phone and desktop: rendered once by the board, opened from a chip or the athlete week', () => {
  assert.equal(board.match(/<BoardWorkoutCard/g)?.length, 1);
  assert.match(board, /onOpenWorkout=\{\(chip\) => setCardId\(chip\.id\)\}/);
  assert.match(mobile, /onOpen=\{onOpenWorkout\}/);
  assert.match(mobile, /onOpenChip=\{\(chip\) => \{ setSheet\(null\); onOpenWorkout\(chip\); \}\}/);
  assert.doesNotMatch(mobile, /function WorkoutSheet|SHEET_ACTION_LABELS/);
  // Desktop: click and right-click open the same card; no actions menu on the chip.
  const chip = board.slice(board.indexOf('function BoardChipButton'));
  assert.doesNotMatch(chip, /DropdownMenu|ChipMenuItems/);
  assert.match(chip, /onClick=\{\(\) => \{\r?\n\s+if \(consumeDropClick\(\)\) return;\r?\n\s+onOpen\(\);/);
  assert.match(chip, /onContextMenu=\{\(event\) => \{[\s\S]*?event\.preventDefault\(\);[\s\S]*?onOpen\(\);/);
});

test('the card: עריכה and שליחה ל-Garmin, then הזזה ליום אחר · החלפת אימון · שכפול · הסרה', () => {
  assert.match(card, /data-testid="board-workout-card-edit"/);
  assert.match(card, /data-testid="board-workout-card-send"/);
  const rows = card.slice(card.indexOf('data-testid="board-workout-card-actions"'), card.indexOf('data-testid="board-workout-card-more"'));
  const order = ['Move to a different day', 'Replace workout', 'Duplicate', 'Remove'].map((key) => rows.indexOf(`t('${key}')`));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  // A finished or past workout is locked; an old-structure workout has no blocks to edit.
  assert.match(card, /const canEdit = !chip\.pending && ahead && canEditAssignmentContent\(assignment\) && blocks !== null;/);
  // On the watch: the card and the editor say a save updates it there.
  assert.match(card, /note=\{onWatch \? t\('The workout is already on the watch\. Saving updates it there\.'\) : undefined\}/);
  assert.match(card, /scope=\{t\('The workout of \{name\} · \{day\}'/);
});

test('הזזה ליום אחר is a small day sheet over the card: same day disabled, past days off, the card stays', () => {
  const sheet = card.slice(card.indexOf('data-testid="board-workout-move"') - 400);
  assert.match(sheet, /size="sm"/);
  assert.match(sheet, /disabled=\{!moveDay \|\| moveDay === chip\.date\}/);
  assert.match(sheet, /onClick=\{\(\) => \{ setMoving\(false\); onMove\(assignment, moveDay\); \}\}/);
  assert.match(sheet, /isDisabled=\{\(date\) => date < today\}/);
});

test('עריכה saves for this athlete only, through the content endpoint; an unchanged save just closes', () => {
  assert.match(card, /if \(JSON\.stringify\(next\) === JSON\.stringify\(blocks\)\) \{\r?\n\s+setEditing\(false\);\r?\n\s+return;/);
  assert.match(board, /const code = blocksCode\(assignment\.workoutType \?\? '', blocks\);/);
  assert.match(board, /steps: toPlanSteps\(blocksToSteps\(blocks\)\),/);
  assert.match(board, /describeContentSave\(updated, isOnAthleteWatch\(assignment\), athleteName\(assignment\.athleteId\), null\)/);
  const layer = read('src/app/components/coach-board/AssignEditLayer.tsx');
  assert.match(layer, /disabled=\{saving\} data-testid="assign-edit-layer-save">\{saving \? t\('Saving…'\) : t\('Save'\)\}/);
  assert.match(layer, /data-testid="assign-edit-layer-error"/);
});

test('הסרה removes at once with an undo that puts the same workout back on its day (no confirm dialog)', () => {
  assert.doesNotMatch(board, /RemoveWorkoutDialog|setRemoveTarget/);
  assert.match(board, /else void removeWorkout\(assignment\);/);
  const remove = board.slice(board.indexOf('const removeWorkout'), board.indexOf('const saveBoardEdit'));
  assert.match(remove, /onUndo: duplicateSource\(assignment\) \? \(\) => \{/);
  assert.match(remove, /copyAssignment\(assignment, day\)/);
  assert.match(remove, /'\{name\} is back on \{day\}\. Send it to Garmin again\.'/);
});

test('the card speaks the approved words', () => {
  assert.equal(he['Move to a different day'], 'הזזה ליום אחר');
  assert.equal(he['Replace workout'], 'החלפת אימון');
  assert.equal(he['Edit'], 'עריכה');
  assert.equal(he['The workout is already on the watch. Saving updates it there.'], 'האימון כבר בשעון. השמירה תעדכן אותו שם.');
  assert.equal(he['Edit in the builder'], undefined);
  assert.doesNotMatch(card, /תזמון|Schedule now/);
});
