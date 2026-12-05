import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

const board = read('src/app/components/coach-board/CoachBoard.tsx');
const dayFirst = read('src/app/components/coach-board/MobileWeekBoard.tsx');
const parts = read('src/app/components/coach-board/WeekAutofillParts.tsx');
const sheet = read('src/app/components/coach-board/WeeklyTargetsSheet.tsx');
const hook = read('src/app/components/coach-board/useWeekAutofill.ts');
const coach = read('src/app/api/coach.ts');
const panel = read('src/app/components/coach-board/SuggestionsPanel.tsx');
const library = read('src/app/components/coach-board/BoardLibraryPanel.tsx');
const newFiles = {
  parts, sheet, hook, panel,
  view: read('src/app/components/coach-board/week-autofill-view.ts'),
  panelModel: read('src/app/components/coach-board/suggestions-panel.ts'),
};

test('the API wrappers use the contract endpoints and the optional weekStart', () => {
  assert.match(coach, /apiClient\.get<WeekAutofillContextResponse>\('\/api\/coach\/week-autofill\/context'/);
  assert.match(coach, /apiClient\.put<WeekAutofillContextResponse>\('\/api\/coach\/week-autofill\/settings'/);
  assert.match(coach, /apiClient\.post<WeekAutofillApplyResponse>\('\/api\/coach\/week-autofill\/apply'/);
  assert.match(coach, /getAthleteWeeklyRunningTarget\(athleteId: string, weekStart\?: string\)/);
  assert.match(coach, /updateAthleteWeeklyRunningTarget\(athleteId: string, targetKm: number, weekStart\?: string, keepWeekOverride = false\)/);
  assert.match(read('src/app/api/planning-contracts.ts'), /origin\?: string \| null;/);
});

test('the board loads the week context, shows ghost chips and recomputes on every change', () => {
  assert.match(board, /useWeekAutofill\(\{/);
  assert.match(hook, /getWeekAutofillContext\(\{ \.\.\.owner, weekStart \}\)/);
  assert.match(hook, /const results = useMemo\(/);
  assert.match(hook, /computeWeekAutofill\(input\)/);
  assert.match(hook, /computeWeekProposal\(\{ \.\.\.input, templates: proposalTemplates\(athleteId\), mode: modes\[athleteId\], shared \}\)/);
  assert.match(board, /<GhostChip/);
  assert.match(parts, /className=\{`g-ghost-chip /);
  assert.match(parts, /data-locked=\{item\.locked \? 'true' : 'false'\}/);
});

test('a ghost opens an editor for distance, target and split, with day move and delete', () => {
  assert.match(board, /<Popover\.Root open=\{editing\?\.athleteId === cell\.athleteId/);
  assert.match(board, /className="g-solid z-\[65\] w-80/);
  assert.match(board, /<BottomSheet[\s\S]*suggestion-editor-sheet/);
  assert.match(parts, /label=\{split === 'double' && kind === 'easy' \? t\('Morning \(km\)'\) : t\('Distance \(km\)'\)\}/);
  assert.match(parts, /ariaLabel=\{t\('Run split'\)\}/);
  assert.match(parts, /label: t\('One run'\)/);
  assert.match(parts, /label: t\('Morning \+ evening'\)/);
  assert.match(parts, /label: t\('Pace'\)/);
  assert.match(parts, /label: t\('Heart rate'\)/);
  assert.match(parts, /<AppSelect value=\{toDate\}/);
  assert.match(parts, /onClick=\{onDelete\}/);
  assert.match(parts, /The other runs of \{name\} will adjust to \{target\}/);
  assert.doesNotMatch(parts, /<select[\s>]/);
});

test('a ghost chip drags to another day of the same athlete and locks there', () => {
  assert.match(board, /begin\(\{ kind: 'ghost', athleteId: cell\.athleteId, fromDate: cell\.date/);
  assert.match(board, /autofill\.moveSuggestion\(result\.athleteId, result\.fromDate, result\.toDate, result\.intoId\)/);
  assert.match(read('src/app/components/coach-board/board-drop.ts'), /kind: 'ghost'/);
});

test('a ghost dropped on a day with a run is never refused, and a ghost carries its id for a merge (2026-12-05)', () => {
  assert.doesNotMatch(board, /That day is not free for a run/);
  assert.match(board, /data-board-ghost=\{item\.id\}/);
  assert.match(read('src/app/components/coach-board/useBoardDrag.ts'), /closest\('\[data-board-ghost\]'\)/);
});

test('approval: per row, per card or the selected cards, one call, a toast with Undo through the batch cancel', () => {
  assert.match(board, /autofill\.approve\(\[row\.athleteId\]\)/);
  assert.match(panel, /autofill\.approve\(\[card\.athleteId\]\)/);
  assert.match(panel, /autofill\.approve\(selected\)/);
  assert.match(panel, /t\('Approve selected \(\{count\}\)'/);
  // The old sticky approve bar is gone: the suggestions tab replaces it.
  assert.doesNotMatch(board, /ApproveBar|approve-all/);
  assert.doesNotMatch(parts, /export function ApproveBar/);
  assert.match(hook, /await applyWeekAutofill\(\{/);
  assert.match(hook, /replaceAssignmentIds: replaceAssignmentIds\.length > 0 \? replaceAssignmentIds : undefined/);
  assert.match(hook, /await cancelAssignmentBatch\(\{ \.\.\.owner, assignmentBatchId: batchId \}\)/);
  assert.match(hook, /if \(batchId\) await undoApproval\(batchId, createdIds\)/);
  // A warned athlete starts unselected (select-all includes them).
  assert.match(newFiles.panelModel, /return card\.hasWork && !card\.warned;/);
});

test('the suggestions tab: always beside the Library, on the rail with a count, and a bottom sheet on a phone', () => {
  assert.match(library, /role="tablist"/);
  assert.match(library, /data-testid="coach-board-suggestions-rail"/);
  // Always there, for any week the board shows (no weekly push).
  assert.match(board, /suggestions=\{\{\s*count: suggestionCount/);
  assert.match(board, /data-testid="suggestions-sheet"/);
  assert.match(board, /<SuggestionsPanel autofill=\{autofill\} rows=\{visibleRows\} compact onRaceEvent=\{openRaceEvent\} onOpenPick=/);
});

test('rejections: the week, one day (also from the ghost chip), restore, and the board highlights', () => {
  assert.match(panel, /autofill\.rejectWeeks\(\[card\.athleteId\]\)/);
  assert.match(panel, /autofill\.rejectWeeks\(selected\)/);
  assert.match(panel, /autofill\.rejectDay\(card\.athleteId, date\)/);
  assert.match(panel, /autofill\.restoreRejections\(card\.athleteId\)/);
  assert.match(board, /data-testid="ghost-reject"/);
  assert.match(board, /autofill\.rejectDay\(cell\.athleteId, cell\.date\)/);
  assert.match(board, /pointAtCard\(cell\.athleteId\)/);
  assert.match(board, /onHoverAthlete=\{setHoveredAthleteId\}/);
  assert.match(hook, /saveWeekAutofillSettings/);
});

test('a gap under 5 km: the row offers to lengthen one run, a content edit that also updates the watch, with Undo', () => {
  assert.match(parts, /data-testid=\{extension \? 'approve-extension' : 'approve-row'\}/);
  assert.match(parts, /t\('updated on the watch too'\)/);
  assert.match(hook, /updateAssignmentContent\(before\.assignedWorkoutId, extensionContentPayload\(assignmentContentPayload\(before, owner\), extension\)\)/);
  assert.match(hook, /await restoreRuns\(extended\)/);
  // Approve-all never touches a watch workout: extensions are approved on their own row (only suggestions and race plans).
  assert.match(read('src/app/components/coach-board/week-autofill-view.ts'), /results\.filter\(hasApprovable\)/);
});

test('the phone approves per athlete and opens the suggestions next to the Garmin send', () => {
  assert.match(dayFirst, /<AthleteWeekSummary/);
  assert.match(parts, /\{extension \? t\('Extend'\) : t\('Approve'\)\}/);
  assert.match(board, /footer=\{\(\s*<div className="flex w-full min-w-0 items-center gap-2" data-testid="day-first-actions">[\s\S]*data-testid="open-suggestions-sheet"[\s\S]*<GarminBulkSend/);
});

test('the toggle is remembered in localStorage inside try/catch and lives in the menu', () => {
  assert.match(hook, /SHOW_SUGGESTIONS_KEY = 'runningapp\.board\.showSuggestions'/);
  assert.match(hook, /try \{\s*return globalThis\.localStorage\?\.getItem/);
  assert.match(hook, /try \{\s*globalThis\.localStorage\?\.setItem/);
  assert.match(board, /key: 'autofill-toggle', label: t\('Show suggestions'\), pressed: autofill\.active/);
});

test('rest days: a per-week rest from the cell menu, a hatched cell and a cancel', () => {
  assert.match(board, /onSelect=\{\(\) => void toggleRestDay\(cellMenu\.athleteId, cellMenu\.date, true\)\} data-testid="board-cell-rest-day"/);
  assert.match(board, /t\('Rest day this week'\)/);
  assert.match(hook, /restDaysThisWeek: next/);
  assert.match(parts, /g-rest-block/);
  assert.match(parts, /t\('Cancel rest day'\)/);
});

test('the weekly targets sheet: one xl BottomSheet with the table, quick actions, week choice and one save', () => {
  assert.match(sheet, /<BottomSheet[\s\S]*size="xl"/);
  assert.match(sheet, /saveWeekAutofillSettings\(\{ clubId, coachEmail, weekStart, items \}\)/);
  assert.match(sheet, /t\('Same as last week'\)/);
  assert.match(sheet, /\+5%/);
  assert.match(sheet, /-10%/);
  assert.match(sheet, /t\('Apply to the group'\)/);
  assert.match(sheet, /t\('Continues from the previous week'\)/);
  assert.match(sheet, /<SegmentedControl<AutofillEasyMode>/);
  assert.match(board, /data-testid="weekly-targets-button"/);
  assert.match(board, /key: 'weekly-targets'/);
  assert.doesNotMatch(sheet, /<select[\s>]/);
});

test('the new markup uses logical CSS only and no native select or local card', () => {
  for (const [name, source] of Object.entries(newFiles)) {
    assert.doesNotMatch(source, /\b(?:ml|mr|pl|pr|left|right)-(?:\d|\[|auto)/, `${name} uses a physical side class`);
    assert.doesNotMatch(source, /rounded-xl border bg-white\/5/, `${name} has a local card`);
  }
});
