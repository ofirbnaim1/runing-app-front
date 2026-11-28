import assert from 'node:assert/strict';
import test from 'node:test';
import { boardShownDate, borrowedDoneWorkouts, buildCoachBoard, type CoachBoardAssignment } from './board-grid.ts';

// A done workout shows on the day it was run and leaves a "moved to" trace on its planned day (2026-11-28, Chen).

const WEEK = '2026-11-22'; // a Sunday
const athletes = [{ athleteId: 'chen', name: 'Chen' }];

function item(id: string, scheduledDate: string, extra: Partial<CoachBoardAssignment> = {}): CoachBoardAssignment {
  return { assignedWorkoutId: id, athleteId: 'chen', scheduledDate, name: `Run ${id}`, status: 'assigned', createdAt: `2026-11-20T00:00:0${id.length}Z`, ...extra };
}

const cell = (board: ReturnType<typeof buildCoachBoard>, date: string) => board.rows[0].cells.find((c) => c.date === date)!;

test('Chen: the Saturday EASY run on Friday sits on Friday, Saturday keeps a trace', () => {
  const easy = item('easy', '2026-11-28', { status: 'completed', executionStatus: 'completed', garminActivityId: 'g1', completedOnDate: '2026-11-27' });
  const board = buildCoachBoard(athletes, [easy], WEEK);
  assert.deepEqual(cell(board, '2026-11-27').chips.map((c) => c.id), ['easy']);
  assert.equal(cell(board, '2026-11-27').chips[0].plannedDate, '2026-11-28');
  assert.equal(cell(board, '2026-11-28').chips.length, 0);
  assert.deepEqual(cell(board, '2026-11-28').moved.map((c) => c.id), ['easy']);
  assert.equal(board.rows[0].count, 1);
});

test('a missed or not linked workout stays on its planned day, no trace', () => {
  const missed = item('m', '2026-11-24', { executionStatus: 'missed', completedOnDate: '2026-11-25' });
  const board = buildCoachBoard(athletes, [missed], WEEK);
  assert.deepEqual(cell(board, '2026-11-24').chips.map((c) => c.id), ['m']);
  assert.ok(board.rows[0].cells.every((c) => c.moved.length === 0));
  assert.equal(boardShownDate({ scheduledDate: '2026-11-24', garminActivityId: 'g', completedOnDate: 'bad' }), '2026-11-24');
});

test('a run on the planned day has no trace', () => {
  const done = item('d', '2026-11-25', { garminActivityId: 'g', completedOnDate: '2026-11-25' });
  const board = buildCoachBoard(athletes, [done], WEEK);
  assert.equal(cell(board, '2026-11-25').chips.length, 1);
  assert.ok(board.rows[0].cells.every((c) => c.moved.length === 0));
});

test('across weeks: run this week, planned next week, counts in the week it was run', () => {
  const nextSunday = item('n', '2026-11-29', { garminActivityId: 'g', completedOnDate: '2026-11-28' });
  const plannedHere = item('h', '2026-11-26');
  const borrowed = borrowedDoneWorkouts([nextSunday, plannedHere, item('x', '2026-12-01', { garminActivityId: 'g2', completedOnDate: '2026-12-01' })], WEEK);
  assert.deepEqual(borrowed.map((b) => b.assignedWorkoutId), ['n']);
  const board = buildCoachBoard(athletes, [plannedHere], WEEK, borrowed);
  assert.deepEqual(cell(board, '2026-11-28').chips.map((c) => c.id), ['n']);
  assert.equal(board.rows[0].count, 2);

  // The planned week shows only the trace.
  const next = buildCoachBoard(athletes, [nextSunday], '2026-11-29');
  assert.equal(next.rows[0].count, 0);
  assert.deepEqual(cell(next, '2026-11-29').moved.map((c) => c.id), ['n']);
});

test('the same workout in both lists shows once', () => {
  const done = item('d', '2026-11-28', { garminActivityId: 'g', completedOnDate: '2026-11-27' });
  const board = buildCoachBoard(athletes, [done], WEEK, [done]);
  assert.equal(cell(board, '2026-11-27').chips.length, 1);
});
