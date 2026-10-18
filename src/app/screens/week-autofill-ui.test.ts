import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

const board = read('src/app/components/coach-board/CoachBoard.tsx');
const dayFirst = read('src/app/components/coach-board/DayFirstView.tsx');
const parts = read('src/app/components/coach-board/WeekAutofillParts.tsx');
const sheet = read('src/app/components/coach-board/WeeklyTargetsSheet.tsx');
const hook = read('src/app/components/coach-board/useWeekAutofill.ts');
const coach = read('src/app/api/coach.ts');
const newFiles = { parts, sheet, hook, view: read('src/app/components/coach-board/week-autofill-view.ts') };

test('the API wrappers use the contract endpoints and the optional weekStart', () => {
  assert.match(coach, /apiClient\.get<WeekAutofillContextResponse>\('\/api\/coach\/week-autofill\/context'/);
  assert.match(coach, /apiClient\.put<WeekAutofillContextResponse>\('\/api\/coach\/week-autofill\/settings'/);
  assert.match(coach, /apiClient\.post<WeekAutofillApplyResponse>\('\/api\/coach\/week-autofill\/apply'/);
  assert.match(coach, /getAthleteWeeklyRunningTarget\(athleteId: string, weekStart\?: string\)/);
  assert.match(coach, /updateAthleteWeeklyRunningTarget\(athleteId: string, targetKm: number, weekStart\?: string\)/);
  assert.match(read('src/app/api/planning-contracts.ts'), /origin\?: string \| null;/);
});

test('the board loads the week context, shows ghost chips and recomputes on every change', () => {
  assert.match(board, /useWeekAutofill\(\{/);
  assert.match(hook, /getWeekAutofillContext\(\{ \.\.\.owner, weekStart \}\)/);
  assert.match(hook, /const results = useMemo\(/);
  assert.match(hook, /computeWeekAutofill\(\{/);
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
  assert.match(board, /autofill\.moveSuggestion\(result\.athleteId, result\.fromDate, result\.toDate\)/);
  assert.match(read('src/app/components/coach-board/board-drop.ts'), /kind: 'ghost'/);
});

test('approval: per row, per group or all, one call, a toast with Undo through the batch cancel', () => {
  assert.match(board, /autofill\.approve\(\[row\.athleteId\]\)/);
  assert.match(board, /autofill\.approve\(autofillSummary\.approvable\.map/);
  assert.match(board, /groupScope=\{Boolean\(groupId\)\}/);
  assert.match(parts, /t\('Approve group'\) : t\('Approve all suggestions'\)/);
  assert.match(parts, /t\('Cancel suggestions'\)/);
  assert.match(hook, /await applyWeekAutofill\(\{/);
  assert.match(hook, /replaceAssignmentIds: replaceAssignmentIds\.length > 0 \? replaceAssignmentIds : undefined/);
  assert.match(hook, /await cancelAssignmentBatch\(\{ \.\.\.owner, assignmentBatchId: batchId \}\)/);
  assert.match(hook, /if \(batchId\) await undoApproval\(batchId, createdIds\)/);
  // The bar is a GlassCard, and a warned athlete is left out of approve-all.
  assert.match(parts, /<GlassCard[\s\S]*data-testid="approve-bar"/);
  assert.match(read('src/app/components/coach-board/week-autofill-view.ts'), /warnings\.length === 0/);
});

test('a gap under 5 km: the row offers to lengthen one run, a content edit that also updates the watch, with Undo', () => {
  assert.match(parts, /data-testid="extension-row"/);
  assert.match(parts, /t\('updated on the watch too'\)/);
  assert.match(hook, /updateAssignmentContent\(before\.assignedWorkoutId, extensionContentPayload\(assignmentContentPayload\(before, owner\), extension\)\)/);
  assert.match(hook, /await restoreRuns\(extended\)/);
  // Approve-all never touches a watch workout: extensions are approved on their own row.
  assert.match(read('src/app/components/coach-board/week-autofill-view.ts'), /results\.filter\(\(item\) => item\.suggestions\.length > 0\)/);
});

test('the phone approves per athlete and for all next to the Garmin send', () => {
  assert.match(dayFirst, /<AthleteWeekSummary\s+compact/);
  assert.match(parts, /compact \? t\('Approve week'\) : t\('Approve'\)/);
  assert.match(board, /footer=\{\(\s*<div className="flex w-full min-w-0 flex-col gap-2">[\s\S]*<GarminBulkSend/);
  assert.match(dayFirst, /data-testid="day-ghosts"/);
});

test('the toggle is remembered in localStorage inside try/catch and lives in the menu', () => {
  assert.match(hook, /SHOW_SUGGESTIONS_KEY = 'runningapp\.board\.showSuggestions'/);
  assert.match(hook, /try \{\s*return globalThis\.localStorage\?\.getItem/);
  assert.match(hook, /try \{\s*globalThis\.localStorage\?\.setItem/);
  assert.match(board, /key: 'autofill-toggle', label: t\('Show suggestions'\), pressed: autofill\.active/);
});

test('rest days: a per-week rest from the cell picker, a hatched cell and a cancel', () => {
  assert.match(board, /onRestDay=\{picker\?\.kind === 'place'/);
  assert.match(read('src/app/components/coach-board/WorkoutPickerSheet.tsx'), /t\('Rest day this week'\)/);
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
