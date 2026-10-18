import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accuracyToPercent,
  buildComplianceSummaryView,
  buildPaceChart,
  buildPaceChartInputs,
  describeActivityMatchSource,
  describeComplianceResult,
  describeComplianceStepDelta,
  formatEasyTargetLabel,
  formatStepsFraction,
  getComplianceScorePercent,
  getOneSidedPaceTarget,
  getStatusBadgeDetail,
  indexComplianceSteps,
  indexOneSidedPaceTargets,
  scoreToPercent,
} from './workoutCompliance.ts';

test('score percent prefers scorePercent and falls back to score', () => {
  assert.equal(getComplianceScorePercent({ scorePercent: 74, score: 0.1 }), 74);
  assert.equal(getComplianceScorePercent({ score: 0.862 }), 86);
  assert.equal(getComplianceScorePercent({}), null);
  assert.equal(getComplianceScorePercent(null), null);
  assert.equal(scoreToPercent(0.5), 50);
  assert.equal(scoreToPercent(null), null);
  assert.equal(accuracyToPercent(0.962), 96);
  assert.equal(accuracyToPercent(1.4), 100);
  assert.equal(accuracyToPercent(undefined), null);
});

test('steps fraction and badge detail need both numbers', () => {
  assert.equal(formatStepsFraction(4, 6), '4/6');
  assert.equal(formatStepsFraction(4, 0), null);
  assert.equal(formatStepsFraction(null, 6), null);
  assert.equal(getStatusBadgeDetail('partial', { stepsHit: 4, stepsTotal: 6 }), 'Partial · 4 of 6 steps');
  assert.equal(getStatusBadgeDetail('completed', { stepsHit: 6, stepsTotal: 6 }), 'Completed · 6 of 6 steps');
  assert.equal(getStatusBadgeDetail('missed', { stepsHit: 0, stepsTotal: 6 }), null);
  assert.equal(getStatusBadgeDetail('partial', null), null);
});

test('step results follow the contract colours', () => {
  assert.equal(describeComplianceResult({ stepIndex: 1, result: 'in_range' })?.tone, 'actual');
  assert.equal(describeComplianceResult({ stepIndex: 1, result: 'slow', paceScore: 0.5 })?.tone, 'partial');
  assert.equal(describeComplianceResult({ stepIndex: 1, result: 'fast', paceScore: 0 })?.tone, 'missed');
  assert.equal(describeComplianceResult({ stepIndex: 1, result: 'above_range', paceScore: 0.5 })?.label, 'Above');
  assert.equal(describeComplianceResult({ stepIndex: 1, result: 'missed' })?.tone, 'missed');
  assert.equal(describeComplianceResult({ stepIndex: 1, result: 'completion_only', hit: true })?.label, 'Done');
  assert.equal(describeComplianceResult({ stepIndex: 1, result: 'completion_only', hit: false })?.tone, 'partial');
  assert.equal(describeComplianceResult({ stepIndex: 1, result: 'no_data' })?.tone, 'neutral');
  assert.equal(describeComplianceResult({ stepIndex: 1, result: 'something_new' }), null);
  assert.equal(describeComplianceResult(null), null);
});

test('compliance steps are indexed by stepIndex for the group join', () => {
  const index = indexComplianceSteps([
    { stepIndex: 1, result: 'in_range' },
    { stepIndex: 1, result: 'slow' },
    { stepIndex: 3, result: 'missed' },
  ]);
  assert.equal(index.size, 2);
  assert.equal(index.get(1)?.result, 'in_range');
  assert.equal(index.get(3)?.result, 'missed');
  assert.equal(indexComplianceSteps(null).size, 0);
});

test('match source labels', () => {
  assert.equal(describeActivityMatchSource('fit_workout'), 'Linked from watch workout');
  assert.equal(describeActivityMatchSource('manual'), 'Linked manually');
  assert.equal(describeActivityMatchSource(null), null);
});

test('pace chart maps faster paces to taller bars inside the planned band scale', () => {
  const chart = buildPaceChart([
    { key: 'wu', label: 'WU', actualSeconds: 318, plannedFastest: 310, plannedSlowest: 330, tone: 'actual' },
    { key: 'r1', label: 'R1', actualSeconds: 232, plannedFastest: 230, plannedSlowest: 238, tone: 'actual' },
    { key: 'r2', label: 'R2', actualSeconds: null, plannedFastest: 230, plannedSlowest: 238, tone: 'missed' },
  ]);
  assert.ok(chart);
  const [wu, r1, r2] = chart.bars;
  assert.ok((r1.actualPercent ?? 0) > (wu.actualPercent ?? 0));
  assert.equal(r2.actualPercent, null);
  assert.ok((r2.plannedTopPercent ?? 0) > (r2.plannedBottomPercent ?? 0));
  assert.ok(chart.fastestSeconds < 230 && chart.slowestSeconds > 330);
  for (const bar of chart.bars) {
    if (bar.actualPercent != null) assert.ok(bar.actualPercent >= 6 && bar.actualPercent <= 100);
  }
});

test('pace chart is null without any actual pace', () => {
  assert.equal(buildPaceChart([]), null);
  assert.equal(buildPaceChart([{ key: 'a', label: 'A', actualSeconds: null, plannedFastest: 240, plannedSlowest: 250, tone: 'missed' }]), null);
  const single = buildPaceChart([{ key: 'a', label: 'A', actualSeconds: 300, plannedFastest: null, plannedSlowest: null, tone: 'neutral' }]);
  assert.equal(single?.bars[0].plannedTopPercent, null);
  assert.ok((single?.bars[0].actualPercent ?? 0) > 0);
});

test('compliance summary view exposes the details card values', () => {
  const view = buildComplianceSummaryView({
    scorePercent: 74,
    stepsHit: 4,
    stepsTotal: 6,
    stepsCompleted: 7,
    stepsCount: 8,
    paceAccuracy: 0.667,
    distanceAccuracy: 0.962,
    plannedDistanceKm: 10.4,
    steps: [
      { stepIndex: 1, result: 'missed' },
      { stepIndex: 2, result: 'fast', tooFast: true },
    ],
  });
  assert.deepEqual(view, {
    percent: 74,
    stepsHitLabel: '4/6',
    stepsHit: 4,
    stepsTotal: 6,
    stepsCompletedLabel: '7/8',
    paceAccuracyPercent: 67,
    distanceAccuracyPercent: 96,
    plannedDistanceKm: 10.4,
    missedSteps: 1,
    tooFastSteps: 1,
  });
  assert.equal(buildComplianceSummaryView(null), null);
  assert.equal(buildComplianceSummaryView({ method: 'totals', steps: [] }), null);
});

function group(stepIndex: number, intensity: string, overrides: Record<string, unknown> = {}) {
  return {
    stepIndex,
    intensity,
    durationType: 'distance',
    plannedDistanceKm: 1,
    plannedTimeSeconds: 0,
    plannedNotes: '',
    hasActualData: true,
    hasReliableMapping: true,
    actualSummary: { lapCount: 1, distanceKm: 1, timeSeconds: 240, time: '4:00', avgPace: '4:00', avgHr: 150 },
    plannedPace: 240,
    plannedPaceMin: 235,
    plannedPaceMax: 245,
    plannedPaceCandidates: [],
    selectedPlannedPaceSource: '',
    actualPace: 240,
    actualLaps: [],
    ...overrides,
  } as never;
}

test('chart inputs skip recoveries, label reps and join compliance on stepIndex', () => {
  const inputs = buildPaceChartInputs(
    [
      group(0, 'warmup', { plannedPace: 0, actualPace: 330 }),
      group(1, 'active'),
      group(2, 'recovery'),
      group(3, 'active', { actualPace: 270 }),
      group(4, 'active', { hasActualData: false, actualPace: 0 }),
      group(5, 'cooldown', { plannedPace: 0, actualPace: 340 }),
    ],
    new Map([[1, { stepIndex: 1, result: 'in_range' }]]),
    { includeActual: true },
  );
  assert.deepEqual(inputs.map((input) => input.label), ['WU', 'R1', 'R2', 'R3', 'CD']);
  assert.deepEqual(inputs.map((input) => input.tone), ['actual', 'actual', 'partial', 'missed', 'actual']);
  assert.equal(inputs[1].plannedFastest, 235);
  assert.equal(inputs[3].actualSeconds, null);
  const plannedOnly = buildPaceChartInputs([group(1, 'active')], new Map(), { includeActual: false });
  assert.equal(plannedOnly[0].actualSeconds, null);
});

test('easy (one-sided) steps read their target as the easy range', () => {
  const easyStep = { stepIndex: 3, oneSided: true, targetType: 'pace', targetLow: 296, targetHigh: 334, tolerance: 8.9 };
  assert.deepEqual(getOneSidedPaceTarget(easyStep), { range: { fastestSeconds: 296, slowestSeconds: 334 }, tolerance: 8.9 });
  // Bounds in either order, or only one bound, still give a range.
  assert.deepEqual(getOneSidedPaceTarget({ ...easyStep, targetLow: 334, targetHigh: 296 })?.range, { fastestSeconds: 296, slowestSeconds: 334 });
  assert.deepEqual(getOneSidedPaceTarget({ ...easyStep, targetHigh: null })?.range, { fastestSeconds: 296, slowestSeconds: 296 });
  assert.equal(getOneSidedPaceTarget({ ...easyStep, tolerance: null })?.tolerance, null);
  // Not one-sided, a heart-rate target or no bounds: no easy target.
  assert.equal(getOneSidedPaceTarget({ ...easyStep, oneSided: false }), null);
  assert.equal(getOneSidedPaceTarget({ ...easyStep, targetType: 'heart_rate' }), null);
  assert.equal(getOneSidedPaceTarget({ ...easyStep, targetLow: null, targetHigh: 0 }), null);
  assert.equal(getOneSidedPaceTarget(null), null);

  const index = indexOneSidedPaceTargets([easyStep, { stepIndex: 4, result: 'fast' }, { ...easyStep, targetLow: 100 }]);
  assert.deepEqual([...index.keys()], [3]);
  assert.equal(index.get(3)?.range.fastestSeconds, 296);

  const nbsp = String.fromCharCode(160);
  const enDash = String.fromCharCode(8211);
  assert.equal(formatEasyTargetLabel({ range: { fastestSeconds: 320, slowestSeconds: 345 }, tolerance: null }), `Easy · 5:20${enDash}5:45${nbsp}/km`);
});

test('a slower easy step is never shown as a problem', () => {
  const view = describeComplianceResult({ stepIndex: 1, oneSided: true, result: 'in_range' });
  assert.equal(view?.label, 'Hit');
  assert.equal(view?.tone, 'actual');
  assert.match(view?.description ?? '', /Slower is fine on easy running/);
  // Even a stored "slow" on an easy step reads as fine.
  assert.equal(describeComplianceResult({ stepIndex: 1, oneSided: true, result: 'slow', paceScore: 0 })?.tone, 'actual');
  // Too fast still counts.
  assert.equal(describeComplianceResult({ stepIndex: 1, oneSided: true, result: 'fast', paceScore: 0.5, tooFast: true })?.label, 'Fast');
  // A two-sided step that is slow stays a problem.
  assert.equal(describeComplianceResult({ stepIndex: 1, result: 'slow', paceScore: 0 })?.tone, 'missed');
});

test('the pace chart draws an easy step against its easy range', () => {
  const [easyBar] = buildPaceChartInputs(
    [group(1, 'active', { plannedPace: 334, plannedPaceMin: 334, plannedPaceMax: 334, actualPace: 360 })],
    new Map([[1, { stepIndex: 1, oneSided: true, targetType: 'pace', targetLow: 296, targetHigh: 334, tolerance: 9, result: 'in_range' }]]),
    { includeActual: true },
  );
  assert.equal(easyBar.plannedFastest, 296);
  assert.equal(easyBar.plannedSlowest, 334);
  assert.equal(easyBar.tone, 'actual');
});

test('row delta follows the backend step result and tolerance, not a fixed client threshold', () => {
  const base = { stepIndex: 1, targetType: 'pace', targetLow: 240, targetHigh: 240, tolerance: 6 };
  // 5 s slower is in range for a 1 km rep (tolerance 6): a check, as the badge says.
  assert.equal(describeComplianceStepDelta({ ...base, result: 'in_range', deviationSeconds: 5 })?.text, '✓');
  // 8 s slower is outside the tolerance: the row shows the gap from the target range.
  const slow = describeComplianceStepDelta({ ...base, result: 'slow', deviationSeconds: 8 });
  assert.equal(slow?.status, 'slow');
  assert.match(slow?.text ?? '', /0:08/);
  const fast = describeComplianceStepDelta({ ...base, result: 'fast', deviationSeconds: -12 });
  assert.equal(fast?.status, 'fast');
  assert.match(fast?.text ?? '', /0:12/);
  // Older responses without deviationSeconds derive it from the actual value.
  assert.equal(describeComplianceStepDelta({ ...base, result: 'slow', actualValue: 250 })?.status, 'slow');
  // Not a pace comparison: the caller falls back.
  assert.equal(describeComplianceStepDelta({ ...base, targetType: 'heart_rate', result: 'in_range' }), null);
  assert.equal(describeComplianceStepDelta({ ...base, result: 'missed' }), null);
  assert.equal(describeComplianceStepDelta(undefined), null);
});

test('an easy step run slower than its range reads as fine on the row', () => {
  const view = describeComplianceStepDelta({ stepIndex: 2, targetType: 'pace', targetLow: 300, targetHigh: 334, oneSided: true, tolerance: 8, result: 'in_range', deviationSeconds: 0 });
  assert.equal(view?.status, 'on_target');
  assert.equal(view?.text, '✓');
});

test('a fartlek chart keeps every work and rest segment: 10 + 10', () => {
  const groups = [group(0, 'warmup', { plannedPace: 0, actualPace: 330 })];
  for (let i = 0; i < 10; i += 1) {
    groups.push(group(1 + i * 2, 'active', { actualPace: 250 }), group(2 + i * 2, 'recovery', { plannedPace: 0, actualPace: 360 }));
  }
  const inputs = buildPaceChartInputs(groups, new Map(), { includeActual: true, includeRecovery: true });
  const work = inputs.filter((input) => input.label.startsWith('R'));
  const rest = inputs.filter((input) => input.label.startsWith('M'));
  assert.equal(work.length, 10);
  assert.equal(rest.length, 10);
  assert.equal(rest[9].label, 'M10');
  assert.equal(buildPaceChartInputs(groups, new Map(), { includeActual: true }).length, 11, 'without the option rests stay out');
});
