import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

test('Scheduled workouts has a Board view (athletes by day) next to the week and the list', () => {
  const scheduled = read('src/app/screens/PlanningAssignments.tsx');
  assert.match(scheduled, /\{ value: 'athletes', label: tk\('Board'\) \}/);
  assert.match(scheduled, /resolveInitialView\(searchParams\.get\('view'\), isDesktop\)/);
  assert.match(scheduled, /<CoachBoard\s/);
  // Rows follow the group filter by membership; the cell "+" opens the assign flow itself (no schedule dialog).
  assert.match(scheduled, /filterBoardAthletes\(/);
  assert.doesNotMatch(scheduled, /onScheduleCell|cellPreset|openCellSchedule/);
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
  // A drag only moves a workout to another day (the reschedule endpoint); Undo cancels or moves back.
  assert.match(board, /rescheduleAssignment\(result\.assignmentId, \{ \.\.\.owner, scheduledDate: result\.toDate \}\)/);
  assert.match(board, /rollbackMove\(current, result\.assignmentId, result\.fromDate\)/);
  assert.match(board, /await cancelAssignment\(id, owner\)/);
  // 2026-10-31: a Library workout reaches the board only through the assign flow; no template drag, no matrix drop,
  // no Enter shortcut. The open card's "שיבוץ" opens the flow at עריכה with the picked athletes.
  assert.doesNotMatch(read('src/app/components/coach-board/board-drop.ts'), /kind: 'template'|kind: 'schedule'; templateId/);
  assert.doesNotMatch(board, /kind: 'template'|placeTemplate|scheduleBatch|dataTransfer|onBeginDrag|event\.key !== 'Enter'/);
  assert.doesNotMatch(read('src/app/components/coach-board/BoardLibraryPanel.tsx'), /onBeginDrag|useTouchDragGuard|cursor-grab/);
  assert.doesNotMatch(read('src/app/components/planning/FamilyMatrixPane.tsx'), /draggable|onDragStart/);
  assert.match(board, /navigate\(buildAssignFlowPath\(\{ week: weekStart, templateId: template\.templateId, \.\.\.selectionTargets \}\)\)/);
  assert.match(board, /if \(source\.template\) \{ assignTemplate\(source\.template\); return; \}/);
  // The families tab's "שיבוץ" keeps the picked athletes too.
  assert.match(board, /navigate\(buildAssignFlowPath\(\{ week: weekStart, \.\.\.workout, \.\.\.selectionTargets \}\)\);/);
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

test('Board: last week dashed for comparison, several selected cells open the one assign flow', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  // Last week's key and Library sessions, dashed on the same weekday; no echo chip, no "Like last week".
  assert.match(board, /useLastWeekShadows\(\{ clubId, weekStart, athleteIds: visibleIds \}\)/);
  assert.match(board, /<LastWeekShadows items=\{weekShadows\.get\(key\)\} \/>/);
  assert.doesNotMatch(board, /board-echo-chip|groupEchoes|useLastWeekEchoes/);
  assert.doesNotMatch(read('src/app/components/coach-board/MobileWeekBoard.tsx'), /LastWeekEchoChip|board-echo-chip/);
  // E1: Ctrl/⌘ or Shift-click selects, the day header takes the whole day; "שיבוץ ל־N" opens the assign flow with them.
  assert.match(board, /onClick=\{\(event\) => selectCell\(event, key\)\}/);
  assert.match(board, /onClick=\{\(event\) => toggleColumn\(date, event\.ctrlKey \|\| event\.metaKey\)\}/);
  assert.match(board, /const selectionTargets = selectionAssignTargets\(freeTargets\);/);
  assert.match(board, /navigate\(buildAssignFlowPath\(\{ week: weekStart, \.\.\.selectionTargets \}\)\)/);
  assert.match(board, /onClick=\{assignSelected\} data-testid="board-selection-assign"/);
  // No brush, no command palette, no picker sheet: one way to pick a workout.
  assert.doesNotMatch(board, /BoardCommandPalette|WorkoutPickerSheet|DuplicateWorkoutDialog|setPaletteOpen|setBrush/);
});

test('Board studio 6: the phone picks a day, then athletes, then "שיבוץ ל־N" opens the assign flow', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  // The pick bar offers "the whole group" beside clear and assign, as the computer's selection bar does.
  assert.match(board, /onClick=\{selectWholeGroup\} data-testid="day-pick-group"/);
  // A new day starts a new pick; "Assign to N" opens the assign flow with the picked athletes and the day.
  assert.match(board, /onSelectedDateChange=\{\(date\) => \{ clearSelection\(\);/);
  assert.match(board, /onClick=\{assignSelected\} data-testid="day-pick-assign"/);
  // A Library row tap opens the row (the lens) instead of picking.
  assert.match(read('src/app/components/coach-board/BoardLibraryPanel.tsx'), /<LibraryRailBrowser/);
});

test('Board: every proposed run (quality, long, easy) opens the one workout card with the builder, never a km form', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  const card = read('src/app/components/coach-board/BoardWorkoutCard.tsx');
  const autofill = read('src/app/components/coach-board/useWeekAutofill.ts');
  const parts = read('src/app/components/coach-board/WeekAutofillParts.tsx');
  const panel = read('src/app/components/coach-board/SuggestionsPanel.tsx');
  // 2026-12-05: an easy suggestion still opened "עריכת הריצה המוצעת" (day dropdown, km stepper, one run / morning +
  // evening). The owner: "כל הריצות פותחות את הבנאי". The km form is gone from the board, the phone sheet and the panel.
  for (const source of [board, parts, panel]) assert.doesNotMatch(source, /SuggestionEditor|suggestion-editor/);
  assert.doesNotMatch(board, /onEditRun|editing\.km|renderEditor/);
  assert.doesNotMatch(card, /onEditRun/);
  assert.match(board, /return group\.find\(\(item\) => item\.slot === editing\.slot\) \?\? group\[0\];/);
  assert.match(board, /: plainRunSteps\(run\)\);/);
  assert.match(board, /if \(proposalPick\.kind === 'quality'\) autofill\.editQuality\(editing\.athleteId, editing\.date, \{ custom \}\);/);
  assert.match(board, /else autofill\.editRun\(editing\.athleteId, editing\.date, proposalPick\.slot, custom\);/);
  // A morning and an evening run of the same day each open their own card.
  assert.match(board, /setEditing\(\{ athleteId: cell\.athleteId, date: cell\.date, slot: item\.slot \}\)/);
  // An easy run has no Library type: the builder codes it from its kind (EASY·…), not as an untyped workout.
  assert.match(card, /const workoutType = run\.workoutType \?\? \(run\.kind === 'quality' \? '' : run\.kind\);/);
  // 2026-10-31: the wide table spilled out of the popover / was cut in the sheet: one athlete = the cards layout.
  const proposal = card.slice(card.indexOf('export function BoardProposalCard'));
  assert.match(proposal, /<PlanTable table=\{planTable\} cards \/>/);
  // The coach's version is assigned for this athlete only on approve; the Library workout is not changed.
  assert.match(autofill, /adjustments: run\.custom \? \[\{ athleteId, name: run\.custom\.name, code: run\.custom\.code, steps: run\.custom\.steps, description: describeSteps\(codeTypeOf\(run\.custom\.code\), run\.custom\.steps\) \}\] : undefined/);
  assert.doesNotMatch(card, /createWorkoutTemplate|updateWorkoutTemplate/);
});

test('Board: the suggestions panel opens a key session with the same paces card (desktop side panel and phone sheet)', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  const panel = read('src/app/components/coach-board/SuggestionsPanel.tsx');
  assert.equal((board.match(/onOpenPick=\{\(athleteId, date\) => setEditing\(\{ athleteId, date \}\)\}/g) ?? []).length, 2);
  assert.match(panel, /const pick = Boolean\(onOpenPick\) && group\.length > 0;/);
  assert.match(panel, /disabled=\{!pick\}/);
  assert.match(panel, /onClick=\{\(\) => onOpenPick\?\.\(card\.athleteId, date\)\}/);
});

test('Board: each proposed run with a reason has its own "why this workout" button, outside the disabled row button', () => {
  const panel = read('src/app/components/coach-board/SuggestionsPanel.tsx');
  assert.match(panel, /const whys = group\.filter\(\(item\) => Boolean\(item\.why\)\);/);
  assert.match(panel, /aria-label=\{t\('Why this workout'\)\}/);
  assert.match(panel, /data-testid="card-why-run"/);
  assert.match(panel, /data-testid="card-why-text"/);
  // The info button is a sibling of the row button (which is disabled outside edit mode), so it always answers.
  const row = panel.slice(panel.indexOf('data-testid="card-day"'), panel.indexOf('data-testid="card-reject-run"'));
  assert.ok(row.indexOf('card-why-run') > row.lastIndexOf('</button>', row.indexOf('card-why-run')));
});

test('Board: back from a workout page returns to the open card, the same week and the coach edits', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  const screen = read('src/app/screens/PlanningAssignments.tsx');
  const autofill = read('src/app/components/coach-board/useWeekAutofill.ts');
  assert.match(board, /useState<\{ athleteId: string; date: string; slot\?: AutofillSuggestion\['slot'\] \} \| null>\(\(\) => parseOpenCard\(readAddressParam\(OPEN_CARD_PARAM\)\)\)/);
  assert.match(board, /replaceAddressParam\(OPEN_CARD_PARAM, editing \?/);
  assert.match(screen, /replaceAddressParam\('week', weekStart\)/);
  assert.match(autofill, /useState<Record<string, AthleteLocks>>\(\(\) => readWeekDraft\(clubId, weekStart\)\.locks\)/);
  assert.match(autofill, /storeWeekDraft\(draftAt\.current\.clubId, draftAt\.current\.weekStart, \{ locks, modes \}\)/);
  // עריכה is a layer over the card: closing it lands back on the card.
  assert.doesNotMatch(board, /pickBuilder|QualityPickBuilder/);
});

test('Board: a proposed session code wraps inside its day cell', () => {
  const parts = read('src/app/components/coach-board/WeekAutofillParts.tsx');
  assert.match(parts, /max-w-full break-words font-semibold leading-tight text-g-text">\{item\.code && \(item\.kind === 'quality' \|\| item\.kind === 'long'\) \? codeLines\(label\) : label\}<\/bdi>/);
  // It breaks only at its joints: spaces inside (…) turn non-breaking, so "6×(30 s@5K+30s)" never leaves "s )"
  // alone on a line (2026-11-29).
  assert.doesNotMatch(parts, /overflow-wrap:anywhere\]">\{label\}/);
  assert.match(parts, /out \+= char === ' ' && depth > 0 \? '\\u00a0' : char;/);
  assert.match(parts, /\$\{joint\}\$\{after \|\| '\\u200b'\}/);
});
