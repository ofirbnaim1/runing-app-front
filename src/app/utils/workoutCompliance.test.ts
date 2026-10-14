import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accuracyToPercent,
  buildComplianceSummaryView,
  buildPaceChart,
  buildPaceChartInputs,
  describeActivityMatchSource,
  describeComplianceResult,
  formatStepsFraction,
  getComplianceScorePercent,
  getStatusBadgeDetail,
  indexComplianceSteps,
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
