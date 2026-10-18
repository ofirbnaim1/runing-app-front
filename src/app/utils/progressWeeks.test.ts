import assert from 'node:assert/strict';
import test from 'node:test';
import {
  baselineThrough,
  buildProgressSentence,
  buildWeekTableRows,
  lastWeeksNewestFirst,
  pointOffset,
  totalsThrough,
  weekBarTone,
} from './progressWeeks.ts';

// Weeks start on Sunday: 2026-10-18 is a Sunday.
const run = (id: string, day: string, km: number, seconds = km * 330) => ({ activityId: id, activityDate: day, date: day, totalDistanceKm: km, totalTimeSeconds: seconds });

const runs = [
  run('a', '2026-10-04', 10), run('b', '2026-10-07', 12), run('c', '2026-10-10', 20),
  run('d', '2026-10-11', 8), run('e', '2026-10-14', 10), run('f', '2026-10-16', 30),
  run('g', '2026-10-18', 6), run('h', '2026-10-20', 9),
];

test('totalsThrough counts only the days up to the offset', () => {
  assert.deepEqual(totalsThrough(runs, '2026-10-11', 3), { km: 18, seconds: 5940, runs: 2 });
  assert.equal(totalsThrough(runs, '2026-10-11', 6).km, 48);
  assert.equal(totalsThrough(runs, '2026-10-18', 2).km, 15);
});

test('the baseline is taken at the same point of the week', () => {
  const last = baselineThrough(runs, '2026-10-18', 'last-week', 2);
  assert.equal(last?.km, 8);
  const avg = baselineThrough(runs, '2026-10-18', 'four-week-avg', 6);
  // Only two earlier weeks have history (10-04 and 10-11): 42 and 48 km.
  assert.equal(avg?.km, 45);
  assert.equal(baselineThrough(runs, '2026-10-04', 'last-week', 6), null);
});

test('pointOffset is today for the running week and the whole week otherwise', () => {
  const wednesday = new Date(2026, 9, 21);
  assert.equal(pointOffset('2026-10-18', wednesday), 3);
  assert.equal(pointOffset('2026-10-11', wednesday), 6);
});

test('the sentence gives done of planned and the difference at the same point', () => {
  const more = buildProgressSentence({ actualKm: 21, plannedKm: 48, deltaKm: 4, baselineMode: 'last-week', isCurrentWeek: true });
  assert.match(more.lead, /21\.0/);
  assert.match(more.lead, /48\.0/);
  assert.match(more.compare, /4\.0/);
  const none = buildProgressSentence({ actualKm: 5, plannedKm: null, deltaKm: null, baselineMode: 'last-week', isCurrentWeek: false });
  assert.equal(none.compare, '');
  const same = buildProgressSentence({ actualKm: 5, plannedKm: 5, deltaKm: 0, baselineMode: 'four-week-avg', isCurrentWeek: false });
  assert.ok(same.compare.length > 0);
});

test('bar tone: the running week is neutral, a closed week is judged against its plan', () => {
  assert.equal(weekBarTone(10, 50, true), 'current');
  assert.equal(weekBarTone(10, null, false), 'actual');
  assert.equal(weekBarTone(45, 50, false), 'good');
  assert.equal(weekBarTone(20, 50, false), 'partial');
});

test('table rows are newest first with the change against the week before', () => {
  const history = [
    { weekStart: '2026-10-04', plannedKm: 0, plannedSeconds: 0, actualKm: 0, actualSeconds: 0, runCount: 0, avgPaceSecondsPerKm: null },
    { weekStart: '2026-10-11', plannedKm: 40, plannedSeconds: 0, actualKm: 20, actualSeconds: 7000, runCount: 2, avgPaceSecondsPerKm: null },
    { weekStart: '2026-10-18', plannedKm: 48, plannedSeconds: 0, actualKm: 30, actualSeconds: 7700, runCount: 3, avgPaceSecondsPerKm: null },
  ];
  const rows = buildWeekTableRows(history);
  assert.deepEqual(rows.map((row) => row.weekStart), ['2026-10-18', '2026-10-11', '2026-10-04']);
  assert.equal(rows[0].kmChangePct, 50);
  assert.equal(rows[1].kmChangePct, null);
  assert.equal(rows[0].weekEnd, '2026-10-24');
  assert.deepEqual(lastWeeksNewestFirst(history, 2).map((point) => point.weekStart), ['2026-10-18', '2026-10-11']);
});
