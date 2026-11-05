import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../../i18n/i18n.ts';
import {
  MAX_RACE_SEGMENTS,
  RACE_DISTANCES,
  addSegment,
  buildNegativeSplit,
  buildRaceDayPlans,
  canAddSegment,
  classifyRaceDistance,
  describeGoalGap,
  formatDuration,
  meetsGoal,
  parseGoalTime,
  planDistanceKm,
  planTotals,
  raceCode,
  raceDayKm,
  racePlanDistance,
  removeSegment,
  segmentLabel,
  segmentRanges,
  toRaceApplyRuns,
  warmupCode,
  withRaceEdit,
  type RaceDistance,
} from './race-plan.ts';

setLang('he');

const race = (extra: Record<string, unknown> = {}) => ({
  date: '2026-10-24', reason: 'race', eventId: 'r1', title: 'מרוץ תל אביב', distanceKm: 10, goalTime: '45:00', racePriority: 'A', ...extra,
});
const plans = (extra: Record<string, unknown> = {}, input: Partial<Parameters<typeof buildRaceDayPlans>[0]> = {}) => buildRaceDayPlans({
  blockedDates: [race(extra)], assignments: [], unplannedDates: new Set(), today: '2026-10-20', ...input,
});

test('plan distance adds the course excess: 5K +150 m, 10K +200 m, HM +300 m, M +400 m', () => {
  assert.deepEqual((['5K', '10K', 'HM', 'M'] as RaceDistance[]).map(planDistanceKm), [5.15, 10.2, 21.4, 42.6]);
});

test('10K in 45:00: a negative split 4:29 › 4:23 › 4:15 that ends on the goal', () => {
  const segments = buildNegativeSplit('10K', 2700);
  assert.deepEqual(segments.map((item) => item.paceSeconds), [269, 263, 253]);
  assert.deepEqual(segments.map((item) => item.distanceKm), [5, 4, 1.2]);
  assert.ok(meetsGoal(segments, 2700));
});

test('every distance: the paces get faster and the total meets the goal', () => {
  const goals: Record<RaceDistance, number> = { '5K': 1260, '10K': 2700, HM: 5700, M: 12600 };
  (Object.keys(RACE_DISTANCES) as RaceDistance[]).forEach((distance) => {
    const segments = buildNegativeSplit(distance, goals[distance]);
    assert.equal(planTotals(segments).km, planDistanceKm(distance), distance);
    assert.ok(meetsGoal(segments, goals[distance]), `${distance} ${planTotals(segments).seconds}`);
    segments.slice(1).forEach((item, index) => assert.ok(item.paceSeconds < segments[index].paceSeconds, `${distance} segment ${index + 1}`));
  });
});

test('distances within 150 m are standard; any other race plans by its own km', () => {
  assert.equal(classifyRaceDistance(10.1), '10K');
  assert.equal(classifyRaceDistance(21.1), 'HM');
  assert.equal(classifyRaceDistance(42.195), 'M');
  assert.equal(classifyRaceDistance(15), null);
  assert.equal(racePlanDistance(21.1), 'HM');
  assert.equal(racePlanDistance(15), '15K');
  assert.equal(racePlanDistance(7.53), '7.5K');
  assert.equal(racePlanDistance(null), null);
});

test('a 15 km race in 1:10:00: the same negative split, its own split points, ends on the goal', () => {
  const [plan] = plans({ distanceKm: 15, goalTime: '1:10:00', goalTimeSeconds: 4200 });
  assert.equal(plan.status, 'ok');
  assert.equal(plan.distance, '15K');
  assert.equal(plan.planKm, 15.25);
  assert.equal(plan.warmup.km, 3);
  assert.deepEqual(plan.segments.map((item) => item.distanceKm), [8, 5, 2.25]);
  assert.deepEqual(plan.segments.map((item) => item.paceSeconds), [279, 273, 268]);
  assert.ok(meetsGoal(plan.segments, 4200));
  assert.equal(raceCode(plan), 'RACE · 15K · 1:10:00');
  assert.equal(segmentLabel('15K', 2, 3), segmentLabel('10K', 2, 3));
});

test('other distances keep a negative split that ends on the goal', () => {
  for (const [km, goal] of [[3, 700], [7, 1800], [8, 2100], [12, 3000], [30, 8400], [50, 18000]] as const) {
    const distance = racePlanDistance(km)!;
    const segments = buildNegativeSplit(distance, goal);
    assert.equal(planTotals(segments).km, planDistanceKm(distance), distance);
    assert.ok(meetsGoal(segments, goal), `${distance} ${planTotals(segments).seconds}`);
    segments.slice(1).forEach((item, index) => assert.ok(item.paceSeconds < segments[index].paceSeconds, `${distance} segment ${index + 1}`));
  }
});

test('goal times parse as m:ss or h:mm:ss', () => {
  assert.equal(parseGoalTime('45:00'), 2700);
  assert.equal(parseGoalTime('1:35:00'), 5700);
  assert.equal(parseGoalTime('abc'), null);
  assert.equal(formatDuration(5700), '1:35:00');
});

test('a race without a goal (or a distance) gets the marker; the distance still counts', () => {
  const [noGoal] = plans({ goalTime: null });
  assert.equal(noGoal.status, 'missing_goal');
  assert.equal(noGoal.segments.length, 0);
  assert.equal(raceDayKm(noGoal, true), 10.2);
  assert.deepEqual(toRaceApplyRuns(noGoal, { mode: 'none' }), []);
  const [noDistance] = plans({ distanceKm: null });
  assert.equal(noDistance.status, 'missing_distance');
  assert.equal(raceDayKm(noDistance, true), 0);
});

test('splits come only from the coach-approved goal; an unapproved athlete goal waits for approval', () => {
  const [pending] = plans({ approvedGoalTime: null, approvedGoalSeconds: null });
  assert.equal(pending.status, 'pending_approval');
  assert.equal(pending.goalSeconds, null);
  assert.equal(pending.segments.length, 0);
  const [approved] = plans({ goalTime: '45:00', approvedGoalTime: '44:10', approvedGoalSeconds: 2650 });
  assert.equal(approved.status, 'ok');
  assert.equal(approved.goalSeconds, 2650);
  assert.equal(plans({ goalTime: null, approvedGoalSeconds: null })[0].status, 'missing_goal');
});

test('no plan on a past race, a day already run, or a race already on the board', () => {
  assert.equal(plans({}, { today: '2026-10-25' }).length, 0);
  assert.equal(plans({}, { unplannedDates: new Set(['2026-10-24']) }).length, 0);
  assert.equal(plans({}, { assignments: [{ scheduledDate: '2026-10-24', workoutType: 'race' }] }).length, 0);
  assert.equal(plans({}, { assignments: [{ scheduledDate: '2026-10-24', code: 'WU · 3K + 4×Strides' }] }).length, 0);
  assert.equal(plans({}, { assignments: [{ scheduledDate: '2026-10-24', workoutType: 'easy' }] }).length, 1);
});

test('race day km: the race plus the warm-up with its Strides while offered', () => {
  const [plan] = plans();
  assert.equal(raceDayKm(plan, true), 13.6);
  assert.equal(raceDayKm(plan, false), 10.2);
});

test('apply runs: a separate warm-up with Strides, then the race segments', () => {
  const [plan] = plans();
  const runs = toRaceApplyRuns(plan, { mode: 'pace', paceSeconds: 335 });
  assert.deepEqual(runs.map((item) => item.kind), ['warmup', 'race']);
  assert.equal(runs[0].stridesCount, 4);
  assert.equal(runs[0].code, warmupCode(plan.warmup));
  assert.equal(runs[1].code, 'RACE · 10K · 45:00');
  assert.equal(runs[1].name, 'מרוץ תל אביב · 10K');
  assert.deepEqual(runs[1].segments, [{ distanceKm: 5, paceSeconds: 269 }, { distanceKm: 4, paceSeconds: 263 }, { distanceKm: 1.2, paceSeconds: 253 }]);
  const noWarmup = withRaceEdit(plan, { warmup: { ...plan.warmup, enabled: false } });
  assert.deepEqual(toRaceApplyRuns(noWarmup, { mode: 'none' }).map((item) => item.kind), ['race']);
});

test('edits: a goal change re-plans, edited segments stay as the coach left them', () => {
  const [plan] = plans();
  const faster = withRaceEdit(plan, { goalSeconds: 2640 });
  assert.ok(meetsGoal(faster.segments, 2640));
  assert.equal(raceCode(faster), 'RACE · 10K · 44:00');
  const segments = [{ distanceKm: 5, paceSeconds: 270 }, { distanceKm: 5.2, paceSeconds: 258 }];
  const [edited] = plans({}, { edits: { '2026-10-24': { segments } } });
  assert.deepEqual(edited.segments, segments);
  assert.equal(edited.edited, true);
});

test('the coach adds and removes splits freely; the total distance and time stay', () => {
  const plan = buildNegativeSplit('10K', 2700);
  const more = addSegment(plan);
  assert.equal(more.length, 4);
  assert.equal(planTotals(more).km, planTotals(plan).km);
  assert.ok(Math.abs(planTotals(more).seconds - planTotals(plan).seconds) < 0.001);
  // The finish (1.2 km) is halved, keeping its pace.
  assert.deepEqual(more.slice(2).map((s) => s.distanceKm), [0.6, 0.6]);
  assert.equal(more[3]!.paceSeconds, plan[2]!.paceSeconds);

  const fewer = removeSegment(more, 0);
  assert.equal(fewer.length, 3);
  assert.equal(fewer[0]!.distanceKm, 9);
  assert.equal(planTotals(fewer).km, planTotals(plan).km);
  assert.deepEqual(removeSegment([{ distanceKm: 5, paceSeconds: 300 }], 0), [{ distanceKm: 5, paceSeconds: 300 }]);

  assert.deepEqual(segmentRanges(plan), ['0–5', '5–9', '9–10.2']);
});

test('a split per km fits on a marathon, up to the limit', () => {
  let segments = [{ distanceKm: 42.6, paceSeconds: 300 }];
  while (canAddSegment(segments)) segments = addSegment(segments);
  assert.equal(segments.length, MAX_RACE_SEGMENTS);
  assert.equal(planTotals(segments).km, 42.6);
  assert.equal(canAddSegment([{ distanceKm: 0.15, paceSeconds: 300 }]), false);
});

test('the gap to the goal is written in words, never with a plus or minus sign', () => {
  assert.equal(describeGoalGap(10), 'איטי מהיעד ב־10s');
  assert.equal(describeGoalGap(-10), 'מהיר מהיעד ב־10s');
  assert.equal(describeGoalGap(65), 'איטי מהיעד ב־65s');
  assert.doesNotMatch(describeGoalGap(-65), /[+−-]\d/);
});
