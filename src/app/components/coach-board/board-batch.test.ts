import assert from 'node:assert/strict';
import test from 'node:test';
import {
  columnKeys, groupCellsByDate, lastWeekShadows, mergeKeys, rectangleKeys, selectionAssignTargets, toggleCellKey,
} from './board-batch.ts';

const days = ['2026-10-18', '2026-10-19', '2026-10-20', '2026-10-21'];
const ids = ['a', 'b', 'c'];

test('cells are selected one by one, as a rectangle or as a day column', () => {
  assert.deepEqual(toggleCellKey(['a|2026-10-18'], 'b|2026-10-19'), ['a|2026-10-18', 'b|2026-10-19']);
  assert.deepEqual(toggleCellKey(['a|2026-10-18'], 'a|2026-10-18'), []);
  assert.deepEqual(rectangleKeys('c|2026-10-20', 'b|2026-10-19', ids, days), ['b|2026-10-19', 'b|2026-10-20', 'c|2026-10-19', 'c|2026-10-20']);
  assert.deepEqual(rectangleKeys('gone|2026-10-20', 'b|2026-10-19', ids, days), ['b|2026-10-19']);
  assert.deepEqual(mergeKeys(['a|2026-10-18'], columnKeys('2026-10-18', ids)), ['a|2026-10-18', 'b|2026-10-18', 'c|2026-10-18']);
});

test('selected cells become one request per day, past days left out', () => {
  const cells = [
    { athleteId: 'a', date: '2026-10-21' }, { athleteId: 'b', date: '2026-10-20' },
    { athleteId: 'c', date: '2026-10-21' }, { athleteId: 'a', date: '2026-10-18' },
  ];
  assert.deepEqual(groupCellsByDate(cells, '2026-10-19'), [
    { date: '2026-10-20', athleteIds: ['b'] },
    { date: '2026-10-21', athleteIds: ['a', 'c'] },
  ]);
});

test('"שיבוץ ל־N": picked cells open the flow with their athletes, and their day when it is one', () => {
  assert.deepEqual(selectionAssignTargets([{ athleteId: 'a', date: '2026-10-20' }, { athleteId: 'b', date: '2026-10-20' }, { athleteId: 'a', date: '2026-10-20' }]),
    { athleteIds: ['a', 'b'], date: '2026-10-20' });
  assert.deepEqual(selectionAssignTargets([{ athleteId: 'a', date: '2026-10-20' }, { athleteId: 'b', date: '2026-10-21' }]),
    { athleteIds: ['a', 'b'], date: undefined });
  // One athlete is the flow's fixed athlete.
  assert.deepEqual(selectionAssignTargets([{ athleteId: 'a', date: '2026-10-20' }, { athleteId: 'a', date: '2026-10-22' }]),
    { athleteId: 'a', athleteIds: ['a'], date: undefined });
  assert.deepEqual(selectionAssignTargets([]), { athleteIds: [], date: undefined });
});

const assignment = (athleteId: string, scheduledDate: string, extra: Record<string, unknown> = {}) => ({
  assignedWorkoutId: `${athleteId}-${scheduledDate}`, athleteId, scheduledDate, name: 'Intervals', sourceTemplateId: 't1', status: 'assigned', ...extra,
});

test("last week's key and Library sessions shadow the same weekday of the shown week, busy days and past days too", () => {
  const shadows = lastWeekShadows({
    lastWeek: [
      assignment('a', '2026-10-13'), // Library → 10-20
      assignment('a', '2026-10-13', { assignedWorkoutId: 'own', name: 'Fartlek', sourceTemplateId: null, isKeySession: true }), // key → 10-20
      assignment('b', '2026-10-11'), // → 10-18, even if past
      assignment('c', '2026-10-14', { sourceTemplateId: null }), // neither key nor Library
      assignment('c', '2026-10-15', { origin: 'week_autofill' }),
      assignment('c', '2026-10-16', { status: 'cancelled' }),
      assignment('gone', '2026-10-13'),
    ],
    athleteIds: ids,
  });
  assert.deepEqual([...shadows.keys()], ['b|2026-10-18', 'a|2026-10-20']);
  assert.deepEqual(shadows.get('a|2026-10-20')?.map((item) => item.name), ['Intervals', 'Fartlek']);
});
