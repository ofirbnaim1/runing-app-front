import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutComparisonResponseDto } from '../api/contracts';
import {
  addMonthsToKey,
  buildCumulative,
  buildIntensity,
  buildPaceTrend,
  buildPeriodHero,
  buildRepComparison,
  buildVolume,
  fitnessChangePercent,
  paceKindOf,
  parseProgressPeriod,
  periodWindow,
  pickComparePair,
  type ProgressPlan,
  type ProgressRun,
} from './progressPeriods.ts';
import { paceAxis } from './progressText.ts';

// Monday 19 October 2026; the week started on Sunday the 18th.
const TODAY = new Date(2026, 9, 19, 12);

let nextId = 0;
function run(day: string, km: number, extra: Partial<ProgressRun> = {}): ProgressRun {
  nextId += 1;
  return {
    activityId: `a${nextId}`,
    activityDate: `${day}T07:00:00`,
    date: day,
    totalDistanceKm: km,
    totalTimeSeconds: Math.round(km * 330),
    workoutName: '',
    avgHr: 145,
    ...extra,
  };
}

function plan(day: string, km: number, executionStatus: string, id = `p-${day}-${km}`): ProgressPlan {
  return { id, type: 'workout', title: 'Plan', scheduledDate: day, assignedWorkoutId: id, distanceMeters: km * 1000, executionStatus } as ProgressPlan;
}

test('parseProgressPeriod keeps the five periods and falls back to week', () => {
  assert.equal(parseProgressPeriod('quarter'), 'quarter');
  assert.equal(parseProgressPeriod('half'), 'half');
  assert.equal(parseProgressPeriod('fitness'), 'week');
  assert.equal(parseProgressPeriod(null), 'week');
});

test('addMonthsToKey clamps to the last day of a shorter month', () => {
  assert.equal(addMonthsToKey('2026-03-31', -1), '2026-02-28');
  assert.equal(addMonthsToKey('2026-10-19', -3), '2026-07-19');
  assert.equal(addMonthsToKey('2026-01-15', -2), '2025-11-15');
});

test('periodWindow: calendar periods run to their end and compare with the one before', () => {
  const week = periodWindow('week', TODAY);
  assert.deepEqual([week.start, week.end, week.prevStart, week.prevEnd, week.elapsedDays], ['2026-10-18', '2026-10-24', '2026-10-11', '2026-10-17', 2]);
  const month = periodWindow('month', TODAY);
  assert.deepEqual([month.start, month.end, month.prevStart, month.prevEnd, month.elapsedDays, month.fullDays, month.prevDays], ['2026-10-01', '2026-10-31', '2026-09-01', '2026-09-30', 19, 31, 30]);
  const year = periodWindow('year', TODAY);
  assert.deepEqual([year.start, year.end, year.prevStart, year.prevEnd, year.rolling], ['2026-01-01', '2026-12-31', '2025-01-01', '2025-12-31', false]);
});

test('periodWindow: 3 months and half a year end today and compare with the same length before', () => {
  const quarter = periodWindow('quarter', TODAY);
  assert.deepEqual([quarter.start, quarter.end, quarter.prevStart, quarter.prevEnd, quarter.rolling], ['2026-07-20', '2026-10-19', '2026-04-20', '2026-07-19', true]);
  const half = periodWindow('half', TODAY);
  assert.deepEqual([half.start, half.end, half.prevStart, half.prevEnd], ['2026-04-20', '2026-10-19', '2025-10-20', '2026-04-19']);
});

test('buildPeriodHero compares the month to date with the same date of last month', () => {
  const runs = [run('2026-10-05', 10), run('2026-10-15', 8), run('2026-09-10', 5), run('2026-09-25', 20)];
  const plans = [plan('2026-10-05', 10, 'completed'), plan('2026-10-12', 12, 'missed'), plan('2026-10-26', 30, 'planned')];
  plans[0].title = 'טמפו 10 ק"מ';
  plans[1].title = 'ריצה קלה';
  const hero = buildPeriodHero(periodWindow('month', TODAY), runs, plans);
  assert.deepEqual(hero.current, { km: 18, seconds: 18 * 330, runs: 2 });
  assert.equal(hero.previous?.km, 5);
  assert.equal(hero.deltaKm, 13);
  assert.equal(hero.deltaPercent, 260);
  assert.equal(hero.plannedKm, 52);
  assert.deepEqual(hero.keyWorkouts, { done: 1, due: 1, percent: 100 });
});

test('buildPeriodHero has no previous total before the first run, and no plan bar for long periods', () => {
  const runs = [run('2026-10-05', 10)];
  const hero = buildPeriodHero(periodWindow('month', TODAY), runs, []);
  assert.equal(hero.previous, null);
  assert.equal(hero.deltaKm, null);
  const quarter = buildPeriodHero(periodWindow('quarter', TODAY), runs, [plan('2026-10-05', 10, 'completed')]);
  assert.equal(quarter.plannedKm, null);
});

test('buildPeriodHero falls back to the weekly target for the week', () => {
  const hero = buildPeriodHero(periodWindow('week', TODAY), [run('2026-10-18', 6)], [], 40);
  assert.equal(hero.plannedKm, 40);
});

test('buildCumulative: the current line stops today, the previous one covers its whole period', () => {
  const runs = [run('2026-10-01', 5), run('2026-10-03', 7), run('2026-09-02', 4)];
  const series = buildCumulative(periodWindow('month', TODAY), runs);
  assert.equal(series.current.length, 19);
  assert.equal(series.previous.length, 30);
  assert.equal(series.length, 31);
  assert.equal(series.current[0], 5);
  assert.equal(series.current[2], 12);
  assert.equal(series.current[18], 12);
  assert.equal(series.previous[0], 0);
  assert.equal(series.previous[29], 4);
});

test('totals count a run once even when the list repeats it', () => {
  const single = run('2026-10-05', 10);
  const hero = buildPeriodHero(periodWindow('month', TODAY), [single, { ...single }], []);
  assert.equal(hero.current.runs, 1);
  assert.equal(hero.current.km, 10);
});

test('buildVolume splits planned and unplanned km and averages the last 4 closed weeks', () => {
  const runs = [
    run('2026-10-18', 6, { isPlanned: true }),
    run('2026-10-12', 10, { assignedWorkoutId: 'w1' }),
    run('2026-10-13', 4),
    run('2026-10-05', 20, { plannedWorkoutKey: 'lib-1' }),
    run('2026-09-28', 30, { isPlanned: true }),
  ];
  const volume = buildVolume('month', runs, [plan('2026-10-12', 12, 'completed')], TODAY);
  assert.equal(volume.unit, 'week');
  assert.equal(volume.buckets.length, 12);
  const current = volume.buckets[11];
  assert.equal(current.key, '2026-10-18');
  assert.equal(current.isCurrent, true);
  assert.equal(current.plannedDoneKm, 6);
  const last = volume.buckets[10];
  assert.deepEqual([last.key, last.plannedDoneKm, last.unplannedKm, last.totalKm, last.plannedKm], ['2026-10-11', 10, 4, 14, 12]);
  // Closed weeks from the first run on: 27.9 (30), 4.10 (20), 11.10 (14); the empty weeks before are skipped.
  assert.equal(volume.averageOf, 3);
  assert.equal(volume.averageKm, 21);
});

test('buildVolume uses months for half a year and a year', () => {
  const half = buildVolume('half', [run('2026-10-02', 10)], [], TODAY);
  assert.equal(half.unit, 'month');
  assert.deepEqual(half.buckets.map((bucket) => bucket.key), ['2026-05-01', '2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01']);
  assert.equal(buildVolume('year', [], [], TODAY).buckets.length, 12);
  assert.equal(buildVolume('quarter', [], [], TODAY).buckets.length, 13);
});

test('paceKindOf: by the workout name, else easy when most of the time was in zones 1-2', () => {
  assert.equal(paceKindOf({ workoutName: 'ריצה קלה', hrZoneSeconds: null }), 'easy');
  assert.equal(paceKindOf({ workoutName: 'ריצה ארוכה', hrZoneSeconds: null }), 'long');
  assert.equal(paceKindOf({ workoutName: 'טמפו 20 דק׳', hrZoneSeconds: null }), 'threshold');
  assert.equal(paceKindOf({ workoutName: 'אינטרוולים 5×1K', hrZoneSeconds: [600, 600, 0, 0, 0] }), null);
  assert.equal(paceKindOf({ workoutName: '', hrZoneSeconds: [600, 1200, 300, 0, 0] }), 'easy');
  assert.equal(paceKindOf({ workoutName: '', hrZoneSeconds: [0, 600, 600, 600, 0] }), null);
  assert.equal(paceKindOf({ workoutName: '', hrZoneSeconds: null }), null);
});

test('buildPaceTrend averages pace by week and measures the gain from the first week to the last', () => {
  const easy = (day: string, paceSeconds: number, hr: number) => run(day, 10, { workoutName: 'ריצה קלה', totalTimeSeconds: paceSeconds * 10, avgHr: hr });
  const runs = [
    easy('2026-08-03', 360, 145),
    easy('2026-08-10', 358, 144),
    easy('2026-10-06', 348, 142),
    easy('2026-10-13', 346, 141),
    run('2026-10-13', 10, { workoutName: 'אינטרוולים', totalTimeSeconds: 2400 }),
  ];
  const trend = buildPaceTrend(runs, 'easy', 12, TODAY);
  assert.equal(trend.points.length, 12);
  assert.equal(trend.points[11].weekStart, '2026-10-18');
  assert.equal(trend.points.filter((point) => point.paceSeconds !== null).length, 4);
  // The first and last weeks, the values the chart labels: 360 - 346 = 14 seconds faster; HR 141 - 145 = -4.
  assert.equal(trend.gainSeconds, 14);
  assert.equal(trend.hrChange, -4);
  assert.equal(trend.spanWeeks, 10);
});

test('buildPaceTrend has no gain with fewer than two weeks of runs', () => {
  const trend = buildPaceTrend([run('2026-10-13', 10, { workoutName: 'ריצה ארוכה' })], 'long', 12, TODAY);
  assert.equal(trend.gainSeconds, null);
  assert.equal(trend.spanWeeks, 0);
});

test('buildIntensity adds up to exactly 100 and ignores runs without zones', () => {
  const runs = [
    run('2026-10-02', 10, { hrZoneSeconds: [1000, 1000, 300, 200, 0] }),
    run('2026-10-05', 8, { hrZoneSeconds: [500, 500, 100, 100, 133] }),
    run('2026-10-06', 5, { hrZoneSeconds: null }),
  ];
  const split = buildIntensity(runs, '2026-10-01', '2026-10-19');
  assert.ok(split);
  assert.equal(split.easy + split.moderate + split.hard, 100);
  assert.equal(split.runs, 2);
  assert.equal(buildIntensity(runs, '2026-09-01', '2026-09-30'), null);
});

test('fitnessChangePercent compares the first and the last day', () => {
  assert.equal(fitnessChangePercent([{ fitness: 40 }, { fitness: 47.2 }]), 18);
  assert.equal(fitnessChangePercent([{ fitness: 0.4 }, { fitness: 20 }]), null);
  assert.equal(fitnessChangePercent([{ fitness: 40 }]), null);
});

test('pickComparePair finds the newest planned run that repeats an earlier workout', () => {
  const runs = [
    run('2026-10-18', 6),
    run('2026-10-15', 9, { plannedWorkoutKey: 'int-5x1k', workoutName: 'אינטרוולים 5×1 ק״מ' }),
    run('2026-10-10', 12, { plannedWorkoutKey: 'long-12', workoutName: 'ארוכה' }),
    run('2026-09-21', 9, { plannedWorkoutKey: 'int-5x1k', workoutName: 'אינטרוולים 5×1 ק״מ' }),
  ];
  const pair = pickComparePair(runs);
  assert.equal(pair?.latest.activityId, runs[1].activityId);
  assert.equal(pair?.previous.activityId, runs[3].activityId);
  assert.equal(pickComparePair([run('2026-10-18', 6), run('2026-10-11', 6)]), null);
});

test('pickComparePair matches planned runs by name when the library key is missing', () => {
  const runs = [
    run('2026-10-15', 9, { isPlanned: true, workoutName: 'Tempo  20' }),
    run('2026-10-01', 9, { workoutName: 'tempo 20' }),
    run('2026-09-20', 9, { assignedWorkoutId: 'x', workoutName: 'tempo 20' }),
  ];
  assert.equal(pickComparePair(runs)?.previous.activityId, runs[2].activityId);
});

function step(activityId: string, intensity: string, km: number, seconds: number, hr: number) {
  return { activityId, hasStep: true, hasActualData: true, intensity, actualDistanceKm: km, actualTimeSeconds: seconds, actualAvgHr: hr };
}

test('buildRepComparison lines up the work reps and skips warm-up and recovery', () => {
  const comparison = {
    stepSeries: [
      { stepPosition: 1, values: [step('new', 'warmup', 2, 720, 130), step('old', 'warmup', 2, 730, 131)] },
      { stepPosition: 2, values: [step('new', 'interval', 1, 244, 168), step('old', 'interval', 1, 249, 171)] },
      { stepPosition: 3, values: [step('new', 'recovery', 0.4, 180, 150), step('old', 'recovery', 0.4, 180, 150)] },
      { stepPosition: 4, values: [step('new', 'active', 1, 242, 170), step('old', 'active', 1, 249, 173)] },
    ],
    lapSeries: [],
  } as unknown as Pick<WorkoutComparisonResponseDto, 'stepSeries' | 'lapSeries'>;
  const reps = buildRepComparison(comparison, 'new', 'old');
  assert.equal(reps?.unit, 'rep');
  assert.equal(reps?.points.length, 2);
  assert.deepEqual(reps?.points[0], { latestPace: 244, previousPace: 249, latestHr: 168, previousHr: 171 });
  assert.equal(reps?.gainSeconds, 6);
  assert.equal(reps?.hrChange, -3);
});

test('buildRepComparison falls back to laps, and gives null when nothing lines up', () => {
  const lap = (activityId: string, km: number, seconds: number) => ({ activityId, distanceKm: km, timeSeconds: seconds, avgHr: 150 });
  const comparison = {
    stepSeries: [],
    lapSeries: [
      { lapIndex: 0, values: [lap('new', 1, 300), lap('old', 1, 310)] },
      { lapIndex: 1, values: [lap('new', 1, 296), lap('old', 1, 300)] },
    ],
  } as unknown as Pick<WorkoutComparisonResponseDto, 'stepSeries' | 'lapSeries'>;
  const laps = buildRepComparison(comparison, 'new', 'old');
  assert.equal(laps?.unit, 'lap');
  assert.equal(laps?.gainSeconds, 7);
  assert.equal(laps?.hrChange, 0);
  assert.equal(buildRepComparison({ stepSeries: [], lapSeries: [] } as unknown as Pick<WorkoutComparisonResponseDto, 'stepSeries' | 'lapSeries'>, 'new', 'old'), null);
});

test('the pace axis has round ends and a round middle tick', () => {
  // 5:38–6:07 with room is 5:30 … 6:20, whose middle would be 5:55: the span grows to 5:30 / 6:00 / 6:30.
  assert.deepEqual(paceAxis([338, 367]), { min: 330, max: 390, ticks: [330, 360, 390] });
  // An even span already has a round middle.
  assert.deepEqual(paceAxis([338, 357]), { min: 330, max: 370, ticks: [330, 350, 370] });
  // There is room of at least 6 s on both sides.
  const axis = paceAxis([241, 256]);
  assert.ok(axis.min <= 235 && axis.max >= 262);
  assert.equal(axis.ticks[1] % 10, 0);
});

test("buildPeriodHero counts the coach's key sessions, today's included before it is run", () => {
  const plans = [plan('2026-10-18', 18, 'completed'), plan('2026-10-19', 10, 'planned'), plan('2026-10-23', 8, 'planned')];
  plans[0].title = 'ריצה קלה';
  plans[0].isKeySession = true;
  plans[1].title = 'אימון ארוך';
  plans[1].isKeySession = true;
  plans[2].title = 'אינטרוולים 5×1';
  plans[2].isKeySession = true;
  const hero = buildPeriodHero(periodWindow('week', TODAY), [], plans);
  assert.deepEqual(hero.keyWorkouts, { done: 1, due: 2, percent: 50 }, 'today is due, a later day is not');
  plans[0].isKeySession = false;
  assert.deepEqual(buildPeriodHero(periodWindow('week', TODAY), [], plans).keyWorkouts, { done: 0, due: 1, percent: 0 }, 'the flag beats the name');
});
