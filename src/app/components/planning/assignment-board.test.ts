import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDaysIso,
  assignmentBoardKey,
  buildAssignmentBoard,
  buildWeekDays,
  describeBoardDay,
  findUniformBatchIds,
  formatWeekRange,
  resolveBoardCardMove,
  startOfIsoWeek,
  summarizeAssignmentExecution,
  todayIsoDate,
  type BoardAssignment,
} from './assignment-board.ts';

function assignment(partial: Partial<BoardAssignment>): BoardAssignment {
  return {
    assignedWorkoutId: partial.assignedWorkoutId ?? Math.random().toString(36).slice(2),
    athleteId: 'a1',
    scheduledDate: '2026-10-15',
    name: 'Tempo',
    ...partial,
  };
}

test('week maths works on yyyy-MM-dd strings', () => {
  assert.equal(startOfIsoWeek('2026-10-15'), '2026-10-12');
  assert.equal(startOfIsoWeek('2026-10-12'), '2026-10-12');
  assert.equal(startOfIsoWeek('2026-10-18'), '2026-10-12');
  assert.equal(startOfIsoWeek('2026-11-01T08:00:00Z'), '2026-10-26');
  assert.equal(addDaysIso('2026-12-30', 3), '2027-01-02');
  assert.equal(addDaysIso('not-a-date', 3), 'not-a-date');
  assert.deepEqual(buildWeekDays('2026-10-12'), [
    '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18',
  ]);
  assert.equal(todayIsoDate(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
});

test('batches share one card key per workout and day, single assignments get their own', () => {
  assert.equal(assignmentBoardKey({ assignedWorkoutId: 'x', assignmentBatchId: 'b', isMultiAthleteBatch: true }), 'batch:b');
  assert.equal(assignmentBoardKey({ assignedWorkoutId: 'x', assignmentBatchId: 'b', isMultiAthleteBatch: false }), 'single:x');
  assert.equal(assignmentBoardKey({ assignedWorkoutId: 'x', assignmentBatchId: '', isMultiAthleteBatch: true }), 'single:x');
  // A copied week is one batch: its workouts and days stay separate cards.
  const copy = { assignmentBatchId: 'c', isMultiAthleteBatch: true };
  assert.equal(
    assignmentBoardKey({ ...copy, assignedWorkoutId: '1', plannedWorkoutId: 'p1', scheduledDate: '2026-10-19T00:00:00Z' }),
    'batch:c:p1:2026-10-19',
  );
  assert.notEqual(
    assignmentBoardKey({ ...copy, assignedWorkoutId: '1', plannedWorkoutId: 'p1', scheduledDate: '2026-10-19' }),
    assignmentBoardKey({ ...copy, assignedWorkoutId: '2', plannedWorkoutId: 'p2', scheduledDate: '2026-10-19' }),
  );
  assert.equal(
    assignmentBoardKey({ ...copy, assignedWorkoutId: '1', plannedWorkoutId: 'p1', scheduledDate: '2026-10-19' }),
    assignmentBoardKey({ ...copy, assignedWorkoutId: '2', plannedWorkoutId: 'p1', scheduledDate: '2026-10-19' }),
  );
});

test('"Move to…" on a board card moves the workout, or the whole batch of one workout on one day', () => {
  const assigned = (partial: Partial<BoardAssignment & { status: string }>) => ({ ...assignment(partial), status: 'assigned', ...partial });
  const single = assigned({ assignedWorkoutId: 's1' });
  assert.deepEqual(resolveBoardCardMove({ items: [single] }, new Set()), { kind: 'single', assignment: single });

  const batch = [
    assigned({ assignedWorkoutId: 'b1', assignmentBatchId: 'g', isMultiAthleteBatch: true, plannedWorkoutId: 'p1' }),
    assigned({ assignedWorkoutId: 'b2', assignmentBatchId: 'g', isMultiAthleteBatch: true, plannedWorkoutId: 'p1', athleteId: 'a2' }),
  ];
  assert.deepEqual(resolveBoardCardMove({ items: batch }, new Set(['g'])), { kind: 'batch', assignment: batch[0] });
  // A copied week's mixed batch, a finished item or an empty card: nothing to move from the card.
  assert.equal(resolveBoardCardMove({ items: batch }, new Set()), null);
  assert.equal(resolveBoardCardMove({ items: [batch[0], { ...batch[1], status: 'completed' }] }, new Set(['g'])), null);
  assert.equal(resolveBoardCardMove({ items: [{ ...single, status: 'cancelled' }] }, new Set()), null);
  assert.equal(resolveBoardCardMove({ items: [] }, new Set()), null);
  assert.equal(resolveBoardCardMove({ items: [batch[0], { ...batch[1], assignmentBatchId: 'other' }] }, new Set(['g', 'other'])), null);
});

test('only batches of one workout on one day act "for all athletes"', () => {
  const uniform = findUniformBatchIds([
    { assignmentBatchId: 'group', isMultiAthleteBatch: true, plannedWorkoutId: 'p1', scheduledDate: '2026-10-15' },
    { assignmentBatchId: 'group', isMultiAthleteBatch: true, plannedWorkoutId: 'p1', scheduledDate: '2026-10-15' },
    { assignmentBatchId: 'copy', isMultiAthleteBatch: true, plannedWorkoutId: 'p1', scheduledDate: '2026-10-19' },
    { assignmentBatchId: 'copy', isMultiAthleteBatch: true, plannedWorkoutId: 'p2', scheduledDate: '2026-10-21' },
    { assignmentBatchId: 'moved', isMultiAthleteBatch: true, plannedWorkoutId: 'p3', scheduledDate: '2026-10-15' },
    { assignmentBatchId: 'moved', isMultiAthleteBatch: true, plannedWorkoutId: 'p3', scheduledDate: '2026-10-16' },
    { assignmentBatchId: 'solo', isMultiAthleteBatch: false, plannedWorkoutId: 'p4', scheduledDate: '2026-10-15' },
  ]);
  assert.deepEqual([...uniform], ['group']);
});

test('execution summary labels follow backend executionStatus', () => {
  const s = (statuses: Array<string | undefined>) =>
    summarizeAssignmentExecution(statuses.map((executionStatus) => ({ executionStatus })));

  assert.equal(s([]).label, 'No athletes');
  assert.deepEqual([s(['completed', 'completed', 'planned']).label, s(['completed', 'completed', 'planned']).tone], ['2/3 done', 'actual']);
  assert.deepEqual([s(['completed', 'partial', 'missed']).label, s(['completed', 'partial']).tone], ['2/3 done', 'actual']);
  assert.deepEqual([s(['missed', 'planned']).label, s(['missed']).tone], ['1/2 missed', 'missed']);
  assert.equal(s(['missed']).label, 'Missed');
  assert.deepEqual([s(['planned', 'planned']).label, s(['planned']).tone], ['Scheduled', 'planned']);
  assert.deepEqual([s(['cancelled', 'cancelled']).label, s(['cancelled']).tone], ['Cancelled', 'neutral']);
  // cancelled athletes do not count towards the denominator
  assert.equal(s(['completed', 'cancelled', 'planned']).label, '1/2 done');
  // an older backend without executionStatus reads as scheduled, never derived from dates
  const legacy = s([undefined, 'Completed ']);
  assert.equal(legacy.unknown, 1);
  assert.equal(legacy.counts.completed, 1);
});

test('average compliance uses only items that carry a score', () => {
  const summary = summarizeAssignmentExecution([
    { executionStatus: 'completed', compliance: { scorePercent: 90 } },
    { executionStatus: 'partial', compliance: { scorePercent: 71 } },
    { executionStatus: 'planned', compliance: null },
  ]);
  assert.equal(summary.averageCompliancePercent, 81);
  assert.equal(summarizeAssignmentExecution([{ executionStatus: 'planned' }]).averageCompliancePercent, null);
});

test('board groups the week by day and batch, ignoring other weeks', () => {
  const items = [
    assignment({ assignedWorkoutId: '1', assignmentBatchId: 'b1', isMultiAthleteBatch: true, athleteId: 'a1', groupId: 'g1' }),
    assignment({ assignedWorkoutId: '2', assignmentBatchId: 'b1', isMultiAthleteBatch: true, athleteId: 'a2', groupId: 'g1' }),
    assignment({ assignedWorkoutId: '3', name: 'Easy', scheduledDate: '2026-10-15' }),
    assignment({ assignedWorkoutId: '4', name: 'Long', scheduledDate: '2026-10-18' }),
    assignment({ assignedWorkoutId: '5', name: 'Next week', scheduledDate: '2026-10-19' }),
  ];
  const board = buildAssignmentBoard(items, '2026-10-12');
  assert.equal(board.length, 7);
  assert.equal(board[3].date, '2026-10-15');
  assert.deepEqual(board[3].groups.map((group) => [group.key, group.items.length, group.groupId]), [
    ['batch:b1:2026-10-15', 2, 'g1'],
    ['single:3', 1, null],
  ]);
  assert.deepEqual(board[6].groups.map((group) => group.name), ['Long']);
  assert.equal(board.flatMap((day) => day.groups).length, 3);
});

test('day and week labels are locale-independent', () => {
  assert.deepEqual(describeBoardDay('2026-10-15'), { weekday: 'Thu', day: 15, month: 'Oct', dayMonth: '15/10' });
  assert.equal(describeBoardDay('nope'), null);
  assert.equal(formatWeekRange('2026-10-12'), 'Oct 12 – 18');
  assert.equal(formatWeekRange('2026-09-28'), 'Sep 28 – Oct 4');
});

test('board day keys come from the UTC fields, not toISOString()', async () => {
  const { toIsoDate } = await import('./assignment-board.ts');
  const { readFileSync } = await import('node:fs');
  assert.equal(toIsoDate(new Date(Date.UTC(2026, 9, 15))), '2026-10-15');
  assert.equal(toIsoDate(new Date(Date.UTC(2026, 11, 31, 23, 59))), '2026-12-31');
  for (const file of ['assignment-board.ts', 'schedule-weeks.ts']) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /toISOString\(\)\.slice\(0, 10\)/, file);
  }
});
