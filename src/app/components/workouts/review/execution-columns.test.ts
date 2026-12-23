import assert from 'node:assert/strict';
import test from 'node:test';
import { buildChartAxis, buildChartGroups, chartSteps, DEFAULT_CHART_VIEW, defaultGroupIndex, groupSummary, groupVisible, overPlanFlags, overPlanLabel, paceShare, readChartView, repLengthCode, saveChartView, valueDeviation } from './execution-columns.ts';
import { setLang } from '../../../i18n/i18n.ts';
import type { StepBlock } from '../../../utils/plannedVsActualSummary.ts';

let step = 0;
function block(extra: Partial<StepBlock>): StepBlock {
  step += 1;
  return {
    key: `b${step}`, stepIndex: step, kind: 'work', repNumber: 1, status: 'in_range', splitLabel: '', plannedDistanceKm: 0.8, plannedTimeSeconds: null,
    actualDistanceKm: 0.8, actualTimeSeconds: 182, targetUnit: 'pace', targetFast: 225, targetSlow: 231, oneSided: false, actualPaceSeconds: 228, avgHr: 170,
    deviation: 0, tolerance: 3, widthPercent: 10, completionShare: 1, partial: false, endedByLap: false, workLabel: 'rep', ...extra,
  } as StepBlock;
}
const recovery = (extra: Partial<StepBlock> = {}) => block({ kind: 'recovery', repNumber: null, status: 'none', plannedDistanceKm: null, plannedTimeSeconds: 90, actualDistanceKm: 0.25, actualTimeSeconds: 90, targetUnit: null, targetFast: null, targetSlow: null, actualPaceSeconds: 360, deviation: null, ...extra });
const warmup = () => block({ kind: 'warmup', repNumber: null, status: 'none', plannedDistanceKm: 3, actualDistanceKm: 3, actualTimeSeconds: 960, targetUnit: null, targetFast: null, targetSlow: null, actualPaceSeconds: 320, deviation: null });
const cooldown = () => block({ kind: 'cooldown', repNumber: null, status: 'none', plannedDistanceKm: 2, actualDistanceKm: 2, actualTimeSeconds: 680, targetUnit: null, targetFast: null, targetSlow: null, actualPaceSeconds: 340, deviation: null });
const km = (pace: number) => ({ distanceKm: 1, timeSeconds: pace, avgPace: `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, '0')}`, avgHr: 165 });
const longRep = (repNumber: number, paces: number[]) => block({ repNumber, plannedDistanceKm: 3, actualDistanceKm: 3, actualTimeSeconds: 735, targetFast: 240, targetSlow: 250, actualPaceSeconds: 245, laps: paces.map(km) as StepBlock['laps'] });

test('reps under 2 km are one set: every rep a column, the recoveries inside it, and they pop together', () => {
  const blocks = [warmup(), block({ repNumber: 1 }), recovery(), block({ repNumber: 2 }), recovery(), block({ repNumber: 3 }), cooldown()];
  const groups = buildChartGroups(blocks);
  assert.deepEqual(groups.map((group) => group.kind), ['warmup', 'set', 'cooldown']);
  const set = groups[1];
  assert.equal(set.name, '3×800m');
  assert.equal(set.columns.length, 5);
  assert.deepEqual(set.columns.map((column) => column.rest), [false, true, false, true, false]);
  assert.deepEqual(set.columns.filter((column) => !column.rest).map((column) => column.short), ['1', '2', '3']);
});

test('the numbers of a set leave out its recoveries', () => {
  const set = buildChartGroups([block({ repNumber: 1 }), recovery(), block({ repNumber: 2 })])[0];
  const summary = groupSummary(set.columns);
  assert.equal(summary.distanceKm, 1.6);
  assert.equal(summary.timeSeconds, 364);
});

test('a rep of 2 km or more pops alone with a column per km, and the recovery after it stands alone as one column', () => {
  const groups = buildChartGroups([longRep(1, [244, 246, 255]), recovery(), longRep(2, [245, 240, 238])]);
  assert.deepEqual(groups.map((group) => group.kind), ['main', 'rest', 'main']);
  assert.equal(groups[0].columns.length, 3);
  assert.equal(groups[0].name, '3K');
  assert.equal(groups[1].columns.length, 1);
  assert.equal(groups[1].filter, null, 'a recovery between two main parts stays in the default view');
  assert.deepEqual(groups[0].columns.map((column) => column.tone), ['good', 'good', 'slow']);
  // Counted from the target shown (240–250), not from the range widened by the tolerance.
  assert.equal(groups[0].columns[2].mark, '+5″');
});

test('the 2 km line: 1.5 km reps are a set, 2 km reps are not', () => {
  const short = buildChartGroups([block({ repNumber: 1, plannedDistanceKm: 1.5 }), recovery(), block({ repNumber: 2, plannedDistanceKm: 1.5 })]);
  assert.deepEqual(short.map((group) => group.kind), ['set']);
  const long = buildChartGroups([block({ repNumber: 1, plannedDistanceKm: 2 }), recovery(), block({ repNumber: 2, plannedDistanceKm: 2 })]);
  assert.deepEqual(long.map((group) => group.kind), ['main', 'rest', 'main']);
});

test('a recovery after the last rep leaves the set and hides with the warm-up', () => {
  const groups = buildChartGroups([block({ repNumber: 1 }), recovery(), block({ repNumber: 2 }), recovery(), cooldown()]);
  assert.deepEqual(groups.map((group) => group.kind), ['set', 'rest', 'cooldown']);
  assert.equal(groups[1].filter, 'warm');
});

test('strides are their own group behind their filter: no verdict, no target, the jogs between them not drawn', () => {
  const repeat = (iteration: number) => ({ parentStepIndex: 99, iteration, count: 2 });
  const stride = (iteration: number) => block({ repNumber: iteration, plannedDistanceKm: 0.1, actualDistanceKm: 0.1, actualTimeSeconds: 22, actualPaceSeconds: 220, status: 'big', deviation: -30, repeat: repeat(iteration) });
  const groups = buildChartGroups([warmup(), stride(1), recovery({ repeat: repeat(1) }), stride(2), block({ repNumber: 1, plannedDistanceKm: 5, actualDistanceKm: 5 })]);
  assert.deepEqual(groups.map((group) => group.kind), ['warmup', 'strides', 'main']);
  const strides = groups[1];
  assert.equal(strides.filter, 'strides');
  assert.equal(strides.columns.length, 2);
  assert.ok(strides.columns.every((column) => column.tone === null && column.deviation === null && column.mark === '' && column.targetPace === null));
});

test('by default only the main segment shows, and the chart opens on it', () => {
  const groups = buildChartGroups([warmup(), block({ repNumber: 1, plannedDistanceKm: 5, actualDistanceKm: 5 }), cooldown()]);
  assert.deepEqual(groups.map((group) => groupVisible(group, DEFAULT_CHART_VIEW)), [false, true, false]);
  assert.equal(defaultGroupIndex(groups, DEFAULT_CHART_VIEW), 1);
  assert.deepEqual(groups.map((group) => groupVisible(group, { warm: true, strides: false })), [true, true, true]);
});

test('a workout with no main part keeps everything in view', () => {
  const groups = buildChartGroups([warmup(), cooldown()]);
  assert.ok(groups.every((group) => groupVisible(group, DEFAULT_CHART_VIEW)));
  assert.equal(defaultGroupIndex(groups, DEFAULT_CHART_VIEW), 0);
});

test('a step not run is an empty outline with a red verdict', () => {
  const [set] = buildChartGroups([block({ repNumber: 1 }), block({ repNumber: 2, status: 'not_run', actualDistanceKm: null, actualTimeSeconds: null, actualPaceSeconds: null, deviation: null })]);
  const missed = set.columns[1];
  assert.equal(missed.ghost, true);
  assert.equal(missed.tone, 'bad');
  assert.equal(missed.text, '✕');
  assert.equal(groupSummary(set.columns).distanceKm, 0.8);
});

test('a timed block keeps its code, and the axis reaches far below the slowest column', () => {
  assert.equal(repLengthCode({ plannedDistanceKm: null, plannedTimeSeconds: 180 }), '3m');
  assert.equal(repLengthCode({ plannedDistanceKm: null, plannedTimeSeconds: 90 }), '90s');
  const groups = buildChartGroups([warmup(), block({ repNumber: 1 }), recovery(), block({ repNumber: 2 })]);
  const axis = buildChartAxis(groups);
  assert.ok(axis);
  assert.ok(axis.ticks.length >= 1 && axis.ticks.length <= 3, String(axis.ticks));
  assert.ok(axis.ticks.every((tick) => tick > axis.fast && tick < axis.slow));
  assert.ok(paceShare(axis, 320) > 0.2, 'a calm km is still a real column');
  assert.ok(paceShare(axis, 228) > paceShare(axis, 320));
  assert.equal(paceShare(axis, 900), 0.1, 'a walking recovery sits at the floor');
  assert.equal(buildChartAxis(buildChartGroups([block({ targetUnit: 'hr', actualPaceSeconds: null, targetFast: 150, targetSlow: 160 })])), null);
});

test('the view is remembered per device and survives broken storage', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } };
  assert.deepEqual(readChartView(storage), DEFAULT_CHART_VIEW);
  saveChartView({ warm: true, strides: false, color: 'type' }, storage);
  assert.deepEqual(readChartView(storage), { warm: true, strides: false, color: 'type' });
  assert.deepEqual(readChartView({ getItem: () => '{broken' }), DEFAULT_CHART_VIEW);
  assert.deepEqual(readChartView({ getItem: () => { throw new Error('blocked'); } }), DEFAULT_CHART_VIEW);
});

// 2026-11-07: on FRTK 20×1 the panel arrows jumped from segment to segment, so a rep inside the set could not be reached.
test('the arrows stop on the segment, then on each of its columns, then on the next segment', () => {
  const groups = buildChartGroups([warmup(), block({ repNumber: 1 }), recovery(), block({ repNumber: 2 }), cooldown()]);
  assert.deepEqual(groups.map((group) => group.kind), ['warmup', 'set', 'cooldown']);
  assert.deepEqual(chartSteps(groups, DEFAULT_CHART_VIEW), [
    { group: 1, column: null }, { group: 1, column: 0 }, { group: 1, column: 1 }, { group: 1, column: 2 },
  ]);
  assert.deepEqual(chartSteps(groups, { warm: true, strides: false }), [
    { group: 0, column: null },
    { group: 1, column: null }, { group: 1, column: 0 }, { group: 1, column: 1 }, { group: 1, column: 2 },
    { group: 2, column: null },
  ]);
});

test('strides are judged as a whole, so the arrows stop on them once', () => {
  const repeat = (iteration: number) => ({ parentStepIndex: 99, iteration, count: 2 });
  const stride = (iteration: number) => block({ repNumber: iteration, plannedDistanceKm: 0.1, actualDistanceKm: 0.1, actualTimeSeconds: 22, actualPaceSeconds: 220, repeat: repeat(iteration) });
  const groups = buildChartGroups([stride(1), stride(2), block({ repNumber: 1, plannedDistanceKm: 5, actualDistanceKm: 5 })]);
  assert.deepEqual(groups.map((group) => group.kind), ['strides', 'main']);
  assert.equal(groups[0].columns.length, 2);
  assert.deepEqual(chartSteps(groups, { warm: false, strides: true }).filter((step) => step.group === 0), [{ group: 0, column: null }]);
});

// 2026-11-07: under a narrow warm-up the columns read 1, 2, 3, 670: the meters of the short last km, without a unit.
test('a narrow column numbers the short last km like the others; its meters stay in the label', () => {
  const short = { distanceKm: 0.67, timeSeconds: 220, avgPace: '5:28', avgHr: 150 };
  const warm = { ...warmup(), plannedDistanceKm: 3.67, actualDistanceKm: 3.67, laps: [km(330), km(330), km(330), short] } as StepBlock;
  const [group] = buildChartGroups([warm, block({ repNumber: 1, plannedDistanceKm: 5, actualDistanceKm: 5 })]);
  assert.deepEqual(group.columns.map((column) => column.short), ['1', '2', '3', '4']);
  assert.match(group.columns[3].label, /670/);
});

// 2026-11-14 (owner): "km 2 at 5:04, target 5:12, how is that 3 s fast?" The gap was counted from the range widened by
// the tolerance while the panel shows the target itself.
test('a km outside the range counts its gap from the target shown, not from the widened range', () => {
  const target = block({ targetFast: 312, targetSlow: 312, tolerance: 5 });
  assert.equal(valueDeviation(304, target), -8);
  assert.equal(valueDeviation(308, target), 0, 'inside the tolerance is in range');
  assert.equal(valueDeviation(320, target), 8);
  const timed = block({ targetFast: 380, targetSlow: 380, tolerance: 5 });
  assert.equal(valueDeviation(392, timed), 12);
  assert.equal(valueDeviation(368, timed), -12);
  assert.equal(valueDeviation(375, timed), 0);
  const range = block({ targetFast: 310, targetSlow: 320, tolerance: 5 });
  assert.equal(valueDeviation(304, range), -6);
  assert.equal(valueDeviation(327, range), 7);
  const [rep] = buildChartGroups([longRep(1, [232, 245, 258])]);
  assert.deepEqual(rep.columns.map((column) => column.mark), ['−8″', '✓', '+8″']);
});

// 2026-12-23 (owner): EASY·14K run to 15.006 km drew 15 km columns under one "14K" band, the 15th like any other.
test('km run past the planned length are flagged and get their own "+1 km beyond the plan" band', () => {
  const lap = (meters: number) => ({ distanceKm: meters / 1000, timeSeconds: Math.round(meters * 0.31), avgPace: '5:10', avgHr: 138 });
  const laps = [...Array.from({ length: 15 }, () => lap(1000)), lap(6)];
  const easy = block({ repNumber: null, plannedDistanceKm: 14, actualDistanceKm: 15.006, actualTimeSeconds: 4650, targetUnit: 'hr', targetFast: 126, targetSlow: 131, laps: laps as StepBlock['laps'] });
  const [group] = buildChartGroups([easy]);
  assert.equal(group.columns.length, 15);
  assert.deepEqual(group.columns.map((column) => column.over), [...Array(14).fill(false), true]);
  setLang('he');
  try {
    const plain = (text: string) => text.replace(/‎/g, '');
    assert.ok(overPlanLabel(group.columns, true).startsWith('‎+1'), 'the plus is held before its number');
    assert.equal(plain(overPlanLabel(group.columns, false)), '+1 ק"מ מעבר לתכנית');
    assert.equal(plain(overPlanLabel(group.columns, true)), '+1 ק"מ');
  } finally {
    setLang('en');
  }
});

test('a run that ends on its planned length, or a few metres past it, marks nothing', () => {
  assert.deepEqual(overPlanFlags({ plannedDistanceKm: 14, plannedTimeSeconds: null }, Array.from({ length: 14 }, () => ({ distanceMeters: 1000, timeSeconds: 310 }))), Array(14).fill(false));
  assert.deepEqual(overPlanFlags({ plannedDistanceKm: 3, plannedTimeSeconds: null }, [1000, 1000, 1000, 60].map((meters) => ({ distanceMeters: meters, timeSeconds: 20 }))), [false, false, false, false]);
  // By time: a 30-minute plan run for 35 minutes marks the km that started after minute 30.
  assert.deepEqual(overPlanFlags({ plannedDistanceKm: null, plannedTimeSeconds: 1800 }, Array.from({ length: 7 }, () => ({ distanceMeters: 1000, timeSeconds: 300 }))), [false, false, false, false, false, false, true]);
});

// 2026-11-14 (owner): a grey smear beside the chart. One column that barely moved had a pace of hours per km, the axis
// stretched to it and drew dozens of labels on top of each other.
test('a pace of hours per km never stretches the axis or multiplies its labels', () => {
  const stuck = block({ kind: 'warmup', repNumber: null, status: 'none', plannedDistanceKm: 1, actualDistanceKm: 0.01, actualTimeSeconds: 300, targetUnit: null, targetFast: null, targetSlow: null, actualPaceSeconds: 30000, deviation: null });
  const calm = buildChartAxis(buildChartGroups([warmup(), block({ repNumber: 1 }), recovery(), block({ repNumber: 2 })]));
  const axis = buildChartAxis(buildChartGroups([stuck, warmup(), block({ repNumber: 1 }), recovery(), block({ repNumber: 2 })]));
  assert.deepEqual(axis, calm);
  assert.equal(paceShare(axis!, 30000), 0.1, 'the stuck column sits at the floor');
  // A slow but real walk stays on the axis, and the labels still never pile up.
  const walk = block({ kind: 'warmup', repNumber: null, status: 'none', plannedDistanceKm: 1, actualDistanceKm: 1, actualTimeSeconds: 540, targetUnit: null, targetFast: null, targetSlow: null, actualPaceSeconds: 540, deviation: null });
  const wide = buildChartAxis(buildChartGroups([walk, block({ repNumber: 1 }), recovery(), block({ repNumber: 2 })]));
  assert.ok(wide!.slow > 540);
  assert.ok(wide!.ticks.length >= 1 && wide!.ticks.length <= 3, String(wide!.ticks));
});
