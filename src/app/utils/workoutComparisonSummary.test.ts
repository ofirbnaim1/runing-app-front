import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCompareMetricRows,
  buildMetricDelta,
  buildReferenceDifferences,
  buildReferenceMetricRows,
  buildReferenceSentences,
  selectSummaryRows,
  getItemDayMonth,
  pickReferenceId,
  buildLapSeries,
  buildSeriesLabels,
  describeComparisonStructure,
  DIFFERENT_STRUCTURE_MESSAGE,
  getItemPaceSeconds,
  MIXED_STRUCTURE_MESSAGE,
} from './workoutComparisonSummary.ts';

function item(activityId: string, date: string, km: number, seconds: number, avgHr: number, extra: Record<string, unknown> = {}) {
  return { activityId, workoutName: 'Easy Run', activityDate: date, date, totalDistanceKm: km, totalTimeSeconds: seconds, avgHr, avgPace: '', ...extra };
}

const items = [
  item('a', '2026-10-14', 10.2, 3080, 142),
  item('b', '2026-10-07', 10.0, 3090, 145),
  item('c', '2026-09-30', 10.1, 3181, 148),
];

test('labels use the date, adding the name when dates collide', () => {
  assert.deepEqual(buildSeriesLabels(items), ['Oct 14', 'Oct 7', 'Sep 30']);
  assert.deepEqual(buildSeriesLabels([items[0], { ...items[1], date: '2026-10-14', activityDate: '2026-10-14', workoutName: 'Tempo' }]), ['Easy Run · Oct 14', 'Tempo · Oct 14']);
});

test('pace comes from distance and time, else the pace text', () => {
  assert.equal(getItemPaceSeconds(items[0]), 302);
  assert.equal(getItemPaceSeconds(item('x', '2026-10-01', 0, 0, 0, { avgPace: '5:09' })), 309);
  assert.equal(getItemPaceSeconds(item('x', '2026-10-01', 0, 0, 0)), null);
});

test('metric rows mark the fastest pace and lowest HR, and no best for distance', () => {
  const rows = buildCompareMetricRows(items);
  assert.deepEqual(rows.map((row) => row.key), ['distance', 'duration', 'pace', 'hr']);
  assert.equal(rows.find((row) => row.key === 'distance')?.best, null);
  assert.deepEqual(rows.find((row) => row.key === 'pace')?.best, { activityId: 'a', label: 'Oct 14' });
  assert.deepEqual(rows.find((row) => row.key === 'hr')?.best, { activityId: 'a', label: 'Oct 14' });
  assert.equal(rows.find((row) => row.key === 'pace')?.cells[0].display, '5:02 /km');
});

test('compliance row appears only when a run has a compliance score; ties have no best', () => {
  const rows = buildCompareMetricRows([item('a', '2026-10-14', 10, 3000, 140, { complianceScore: 0.86 }), item('b', '2026-10-07', 10, 3000, 140)]);
  const compliance = rows.find((row) => row.key === 'compliance');
  assert.ok(compliance);
  assert.equal(compliance.cells[0].display, '86%');
  assert.equal(compliance.best, null);
  assert.equal(rows.find((row) => row.key === 'pace')?.best, null);
});

test('deltas are run minus reference, with the right better direction per metric', () => {
  // Pace: lower (faster) is better.
  assert.deepEqual(buildMetricDelta('pace', 299, 312), { value: -13, display: '−13', tone: 'better' });
  assert.deepEqual(buildMetricDelta('pace', 320, 312), { value: 8, display: '+8', tone: 'worse' });
  // Heart rate: lower is better.
  assert.equal(buildMetricDelta('hr', 140, 146)?.tone, 'better');
  assert.equal(buildMetricDelta('hr', 150, 146)?.tone, 'worse');
  // Compliance: higher is better.
  assert.equal(buildMetricDelta('compliance', 90, 80)?.tone, 'better');
  assert.equal(buildMetricDelta('compliance', 70, 80)?.tone, 'worse');
  // Zero is neutral; distance and duration carry no judgement.
  assert.deepEqual(buildMetricDelta('pace', 300, 300), { value: 0, display: '0', tone: 'neutral' });
  assert.deepEqual(buildMetricDelta('distance', 10.2, 10), { value: 0.2, display: '+0.20', tone: null });
  assert.deepEqual(buildMetricDelta('duration', 3080, 3110), { value: -30, display: '−0:30', tone: null });
  // Missing data on either side: no delta.
  assert.equal(buildMetricDelta('pace', null, 300), null);
  assert.equal(buildMetricDelta('pace', 300, null), null);
});

test('reference rows carry deltas for every run except the reference', () => {
  const rows = buildReferenceMetricRows(buildCompareMetricRows(items), 'b');
  const pace = rows.find((row) => row.key === 'pace');
  assert.ok(pace);
  // b: 3090 / 10.0 = 309; a: 3080 / 10.2 = 302; c: 3181 / 10.1 = 315.
  assert.equal(pace.cells.find((cell) => cell.activityId === 'b')?.delta, null);
  assert.equal(pace.cells.find((cell) => cell.activityId === 'a')?.delta?.display, '−7');
  assert.equal(pace.cells.find((cell) => cell.activityId === 'c')?.delta?.tone, 'worse');
  // Without a reference there are no deltas at all.
  assert.ok(buildReferenceMetricRows(buildCompareMetricRows(items), null).every((row) => row.cells.every((cell) => cell.delta === null)));
});

test('the reference is the requested run when selected, else the first', () => {
  assert.equal(pickReferenceId(['a', 'b', 'c'], 'b'), 'b');
  assert.equal(pickReferenceId(['a', 'b', 'c'], 'zzz'), 'a');
  assert.equal(pickReferenceId(['a', 'b'], null), 'a');
  assert.equal(pickReferenceId([], 'a'), null);
});

test('day.month label comes from the local day', () => {
  assert.equal(getItemDayMonth(item('a', '2026-09-07', 1, 1, 1)), '07.09');
  assert.equal(getItemDayMonth({ ...item('a', '2026-09-07T23:30:00Z', 1, 1, 1), localDate: '2026-09-08' }), '08.09');
});

test('differences per rep are reference pace minus run pace: positive is faster', () => {
  const points = [
    { label: 'Rep 1', values: { r: { paceSeconds: 300, hr: 150 }, a: { paceSeconds: 290, hr: 150 }, b: { paceSeconds: 310, hr: null } } },
    { label: 'Rep 2', values: { r: { paceSeconds: 300, hr: 150 }, a: { paceSeconds: null, hr: null } } },
  ];
  const diffs = buildReferenceDifferences(points, 'r', ['r', 'a', 'b']);
  assert.deepEqual(diffs[0].bars.map((bar) => [bar.activityId, bar.seconds]), [['a', 10], ['b', -10]]);
  assert.deepEqual(diffs[1].bars.map((bar) => [bar.activityId, bar.seconds]), [['a', null], ['b', null]]);
  // No reference pace: nothing to compare against.
  assert.ok(buildReferenceDifferences([{ label: 'x', values: { a: { paceSeconds: 290, hr: null } } }], 'r', ['r', 'a']).every((point) => point.bars.every((bar) => bar.seconds === null)));
});

test('lap series prefers planned-step splits and falls back to laps', () => {
  const fromLaps = buildLapSeries({
    splitSeries: [],
    lapSeries: [{ lapIndex: 0, values: [{ activityId: 'a', label: 'a', distanceKm: 1, timeSeconds: 300, displayTime: '5:00', avgHr: 140 }] }],
  });
  assert.deepEqual(fromLaps, [{ label: 'Lap 1', values: { a: { paceSeconds: 300, hr: 140 } } }]);

  const fromSplits = buildLapSeries({
    splitSeries: [{
      splitIndex: 0,
      label: 'Warmup',
      durationType: 'distance',
      values: [{ activityId: 'a', label: 'a', displayPace: '5:30', paceSeconds: 330, avgHr: 0, actualDistanceKm: 2, actualTimeSeconds: 660 }],
    }],
    lapSeries: [],
  });
  assert.deepEqual(fromSplits, [{ label: 'Warmup', values: { a: { paceSeconds: 330, hr: null } } }]);
});

function step(position: number, intensities: Array<string | null>) {
  return {
    stepPosition: position,
    label: `Step ${position}`,
    durationType: 'distance',
    primaryComparisonType: 'distance',
    values: intensities.map((intensity, index) => ({
      activityId: `run-${index}`,
      hasStep: intensity !== null,
      intensity: intensity ?? '',
    })),
  };
}

function structure(comparisonMode: string, stepSeries: ReturnType<typeof step>[], count = 2) {
  const compared = Array.from({ length: count }, (_, index) => item(`run-${index}`, '2026-10-01', 10, 3000, 140));
  return describeComparisonStructure({ comparisonMode, items: compared, stepSeries } as never);
}

test('runs without a plan compare lap by lap', () => {
  assert.deepEqual(structure('actual_only', []), { comparable: true, message: null });
});

test('planned runs with the same steps compare step by step', () => {
  const steps = [step(1, ['warmup', 'WARMUP']), step(2, ['active', 'interval']), step(3, ['recovery', 'recovery']), step(4, ['cooldown', 'cooldown'])];
  assert.deepEqual(structure('planned_vs_actual', steps), { comparable: true, message: null });
  assert.deepEqual(structure('legacy_fallback', steps), { comparable: true, message: null });
});

test('a mix of planned and unplanned runs compares totals only', () => {
  assert.deepEqual(structure('mixed', [step(1, ['warmup', null])]), { comparable: false, message: MIXED_STRUCTURE_MESSAGE });
});

test('planned runs with a different number or kind of steps compare totals only', () => {
  const longer = [step(1, ['warmup', 'warmup']), step(2, ['active', 'active']), step(3, ['cooldown', null])];
  assert.deepEqual(structure('planned_vs_actual', longer), { comparable: false, message: DIFFERENT_STRUCTURE_MESSAGE });
  const shifted = [step(1, ['warmup', 'active']), step(2, ['active', 'cooldown'])];
  assert.equal(structure('planned_vs_actual', shifted).comparable, false);
  const missingValue = [{ ...step(1, ['warmup', 'warmup']), values: step(1, ['warmup']).values }];
  assert.equal(structure('planned_vs_actual', missingValue).comparable, false);
});

test('a single run or an empty response never shows the note', () => {
  assert.deepEqual(structure('mixed', [], 1), { comparable: true, message: null });
  assert.deepEqual(structure('', [], 0), { comparable: true, message: null });
});

test('the reference sentence says faster/slower and the heart-rate difference in one line', () => {
  const rows = buildReferenceMetricRows(buildCompareMetricRows([
    item('a', '2026-10-15', 9.6, 2512, 162),
    item('b', '2026-10-08', 9.6, 2570, 165),
  ]), 'b');
  const [sentence] = buildReferenceSentences(rows, 'b', '08.10', { a: '15.10' });
  assert.equal(sentence.activityId, 'a');
  assert.match(sentence.text, /Faster by 6 sec per km than the run of 08\.10/);
  assert.match(sentence.text, /lower by 3/);
  assert.ok(sentence.text.endsWith('.'));
});

test('the reference sentence handles slower, equal and missing data without inventing numbers', () => {
  const slow = buildReferenceMetricRows(buildCompareMetricRows([
    item('a', '2026-10-15', 10, 3100, 150),
    item('b', '2026-10-08', 10, 3000, 150),
  ]), 'b');
  assert.match(buildReferenceSentences(slow, 'b', '08.10')[0].text, /Slower by 10 sec per km.*same heart rate/);
  const noData = buildReferenceMetricRows(buildCompareMetricRows([
    item('a', '2026-10-15', 0, 0, 0),
    item('b', '2026-10-08', 10, 3000, 150),
  ]), 'b');
  assert.deepEqual(buildReferenceSentences(noData, 'b', '08.10'), []);
  assert.deepEqual(buildReferenceSentences(slow, null, ''), []);
});

test('the short table keeps pace, heart rate, cadence and time, and cadence only when present', () => {
  const without = buildCompareMetricRows([item('a', '2026-10-15', 10, 3000, 150), item('b', '2026-10-08', 10, 3010, 151)]);
  assert.deepEqual(selectSummaryRows(without).map((row) => row.key), ['pace', 'hr', 'duration']);
  const withCadence = buildCompareMetricRows([
    item('a', '2026-10-15', 10, 3000, 150, { avgCadence: 182 }),
    item('b', '2026-10-08', 10, 3010, 151, { avgCadence: 180 }),
  ]);
  assert.deepEqual(selectSummaryRows(withCadence).map((row) => row.key), ['pace', 'hr', 'cadence', 'duration']);
  const cadence = buildReferenceMetricRows(withCadence, 'b').find((row) => row.key === 'cadence');
  assert.equal(cadence?.cells[0].delta?.display, '+2');
  assert.equal(cadence?.cells[0].delta?.tone, null);
});
