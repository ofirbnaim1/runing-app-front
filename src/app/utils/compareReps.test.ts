import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutComparisonItemDto, WorkoutComparisonResponseDto } from '../api/contracts';
import {
  buildRepRows,
  buildTrend,
  buildVerdict,
  describeDelta,
  describeTrend,
  formatPlannedLength,
  orderNewestFirst,
  pickCompareReferenceId,
} from './compareReps.ts';
import { setLang } from '../i18n/i18n.ts';

setLang('he');

const strip = (text: string) => text.replace(/[⁦-⁩‎‏]/g, '');

function item(id: string, date: string, extra: Partial<WorkoutComparisonItemDto> = {}): WorkoutComparisonItemDto {
  return {
    activityId: id,
    workoutName: '5×1K',
    date,
    activityDate: date,
    localDate: date,
    totalDistanceKm: 10,
    totalTimeSeconds: 3000,
    avgHr: 150,
    avgPace: '5:00',
    splitCount: 0,
    lapCount: 0,
    ...extra,
  } as WorkoutComparisonItemDto;
}

const mainSet = (paceSeconds: number, avgHr: number, spreadSeconds: number | null = null) => ({
  repCount: 5, distanceKm: 5, timeSeconds: paceSeconds * 5, paceSeconds, avgHr, spreadSeconds,
});

test('runs are ordered newest first and the reference defaults to the run before the latest', () => {
  const items = [item('a', '2026-09-01'), item('c', '2026-10-20'), item('b', '2026-10-01')];
  assert.deepEqual(orderNewestFirst(items).map((entry) => entry.activityId), ['c', 'b', 'a']);
  assert.equal(pickCompareReferenceId(items, null), 'b');
  assert.equal(pickCompareReferenceId(items, 'a'), 'a');
  assert.equal(pickCompareReferenceId(items, 'missing'), 'b');
});

test('planned lengths read as metres, kilometres, seconds or minutes', () => {
  assert.equal(strip(formatPlannedLength(1000, 0)), "1000 מ'");
  assert.equal(strip(formatPlannedLength(1500, 0)), '1.5 ק"מ');
  assert.equal(strip(formatPlannedLength(0, 90)), '90s');
  assert.equal(strip(formatPlannedLength(0, 300)), '5m');
  assert.equal(formatPlannedLength(0, 0), '');
});

const comparison = {
  items: [],
  splitSeries: [
    { splitIndex: 0, label: '', durationType: 'time', role: 'warmup', plannedSeconds: 1200, values: [] },
    { splitIndex: 1, label: '', durationType: 'distance', role: 'work', repIndex: 1, plannedMeters: 1000, values: [
      { activityId: 'a', paceSeconds: 240, avgHr: 170, actualDistanceKm: 1, actualTimeSeconds: 240 },
      { activityId: 'b', paceSeconds: 0, avgHr: 0, actualDistanceKm: 0, actualTimeSeconds: 0 },
    ] },
    { splitIndex: 2, label: '', durationType: 'time', role: 'recovery', plannedSeconds: 90, values: [] },
    { splitIndex: 3, label: '', durationType: 'distance', role: 'work', repIndex: 2, plannedMeters: 1000, values: [] },
  ],
  lapSeries: [],
} as unknown as WorkoutComparisonResponseDto;

test('the ladder shows the reps only, with the easy parts on request', () => {
  const reps = buildRepRows(comparison, false);
  assert.deepEqual(reps.map((row) => row.label), ['חזרה 1', 'חזרה 2']);
  assert.equal(strip(reps[0].sub), "1000 מ'");
  assert.deepEqual(reps[0].values.a, { paceSeconds: 240, hr: 170, distanceKm: 1, timeSeconds: 240 });
  assert.deepEqual(reps[0].values.b, { paceSeconds: null, hr: null, distanceKm: null, timeSeconds: null });
  assert.deepEqual(buildRepRows(comparison, true).map((row) => row.label), ['חימום', 'חזרה 1', 'התאוששות', 'חזרה 2']);
});

test('without roles every step is a rep, and without steps the laps are compared', () => {
  const legacy = { ...comparison, splitSeries: comparison.splitSeries.map(({ role: _role, repIndex: _rep, ...point }) => point) } as unknown as WorkoutComparisonResponseDto;
  assert.deepEqual(buildRepRows(legacy, false).map((row) => row.label), ['חזרה 1', 'חזרה 2', 'חזרה 3', 'חזרה 4']);
  const laps = { splitSeries: [], lapSeries: [{ lapIndex: 0, values: [{ activityId: 'a', distanceKm: 1, timeSeconds: 300, avgHr: 140 }] }] } as unknown as WorkoutComparisonResponseDto;
  const rows = buildRepRows(laps, false);
  assert.equal(rows[0].label, 'הקפה 1');
  assert.equal(rows[0].values.a.paceSeconds, 300);
});

test('deltas are words: lower is better, tiny gaps are the same', () => {
  assert.deepEqual({ ...describeDelta(-6.4, 'pace'), text: strip(describeDelta(-6.4, 'pace').text) }, { tone: 'good', value: 6, text: '6s מהר יותר' });
  assert.equal(strip(describeDelta(3, 'hr').text), 'גבוה ב-3');
  assert.equal(describeDelta(3, 'hr').tone, 'bad');
  assert.equal(describeDelta(0.8, 'spread').tone, 'same');
  assert.equal(strip(describeDelta(-1, 'rpe').text), 'קל יותר ב-1');
});

test('the verdict judges the latest run against the reference on the main set', () => {
  const items = [
    item('old', '2026-10-01', { mainSet: mainSet(250, 175, 12), athleteRpe: 7 }),
    item('new', '2026-10-20', { mainSet: mainSet(244, 172, 6), athleteRpe: 6 }),
  ];
  const verdict = buildVerdict(items, 'old');
  assert.ok(verdict && verdict.kind === 'better');
  assert.equal(strip(verdict.answer), 'כן. החזרות מהירות ב-6s לק"מ');
  assert.match(strip(verdict.why), /בדופק נמוך ב-3 ובתחושה קלה יותר \(6 מול 7\)\. מחושב על 5 החזרות בלבד\.$/);
  assert.equal(verdict.spread?.tone, 'good');

  assert.equal(buildVerdict(items, 'new')?.kind, 'self');
  // Faster but far harder on the heart is not "better".
  const harder = [items[0], item('new', '2026-10-20', { mainSet: mainSet(244, 180) })];
  assert.equal(buildVerdict(harder, 'old')?.kind, 'same');
});

test('runs without a main set are judged on the whole run', () => {
  const verdict = buildVerdict([item('old', '2026-10-01', { totalTimeSeconds: 3100 }), item('new', '2026-10-20')], 'old');
  assert.ok(verdict && verdict.kind === 'better');
  assert.equal(strip(verdict.answer), 'כן. מהיר ב-10s לק"מ');
  assert.match(strip(verdict.why), /מחושב על כל הריצה\.$/);
});

test('the trend runs oldest to newest and says how much the reps gained', () => {
  const points = buildTrend([
    item('c', '2026-10-20', { mainSet: mainSet(240, 170) }),
    item('a', '2026-09-01', { mainSet: mainSet(252, 176) }),
    item('b', '2026-10-01', { mainSet: mainSet(246, 173) }),
  ]);
  assert.deepEqual(points.map((point) => point.activityId), ['a', 'b', 'c']);
  assert.match(strip(describeTrend(points)), /החזרות מהירות ב-12s לק"מ, והדופק ירד ב-6\.$/);
});
