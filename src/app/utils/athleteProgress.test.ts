import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutComparisonMainSetDto } from '../api/contracts';
import {
  buildProgressRows,
  buildProgressVerdict,
  groupProgressWeeks,
  ALL_PROGRESS_KINDS,
  kindTrend,
  mainPartCandidates,
  matchesFilter,
  paceSeriesByWeek,
  progressKindOf,
  toggleProgressKind,
  type ProgressRow,
} from './athleteProgress.ts';
import { coachWindow, type CoachRun } from './coachTrends.ts';

test('the type filter takes several types: a tap takes one off and the rest stay; clear turns all off, then all back on', () => {
  const noEasy = toggleProgressKind(ALL_PROGRESS_KINDS, 'easy');
  assert.equal(noEasy.has('easy'), false);
  for (const kind of ['tempo', 'intervals', 'long', 'unplanned'] as const) assert.ok(noEasy.has(kind), `${kind} stays on`);
  const row = (kind: ProgressRow['kind']) => ({ kind } as ProgressRow);
  assert.equal(matchesFilter(row('easy'), noEasy), false);
  assert.equal(matchesFilter(row('tempo'), noEasy), true);
  const none = toggleProgressKind(noEasy, '*');
  assert.equal(none.size, 0, 'clear turns every type off');
  assert.deepEqual([...toggleProgressKind(none, 'tempo')], ['tempo'], 'after clear, a tap shows only that type');
  assert.equal(toggleProgressKind(none, '*').size, ALL_PROGRESS_KINDS.size, 'with none on, the clear chip turns all back on');
  assert.equal(toggleProgressKind(noEasy, 'easy').has('easy'), true, 'a second tap brings the type back');
});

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
    workoutName: 'ריצה',
    avgHr: 150,
    ...extra,
  } as CoachRun;
}

function set(km: number, pace: number, hr = 170, reps = 5): WorkoutComparisonMainSetDto {
  return { repCount: reps, distanceKm: km, timeSeconds: km * pace, paceSeconds: pace, avgHr: hr, spreadSeconds: 2 } as WorkoutComparisonMainSetDto;
}

function row(day: string, kind: ProgressRow['kind'], mainPace: number | null, totalPace = 330): ProgressRow {
  return {
    activityId: day,
    day,
    name: '',
    kind,
    total: { km: 10, paceSeconds: totalPace, hr: 150 },
    main: mainPace === null ? null : { km: 5, paceSeconds: mainPace, hr: 170, reps: 5 },
    structure: null,
  };
}

test('the main part says what was run: reps only, a fartlek with its fast and easy parts', () => {
  const window = coachWindow('1', TODAY);
  const reps = run('2026-11-22', 14, { assignedWorkoutId: 'w1', isPlanned: true });
  const fartlek = run('2026-11-20', 12, { assignedWorkoutId: 'w2', isPlanned: true });
  const named = run('2026-11-19', 12, { assignedWorkoutId: 'w3', isPlanned: true });
  const both = { structure: '6×3m', alternatingStructure: '6×(3m/2m)' };
  const rows = buildProgressRows({
    runs: [reps, fartlek, named],
    plans: [
      { assignedWorkoutId: 'w1', title: 'FRTK·5×(1K@T›1K@T/5m)', workoutType: 'intervals' },
      { assignedWorkoutId: 'w2', title: 'x', workoutType: 'fartlek' },
      { assignedWorkoutId: 'w3', title: 'FRTK·6×(3m@10K+2m@E)' },
    ],
    mainParts: new Map([
      [reps.activityId, { ...set(10, 230, 171, 10), structure: '10×1K', alternatingStructure: null }],
      [fartlek.activityId, { ...set(7.2, 250), ...both }],
      [named.activityId, { ...set(7.2, 250), ...both }],
    ]),
    window,
  });
  assert.equal(rows[0].structure, '10×1K', 'the floats between rounds are not part of it');
  assert.equal(rows[1].structure, '6×(3m/2m)', 'a fartlek shows its parts');
  assert.equal(rows[2].structure, '6×(3m/2m)', 'a FRTK name is a fartlek too');
});

test('the type comes from the plan first, then from the name; no plan is unplanned', () => {
  const planned = { assignedWorkoutId: 'w1', isPlanned: true };
  assert.equal(progressKindOf(run(TODAY, 10, planned), { assignedWorkoutId: 'w1', title: 'x', workoutType: 'progression' }), 'tempo');
  assert.equal(progressKindOf(run(TODAY, 10, planned), { assignedWorkoutId: 'w1', title: 'x', workoutType: 'hills' }), 'intervals');
  assert.equal(progressKindOf(run(TODAY, 10, planned), { assignedWorkoutId: 'w1', title: 'ריצה ארוכה 18 ק"מ' }), 'long');
  assert.equal(progressKindOf(run(TODAY, 10), undefined), 'unplanned');
});

test('rows keep the main part apart from the whole run and drop a main part that is the whole run', () => {
  const window = coachWindow('1', TODAY);
  const quality = run('2026-11-22', 12, { assignedWorkoutId: 'w1', isPlanned: true, totalTimeSeconds: 12 * 300 });
  const continuous = run('2026-11-20', 10, { assignedWorkoutId: 'w2', isPlanned: true });
  const easy = run('2026-11-18', 8);
  const rows = buildProgressRows({
    runs: [easy, quality, continuous, quality],
    plans: [
      { assignedWorkoutId: 'w1', title: '5×1000', workoutType: 'intervals' },
      { assignedWorkoutId: 'w2', title: 'טמפו', workoutType: 'tempo' },
    ],
    mainParts: new Map([
      [quality.activityId, set(5, 240)],
      [continuous.activityId, set(9.5, 280)],
    ]),
    window,
  });
  assert.deepEqual(rows.map((item) => item.day), ['2026-11-22', '2026-11-20', '2026-11-18']);
  assert.equal(rows[0].name, '5×1000');
  assert.equal(rows[0].kind, 'intervals');
  assert.deepEqual(rows[0].main, { km: 5, paceSeconds: 240, hr: 170, reps: 5 });
  assert.equal(rows[0].total.paceSeconds, 300);
  assert.equal(rows[1].main, null);
  assert.equal(rows[2].kind, 'unplanned');
});

test('weeks are listed newest first, also an empty one, with their km', () => {
  const window = coachWindow('1', TODAY);
  const weeks = groupProgressWeeks([row('2026-11-22', 'easy', null), row('2026-11-10', 'long', null)], window, TODAY);
  assert.equal(weeks.length, 5);
  assert.equal(weeks[0].weekStart, '2026-11-22');
  assert.equal(weeks[0].isCurrent, true);
  assert.equal(weeks[0].km, 10);
  assert.equal(weeks[1].rows.length, 0);
  assert.equal(weeks[2].km, 10);
});

test('the pace series reads oldest week first and leaves weeks without the type empty', () => {
  const window = coachWindow('1', TODAY);
  const series = paceSeriesByWeek([row('2026-10-27', 'tempo', 270), row('2026-11-24', 'tempo', 260), row('2026-11-25', 'tempo', 250)], window);
  assert.deepEqual(series.tempo, [270, null, null, null, 255]);
  assert.deepEqual(series.long, [null, null, null, null, null]);
});

test('a change counts only past the athlete own spread', () => {
  const faster = kindTrend([row('2026-10-01', 'tempo', 280), row('2026-10-08', 'tempo', 278), row('2026-10-15', 'tempo', 272), row('2026-10-22', 'tempo', 266), row('2026-10-29', 'tempo', 264)], 'tempo');
  assert.equal(faster?.direction, 'faster');
  assert.equal(faster?.change, 265 - 279);
  const noisy = kindTrend([row('2026-10-01', 'tempo', 280), row('2026-10-08', 'tempo', 260), row('2026-10-15', 'tempo', 282), row('2026-10-22', 'tempo', 262), row('2026-10-29', 'tempo', 275)], 'tempo');
  assert.equal(noisy?.direction, 'same');
  assert.equal(kindTrend([row('2026-10-01', 'tempo', 280), row('2026-10-08', 'tempo', 260)], 'tempo'), null);
});

test('the verdict: slower anywhere needs attention, faster is progress, too few is not enough', () => {
  const tempoFaster = [row('2026-10-01', 'tempo', 290), row('2026-10-08', 'tempo', 280), row('2026-10-15', 'tempo', 270)];
  assert.equal(buildProgressVerdict(tempoFaster).level, 'progress');
  const longSlower = [row('2026-10-02', 'long', null, 330), row('2026-10-09', 'long', null, 340), row('2026-10-16', 'long', null, 350)];
  assert.equal(buildProgressVerdict([...tempoFaster, ...longSlower]).level, 'attention');
  assert.equal(buildProgressVerdict([row('2026-10-01', 'easy', null)]).level, 'notEnough');
  const steady = [row('2026-10-01', 'intervals', 240), row('2026-10-08', 'intervals', 241), row('2026-10-15', 'intervals', 240)];
  assert.equal(buildProgressVerdict(steady).level, 'steady');
});

test('only planned runs from the date on are asked for, once each', () => {
  const planned = run('2026-11-20', 10, { assignedWorkoutId: 'w1' });
  const old = run('2026-01-01', 10, { assignedWorkoutId: 'w2' });
  assert.deepEqual(mainPartCandidates([planned, run('2026-11-21', 6), old, planned], '2026-07-01'), [planned.activityId]);
});
