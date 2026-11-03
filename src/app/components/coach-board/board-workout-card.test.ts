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

test('the card: עריכה and שליחה ל-Garmin, then one list in a logical order, הסרה alone at the end', () => {
  assert.match(card, /data-testid="board-workout-card-edit"/);
  assert.match(card, /data-testid="board-workout-card-send"/);
  // 2026-11-01: one list (details · day · workout · marks), no הצגה ברשימה, no second list; only rows that open
  // something carry the chevron.
  const rows = card.slice(card.indexOf('data-testid="board-workout-card-actions"'), card.indexOf('data-testid="board-workout-card-danger"'));
  const keys = ['Planned workout details', '<RunRow', 'Move to a different day', 'Replace workout', 'Duplicate', 'Add another workout on this day', 'getKeySessionMenuLabel', 'Back to draft (off Garmin)'];
  const order = keys.map((key) => rows.indexOf(key));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(card.slice(card.indexOf('data-testid="board-workout-card-danger"')), /t\('Remove'\)/);
  assert.doesNotMatch(card, /Show in list|onShowInList|board-workout-card-more/);
  assert.match(card, /\{danger \|\| toggle \? null : <ChevronLeft/);
  assert.equal(rows.match(/ toggle /g)?.length, 2);
  // The paces under the heading "הקצבים של X": no second name and no "12.1 → 12.1" week line.
  assert.match(card, /<PlanTable table=\{planTable\} cards single \/>/);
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
  assert.match(board, /steps: toPlanSteps\(blocksToSteps\(blocks\)\) \}/);
  assert.match(board, /describeContentSave\(updated, isOnAthleteWatch\(assignment\), athleteName\(assignment\.athleteId\), null\)/);
  const layer = read('src/app/components/coach-board/AssignEditLayer.tsx');
  assert.match(layer, /disabled=\{saving\} data-testid="assign-edit-layer-save">\{saving \? t\('Saving…'\) : t\('Save'\)\}/);
  assert.match(layer, /data-testid="assign-edit-layer-error"/);
});

test('הערות המאמן/ת show on the card and edit in place, saved through the same content endpoint', () => {
  // The Library and the assign flow fill the notes in; the coach sees them on the card and fixes them before the run.
  assert.match(card, /<CardNotes key=\{chip\.id\} assignment=\{assignment\} editable=\{canEdit\} onSave=\{onSaveNotes\} \/>/);
  const notes = card.slice(card.indexOf('function CardNotes'), card.indexOf('function CardRow'));
  // Locked (done / past) with no notes: nothing; locked with notes: read only.
  assert.match(notes, /if \(!saved && !editable\) return null;/);
  assert.match(notes, /\{editable && draft === null \? \(/);
  // An unchanged save just closes; an error keeps the draft open.
  assert.match(notes, /if \(next === saved\) \{\r?\n\s+setDraft\(null\);\r?\n\s+return;/);
  assert.match(notes, /if \(message\) setError\(message\);\r?\n\s+else setDraft\(null\);/);
  assert.match(board, /const saveBoardNotes = useCallback\(\(assignment: AssignedWorkout, notes: string\) => saveBoardContent\(assignment, \{ notes \}\), \[saveBoardContent\]\);/);
  assert.match(board, /onSaveNotes=\{saveBoardNotes\}/);
  assert.equal(he['Coach notes'], 'הערות המאמן/ת');
  assert.equal(he['Add notes'], 'הוספת הערות');
});

test('הסרה removes at once with an undo that puts the same workout back on its day (no confirm dialog)', () => {
  assert.doesNotMatch(board, /RemoveWorkoutDialog|setRemoveTarget/);
  assert.match(board, /else void removeWorkout\(assignment\);/);
  const remove = board.slice(board.indexOf('const removeWorkout'), board.indexOf('const saveBoardEdit'));
  assert.match(remove, /onUndo: duplicateSource\(assignment\) \? \(\) => \{/);
  assert.match(remove, /copyAssignment\(assignment, day\)/);
  assert.match(remove, /'\{name\} is back on \{day\}\. Send it to Garmin again\.'/);
});

test('the proposal card: עריכה and אישור ההצעה, then הזזה ליום אחר and דחיית ההצעה (one card, opened from the ghost or the panel)', () => {
  assert.equal(board.match(/<BoardProposalCard/g)?.length, 1);
  const proposal = card.slice(card.indexOf('export function BoardProposalCard'));
  assert.match(proposal, /data-testid="board-proposal-card-edit"/);
  assert.match(proposal, /data-testid="board-proposal-card-approve"/);
  const rows = proposal.slice(proposal.indexOf('data-testid="board-proposal-card-actions"'));
  assert.ok(rows.indexOf("t('Move to a different day')") > 0 && rows.indexOf("t('Move to a different day')") < rows.indexOf("t('Reject suggestion')"));
  // The editor says the change stays in the suggestion; the day sheet offers the week's free days only.
  assert.match(proposal, /note=\{t\('This is a suggestion\. The change is saved in it and sent only after approval\.'\)\}/);
  assert.match(proposal, /isDisabled=\{\(date\) => !days\.includes\(date\)\}/);
  // דחיית ההצעה rejects this day only, with the undo toast; אישור ההצעה approves this day only and opens the new workout.
  assert.match(board, /setEditing\(null\);\r?\n\s+void autofill\.rejectDay\(editing\.athleteId, editing\.date\);/);
  assert.match(board, /const ids = await autofill\.approveRun\(athleteId, date\);\r?\n\s+if \(ids\.length === 0\) return;\r?\n\s+setEditing\(null\);\r?\n\s+setCardId\(ids\[0\]\);/);
  assert.doesNotMatch(board, /QualityPickEditor|QualityPickBuilder|renderPick/);
});

test('אישור ההצעה approves one day: the other quality sessions stay as shown, and the undo brings the suggestion back', () => {
  const hook = read('src/app/components/coach-board/useWeekAutofill.ts');
  const run = hook.slice(hook.indexOf('const approveRun'), hook.indexOf('const approveRace'));
  assert.match(run, /const runs = result\?\.suggestions\.filter\(\(item\) => item\.date === date\) \?\? \[\];/);
  assert.match(run, /athletes: \[\{ athleteId, runs: plain\.map\(toApplyRun\) \}\]/);
  assert.match(run, /await assignPicks\(runs\.filter\(isPick\)/);
  assert.match(run, /frozenQuality\(mine, result\.suggestions\)\.filter\(\(item\) => item\.date !== date\)/);
  assert.match(run, /return before \? \{ \.\.\.rest, \[athleteId\]: before \} : rest;/);
  assert.match(run, /t\('The suggestion was approved · waiting to be sent'\)/);
  // The week's approve and the one-day approve assign Library picks the same way.
  assert.equal(hook.match(/await assignPicks\(/g)?.length, 2);
});

test('החלפת אימון and שכפול from the card are the assign flow; closing it opens the same card again', () => {
  assert.match(board, /else if \(action === 'replace'\) navigate\(buildCardActionPath\('replace', assignment, weekStart\)\);/);
  assert.match(board, /else if \(action === 'duplicate'\) navigate\(buildCardActionPath\('duplicate', assignment, weekStart\)\);/);
  // The open card lives in the address (?workout=…): a reload, back, or the end of the flow opens it again.
  assert.match(board, /const OPEN_WORKOUT_PARAM = 'workout';/);
  assert.match(board, /useState<string \| null>\(\(\) => \(assignPage \? null : readAddressParam\(OPEN_WORKOUT_PARAM\)\)\)/);
  assert.match(board, /replaceAddressParam\(OPEN_WORKOUT_PARAM, cardId\)/);
  assert.match(board, /const card = assignPreset\?\.from === 'card' \? assignPreset\.replace \|\| assignPreset\.duplicate : '';/);
  assert.match(board, /navigate\(`\/planning\/assignments\?week=\$\{openedWeek\}&\$\{OPEN_WORKOUT_PARAM\}=\$\{encodeURIComponent\(card\)\}`\)/);
});

test('החלפת אימון: opens at בחירה for that athlete and day; שיבוץ puts the new content in the same workout', () => {
  const flow = read('src/app/components/coach-board/AssignFlow.tsx');
  assert.match(flow, /useState<FlowMode>\(preset\?\.replace \? 'replace' : preset\?\.duplicate \? 'duplicate' : 'assign'\)/);
  assert.match(flow, /const fixed = !copyFlow && Boolean\(presetAthlete && preset\?\.date\);/);
  // The day is the old workout's; only its athlete is on the athletes step, and they cannot be unchecked.
  assert.match(flow, /const can = \(n: Step\) => \(mode !== 'replace' \|\| n < 4\) &&/);
  assert.match(flow, /athletes=\{mode === 'replace' \? reviewAthletes\.filter\(\(athlete\) => athlete\.athleteId === presetAthlete\) : reviewAthletes\}/);
  assert.match(flow, /quickPick=\{mode !== 'replace'\}/);
  assert.match(flow, /if \(mode === 'replace'\) \{\r?\n\s+await replaceTarget\(\);/);
  const replace = flow.slice(flow.indexOf('const replaceTarget'), flow.indexOf('const assign = async'));
  assert.match(replace, /const saved = await fileWorkout\(\);/);
  assert.match(replace, /await updateAssignmentContent\(target\.assignedWorkoutId, \{/);
  assert.match(replace, /replaced: true,/);
  assert.doesNotMatch(replace, /assignWorkoutTemplate|cancelAssignment/);
  // A replaced workout waiting for Garmin can be sent, not cancelled (that would remove the athlete's workout).
  const sheet = read('src/app/components/coach-board/AssignFlowDatePhone.tsx');
  assert.match(sheet, /\{entry\.replaced \? null : <button type="button" className="g-af-pending-cancel"/);
  assert.match(flow, /title=\{mode === 'replace' && summary === 'saved' \? t\('The workout was replaced'\) : undefined\}/);
});

test('שכפול: opens at ספורטאים with the original marked; an unchanged copy comes from where the original came from', () => {
  const flow = read('src/app/components/coach-board/AssignFlow.tsx');
  const review = read('src/app/components/coach-board/AssignFlowReview.tsx');
  assert.match(flow, /const firstStep: Step = preset\?\.duplicate \? 3 :/);
  // The original is kept once found: another week on the date step does not lose it.
  assert.match(flow, /const source = mode === 'duplicate' \? copied : null;/);
  assert.match(flow, /copyDone\.current = true;\r?\n\s+setCopied\(found\);/);
  assert.match(flow, /const \[dayForAll, setDayForAll\] = useState\(copyFlow \? '' : preset\?\.date \?\? ''\);/);
  assert.match(flow, /sourceId=\{source\?\.athleteId\}/);
  assert.match(review, /\{athlete\.athleteId === sourceId \? <span className="g-af-source">\{t\('The original'\)\}<\/span> : null\}/);
  const assign = flow.slice(flow.indexOf('const assign = async'), flow.indexOf('const another = '));
  assert.match(assign, /const copy = mode === 'duplicate' && source && !changed \? duplicateSource\(source\) : null;/);
  assert.match(assign, /saved = copy \? workout\.template : await fileWorkout\(\);/);
  assert.match(assign, /copy\?\.kind === 'planned'\r?\n\s+\? assignPlannedWorkout\(copy\.id, body\)/);
  // The coach's own version of the original is copied as that version.
  assert.match(assign, /copy && source\?\.isCustomized/);
  // Another workout instead of the copy is an ordinary assign.
  assert.match(flow, /const nextMode = mode === 'duplicate' \? 'assign' : mode;/);
});

test('the card speaks the approved words', () => {
  assert.equal(he['Approve suggestion'], 'אישור ההצעה');
  assert.equal(he['Reject suggestion'], 'דחיית ההצעה');
  assert.equal(he['This is a suggestion. The change is saved in it and sent only after approval.'], 'זו הצעה. השינוי נשמר בהצעה ויישלח רק אחרי אישור.');
  assert.equal(he['The suggestion was approved · waiting to be sent'], 'ההצעה אושרה · ממתין לשליחה');
  assert.equal(he['Move to a different day'], 'הזזה ליום אחר');
  assert.equal(he['Replace workout'], 'החלפת אימון');
  assert.equal(he['Edit'], 'עריכה');
  assert.equal(he['The workout is already on the watch. Saving updates it there.'], 'האימון כבר בשעון. השמירה תעדכן אותו שם.');
  assert.equal(he['Edit in the builder'], undefined);
  assert.equal(he['Duplicate workout'], 'שכפול אימון');
  assert.equal(he['The original'], 'המקור');
  assert.equal(he['The workout was replaced'], 'האימון הוחלף');
  assert.doesNotMatch(card, /תזמון|Schedule now/);
});

test('a done workout shows its run on the card: the day it was run, km · time · pace, and when not on the planned day', async () => {
  const { runSummary } = await import('./fit-lens-actual.ts');
  const { formatDayLabel } = await import('../planning/schedule-weeks.ts');
  // Chananel, 2026-11-02: REPS planned for Wednesday 4/11, run on Monday 2/11.
  const run = runSummary({ localDate: '2026-11-02', activityDate: '2026-11-02T16:20:00Z', date: '2026-11-02', totalDistanceKm: 9.1, totalTimeSeconds: 2730 });
  assert.deepEqual(run, { date: '2026-11-02', km: 9.1, seconds: 2730, pace: 300 });
  assert.equal(runSummary({ localDate: '', activityDate: '', date: '', totalDistanceKm: 5, totalTimeSeconds: 1500 }), null);
  const { setLang, t } = await import('../../i18n/i18n.ts');
  setLang('he');
  assert.equal(t('Done on {day}', { day: formatDayLabel('2026-11-02') }), 'בוצע ביום ב׳, 2 נוב׳');
  setLang('en');
  assert.ok(he['Not on the planned day']);
  // 2026-11-03: the run is a row of the list right under "פרטי האימון המתוכנן", named "פרטי האימון", fed from the
  // same details fetch as the laps.
  assert.equal(he['Planned workout details'], 'פרטי האימון המתוכנן');
  assert.match(card, /label=\{t\('Planned workout details'\)\}[^\n]*\n\s*\{run \? <RunRow run=\{run\} plannedDate=\{chip\.date\} onOpen=\{\(\) => onAction\('open', assignment\)\} \/> : null\}/);
  assert.doesNotMatch(card.slice(0, card.indexOf('data-testid="board-workout-card-actions"')), /<RunRow/);
  assert.match(card, /<span>\{t\('Workout details'\)\}<\/span>/);
  assert.match(card, /const otherDay = run\.date !== plannedDate;/);
  assert.match(board, /const run = runSummary\(details\);/);
  assert.match(board, /run=\{cardChip\?\.assignment\.garminActivityId \? runs\.get\(cardChip\.id\) \?\? null : null\}/);
});
