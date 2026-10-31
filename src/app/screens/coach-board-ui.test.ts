import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

test('Scheduled workouts has a Board view (athletes by day) next to the week and the list', () => {
  const scheduled = read('src/app/screens/PlanningAssignments.tsx');
  assert.match(scheduled, /\{ value: 'athletes', label: tk\('Board'\) \}/);
  assert.match(scheduled, /resolveInitialView\(searchParams\.get\('view'\), isDesktop\)/);
  assert.match(scheduled, /<CoachBoard\s/);
  // Rows follow the group filter by membership; the cell "+" opens the one schedule dialog on that athlete and day.
  assert.match(scheduled, /filterBoardAthletes\(/);
  assert.match(scheduled, /onScheduleCell=\{openCellSchedule\}/);
  assert.match(scheduled, /initialAthleteId=\{cellPreset\?\.athleteId \?\?/);
  assert.match(scheduled, /initialDate=\{cellPreset\?\.date \?\?/);
  // Chips keep "Move to…" through the existing day-picker dialog.
  assert.match(scheduled, /onMoveTo=\{openRescheduleDialog\}/);
  assert.match(scheduled, /title=\{t\(GLOSSARY\.calendar\)\}/);
});

test('the board drags with pointer events, no drag-and-drop library', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  const drag = read('src/app/components/coach-board/useBoardDrag.ts');
  // react-dnd sits unused in package.json and its HTML5 backend has no touch support: the board does not use it.
  for (const source of [board, drag]) assert.doesNotMatch(source, /from 'react-dnd|@dnd-kit|sortablejs/);
  assert.match(drag, /addEventListener\('pointermove'/);
  assert.match(drag, /addEventListener\('pointerup'/);
  assert.match(drag, /document\.elementFromPoint/);
  assert.match(drag, /addEventListener\('touchmove', onTouchMove, \{ passive: false \}\)/);
  assert.match(board, /data-board-cell=\{key\}/);
  // Move: the reschedule endpoint; schedule: the Library template endpoint; Undo cancels or moves back.
  assert.match(board, /rescheduleAssignment\(result\.assignmentId, \{ \.\.\.owner, scheduledDate: result\.toDate \}\)/);
  // A drop on an athlete in Library focus schedules the whole focus in one request.
  assert.match(board, /assignWorkoutTemplate\(input\.templateId, \{\s+\.\.\.owner,\s+scheduledDate: input\.date,\s+\.\.\.\(targets\.length > 1 \? \{ athleteIds: targets \} : \{ athleteId: input\.athleteId \}\)/);
  assert.match(board, /rollbackMove\(current, result\.assignmentId, result\.fromDate\)/);
  assert.match(board, /resolvePending\(list, pending\.assignedWorkoutId, index === 0 \? created : \[\]\)/);
  assert.match(board, /await cancelAssignment\(id, owner\)/);
});

test('the board is keyboard reachable, scrolls inside itself and keeps the athlete column in view', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  assert.match(board, /else if \(action === 'move'\) onMoveTo\(assignment\)/);
  assert.match(read('src/app/components/coach-board/BoardChipParts.tsx'), /\{t\(ACTION_LABELS\[action\]\)\}/);
  assert.match(board, /aria-label=\{t\('Schedule a workout for \{name\} on \{day\}', \{ name: row\.name, day: formatDayLabel\(cell\.date\) \}\)\}/);
  assert.match(board, /overflow-x-auto/);
  assert.match(board, /scope="row" className=(?:"|\{cn\(')sticky start-0/);
  assert.match(board, /table-fixed/);
  assert.match(board, /min-h-11/);
  // Status is a colour dot plus the word.
  assert.match(board, /TONE_DOT\[chip\.tone\]/);
  assert.match(board, /\{chip\.statusLabel\}/);
});

test('Board: last week echoes in free cells and one workout for several selected cells', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  // E2: a dashed echo of last week's Library workout; a click schedules it, "Like last week" schedules them all.
  assert.match(board, /useLastWeekEchoes\(\{ clubId, weekStart, today, athleteIds: visibleIds, assignments, templateIds \}\)/);
  // The echo chip is shared with the phone's focused day (BoardChipParts), so both schedule it the same way.
  const parts = read('src/app/components/coach-board/BoardChipParts.tsx');
  const phone = read('src/app/components/coach-board/MobileWeekBoard.tsx');
  assert.match(parts, /data-testid="board-echo-chip"/);
  assert.match(board, /<LastWeekEchoChip item=\{echoItem\}/);
  assert.match(phone, /<LastWeekEchoChip item=\{echo\}/);
  assert.match(board, /scheduleBatch\(groupEchoes\(shownEchoes\.values\(\)\)\)/);
  // E1: Ctrl/⌘ or Shift-click selects, the day header takes the whole day, one picker or one drop schedules all.
  assert.match(board, /onClick=\{\(event\) => selectCell\(event, key\)\}/);
  assert.match(board, /onClick=\{\(event\) => toggleColumn\(date, event\.ctrlKey \|\| event\.metaKey\)\}/);
  // Several selected cells take their workout from the command palette (board studio 4).
  assert.match(board, /onClick=\{\(\) => setPaletteOpen\(true\)\} data-testid="board-selection-pick"/);
  assert.match(board, /selectedCells\.includes\(boardCellKey\(result\.athleteId, result\.date\)\)/);
  assert.match(board, /Promise\.allSettled\(requests\.map/);
});

test('Board studio 6: the phone picks a day, then athletes, then one workout opened with the fit lens', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  const day = read('src/app/components/coach-board/DayFirstView.tsx');
  const sheet = read('src/app/components/coach-board/WorkoutPickerSheet.tsx');
  const browser = read('src/app/components/coach-board/LibraryBrowser.tsx');
  // Athlete chips for the day; one that already has a workout that day cannot be picked (it would be skipped).
  assert.match(day, /data-testid="day-pick-chips"/);
  assert.match(day, /disabled=\{busy\}/);
  assert.match(day, /\{picked\.size > 0 \? pickBar : footer\}/);
  // A new day starts a new pick; "Assign to N" opens the sheet with the targets.
  assert.match(board, /onSelectedDateChange=\{\(date\) => \{ clearSelection\(\);/);
  assert.match(board, /onClick=\{\(\) => setPicker\(\{ kind: 'targets' \}\)\} data-testid="day-pick-assign"/);
  assert.match(board, /renderLens: \(template\) => <PlanTable table=\{planLensTable\(template, freeTargets\)\} \/>/);
  // A tap opens the row (the lens) instead of picking; the sticky footer assigns the open workout.
  assert.match(browser, /onClick=\{\(\) => \(renderOpen \? toggleOpen\(\) : onPick\?\.\(template\)\)\}/);
  assert.match(sheet, /footer=\{footer\}/);
  assert.match(sheet, /data-testid="picker-assign"/);
});

test('Board: a proposed key session opens its planned paces table and the builder, not the easy-run editor', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  const editor = read('src/app/components/coach-board/QualityPickEditor.tsx');
  const autofill = read('src/app/components/coach-board/useWeekAutofill.ts');
  assert.match(board, /const pick = group\.find\(\(item\) => item\.kind === 'quality'\);\s*if \(pick\) \{\s*return \(\s*<QualityPickEditor/);
  assert.match(board, /builder: \(\) => \{ setEditing\(null\); setPickBuilder\(/);
  assert.match(board, /onSave=\{\(custom\) => autofill\.editQuality\(pickBuilder\.athleteId, pickBuilder\.date, \{ custom \}\)\}/);
  assert.match(editor, /<PlanTable table=\{table\} \/>/);
  // The builder's version is assigned for this athlete only on approve; the Library workout is not changed.
  assert.match(autofill, /adjustments: run\.custom \? \[\{ athleteId, name: run\.custom\.name, code: run\.custom\.code, steps: run\.custom\.steps \}\] : undefined/);
  assert.doesNotMatch(editor, /createWorkoutTemplate|updateWorkoutTemplate/);
});
