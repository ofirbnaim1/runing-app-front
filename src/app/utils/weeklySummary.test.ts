import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDaysToKey,
  buildBaseline,
  buildWeekSummary,
  buildWeeklyHistory,
  compareWeekToBaseline,
  getRunDay,
  formatKmDelta,
  formatMinutesDelta,
  formatPaceDelta,
  formatRunsDelta,
  getWeekStartKey,
} from './weeklySummary.ts';

function plan(id: string, scheduledDate: string, executionStatus: string | null, distanceMeters: number | null = 10000) {
  return {
    id,
    type: 'planned',
    title: `Plan ${id}`,
    scheduledDate,
    assignedWorkoutId: id,
    distanceMeters,
    durationSeconds: distanceMeters ? distanceMeters * 0.3 : null,
    executionStatus,
  };
}

function run(activityId: string, day: string, km: number, seconds: number, localDate?: string) {
  return { activityId, activityDate: day, date: day, totalDistanceKm: km, totalTimeSeconds: seconds, localDate };
}

test('weeks start on Sunday', () => {
  assert.equal(getWeekStartKey('2026-10-15'), '2026-10-11');
  assert.equal(getWeekStartKey('2026-10-11'), '2026-10-11');
  assert.equal(getWeekStartKey('2026-10-17'), '2026-10-11');
  assert.equal(addDaysToKey('2026-10-31', 1), '2026-11-01');
});

test('runs use localDate before the UTC date', () => {
  assert.equal(getRunDay(run('a', '2026-10-17', 5, 1500, '2026-10-18')), '2026-10-18');
  assert.equal(getRunDay(run('b', '2026-10-17T21:00:00Z', 5, 1500)), '2026-10-17');
});

test('week summary counts done (completed + partial) of planned from executionStatus', () => {
  const summary = buildWeekSummary({
    weekStart: '2026-10-14',
    plans: [
      plan('p1', '2026-10-12', 'completed', 6000),
      plan('p2', '2026-10-13', 'partial', 8800),
      plan('p3', '2026-10-15', 'planned', 11000),
      plan('p4', '2026-10-14', 'missed', 10000),
      plan('p5', '2026-10-16', 'cancelled', 5000),
      plan('p6', '2026-10-20', 'planned', 5000),
      { ...plan('a1', '2026-10-12', 'unplanned'), type: 'activity', assignedWorkoutId: null },
    ],
    runs: [
      run('r1', '2026-10-12', 6.1, 2100),
      run('r2', '2026-10-13', 8.4, 2700),
      run('r2', '2026-10-13', 8.4, 2700),
      run('r3', '2026-10-17', 10.2, 3300, '2026-10-18'),
    ],
    targetKm: 45,
  });

  assert.equal(summary.weekStart, '2026-10-11');
  assert.equal(summary.weekEnd, '2026-10-17');
  assert.equal(summary.plannedCount, 4);
  assert.equal(summary.doneCount, 2);
  assert.equal(summary.partialCount, 1);
  assert.equal(summary.missedCount, 1);
  assert.equal(summary.plannedKm, 35.8);
  assert.equal(summary.actualKm, 14.5);
  assert.equal(summary.runCount, 2);
  assert.equal(summary.actualSeconds, 4800);
  assert.equal(summary.avgPaceSecondsPerKm, 331);
  assert.equal(summary.targetKm, 45);
  assert.equal(summary.targetPercent, 32);
  assert.deepEqual(summary.days.map((day) => day.weekday), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  assert.equal(summary.days[1].planned[0].title, 'Plan p1');
  assert.equal(summary.days[1].actualKm, 6.1);
});

test('no target and no runs give nulls, not zeros pretending to be data', () => {
  const summary = buildWeekSummary({ weekStart: '2026-10-11', plans: [], runs: [], targetKm: null });
  assert.equal(summary.targetPercent, null);
  assert.equal(summary.avgPaceSecondsPerKm, null);
  assert.equal(summary.plannedCount, 0);
  assert.equal(summary.dueCount, 0);
  assert.equal(summary.avgComplianceScore, null);
  assert.equal(summary.scoredCount, 0);
});

test('week summary keeps adherence (done of due) apart from execution (scores of done runs)', () => {
  const summary = buildWeekSummary({
    weekStart: '2026-10-11',
    plans: [
      { ...plan('p1', '2026-10-12', 'completed'), compliance: { score: 1 } },
      { ...plan('p2', '2026-10-13', 'partial'), compliance: { scorePercent: 70 } },
      plan('p3', '2026-10-14', 'missed'),
      plan('p4', '2026-10-15', 'missed'),
      plan('p5', '2026-10-16', 'planned'),
    ],
    runs: [],
  });
  assert.equal(summary.doneCount, 2);
  // The upcoming workout is not due yet.
  assert.equal(summary.dueCount, 4);
  // Missed workouts lower adherence only: execution is the mean of the two scored runs.
  assert.equal(summary.scoredCount, 2);
  assert.equal(summary.avgComplianceScore, 0.85);
});

test('history is oldest first and baselines compare against earlier weeks only', () => {
  const runs = [
    run('w1', '2026-09-22', 20, 6000),
    run('w2', '2026-09-29', 30, 9000),
    run('w3', '2026-10-06', 40, 12000),
    run('w4', '2026-10-13', 24.7, 7400),
  ];
  const history = buildWeeklyHistory('2026-10-11', 4, [plan('p', '2026-10-15', 'planned', 11000)], runs);

  assert.deepEqual(history.map((point) => point.weekStart), ['2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11']);
  assert.equal(history[3].plannedKm, 11);
  assert.equal(history[3].plannedSeconds, 3300);

  const lastWeek = buildBaseline(history, '2026-10-11', 'last-week');
  assert.equal(lastWeek?.actualKm, 40);
  const avg = buildBaseline(history, '2026-10-11', 'four-week-avg');
  assert.equal(avg?.weeks, 3);
  assert.equal(avg?.actualKm, 30);
  assert.equal(buildBaseline(history, '2026-09-20', 'last-week'), null);

  const current = buildWeekSummary({ weekStart: '2026-10-11', plans: [], runs });
  const deltas = compareWeekToBaseline(current, lastWeek);
  assert.equal(deltas.distanceKm, -15.3);
  assert.equal(deltas.runs, 0);
  assert.equal(deltas.paceSeconds, 0);
  assert.deepEqual(compareWeekToBaseline(current, null), { distanceKm: null, seconds: null, runs: null, paceSeconds: null });
});

test('delta labels carry a sign or a word so direction does not depend on colour', () => {
  assert.equal(formatKmDelta(-3.6), '−3.6 km');
  assert.equal(formatKmDelta(2), '+2.0 km');
  assert.equal(formatKmDelta(0.01), 'same distance');
  assert.equal(formatKmDelta(null), null);
  assert.equal(formatMinutesDelta(19 * 60), '+19 min');
  assert.equal(formatMinutesDelta(-300), '−5 min');
  assert.equal(formatPaceDelta(-6), '6 s faster');
  assert.equal(formatPaceDelta(4), '4 s slower');
  assert.equal(formatPaceDelta(0), 'same pace');
  assert.equal(formatRunsDelta(1), '+1 run');
  assert.equal(formatRunsDelta(-2), '−2 runs');
  assert.equal(formatRunsDelta(0), 'same runs');
});
