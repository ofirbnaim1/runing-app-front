import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { buildPlanScores } from './planScores.ts';
import { buildWeeklyInsight, buildWeeklyMetricItems, readZoneMinutes, resolveWeekDayLink } from './weeklyInsight.ts';
import { buildWeekSummary } from './weeklySummary.ts';

const NO_SCORES = buildPlanScores({});

test('the Weekly sentence names the km, the change and the plan', () => {
  assert.equal(
    buildWeeklyInsight({
      summary: { actualKm: 24.66, runCount: 3, plannedCount: 4 },
      distanceDeltaKm: 3.2,
      baselineMode: 'last-week',
      isCurrentWeek: true,
      scores: buildPlanScores({ doneCount: 3, dueCount: 3, executionScore: 0.92 }),
      upcomingCount: 1,
    }),
    'So far you ran 24.7 km, 3.2 km more than last week; 3 of 3 planned workouts done (92% on target), 1 still to come.',
  );
  assert.equal(
    buildWeeklyInsight({
      summary: { actualKm: 30, runCount: 4, plannedCount: 0 },
      distanceDeltaKm: -5.04,
      baselineMode: 'four-week-avg',
      isCurrentWeek: false,
      scores: NO_SCORES,
      upcomingCount: 0,
    }),
    'You ran 30.0 km, 5.0 km less than your 4-week average.',
  );
  assert.equal(
    buildWeeklyInsight({ summary: { actualKm: 10, runCount: 1, plannedCount: 0 }, distanceDeltaKm: 0, baselineMode: 'last-week', isCurrentWeek: false, scores: NO_SCORES, upcomingCount: 0 }),
    'You ran 10.0 km, the same as last week.',
  );
});

test('a week without runs says so, and mentions what is still planned', () => {
  assert.equal(
    buildWeeklyInsight({ summary: { actualKm: 0, runCount: 0, plannedCount: 2 }, distanceDeltaKm: -12, baselineMode: 'last-week', isCurrentWeek: true, scores: NO_SCORES, upcomingCount: 2 }),
    'No runs yet this week; 2 planned workouts to come.',
  );
  assert.equal(
    buildWeeklyInsight({ summary: { actualKm: 0, runCount: 0, plannedCount: 0 }, distanceDeltaKm: null, baselineMode: 'last-week', isCurrentWeek: false, scores: NO_SCORES, upcomingCount: 0 }),
    'No runs this week.',
  );
});

test('a day opens its run, else its planned workout; a rest day opens nothing', () => {
  const summary = buildWeekSummary({
    weekStart: '2026-10-11',
    plans: [
      { id: 'p1', type: 'planned', title: 'Tempo', scheduledDate: '2026-10-13', assignedWorkoutId: 'a1', distanceMeters: 8000, durationSeconds: 2400, executionStatus: 'completed' },
      { id: 'p2', type: 'planned', title: 'Long run', scheduledDate: '2026-10-17', assignedWorkoutId: 'a2', distanceMeters: 18000, durationSeconds: 6000, executionStatus: 'planned' },
    ],
    runs: [
      { activityId: 'r1', activityDate: '2026-10-13', date: '2026-10-13', totalDistanceKm: 8.1, totalTimeSeconds: 2380 },
      { activityId: 'r2', activityDate: '2026-10-14', date: '2026-10-14', totalDistanceKm: 5, totalTimeSeconds: 1800 },
      { activityId: 'r3', activityDate: '2026-10-14', date: '2026-10-14', totalDistanceKm: 3, totalTimeSeconds: 1000 },
    ],
  });
  const [sun, , tue, wed, , , sat] = summary.days;
  assert.deepEqual(wed.activityIds, ['r2', 'r3']);
  assert.deepEqual(resolveWeekDayLink(tue), { kind: 'run', activityId: 'r1', title: 'Tempo' });
  assert.deepEqual(resolveWeekDayLink(wed), { kind: 'day', dayKey: '2026-10-14' });
  assert.deepEqual(resolveWeekDayLink(sat), { kind: 'planned', assignedWorkoutId: 'a2', title: 'Long run' });
  assert.equal(resolveWeekDayLink(sun), null);
  assert.deepEqual(
    resolveWeekDayLink({ dayKey: '2026-10-13', planned: [], activityIds: ['r1', 'r2'] }),
    { kind: 'day', dayKey: '2026-10-13' },
  );
});

test('the Zones chip appears only with time-in-zone data', () => {
  assert.equal(readZoneMinutes(null), null);
  assert.equal(readZoneMinutes([0, 0, 0, 0, 0]), null);
  assert.deepEqual(readZoneMinutes([10, 40, null, 5]), [10, 40, 0, 5, 0]);
  assert.deepEqual(buildWeeklyMetricItems(null).map((item) => item.value), ['distance', 'time', 'load']);
  assert.deepEqual(buildWeeklyMetricItems([10, 40, 0, 5, 0]).map((item) => item.value), ['distance', 'time', 'load', 'zones']);
});

test('Progress Weekly opens with the sentence, then three numbers, shows skeletons while loading and keeps the day list', () => {
  const weekly = readFileSync(resolve(import.meta.dirname, '../components/progress/WeeklyTab.tsx'), 'utf8');
  assert.match(weekly, /runs === null\) return <Skeleton \/>/);
  assert.ok(weekly.indexOf('data-testid="progress-sentence"') < weekly.indexOf('<StatTile'));
  assert.ok(weekly.indexOf('<StatTile') < weekly.indexOf('<PlannedDoneChart'));
  assert.match(weekly, /<DayList days=\{summary\.days\} onOpen=\{openDay\} \/>/);
  assert.match(weekly, /navigate\(`\/workout\/\$\{link\.activityId\}`/);
  assert.doesNotMatch(weekly, /fetchMyTrainingProfile|ZONE_METHOD_LABELS|Training paces/);
});
