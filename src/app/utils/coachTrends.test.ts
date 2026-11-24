import assert from 'node:assert/strict';
import test from 'node:test';
import type { AssignedWorkout } from '../api/planning-contracts';
import { buildCoachTrends, coachWindow, firstRunDay, inWindow, longestCoveredPeriod, periodCovered, toProgressPlan, type CoachRun } from './coachTrends.ts';
import type { ProgressPlan } from './progressPeriods.ts';
import { addDaysToKey } from './weeklySummary.ts';

// Monday; this week started Sunday 2026-11-22.
const TODAY = '2026-11-23';

let seq = 0;
function run(day: string, km: number, extra: Partial<CoachRun> = {}): CoachRun {
  seq += 1;
  return {
    activityId: `a${seq}`,
    activityDate: `${day}T07:00:00`,
    date: day,
    localDate: day,
    totalDistanceKm: km,
    totalTimeSeconds: km * 330,
    workoutName: 'Easy run',
    avgHr: 135,
    ...extra,
  };
}

function plan(day: string, km: number, status: string, extra: Partial<ProgressPlan & { code: string }> = {}): ProgressPlan & { code?: string } {
  seq += 1;
  return {
    id: `p${seq}`,
    type: 'planned',
    title: 'Easy run',
    scheduledDate: day,
    assignedWorkoutId: `p${seq}`,
    distanceMeters: km * 1000,
    isKeySession: false,
    executionStatus: status,
    ...extra,
  } as ProgressPlan & { code?: string };
}

test('windows: a week is the shown week, months are 5 / 9 / 13 / 17 weeks ending this week', () => {
  const week = coachWindow('week', TODAY);
  assert.deepEqual([week.start, week.end, week.last, week.prevStart, week.prevEnd, week.prevLast], ['2026-11-22', '2026-11-28', TODAY, '2026-11-15', '2026-11-21', '2026-11-16']);
  const past = coachWindow('week', TODAY, '2026-11-10');
  assert.deepEqual([past.start, past.end, past.last], ['2026-11-08', '2026-11-14', '2026-11-14']);
  assert.equal(coachWindow('week', TODAY, '2026-12-20').start, '2026-11-22', 'a future week falls back to this week');
  const month = coachWindow('1', TODAY);
  assert.deepEqual([month.weeks, month.start, month.end, month.prevStart, month.prevEnd], [5, '2026-10-25', '2026-11-28', '2026-09-20', '2026-10-24']);
  assert.equal(coachWindow('4', TODAY).weeks, 17);
  assert.equal(coachWindow('4', TODAY).start, '2026-08-02');
});

test('coverage: a range starting before the first saved run is not covered (its first week allowed)', () => {
  // Yuval Rozner, 2026-11-24: 3 and 4 months showed the same numbers, her runs start after the 4 months range does.
  const threeStart = coachWindow('3', TODAY).start;
  const fourStart = coachWindow('4', TODAY).start;
  const first = firstRunDay([
    { activityId: 'b', date: '2026-09-10', totalDistanceKm: 8 } as CoachRun,
    { activityId: 'a', date: threeStart, totalDistanceKm: 5 } as CoachRun,
  ]);
  assert.equal(first, threeStart);
  assert.equal(periodCovered('3', first, TODAY), true);
  assert.equal(periodCovered('4', first, TODAY), false);
  assert.equal(longestCoveredPeriod(first, TODAY), '3');
  assert.equal(periodCovered('4', addDaysToKey(fourStart, 6), TODAY), true, 'a run in the first week covers it');
  assert.equal(periodCovered('4', addDaysToKey(fourStart, 7), TODAY), false);
  assert.equal(periodCovered('4', '', TODAY), true, 'no runs: the cards show their own empty state');
  assert.equal(periodCovered('week', TODAY, TODAY), true);
  assert.equal(longestCoveredPeriod(TODAY, TODAY), 'week');
});

test('hero: km, runs and the period before up to the same point', () => {
  const runs = [
    run('2026-11-22', 10), run('2026-11-23', 8), // this week
    run('2026-11-15', 12), run('2026-11-16', 5), run('2026-11-18', 9), // last week: only Sun + Mon count
  ];
  const week = buildCoachTrends({ period: 'week', runs, plans: [], today: TODAY });
  assert.equal(week.doneKm, 18);
  assert.equal(week.runs, 2);
  assert.equal(week.previousKm, 17);
  assert.equal(week.deltaKm, 1);
  assert.equal(week.deltaPercent, 6);
  assert.deepEqual(week.previousWeeks, [26]);
});

test('hero: no previous total before the first run', () => {
  const trends = buildCoachTrends({ period: '1', runs: [run('2026-11-20', 6)], plans: [], today: TODAY });
  assert.equal(trends.previousKm, null);
  assert.equal(trends.deltaPercent, null);
});

test('volume: weekly buckets split planned and unplanned, steady weeks within ±20% of the average', () => {
  const runs = [
    run('2026-10-26', 30, { assignedWorkoutId: 'x1', isPlanned: true }),
    run('2026-11-02', 32, { assignedWorkoutId: 'x2', isPlanned: true }),
    run('2026-11-09', 28),
    run('2026-11-16', 50, { assignedWorkoutId: 'x3', isPlanned: true }),
    run('2026-11-23', 5),
  ];
  const trends = buildCoachTrends({ period: '1', runs, plans: [plan('2026-11-16', 40, 'completed')], today: TODAY });
  assert.equal(trends.weeks.length, 5);
  assert.deepEqual(trends.weeks.map((week) => week.totalKm), [30, 32, 28, 50, 5]);
  assert.equal(trends.weeks[3].plannedDoneKm, 50);
  assert.equal(trends.weeks[2].unplannedKm, 28);
  assert.equal(trends.weeks[3].plannedKm, 40);
  assert.equal(trends.weeks[4].isCurrent, true);
  assert.equal(trends.closedWeeks, 4);
  assert.equal(trends.averageKm, 35);
  assert.equal(trends.steadyWeeks, 3);
  assert.equal(trends.peakKm, 50);
});

test('quality: done of due, and the missed ones newest first with their code', () => {
  const plans = [
    plan('2026-11-03', 10, 'completed', { isKeySession: true }),
    plan('2026-11-10', 10, 'missed', { isKeySession: true, title: 'Intervals', code: 'INT · 5×1K' }),
    plan('2026-11-17', 10, 'missed', { isKeySession: true, title: 'Tempo', code: 'TMP · 3×3K' }),
    plan('2026-11-18', 8, 'missed'), // not a quality workout
    plan('2026-09-01', 10, 'missed', { isKeySession: true }), // before the month
  ];
  const trends = buildCoachTrends({ period: '1', runs: [], plans, today: TODAY });
  assert.deepEqual([trends.quality.done, trends.quality.due], [1, 3]);
  assert.deepEqual(trends.missed.map((item) => [item.date, item.code]), [['2026-11-17', 'TMP · 3×3K'], ['2026-11-10', 'INT · 5×1K']]);
  assert.deepEqual([trends.adherence.done, trends.adherence.due], [1, 4]);
  const week = buildCoachTrends({ period: 'week', runs: [], plans, today: TODAY });
  assert.equal(week.missed.length, 0, 'the week shows only its own');
});

test('signals: a volume jump against the 4 weeks before, warn first', () => {
  const runs = [run('2026-10-25', 20), run('2026-11-01', 20), run('2026-11-08', 20), run('2026-11-15', 20), run('2026-11-22', 30)];
  const trends = buildCoachTrends({ period: 'week', runs, plans: [], today: TODAY });
  const jump = trends.signals.find((signal) => signal.kind === 'jump');
  assert.ok(jump && jump.kind === 'jump');
  assert.equal(jump.percent, 50);
  assert.equal(jump.tone, 'warn');
  assert.equal(trends.signals[0].tone, 'warn');
});

test('signals: easy runs over 70% of max heart rate', () => {
  const runs = [run('2026-11-16', 8, { avgHr: 150 }), run('2026-11-18', 8, { avgHr: 148 }), run('2026-11-20', 8, { avgHr: 130 }), run('2026-11-21', 8, { avgHr: 132, workoutName: 'Intervals 5x1K' })];
  const trends = buildCoachTrends({ period: '1', runs, plans: [], today: TODAY, maxHr: 200 });
  const fast = trends.signals.find((signal) => signal.kind === 'easyFast');
  assert.ok(fast && fast.kind === 'easyFast');
  assert.deepEqual([fast.over, fast.total, fast.ceiling, fast.tone], [2, 3, 140, 'warn']);
  assert.equal(buildCoachTrends({ period: '1', runs, plans: [], today: TODAY }).signals.some((signal) => signal.kind === 'easyFast'), false, 'no max HR, no signal');
});

test('signals: the longest gap without a run, up to today', () => {
  const runs = [run('2026-11-01', 8), run('2026-11-02', 8), run('2026-11-12', 8), run('2026-11-21', 8)];
  const trends = buildCoachTrends({ period: '1', runs, plans: [], today: TODAY });
  const gap = trends.signals.find((signal) => signal.kind === 'gap');
  assert.ok(gap && gap.kind === 'gap');
  assert.deepEqual([gap.days, gap.from, gap.to, gap.lastRun, gap.tone], [9, '2026-11-03', '2026-11-11', '2026-11-21', 'warn']);
});

test('signals: effort on easy runs and quality score against the period before', () => {
  const plans = [plan('2026-11-10', 10, 'completed', { isKeySession: true }), plan('2026-10-10', 10, 'completed', { isKeySession: true })];
  const runs = [
    run('2026-11-10', 10, { assignedWorkoutId: plans[0].assignedWorkoutId, complianceScore: 0.9, workoutName: 'Intervals' }),
    run('2026-10-10', 10, { assignedWorkoutId: plans[1].assignedWorkoutId, complianceScore: 0.8, workoutName: 'Intervals' }),
    run('2026-11-12', 8, { athleteFeedback: { rpe: 5 } }),
    run('2026-10-12', 8, { athleteFeedback: { rpe: 3 } }),
  ];
  const trends = buildCoachTrends({ period: '1', runs, plans, today: TODAY });
  const effort = trends.signals.find((signal) => signal.kind === 'easyEffort');
  const score = trends.signals.find((signal) => signal.kind === 'qualityScore');
  assert.ok(effort && effort.kind === 'easyEffort');
  assert.deepEqual([effort.before, effort.now, effort.tone], [3, 5, 'warn']);
  assert.ok(score && score.kind === 'qualityScore');
  assert.deepEqual([score.before, score.now, score.tone], [80, 90, 'good']);
});

test('toProgressPlan maps a coach assignment; inWindow keeps the period days', () => {
  const mapped = toProgressPlan({ assignedWorkoutId: 'w1', name: 'Tempo', scheduledDate: '2026-11-17', estimatedDistanceMeters: 12000, isKeySession: true, executionStatus: 'missed', status: 'sent', code: 'TMP' } as unknown as AssignedWorkout);
  assert.deepEqual([mapped.assignedWorkoutId, mapped.title, mapped.distanceMeters, mapped.isKeySession, mapped.code], ['w1', 'Tempo', 12000, true, 'TMP']);
  const window = coachWindow('week', TODAY);
  assert.deepEqual(inWindow([{ d: '2026-11-21' }, { d: '2026-11-22' }, { d: '2026-11-28' }, { d: '2026-11-29' }], (item) => item.d, window).map((item) => item.d), ['2026-11-22', '2026-11-28']);
});

test('cumulative: by day for a week (to today), by week for a month', () => {
  const runs = [run('2026-11-22', 10), run('2026-11-23', 5), run('2026-11-15', 8), run('2026-11-18', 4), run('2026-11-09', 20)];
  const week = buildCoachTrends({ period: 'week', runs, plans: [], today: TODAY }).cumulative;
  assert.equal(week.unit, 'day');
  assert.equal(week.keys.length, 7);
  assert.deepEqual(week.current, [10, 15]);
  assert.deepEqual(week.previous, [8, 8, 8, 12, 12, 12, 12]);
  const month = buildCoachTrends({ period: '1', runs, plans: [], today: TODAY }).cumulative;
  assert.equal(month.unit, 'week');
  assert.deepEqual(month.current, [0, 0, 20, 32, 47]);
});

test('signals: a partial open week is no volume drop, and the longest run compares closed weeks', () => {
  const runs = [run('2026-10-25', 20), run('2026-11-01', 20), run('2026-11-08', 20), run('2026-11-15', 10), run('2026-11-16', 12), run('2026-11-22', 3)];
  const week = buildCoachTrends({ period: 'week', runs, plans: [], today: TODAY });
  assert.equal(week.signals.some((signal) => signal.kind === 'jump' && signal.weekStart === '2026-11-22'), false, 'the open week is not judged on 3 km');
  const month = buildCoachTrends({ period: '1', runs, plans: [], today: TODAY });
  const jump = month.signals.find((signal) => signal.kind === 'jump');
  assert.ok(!jump || jump.kind !== 'jump' || jump.weekStart !== '2026-11-22');
  const long = month.signals.find((signal) => signal.kind === 'longRun');
  assert.ok(long && long.kind === 'longRun');
  assert.equal(long.last, 12, 'last closed week, not the open one');
});
