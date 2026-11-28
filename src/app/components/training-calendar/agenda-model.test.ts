import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthleteWeek, WeekDay } from '../../utils/athleteWeek.ts';
import { addMonths, buildAgendaRows, ensureAgendaRange, listMonths, mergeLoadedMonths, plannedPaceSeconds } from './agenda-model.ts';

function day(dayKey: string, weekdayIndex: number, entries = 0, isToday = false): WeekDay {
  return {
    dayKey,
    weekdayIndex,
    isToday,
    isPast: false,
    movedOut: [],
    isRest: entries === 0,
    entries: Array.from({ length: entries }, (_, index) => ({
      id: `${dayKey}-${index}`, dayKey, title: 'Easy', assignedWorkoutId: 'a', state: 'upcoming',
      plannedKm: 10, plannedSeconds: 3300, targetSummary: '', actual: null, moreRuns: [],
    })),
  };
}

function week(weekStart: string, days: WeekDay[]): AthleteWeek {
  return { weekStart, days } as unknown as AthleteWeek;
}

test('addMonths crosses years both ways', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.deepEqual(listMonths({ from: '2026-11', to: '2027-01' }), ['2026-11', '2026-12', '2027-01']);
});

test('ensureAgendaRange grows at an edge and starts over outside the range', () => {
  assert.deepEqual(ensureAgendaRange(null, '2026-10'), { from: '2026-09', to: '2026-11' });
  const range = { from: '2026-09', to: '2026-11' };
  assert.equal(ensureAgendaRange(range, '2026-10'), range);
  assert.deepEqual(ensureAgendaRange(range, '2026-11'), { from: '2026-09', to: '2026-12' });
  assert.deepEqual(ensureAgendaRange(range, '2026-09'), { from: '2026-08', to: '2026-11' });
  assert.deepEqual(ensureAgendaRange(range, '2025-03'), { from: '2025-02', to: '2025-04' });
});

test('mergeLoadedMonths keeps a workout two fetch windows share once', () => {
  const planned = { id: 'p1' } as never;
  const run = { activityId: 'r1' } as never;
  const merged = mergeLoadedMonths([{ planned: [planned], runs: [run] }, { planned: [planned], runs: [run] }]);
  assert.equal(merged.planned.length, 1);
  assert.equal(merged.runs.length, 1);
});

test('buildAgendaRows: month name on the 1st, week on Sunday, a card per busy day and a rest row per free day', () => {
  const weeks = [
    week('2026-09-27', [day('2026-09-27', 0), day('2026-09-28', 1), day('2026-09-29', 2), day('2026-09-30', 3),
      day('2026-10-01', 4, 1), day('2026-10-02', 5), day('2026-10-03', 6, 0, true)]),
    week('2026-10-04', [day('2026-10-04', 0, 2), day('2026-10-05', 1), day('2026-10-06', 2), day('2026-10-07', 3),
      day('2026-10-08', 4), day('2026-10-09', 5), day('2026-11-01', 6)]),
  ];
  const rows = buildAgendaRows({
    weeks,
    range: { from: '2026-10', to: '2026-10' },
    loadedMonths: new Set(['2026-10']),
    busyDays: new Set(['2026-10-05']),
  });
  assert.deepEqual(rows.slice(0, 6).map((row) => `${row.kind}:${row.key}`), [
    'month:m-2026-10', 'week:w-2026-10-01', 'day:2026-10-01', 'rest:2026-10-02', 'day:2026-10-03', 'week:w-2026-10-04',
  ]);
  assert.equal(rows.find((row) => row.key === '2026-10-05')?.kind, 'day');
  assert.equal(rows.find((row) => row.key === '2026-10-06')?.kind, 'rest');
  assert.equal(rows.some((row) => row.key.startsWith('2026-09') || row.key.includes('2026-11')), false);
});

test('buildAgendaRows: days of a month still loading are a loading line, not rest', () => {
  const weeks = [week('2026-10-04', [day('2026-10-04', 0), day('2026-10-05', 1)])];
  const rows = buildAgendaRows({ weeks, range: { from: '2026-10', to: '2026-10' }, loadedMonths: new Set() });
  assert.deepEqual(rows.filter((row) => row.kind !== 'week').map((row) => row.kind), ['loading', 'loading']);
});

test('plannedPaceSeconds divides planned time by distance', () => {
  assert.equal(plannedPaceSeconds(10, 3300), 330);
  assert.equal(plannedPaceSeconds(null, 3300), null);
  assert.equal(plannedPaceSeconds(10, 0), null);
});
