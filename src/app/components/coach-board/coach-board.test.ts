import assert from 'node:assert/strict';
import test from 'node:test';
import type { AssignedWorkout } from '../../api/planning-contracts.ts';
import {
  boardCellKey,
  boardWeekRange,
  buildAssignmentsQuery,
  buildCoachBoard,
  describeChipStatus,
  filterBoardAthletes,
  isAwaitingReview,
  isPendingId,
  parseBoardCellKey,
} from './board-grid.ts';
import { mergeEasySteps, mergedRunContent } from './easy-merge.ts';
import {
  OTHER_ATHLETE_REASON,
  applyMove,
  createPendingAssignment,
  describeBoardChange,
  describeDropPreview,
  describeUndone,
  removeAssignments,
  replaceAssignment,
  resolveBoardDrop,
  resolvePending,
  rollbackMove,
  type DragPayload,
} from './board-drop.ts';
import { LONG_PRESS_MS, decideDragStart, edgeScrollStep } from './drag-gesture.ts';

const WEEK = '2026-10-11'; // a Sunday

type Item = {
  assignedWorkoutId: string;
  athleteId: string;
  scheduledDate: string;
  name: string;
  status?: string;
  executionStatus?: string | null;
  isKeySession?: boolean;
  plannedWorkoutId?: string;
  createdAt?: string;
};

function item(id: string, athleteId: string, date: string, extra: Partial<Item> = {}): Item {
  return { assignedWorkoutId: id, athleteId, scheduledDate: date, name: `Run ${id}`, status: 'assigned', createdAt: `2026-10-01T00:00:0${id.length}Z`, ...extra };
}

const athletes = [
  { athleteId: 'b', name: 'Bea' },
  { athleteId: 'a', name: 'Avi' },
  { athleteId: 'c', name: 'Cal' },
];

test('the grid has a row per athlete and the 7 days of the Sunday week', () => {
  const board = buildCoachBoard(filterBoardAthletes(athletes, {}, []), [
    item('1', 'a', '2026-10-11'),
    item('2', 'a', '2026-10-13T00:00:00Z'),
    item('3', 'b', '2026-10-17'),
    item('4', 'b', '2026-10-18'), // next week
    item('5', 'a', '2026-10-13', { status: 'cancelled' }),
    item('6', 'z', '2026-10-12'), // not a row
  ], WEEK);

  assert.deepEqual(board.days, ['2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17']);
  assert.deepEqual(board.rows.map((row) => row.name), ['Avi', 'Bea', 'Cal']);
  const avi = board.rows[0];
  assert.equal(avi.count, 2);
  assert.deepEqual(avi.cells[0].chips.map((chip) => chip.id), ['1']);
  assert.deepEqual(avi.cells[2].chips.map((chip) => chip.id), ['2']);
  assert.equal(avi.cells[2].chips[0].date, '2026-10-13');
  assert.deepEqual(board.rows[1].cells[6].chips.map((chip) => chip.id), ['3']);
  assert.equal(board.rows[2].count, 0);
});

test('rows follow the group and athlete filters', () => {
  const groups = [{ groupId: 'g1', memberAthleteIds: ['c', 'a'] }];
  assert.deepEqual(filterBoardAthletes(athletes, { groupId: 'g1' }, groups).map((a) => a.athleteId), ['a', 'c']);
  assert.deepEqual(filterBoardAthletes(athletes, { groupId: 'g1', athleteId: 'c' }, groups).map((a) => a.athleteId), ['c']);
  assert.deepEqual(filterBoardAthletes(athletes, { groupId: 'missing' }, groups), []);
});

test('chips show the status as a word and a tone, plus the key-session mark', () => {
  assert.deepEqual(describeChipStatus({ executionStatus: 'completed' }), { label: 'Completed', tone: 'actual' });
  assert.deepEqual(describeChipStatus({ executionStatus: 'Partial' }), { label: 'Completed', tone: 'actual' });
  assert.deepEqual(describeChipStatus({ executionStatus: 'missed' }), { label: 'Missed', tone: 'missed' });
  assert.deepEqual(describeChipStatus({ status: 'assigned' }), { label: 'Planned', tone: 'planned' });
  const [chip] = buildCoachBoard(athletes, [item('k', 'a', WEEK, { isKeySession: true, executionStatus: 'completed', status: 'completed' })], WEEK)
    .rows.find((row) => row.athleteId === 'a')!.cells[0].chips;
  assert.equal(chip.isKey, true);
  assert.equal(chip.movable, false);
  assert.equal(chip.statusLabel, 'Completed');
});

test('the week range and cell keys', () => {
  assert.deepEqual(boardWeekRange(WEEK), { dateFrom: '2026-10-11', dateTo: '2026-10-17' });
  assert.deepEqual(parseBoardCellKey(boardCellKey('ath|1', '2026-10-12')), { athleteId: 'ath|1', date: '2026-10-12' });
  assert.equal(parseBoardCellKey('nope'), null);
  assert.equal(parseBoardCellKey(null), null);
});

const chipPayload: DragPayload = { kind: 'chip', assignmentId: '1', athleteId: 'a', fromDate: '2026-10-11', name: 'Run 1', plannedWorkoutId: 'p1' };

test('a proposal ghost moves to any day, and right on another suggestion it merges into it (2026-12-05)', () => {
  const ghost: DragPayload = { kind: 'ghost', athleteId: 'a', fromDate: '2026-10-11', name: 'EASY·8K' };
  assert.deepEqual(resolveBoardDrop(ghost, { athleteId: 'a', date: '2026-10-14', chipId: '9' }), {
    kind: 'ghost', athleteId: 'a', fromDate: '2026-10-11', toDate: '2026-10-14',
  });
  const merge = resolveBoardDrop(ghost, { athleteId: 'a', date: '2026-10-14', ghostId: 'sg:2026-10-14:easy:single' });
  assert.deepEqual(merge, { kind: 'ghost', athleteId: 'a', fromDate: '2026-10-11', toDate: '2026-10-14', intoId: 'sg:2026-10-14:easy:single' });
  assert.deepEqual(describeDropPreview(merge), describeDropPreview({ kind: 'merge', assignmentId: '1', intoId: '9', fromDate: '2026-10-11', toDate: '2026-10-14' }));
  assert.deepEqual(resolveBoardDrop(ghost, { athleteId: 'a', date: '2026-10-11', ghostId: 'sg:2026-10-11:easy:evening' }), { kind: 'none' });
});

test('a chip moves to another day of the same athlete only', () => {
  assert.deepEqual(resolveBoardDrop(chipPayload, { athleteId: 'a', date: '2026-10-14' }), {
    kind: 'move', assignmentId: '1', fromDate: '2026-10-11', toDate: '2026-10-14',
  });
  assert.deepEqual(resolveBoardDrop(chipPayload, { athleteId: 'b', date: '2026-10-14' }), { kind: 'invalid', reason: OTHER_ATHLETE_REASON });
  assert.deepEqual(resolveBoardDrop(chipPayload, { athleteId: 'a', date: '2026-10-11' }), { kind: 'none' });
  assert.deepEqual(resolveBoardDrop(chipPayload, null), { kind: 'none' });
  // Owner 2026-11-28: a day that already holds the same workout takes it too (it used to be refused).
  const loaded = [item('9', 'a', '2026-10-14', { plannedWorkoutId: 'p1' })];
  assert.equal(resolveBoardDrop(chipPayload, { athleteId: 'a', date: '2026-10-14' }, loaded).kind, 'move');
});

const easy = (id: string, date: string, value: number, unit: string, extra: Record<string, unknown> = {}) => ({
  ...item(id, 'a', date),
  workoutType: 'easy',
  resolvedSteps: [{ stepKey: 'r', stepType: 'run', advancementType: '', durationKind: unit === 'km' ? 'distance' : 'time', durationValue: value, durationUnit: unit, plannedNotes: 'vdot_easy', repeatCount: null, children: [] }],
  ...extra,
});

test('a drop on the day adds; a drop right on another easy run merges the two (owner 2026-11-28)', () => {
  const week = [easy('1', '2026-10-11', 6, 'km'), easy('2', '2026-10-14', 8, 'km'), easy('3', '2026-10-15', 40, 'minutes'), easy('4', '2026-10-16', 8, 'km', { workoutType: 'intervals' })];
  // On the day, next to the run that is there: a plain move.
  assert.equal(resolveBoardDrop(chipPayload, { athleteId: 'a', date: '2026-10-14' }, week).kind, 'move');
  // Right on the easy run: one run.
  assert.deepEqual(resolveBoardDrop(chipPayload, { athleteId: 'a', date: '2026-10-14', chipId: '2' }, week), {
    kind: 'merge', assignmentId: '1', intoId: '2', fromDate: '2026-10-11', toDate: '2026-10-14',
  });
  assert.deepEqual(describeDropPreview({ kind: 'merge', assignmentId: '1', intoId: '2', fromDate: '2026-10-11', toDate: '2026-10-14' }), { valid: true, label: 'Merge into one run' });
  // One by distance and one by time, or a quality session: no merge, the run is added to the day.
  assert.equal(resolveBoardDrop(chipPayload, { athleteId: 'a', date: '2026-10-15', chipId: '3' }, week).kind, 'move');
  assert.equal(resolveBoardDrop(chipPayload, { athleteId: 'a', date: '2026-10-16', chipId: '4' }, week).kind, 'move');
  // On itself: nothing. Two easy runs already on one day merge too.
  assert.equal(resolveBoardDrop(chipPayload, { athleteId: 'a', date: '2026-10-11', chipId: '1' }, week).kind, 'none');
  const sameDay = [easy('1', '2026-10-11', 6, 'km'), easy('5', '2026-10-11', 4, 'km')];
  assert.equal(resolveBoardDrop(chipPayload, { athleteId: 'a', date: '2026-10-11', chipId: '5' }, sameDay).kind, 'merge');
});

test('merging easy runs adds the lengths and keeps Strides once', () => {
  const strides = { stepKey: 's', stepType: 'repeat', advancementType: '', durationKind: '', durationValue: null, durationUnit: '', plannedNotes: '', repeatCount: 4, children: [] };
  const a = easy('1', '2026-10-11', 6, 'km');
  const b = easy('2', '2026-10-14', 8, 'km');
  const merged = mergedRunContent(a, b);
  assert.equal(merged?.steps[0].durationValue, 14);
  assert.equal(merged?.steps[0].durationUnit, 'km');
  assert.match(merged?.code ?? '', /^EASY·14K/);
  assert.equal(mergeEasySteps(easy('3', WEEK, 40, 'minutes').resolvedSteps, easy('4', WEEK, 30, 'minutes').resolvedSteps)?.[0].durationValue, 70);
  // Strides of the dragged run survive when the run it joins has none; never twice.
  assert.equal(mergeEasySteps(b.resolvedSteps, [...a.resolvedSteps, strides])?.length, 2);
  assert.equal(mergeEasySteps([...b.resolvedSteps, strides], [...a.resolvedSteps, strides])?.length, 2);
  // A done run, another athlete, a run with a warm-up: no merge.
  assert.equal(mergedRunContent(a, { ...b, deliveryStatus: 'completed' }), null);
  assert.equal(mergedRunContent(a, { ...b, athleteId: 'b' }), null);
  assert.equal(mergeEasySteps([{ ...a.resolvedSteps[0], stepType: 'warmup' }, ...b.resolvedSteps], a.resolvedSteps), null);
});

test('the drop preview: a move names the day, a refused drop says why', () => {
  assert.deepEqual(describeDropPreview({ kind: 'move', assignmentId: '1', fromDate: WEEK, toDate: '2026-10-12' }), { valid: true, label: 'Move to Mon, Oct 12' });
  assert.deepEqual(describeDropPreview({ kind: 'invalid', reason: 'No' }), { valid: false, label: 'No' });
});

test('an optimistic move applies, rolls back and takes the server copy', () => {
  const list = [item('1', 'a', '2026-10-11'), item('2', 'a', '2026-10-12')];
  const moved = applyMove(list, '1', '2026-10-15');
  assert.equal(moved[0].scheduledDate, '2026-10-15');
  assert.equal(list[0].scheduledDate, '2026-10-11', 'the input is not changed');
  assert.equal(rollbackMove(moved, '1', '2026-10-11')[0].scheduledDate, '2026-10-11');
  const server = { ...moved[0], name: 'Server copy' };
  assert.equal(replaceAssignment(moved, server)[0].name, 'Server copy');
});

test('a schedule drop shows a pending chip, then the created ones, or nothing on error', () => {
  const pending = createPendingAssignment({ templateId: 't1', name: 'Tempo', athleteId: 'a', date: '2026-10-13' });
  assert.equal(isPendingId(pending.assignedWorkoutId), true);
  assert.equal(typeof pending.updatedAt, 'string', 'the assignments list sorts by updatedAt while the chip is pending');
  const list = [item('1', 'a', WEEK), pending as Item, item('2', 'b', WEEK)];
  const board = buildCoachBoard(athletes, list, WEEK);
  const pendingChip = board.rows.find((row) => row.athleteId === 'a')!.cells[2].chips[0];
  assert.equal(pendingChip.pending, true);
  assert.equal(pendingChip.movable, false);
  assert.equal(pendingChip.statusLabel, 'Saving');

  const created = [item('new', 'a', '2026-10-13')];
  assert.deepEqual(resolvePending(list, pending.assignedWorkoutId, created).map((x) => x.assignedWorkoutId), ['1', 'new', '2']);
  assert.deepEqual(resolvePending(list, pending.assignedWorkoutId, []).map((x) => x.assignedWorkoutId), ['1', '2']);
  assert.deepEqual(removeAssignments(list, ['1', '2']).map((x) => x.assignedWorkoutId), [pending.assignedWorkoutId]);
});

test('the toast copy for a change and its undo', () => {
  assert.equal(describeBoardChange({ kind: 'move', assignmentId: '1', fromDate: WEEK, toDate: '2026-10-12', name: 'Tempo' }, 'Avi'), 'Moved Tempo to Mon, Oct 12.');
  assert.equal(describeBoardChange({ kind: 'schedule', assignmentIds: ['x'], name: 'Tempo' }, 'Avi'), 'Scheduled Tempo for Avi. Send it to Garmin with the button above.');
  assert.equal(describeUndone({ kind: 'move', assignmentId: '1', fromDate: WEEK, toDate: '2026-10-12', name: 'Tempo' }), 'Tempo is back on Sun, Oct 11.');
  assert.equal(describeUndone({ kind: 'schedule', assignmentIds: ['x'], name: 'Tempo' }), 'Tempo was removed.');
});

test('mouse drags after a small move; touch needs a long press and lets a scroll go', () => {
  assert.equal(decideDragStart({ pointerType: 'mouse', dx: 2, dy: 1, elapsedMs: 900 }), 'wait');
  assert.equal(decideDragStart({ pointerType: 'mouse', dx: 6, dy: 0, elapsedMs: 10 }), 'start');
  assert.equal(decideDragStart({ pointerType: 'pen', dx: 0, dy: 8, elapsedMs: 10 }), 'start');
  assert.equal(decideDragStart({ pointerType: 'touch', dx: 3, dy: 3, elapsedMs: 100 }), 'wait');
  assert.equal(decideDragStart({ pointerType: 'touch', dx: 30, dy: 0, elapsedMs: 100 }), 'cancel');
  assert.equal(decideDragStart({ pointerType: 'touch', dx: 2, dy: 0, elapsedMs: LONG_PRESS_MS }), 'start');
});

test('dragging near the board edge scrolls it sideways', () => {
  assert.ok(edgeScrollStep(10, 0, 600) < 0);
  assert.ok(edgeScrollStep(590, 0, 600) > 0);
  assert.equal(edgeScrollStep(300, 0, 600), 0);
  assert.equal(edgeScrollStep(10, 0, 80), 0);
});

test('week views load only the visible week; the list keeps its own filters', () => {
  const filters = { status: 'assigned', athleteId: '', groupId: 'g1', dateFrom: '2026-01-01', dateTo: '2026-12-31' };
  assert.deepEqual(buildAssignmentsQuery('c1', 'athletes', filters, WEEK), {
    clubId: 'c1', status: 'assigned', dateFrom: '2026-10-11', dateTo: '2026-10-17',
  });
  assert.deepEqual(buildAssignmentsQuery('c1', 'board', { ...filters, athleteId: 'a' }, WEEK), {
    clubId: 'c1', athleteId: 'a', status: 'assigned', groupId: 'g1', dateFrom: '2026-10-11', dateTo: '2026-10-17',
  });
  assert.deepEqual(buildAssignmentsQuery('c1', 'list', filters, WEEK), {
    clubId: 'c1', status: 'assigned', groupId: 'g1', dateFrom: '2026-01-01', dateTo: '2026-12-31',
  });
  assert.deepEqual(buildAssignmentsQuery('c1', 'list', { status: '', athleteId: '', groupId: '', dateFrom: '', dateTo: '' }, WEEK), { clubId: 'c1' });
});

test('a linked run waits for the coach review from 2026-10-19 until it is marked reviewed', () => {
  const base = { assignedWorkoutId: 'w1', status: 'assigned', scheduledDate: '2026-10-19', garminActivityId: 'g1' } as unknown as AssignedWorkout;
  assert.equal(isAwaitingReview(base), true);
  assert.equal(isAwaitingReview({ ...base, coachReviewedAtUtc: '2026-10-19T10:00:00Z' }), false);
  assert.equal(isAwaitingReview({ ...base, garminActivityId: null }), false);
  assert.equal(isAwaitingReview({ ...base, scheduledDate: '2026-10-18' }), false);
  assert.equal(isAwaitingReview({ ...base, status: 'cancelled' } as AssignedWorkout), false);
});
