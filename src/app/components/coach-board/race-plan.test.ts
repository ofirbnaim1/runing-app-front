import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../../i18n/i18n.ts';
import {
  RACE_DISTANCES,
  buildNegativeSplit,
  buildRaceDayPlans,
  classifyRaceDistance,
  formatDuration,
  meetsGoal,
  parseGoalTime,
  planDistanceKm,
  planTotals,
  raceCode,
  raceDayKm,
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

test('distances within 150 m are standard; others get no plan', () => {
  assert.equal(classifyRaceDistance(10.1), '10K');
  assert.equal(classifyRaceDistance(21.1), 'HM');
  assert.equal(classifyRaceDistance(42.195), 'M');
  assert.equal(classifyRaceDistance(15), null);
  assert.equal(plans({ distanceKm: 15 }).length, 0);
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
