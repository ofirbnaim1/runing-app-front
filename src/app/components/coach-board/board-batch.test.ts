import assert from 'node:assert/strict';
import test from 'node:test';
import {
  columnKeys, groupCellsByDate, groupEchoes, lastWeekEchoes, lastWeekShadows, mergeKeys, rectangleKeys, toggleCellKey,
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

const assignment = (athleteId: string, scheduledDate: string, extra: Record<string, unknown> = {}) => ({
  assignedWorkoutId: `${athleteId}-${scheduledDate}`, athleteId, scheduledDate, name: 'Intervals', sourceTemplateId: 't1', status: 'assigned', ...extra,
});

test('a free day this week echoes the Library workout of the same weekday last week', () => {
  const echoes = lastWeekEchoes({
    lastWeek: [
      assignment('a', '2026-10-13'), // → 10-20, free
      assignment('b', '2026-10-13'), // → 10-20, b already has a workout
      assignment('a', '2026-10-11'), // → 10-18, before today
      assignment('c', '2026-10-14', { origin: 'week_autofill' }),
      assignment('c', '2026-10-15', { sourceTemplateId: 'archived' }),
      assignment('c', '2026-10-16', { status: 'cancelled' }),
      assignment('gone', '2026-10-13'),
    ],
    thisWeek: [assignment('b', '2026-10-20')],
    athleteIds: ids,
    templateIds: new Set(['t1']),
    today: '2026-10-19',
  });
  assert.deepEqual([...echoes.keys()], ['a|2026-10-20']);
  assert.deepEqual(echoes.get('a|2026-10-20'), { athleteId: 'a', date: '2026-10-20', templateId: 't1', name: 'Intervals' });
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

test('accepting all echoes groups them by workout and day', () => {
  const groups = groupEchoes([
    { athleteId: 'a', date: '2026-10-20', templateId: 't1', name: 'Intervals' },
    { athleteId: 'b', date: '2026-10-20', templateId: 't1', name: 'Intervals' },
    { athleteId: 'a', date: '2026-10-22', templateId: 't2', name: 'Long' },
  ]);
  assert.deepEqual(groups.map((group) => [group.templateId, group.date, group.athleteIds]), [
    ['t1', '2026-10-20', ['a', 'b']],
    ['t2', '2026-10-22', ['a']],
  ]);
});
