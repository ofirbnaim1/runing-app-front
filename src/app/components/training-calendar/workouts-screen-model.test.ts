import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekDay, WeekEntry } from '../../utils/athleteWeek.ts';
import { buildWeekRings, dayAwaitsRun, entryAwaitsRun, getDayKind, getMonthCellNode, getMonthDayCell, getMonthDayDots, getNodeKind, groupByMonth, groupWeekDays, foldAwayDays, summarizeMonthPlan, isKeyWorkoutTitle, nodeKindFromStatus, ringFraction, splitDayEntries, summarizeMonth } from './workouts-screen-model.ts';

function entry(patch: Partial<WeekEntry>): WeekEntry {
  return {
    id: patch.id ?? Math.random().toString(36).slice(2),
    dayKey: '2026-10-11',
    title: 'ריצה קלה',
    assignedWorkoutId: 'a',
    state: 'upcoming',
    plannedKm: null,
    plannedSeconds: null,
    targetSummary: '',
    actual: null,
    moreRuns: [],
    ...patch,
  };
}

const run = (km: number) => ({ activityId: `r${km}`, km, seconds: km * 300, pace: '5:00', avgHr: null, compliancePercent: null });

function day(dayKey: string, entries: WeekEntry[], isToday = false): WeekDay {
  return { dayKey, weekdayIndex: 0, isToday, isPast: false, entries, movedOut: [], isRest: entries.length === 0 };
}

test('node kinds follow the five states; an open past plan reads missed', () => {
  assert.equal(getNodeKind({ state: 'done' }), 'done');
  assert.equal(getNodeKind({ state: 'partial' }), 'done');
  assert.equal(getNodeKind({ state: 'open' }), 'missed');
  assert.equal(getNodeKind({ state: 'today' }), 'today');
  assert.equal(getNodeKind({ state: 'extra' }), 'unplanned');
  assert.equal(getNodeKind({ state: 'upcoming' }), 'planned');
});

test('key workouts are quality, long and race sessions by name', () => {
  assert.equal(isKeyWorkoutTitle('אינטרוולים 4×2 ק"מ'), true);
  assert.equal(isKeyWorkoutTitle('טמפו 40 דקות'), true);
  assert.equal(isKeyWorkoutTitle('ריצה ארוכה 17 ק"מ'), true);
  assert.equal(isKeyWorkoutTitle('ריצה קלה 8 ק"מ'), false);
});

test('rings count planned workouts only; unplanned km is apart and remaining never goes negative', () => {
  const rings = buildWeekRings({
    days: [
      day('2026-10-11', [entry({ state: 'partial', plannedKm: 8, actual: run(5.1) })]),
      day('2026-10-12', [entry({ title: 'אינטרוולים 4×2', state: 'done', plannedKm: 14, actual: run(14) })]),
      day('2026-10-14', [
        entry({ title: 'טמפו 40 דקות', state: 'missed', plannedKm: 9 }),
        entry({ assignedWorkoutId: null, state: 'extra', actual: run(2.1) }),
      ]),
      day('2026-10-16', [entry({ title: 'ריצה ארוכה', state: 'upcoming', plannedKm: 17 })]),
      day('2026-10-17', [entry({ state: 'cancelled', plannedKm: 30 })]),
    ],
  });
  assert.equal(rings.doneKm, 21.2);
  assert.equal(rings.plannedKm, 48);
  assert.equal(rings.sessions, 5);
  assert.equal(rings.plannedSessions, 4);
  assert.equal(rings.doneSessions, 3);
  assert.equal(rings.keySessions, 3);
  assert.equal(rings.doneKey, 1);
  assert.equal(rings.unplannedKm, 2.1);
  assert.equal(rings.remainingKm, 26.8);
  assert.equal(rings.firstWorkoutToday, false);
  assert.equal(ringFraction(60, 50), 1);
  assert.equal(ringFraction(1, 0), 0);
});

test('an empty start of the week whose first workout is today says so', () => {
  const rings = buildWeekRings({ days: [day('2026-10-11', [entry({ state: 'today', plannedKm: 8 })], true)] });
  assert.equal(rings.firstWorkoutToday, true);
});

test('a day splits into its plans and the runs of the same day; a month cell shows one node and a dot for more', () => {
  const extra = entry({ assignedWorkoutId: null, state: 'extra', actual: run(3) });
  const plan = entry({ state: 'missed' });
  const split = splitDayEntries({ entries: [plan, extra] });
  assert.deepEqual(split.planned, [plan]);
  assert.deepEqual(split.extra, [extra]);
  assert.deepEqual(getMonthCellNode({ entries: [plan, extra] }), { kind: 'missed', more: true });
  assert.deepEqual(getMonthCellNode({ entries: [extra] }), { kind: 'unplanned', more: false });
  assert.equal(getMonthCellNode({ entries: [] }), null);
});

test('a day awaits its run only while a workout for today or later is not run yet', () => {
  assert.equal(dayAwaitsRun(day('2026-10-20', [entry({ state: 'upcoming', plannedKm: 12 })])), true);
  assert.equal(dayAwaitsRun(day('2026-10-11', [entry({ state: 'today', plannedKm: 8 })], true)), true);
  assert.equal(dayAwaitsRun(day('2026-10-11', [entry({ state: 'today', actual: run(8) })], true)), false);
  assert.equal(dayAwaitsRun(day('2026-10-11', [entry({ state: 'done', actual: run(8) })])), false);
  assert.equal(dayAwaitsRun(day('2026-10-02', [entry({ state: 'missed' })])), false);
  assert.equal(dayAwaitsRun(day('2026-10-02', [entry({ state: 'open' })])), false);
  assert.equal(dayAwaitsRun(day('2026-10-11', [entry({ assignedWorkoutId: null, state: 'extra', actual: run(3) })])), false);
  assert.equal(dayAwaitsRun(null), false);
  assert.equal(entryAwaitsRun(entry({ state: 'upcoming', plannedKm: 12 })), true);
  assert.equal(entryAwaitsRun(entry({ state: 'today', actual: run(8) })), false);
  assert.equal(entryAwaitsRun(entry({ state: 'missed' })), false);
});

test('the month summary counts planned km and workouts up to today, inside the month', () => {
  const summary = summarizeMonth([{
    days: [
      day('2026-09-30', [entry({ state: 'done', actual: run(10) })]),
      day('2026-10-01', [entry({ state: 'done', actual: run(8) })]),
      day('2026-10-02', [entry({ state: 'missed' })]),
      day('2026-10-20', [entry({ state: 'upcoming' })]),
    ],
  }], '2026-10-15', '2026-10-15');
  assert.deepEqual(summary, { doneKm: 8, doneSessions: 1, sessions: 2 });
});

test('history rows group by month, newest first, with the month km', () => {
  const rows = [
    { day: '2026-09-28', km: 10 },
    { day: '2026-10-02', km: 8.25 },
    { day: '2026-10-11', km: 5 },
  ];
  const groups = groupByMonth(rows, (row) => row.day, (row) => row.km);
  assert.deepEqual(groups.map((group) => [group.monthKey, group.items.length, group.km]), [['2026-10', 2, 13.3], ['2026-09', 1, 10]]);
  assert.equal(groups[0].items[0].day, '2026-10-11');
  assert.equal(nodeKindFromStatus('completed'), 'done');
  assert.equal(nodeKindFromStatus('unplanned'), 'unplanned');
});

test('history months split into Sunday weeks, newest first, each with its own km', () => {
  const rows = [
    { day: '2026-10-19', km: 12 },
    { day: '2026-10-13', km: 11 },
    { day: '2026-10-16', km: 20 },
    { day: '2026-10-01', km: 9 },
    { day: '2026-09-29', km: 10 },
  ];
  const groups = groupByMonth(rows, (row) => row.day, (row) => row.km);
  assert.deepEqual(groups[0].weeks.map((week) => [week.weekStart, week.items.length, week.km]), [
    ['2026-10-18', 1, 12],
    ['2026-10-11', 2, 31],
    ['2026-09-27', 1, 9],
  ]);
  // The week across the month line shows again under September, with September's run only.
  assert.deepEqual(groups[1].weeks.map((week) => [week.weekStart, week.km]), [['2026-09-27', 10]]);
});

test('a month day takes its type from the name, its km from the runs, else the plan', () => {
  assert.equal(getDayKind({ state: 'extra', title: 'אינטרוולים' }), 'unplanned');
  assert.equal(getDayKind({ state: 'done', title: 'אינטרוולים 5×1500' }), 'intervals');
  assert.equal(getMonthDayCell(day('2026-10-11', [])), null);

  const planned = getMonthDayCell(day('2026-10-22', [entry({ title: 'ריצה ארוכה', plannedKm: 16 })]));
  assert.deepEqual(planned, { kind: 'long', node: 'planned', km: 16, plannedOnly: true, share: null, extraRun: false });

  const twice = getMonthDayCell(day('2026-10-16', [
    entry({ title: 'ריצה ארוכה', state: 'done', plannedKm: 20, actual: run(20) }),
    entry({ assignedWorkoutId: null, state: 'extra', title: 'ריצה', actual: run(3) }),
  ]));
  assert.equal(twice?.km, 23);
  assert.equal(twice?.extraRun, true);
  assert.equal(twice?.plannedOnly, false);

  const partial = getMonthDayCell(day('2026-10-06', [entry({ title: 'אינטרוולים', state: 'partial', plannedKm: 10, actual: run(7) })]));
  assert.equal(partial?.share, 0.7);
});

test('the month overview sums the whole plan and splits the run km by type', () => {
  const overview = summarizeMonthPlan([{
    days: [
      day('2026-10-02', [entry({ title: 'ריצה ארוכה', state: 'done', plannedKm: 16, actual: run(16) })]),
      day('2026-10-10', [entry({ assignedWorkoutId: null, state: 'extra', title: 'ריצה', actual: run(5) })]),
      day('2026-10-13', [entry({ title: 'ריצה קלה', state: 'done', plannedKm: 8, actual: run(8) })]),
      day('2026-10-24', [entry({ title: 'ריצה קלה', state: 'upcoming', plannedKm: 10 })]),
      day('2026-11-01', [entry({ title: 'ריצה קלה', state: 'upcoming', plannedKm: 30 })]),
    ],
  }], '2026-10-19', '2026-10-19');
  assert.equal(overview.doneKm, 24);
  assert.equal(overview.plannedKm, 34);
  assert.equal(overview.sessions, 2);
  assert.equal(overview.doneSessions, 2);
  assert.deepEqual(overview.byKind, [{ kind: 'easy', km: 8 }, { kind: 'long', km: 16 }, { kind: 'unplanned', km: 5 }]);
});

test('the week splits into run so far, today and still planned; rest days leave the rows', () => {
  const past = (dayKey: string, entries: WeekEntry[]) => ({ ...day(dayKey, entries), isPast: true });
  const groups = groupWeekDays({
    days: [
      past('2026-10-18', [entry({ state: 'done', plannedKm: 10, actual: run(10.4) })]),
      past('2026-10-19', [entry({ state: 'done', plannedKm: 8, actual: run(11.4), moreRuns: [run(1)] })]),
      day('2026-10-20', [entry({ state: 'today', plannedKm: 12 })], true),
      day('2026-10-21', []),
      day('2026-10-22', [entry({ state: 'upcoming', plannedKm: 13 })]),
      day('2026-10-23', [entry({ state: 'cancelled', plannedKm: 6 })]),
      day('2026-10-24', [entry({ state: 'upcoming', plannedKm: 14 })]),
    ],
  });
  assert.deepEqual(groups.map((group) => group.key), ['past', 'today', 'future']);
  assert.equal(groups[0].km, 22.8);
  assert.equal(groups[1].days.length, 1);
  assert.equal(groups[2].km, 27);
  assert.deepEqual(groups[2].restDays.map((item) => item.dayKey), ['2026-10-21']);
  assert.equal(groups[2].days.length, 3);
});

test('a rest today still shows as today; a week before today is one part', () => {
  const restToday = groupWeekDays({ days: [day('2026-10-20', [], true)] });
  assert.equal(restToday[0].key, 'today');
  assert.equal(restToday[0].days.length, 1);
  const pastWeek = groupWeekDays({ days: [{ ...day('2026-10-11', []), isPast: true }, { ...day('2026-10-12', [entry({ state: 'done', actual: run(8) })]), isPast: true }] });
  assert.equal(pastWeek.length, 1);
  assert.equal(pastWeek[0].km, 8);
  assert.equal(pastWeek[0].restDays.length, 1);
});

test("rings count the coach's key sessions; the name is only a fallback", () => {
  const rings = buildWeekRings({
    days: [
      day('2026-10-21', [entry({ title: 'אימון ארוך 18 ק"מ', isKeySession: true, state: 'today', plannedKm: 18 })], true),
      day('2026-10-22', [entry({ title: 'אינטרוולים 5×1', isKeySession: false, state: 'upcoming', plannedKm: 10 })]),
      day('2026-10-23', [entry({ title: 'ריצה ארוכה', state: 'upcoming', plannedKm: 16 })]),
    ],
  });
  assert.equal(rings.keySessions, 2);
  assert.equal(isKeyWorkoutTitle('אימון ארוך'), true);
});

test('unavailable days fold into one row in the first part they touch; days with a workout stay', () => {
  const groups = groupWeekDays({
    days: [
      { ...day('2026-10-19', []), isPast: true },
      day('2026-10-20', [], true),
      day('2026-10-21', [entry({ state: 'upcoming', plannedKm: 10 })]),
      day('2026-10-22', []),
      day('2026-10-23', []),
    ],
  });
  const folded = foldAwayDays(groups, [{ eventId: 'trip', date: '2026-10-20', endDate: '2026-10-22' }]);
  assert.deepEqual(folded.map((group) => group.away.map((span) => span.eventId)), [[], ['trip'], []]);
  assert.deepEqual(folded[1].days, []);
  assert.deepEqual(folded[2].days.map((item) => item.dayKey), ['2026-10-21']);
  assert.deepEqual(folded[2].restDays.map((item) => item.dayKey), ['2026-10-23']);
  assert.deepEqual(folded[0].restDays.map((item) => item.dayKey), ['2026-10-19']);
});

test('a month cell has a dot per workout: planned first, then unplanned runs, at most three', () => {
  const plan = entry({ id: 'p', title: 'אינטרוולים', state: 'done', actual: run(10) });
  const later = entry({ id: 'u', title: 'ריצה ארוכה', state: 'upcoming' });
  const extra = entry({ id: 'x', title: 'ריצה', state: 'extra', assignedWorkoutId: null, actual: run(5) });
  assert.deepEqual(getMonthDayDots({ entries: [extra, plan, later] }), [
    { id: 'p', kind: 'intervals', node: 'done' },
    { id: 'u', kind: 'long', node: 'planned' },
    { id: 'x', kind: 'unplanned', node: 'unplanned' },
  ]);
  assert.equal(getMonthDayDots({ entries: [plan, later, extra, entry({ id: 'y', state: 'extra' })] }).length, 3);
  assert.deepEqual(getMonthDayDots({ entries: [] }), []);
});
