import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('the week board uses Sunday-start weeks, like copy week and the coach hub', () => {
  const scheduled = read('src/app/screens/PlanningAssignments.tsx');

  assert.equal(scheduled.includes('startOfIsoWeek'), false);
  // `?week=` (the board button opening the assign tab) picks the week; else `?date=`'s week (the race-day plan link); else this week.
  assert.match(scheduled, /return startOfWeek\(.*\? week : dateParam \?\? todayIsoDate\(\)\);/);
  assert.match(scheduled, /onWeekChange=\{\(next\) => \{ setWeekStart\(next\); setSelectedDate\(pickSelectedDate\(next, today\)\); \}\}/);
});

test('"Copy this week to…" copies the visible week, next week by default, with the filter or the whole club', () => {
  const scheduled = read('src/app/screens/PlanningAssignments.tsx');

  // The board's ⋯ menu carries "Copy week".
  assert.match(scheduled, /key: 'copy', label: t\('Copy week'\), icon: <CopyPlus aria-hidden="true" \/>, onSelect: openCopyDialog/);
  assert.match(scheduled, /setCopyTargetWeek\(defaultCopyTarget\(weekStart\)\)/);
  assert.match(scheduled, /setCopyScope\(copyFilterScope \? 'filter' : 'club'\)/);
  assert.match(scheduled, /copyAssignmentWeek\(buildCopyWeekRequest\(\{\s*owner: \{ clubId, coachEmail \},\s*sourceWeekStart: weekStart,\s*targetWeekStart: copyTargetWeek,\s*scope: copyScope,\s*filter: withSearchPicks\(weekActionFilter, copyPicked\),/);
  // 2026-12-19: the board's name search scopes copy week and select range (the coach searched one athlete
  // and the dialog said "Everyone in the club").
  assert.match(scheduled, /const weekActionFilter = \{ athleteId: filters\.athleteId, groupId: filters\.groupId, searchAthleteIds \};/);
  assert.match(scheduled, /onSearchAthletesChange=\{setSearchAthleteIds\}/);
  assert.match(scheduled, /filter=\{weekActionFilter\}\s+filterLabel=\{filterScopeLabel\}/);
  // Two athletes with the same name: a checkbox each (email under the name), only the checked ones are copied.
  assert.match(scheduled, /filter: withSearchPicks\(weekActionFilter, copyPicked\)/);
  assert.match(scheduled, /disabled=\{copying \|\| copyPicksMissing\}/);
  assert.match(scheduled, /<SearchAthletePicks athletes=\{searchPicks\} picked=\{copyPicked\}/);
  assert.match(scheduled, /searchPicks=\{searchPicks\}/);
  const range = read('src/app/components/planning/RangeOpsDialog.tsx');
  assert.match(range, /const filter = withSearchPicks\(pageFilter, picked\);/);
  assert.match(range, /<SearchAthletePicks athletes=\{searchPicks\} picked=\{picked\}/);
  const board = read('src/app/components/coach-board/CoachBoard.tsx');
  assert.match(board, /onSearchAthletesChange\?\.\(searchedIdsKey === null \? null : searchedIdsKey\.split\('\\n'\)\.filter\(Boolean\)\)/);
  assert.match(scheduled, /Copies \{range\} to another week\. Copies are not sent to Garmin\./);
  assert.match(scheduled, /\{ value: 'club', label: t\('Whole club'\) \}/);
  // Scope choices are 48px radio rows that wrap long names.
  assert.match(scheduled, /name="copy-week-scope"/);
  assert.match(scheduled, /className=\{`flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-g-md border/);
  // Week stepper buttons are 44px icon buttons.
  assert.match(scheduled, /className="g-icon-btn"\s+aria-label=\{t\('Earlier week'\)\}/);
  assert.match(scheduled, /className="g-icon-btn"\s+aria-label=\{t\('Later week'\)\}/);
  // Server validation (not a Sunday, same week, over 500) shows in the dialog.
  assert.match(scheduled, /setCopyError\(toApiError\(err\)\.message\)/);
  // A group filter exists so "the current filter" can be a group.
  // The query (group filter included) is built by buildAssignmentsQuery, tested in coach-board.test.ts.
  assert.match(scheduled, /listCoachAssignments\(buildAssignmentsQuery\(clubId, view, nextFilters, weekStart\)\)/);
  assert.match(scheduled, /<option value=\"\">\{t\('All groups'\)\}<\/option>/);
});

test('the copy result says what happened and Undo cancels the new batch', () => {
  const scheduled = read('src/app/screens/PlanningAssignments.tsx');

  assert.match(scheduled, /data-testid="copy-week-result"/);
  assert.match(scheduled, /message: describeCopyWeekResult\(response\)/);
  assert.match(scheduled, /canUndo: canUndoCopyWeek\(response\)/);
  assert.match(scheduled, /cancelAssignmentBatch\(\{ clubId, coachEmail, assignmentBatchId: copyResult\.assignmentBatchId \}\)/);
  assert.match(scheduled, /message: describeCopyUndo\(response\), canUndo: false, undone: true/);
  assert.match(scheduled, /\{undoingCopy \? t\('Undoing\.\.\.'\) : t\('Undo'\)\}/);
  assert.match(scheduled, /t\('Show that week'\)/);
});

test('"for all athletes" actions only appear on a batch of one workout on one day', () => {
  const scheduled = read('src/app/screens/PlanningAssignments.tsx');

  assert.match(scheduled, /const uniformBatchIds = useMemo\(\(\) => findUniformBatchIds\(sortedAssignments\), \[sortedAssignments\]\)/);
  assert.match(scheduled, /const canRescheduleBatch = isAssigned && isUniformBatch;/);
  assert.match(scheduled, /const canCancelBatch = canCancelSingle && isUniformBatch;/);
});
