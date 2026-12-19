import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_SHIFT_DAYS,
  buildDeleteRequest,
  buildShiftRequest,
  buildUndoRequest,
  canConfirmRange,
  clampShiftDays,
  describeGarminNote,
  describePreview,
  describeRangeResult,
  describeRangeSpan,
  describeRangeUndo,
  describeShiftDays,
  isDayInSelection,
  rangeLength,
  resolveRangeScope,
  toggleRangeDay,
  validateRange,
} from './range-ops.ts';

const owner = { clubId: 'club-1', coachEmail: 'coach@example.com' };

test('tapping day headers picks a range: first day, last day, then start over', () => {
  let selection = toggleRangeDay(null, '2026-10-14');
  assert.deepEqual(selection, { start: '2026-10-14', end: '2026-10-14' });
  // The second tap ends the range, in either direction.
  assert.deepEqual(toggleRangeDay(selection, '2026-10-17'), { start: '2026-10-14', end: '2026-10-17' });
  assert.deepEqual(toggleRangeDay(selection, '2026-10-12'), { start: '2026-10-12', end: '2026-10-14' });
  // Tapping the same single day clears it; tapping again after a full range starts a new one.
  assert.equal(toggleRangeDay(selection, '2026-10-14'), null);
  selection = toggleRangeDay(selection, '2026-10-17');
  assert.deepEqual(toggleRangeDay(selection, '2026-10-20'), { start: '2026-10-20', end: '2026-10-20' });
  assert.equal(isDayInSelection(selection, '2026-10-15'), true);
  assert.equal(isDayInSelection(selection, '2026-10-18'), false);
  assert.equal(isDayInSelection(null, '2026-10-15'), false);
});

test('a range is valid within 8 weeks and in order', () => {
  assert.equal(validateRange('2026-10-11', '2026-10-17'), '');
  assert.equal(validateRange('2026-10-11', '2026-10-11'), '');
  assert.equal(rangeLength('2026-10-11', '2026-12-05'), 56);
  assert.equal(validateRange('2026-10-11', '2026-12-05'), '');
  assert.match(validateRange('2026-10-11', '2026-12-06'), /at most 8 weeks/);
  assert.match(validateRange('2026-10-17', '2026-10-11'), /cannot be before/);
  assert.match(validateRange('', '2026-10-11'), /first and the last day/);
  assert.match(validateRange('x', 'y'), /first and the last day/);
});

test('days to shift are whole numbers within a limit, described in words', () => {
  assert.equal(clampShiftDays(3.9), 3);
  assert.equal(clampShiftDays(-400), -MAX_SHIFT_DAYS);
  assert.equal(clampShiftDays(400), MAX_SHIFT_DAYS);
  assert.equal(clampShiftDays(Number.NaN), 0);
  assert.equal(describeShiftDays(2), '2 days later');
  assert.equal(describeShiftDays(1), '1 day later');
  assert.equal(describeShiftDays(-3), '3 days earlier');
  assert.equal(describeShiftDays(0), '');
});

test('the span reads as one day, a range in a month, or across months', () => {
  assert.equal(describeRangeSpan('2026-10-12', '2026-10-18'), 'Oct 12 – 18');
  assert.equal(describeRangeSpan('2026-10-28', '2026-11-03'), 'Oct 28 – Nov 3');
  assert.match(describeRangeSpan('2026-10-14', '2026-10-14'), /Oct 14/);
  assert.equal(describeRangeSpan('', ''), '');
});

test('the filter scopes the request to one athlete or a group; otherwise the whole club', () => {
  assert.deepEqual(resolveRangeScope('filter', { athleteId: 'a1', groupId: 'g1' }), { athleteIds: ['a1'] });
  assert.deepEqual(resolveRangeScope('filter', { groupId: 'g1' }), { groupId: 'g1' });
  assert.deepEqual(resolveRangeScope('filter', {}), {});
  assert.deepEqual(resolveRangeScope('club', { athleteId: 'a1' }), {});
  // The board's name search scopes it too, as in copy week (2026-12-19).
  assert.deepEqual(resolveRangeScope('filter', { groupId: 'g1', searchAthleteIds: ['a', 'b'] }), { athleteIds: ['a', 'b'] });
  assert.deepEqual(resolveRangeScope('filter', { searchAthleteIds: ['chen'] }), { athleteIds: ['chen'] });

  assert.deepEqual(
    buildShiftRequest({ owner, from: '2026-10-12', to: '2026-10-18', days: 7.4, scope: 'filter', filter: { athleteId: 'a1' } }),
    { clubId: 'club-1', coachEmail: 'coach@example.com', from: '2026-10-12', to: '2026-10-18', days: 7, athleteIds: ['a1'] },
  );
  assert.deepEqual(
    buildDeleteRequest({ owner, from: '2026-10-12', to: '2026-10-18', scope: 'club', filter: { groupId: 'g1' } }),
    { clubId: 'club-1', coachEmail: 'coach@example.com', from: '2026-10-12', to: '2026-10-18' },
  );
});

test('the preview says what moves and what stays', () => {
  assert.equal(
    describePreview('shift', { affectedCount: 3, skippedCompletedCount: 1, skippedConflictCount: 0 }),
    '3 workouts will move · 1 completed stays in place',
  );
  assert.equal(
    describePreview('delete', { affectedCount: 1, skippedCompletedCount: 0, skippedConflictCount: 0 }),
    '1 workout will be deleted',
  );
  assert.equal(
    describePreview('shift', { affectedCount: 0, skippedCompletedCount: 2, skippedConflictCount: 1 }),
    'No workouts to move in these days · 2 completed stay in place · 1 stays because that day already has it',
  );
  assert.equal(describePreview('delete', { affectedCount: 0, skippedCompletedCount: 0, skippedConflictCount: 0 }), 'No workouts to delete in these days');
});

test('confirm needs something to change, and a shift needs days', () => {
  assert.equal(canConfirmRange(null, 2, 'shift'), false);
  assert.equal(canConfirmRange({ affectedCount: 0 }, 2, 'shift'), false);
  assert.equal(canConfirmRange({ affectedCount: 2 }, 0, 'shift'), false);
  assert.equal(canConfirmRange({ affectedCount: 2 }, 2, 'shift'), true);
  assert.equal(canConfirmRange({ affectedCount: 2 }, 0, 'delete'), true);
});

test('the result line and the undo line', () => {
  assert.equal(describeRangeResult('shift', 2, { affectedCount: 3, failedCount: 0, skippedCompletedCount: 1 }), 'Moved 3 workouts 2 days later');
  assert.equal(describeRangeResult('shift', -7, { affectedCount: 1, failedCount: 1, skippedCompletedCount: 0 }), 'Moved 1 workout 7 days earlier · 1 could not be changed');
  assert.equal(describeRangeResult('delete', 0, { affectedCount: 4, failedCount: 0, skippedCompletedCount: 0 }), 'Deleted 4 workouts');
  assert.equal(describeRangeUndo({ operation: 'shift', restoredCount: 3, failedCount: 0 }), 'Moved 3 workouts back');
  assert.equal(describeRangeUndo({ operation: 'delete', restoredCount: 1, failedCount: 2 }), 'Restored 1 workout · 2 could not be changed');
});

test('undo sends back the server body for the same club and coach, and only when there is one', () => {
  assert.equal(buildUndoRequest(owner, { undo: null }), null);
  assert.equal(buildUndoRequest(owner, { undo: { operation: 'shift', items: [] } }), null);
  const items = [{ assignedWorkoutId: 'w1', athleteId: 'a1', scheduledDate: '2026-10-12' }];
  assert.deepEqual(buildUndoRequest(owner, { undo: { operation: 'delete', items } }), {
    clubId: 'club-1',
    coachEmail: 'coach@example.com',
    operation: 'delete',
    items,
  });
});

test('delete notes how many workouts are on a watch', () => {
  assert.equal(describeGarminNote({ items: [{ wasOnGarmin: false }] as never }), '');
  assert.equal(describeGarminNote({ items: [{ wasOnGarmin: true }, { wasOnGarmin: false }] as never }), '1 is on the athlete’s Garmin and will be updated there');
  assert.equal(describeGarminNote({ items: [{ wasOnGarmin: true }, { wasOnGarmin: true }] as never }), '2 are on athletes’ Garmin and will be updated there');
});
