import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts.ts';
import { formatPace } from './formatters.ts';
import {
  EASY_SLOWER_IS_FINE,
  describeOneSidedPaceDelta,
  describePaceTargetDelta,
  evaluateOneSidedPace,
  evaluatePaceAgainstTarget,
  formatWorkoutSplit,
  getActualPaceSecondsForDisplay,
  getPlannedPaceRange,
  getPlannedPaceSeconds,
  getPlannedRestLabel,
  normalizeWorkoutStepType,
  summarizeMainSetPaces,
  summarizeSupportingPhases,
} from './workoutDetailsPresentation.ts';

function lap(overrides: Partial<WorkoutLapDto> = {}): WorkoutLapDto {
  return { lapIndex: 0, distanceKm: 0.5, time: '00:03:00', timeSeconds: 180, avgHr: 140, avgPace: '06:00', workoutStepIndex: null, lapTrigger: 'manual', intensity: 'active', ...overrides };
}

function group(overrides: Partial<WorkoutStepGroupDto> = {}): WorkoutStepGroupDto {
  return {
    stepIndex: 0,
    intensity: 'active',
    durationType: 'distance',
    plannedDistanceKm: 0.8,
    plannedTimeSeconds: 0,
    plannedNotes: '',
    hasActualData: true,
    hasReliableMapping: true,
    actualSummary: { distanceKm: 0.8, time: '00:02:40', timeSeconds: 160, avgPace: '03:20', avgHr: 160, lapCount: 1 },
    delta: { isReliable: true, metricType: 'distance', plannedValue: 0.8, actualValue: 0.8, differenceValue: 0, plannedDisplay: '0.8 km', actualDisplay: '0.8 km', differenceDisplay: '0' },
    primaryComparisonType: 'distance',
    plannedPrimaryValue: 0.8,
    actualPrimaryValue: 0.8,
    primaryDelta: 0,
    plannedPrimaryDisplay: '800 m',
    actualPrimaryDisplay: '800 m',
    primaryDeltaDisplay: '0 m',
    primaryDeltaIsReliable: true,
    primaryDeltaUnavailableReason: '',
    plannedPace: 200,
    plannedPaceMin: 200,
    plannedPaceMax: 200,
    plannedPaceDisplay: '03:20/km',
    plannedPaceSource: 'resolved',
    actualPace: 201,
    actualPaceDisplay: '03:21/km',
    paceDelta: 1,
    paceDeltaDisplay: '+0:01',
    paceDeltaIsReliable: true,
    paceDeltaUnavailableReason: '',
    availablePlannedPaceSources: ['resolved'],
    selectedPlannedPaceSource: 'resolved',
    plannedPaceCandidates: [{ source: 'resolved', pace: 200, paceMin: 200, paceMax: 200, display: '03:20/km' }],
    actualLaps: [],
    ...overrides,
  };
}

test('formats coach-defined distance and time split semantics', () => {
  assert.equal(formatWorkoutSplit(group({ plannedDistanceKm: 0.8 })), '800 m');
  assert.equal(formatWorkoutSplit(group({ plannedDistanceKm: 1, durationType: 'distance' })), '1 km');
  assert.equal(formatWorkoutSplit(group({ durationType: 'time', plannedTimeSeconds: 180 })), '3 min');
  assert.equal(formatWorkoutSplit(group({ durationType: 'time', plannedTimeSeconds: 90 })), '90 sec');
});

test('formats planned, actual, and display-only delta with graceful gaps', () => {
  const run = group();
  assert.equal(formatPace(getPlannedPaceSeconds(run)), '3:20\u00a0/km');
  assert.equal(formatPace(getActualPaceSecondsForDisplay(run)), '3:21\u00a0/km');
  assert.equal(describePaceTargetDelta(evaluatePaceAgainstTarget(null, getPlannedPaceRange(run))).text, '—');
  assert.equal(describePaceTargetDelta(evaluatePaceAgainstTarget(200, null)).text, '—');
});

test('planned pace range comes from plannedPaceMin/plannedPaceMax, faster bound first', () => {
  assert.deepEqual(getPlannedPaceRange(group({ plannedPace: 255, plannedPaceMin: 260, plannedPaceMax: 250 })), { fastestSeconds: 250, slowestSeconds: 260 });
  assert.deepEqual(getPlannedPaceRange(group({ plannedPace: 255, plannedPaceMin: 0, plannedPaceMax: 0 })), { fastestSeconds: 255, slowestSeconds: 255 });
  const candidateRange = group({
    plannedPace: 0,
    selectedPlannedPaceSource: 'garmin',
    plannedPaceCandidates: [{ source: 'garmin', pace: 255, paceMin: 250, paceMax: 260, display: '4:10-4:20' }],
  });
  assert.deepEqual(getPlannedPaceRange(candidateRange), { fastestSeconds: 250, slowestSeconds: 260 });
  assert.equal(getPlannedPaceRange(group({ plannedPace: 0, plannedPaceCandidates: [] })), null);
});

test('pace inside a target range is on target; outside it the delta is measured from the nearest bound', () => {
  const range = { fastestSeconds: 250, slowestSeconds: 260 };
  assert.deepEqual(evaluatePaceAgainstTarget(255, range), { status: 'on_target', deltaSeconds: 0 });
  assert.deepEqual(evaluatePaceAgainstTarget(260.4, range), { status: 'on_target', deltaSeconds: 0 });
  assert.deepEqual(evaluatePaceAgainstTarget(267, range), { status: 'slow', deltaSeconds: 7 });
  assert.deepEqual(evaluatePaceAgainstTarget(244, range), { status: 'fast', deltaSeconds: -6 });
});

test('a single-value target allows 5 seconds either way, like the backend comparison', () => {
  const single = { fastestSeconds: 300, slowestSeconds: 300 };
  assert.equal(evaluatePaceAgainstTarget(305, single)?.status, 'on_target');
  assert.equal(evaluatePaceAgainstTarget(295, single)?.status, 'on_target');
  assert.deepEqual(evaluatePaceAgainstTarget(306, single), { status: 'slow', deltaSeconds: 6 });
  assert.deepEqual(evaluatePaceAgainstTarget(290, single), { status: 'fast', deltaSeconds: -10 });
});

test('delta view always carries a symbol or sign and a description, not just a status', () => {
  assert.deepEqual(describePaceTargetDelta({ status: 'on_target', deltaSeconds: 0 }), {
    status: 'on_target', text: '✓', word: 'on target', description: 'Within the target pace',
  });
  assert.deepEqual(describePaceTargetDelta({ status: 'slow', deltaSeconds: 67 }), {
    status: 'slow', text: '+1:07', word: 'slow', description: '1:07 per km slower than the target pace',
  });
  assert.deepEqual(describePaceTargetDelta({ status: 'fast', deltaSeconds: -5 }), {
    status: 'fast', text: '−0:05', word: 'too fast', description: '0:05 per km faster than the target pace',
  });
  assert.equal(describePaceTargetDelta(null).status, null);
});

test('uses resolved pace candidates without exposing their semantic source', () => {
  const resolved = group({ plannedPace: 0, selectedPlannedPaceSource: 'vdot', plannedPaceCandidates: [{ source: 'vdot', pace: 210, paceMin: 210, paceMax: 210, display: '03:30/km' }] });
  assert.equal(getPlannedPaceSeconds(resolved), 210);
  assert.equal(formatPace(getPlannedPaceSeconds(resolved)), '3:30\u00a0/km');
});

test('pairs repeat and non-repeat runs with their planned recovery', () => {
  const repeatRun = group({ stepIndex: 1, isInsideRepeat: true, repeatParentStepIndex: 0, repeatIterationIndex: 1 });
  const repeatRecovery = group({ stepIndex: 2, intensity: 'recovery', durationType: 'time', plannedTimeSeconds: 60, isInsideRepeat: true, repeatParentStepIndex: 0, repeatIterationIndex: 1 });
  assert.equal(getPlannedRestLabel([repeatRun, repeatRecovery], repeatRun), '1:00');

  const run = group({ stepIndex: 3 });
  const recovery = group({ stepIndex: 4, intensity: 'rest', durationType: 'distance', plannedDistanceKm: 0.4 });
  assert.equal(getPlannedRestLabel([run, recovery], run), '400 m');
  assert.equal(getPlannedRestLabel([run], run), '—');
});

test('summarizes repeat occurrences without collapsing rows', () => {
  const rows = Array.from({ length: 10 }, (_, index) => group({ stepIndex: index, actualPace: 200 + (index % 2) }));
  const summary = summarizeMainSetPaces(rows);
  assert.equal(rows.length, 10);
  assert.equal(summary.plannedLabel, '3:20\u00a0/km');
  assert.notEqual(summary.actualLabel, '—');
});

test('main set summary compares the actual average with the distance-weighted target range', () => {
  const nbsp = String.fromCharCode(160);
  const enDash = String.fromCharCode(8211);
  const reps = [
    group({ stepIndex: 1, plannedPace: 255, plannedPaceMin: 250, plannedPaceMax: 260, actualSummary: { distanceKm: 1, time: '00:04:30', timeSeconds: 270, avgPace: '04:30', avgHr: 165, lapCount: 1 } }),
    group({ stepIndex: 2, plannedPace: 255, plannedPaceMin: 250, plannedPaceMax: 260, actualSummary: { distanceKm: 1, time: '00:04:26', timeSeconds: 266, avgPace: '04:26', avgHr: 166, lapCount: 1 } }),
  ];
  const summary = summarizeMainSetPaces(reps);
  assert.equal(summary.plannedLabel, `4:10${enDash}4:20${nbsp}/km`);
  assert.equal(summary.delta.status, 'slow');
  assert.equal(summary.deltaLabel, '+0:08');
});

test('summarizes warm-up, rests and cool-down each on its own, in workout order', () => {
  const warmup = group({ intensity: 'warmup', actualSummary: { distanceKm: 2, time: '00:12:00', timeSeconds: 720, avgPace: '06:00', avgHr: 130, lapCount: 1 } });
  const rest1 = group({ stepIndex: 2, intensity: 'recovery', actualSummary: { distanceKm: 0.2, time: '00:01:30', timeSeconds: 90, avgPace: '07:30', avgHr: 140, lapCount: 1 } });
  const rest2 = group({ stepIndex: 4, intensity: 'rest', actualSummary: { distanceKm: 0.2, time: '00:01:30', timeSeconds: 90, avgPace: '07:30', avgHr: 140, lapCount: 1 } });
  const cooldown = group({ stepIndex: 6, intensity: 'cooldown', actualSummary: { distanceKm: 1, time: '00:05:00', timeSeconds: 300, avgPace: '05:00', avgHr: 125, lapCount: 1 } });
  const phases = summarizeSupportingPhases([cooldown, rest1, warmup, rest2]);
  assert.deepEqual(phases.map((phase) => phase.label), ['Warm-up', 'Rests', 'Cool-down']);
  assert.deepEqual(phases[0], { key: 'warmup', label: 'Warm-up', distanceKm: 2, timeSeconds: 720, avgPaceSeconds: 360 });
  assert.equal(phases[1].distanceKm, 0.4);
  assert.equal(phases[1].timeSeconds, 180);
  assert.equal(phases[1].avgPaceSeconds, 450);
  assert.equal(phases[2].avgPaceSeconds, 300);
});

test('phase summary leaves out parts the plan does not have and degrades unrecorded parts to nulls', () => {
  assert.deepEqual(summarizeSupportingPhases([group({ intensity: 'active' })]), []);
  const unrecorded = summarizeSupportingPhases([group({ intensity: 'warmup', hasActualData: false })]);
  assert.deepEqual(unrecorded, [{ key: 'warmup', label: 'Warm-up', distanceKm: null, timeSeconds: null, avgPaceSeconds: null }]);
  const timeOnly = summarizeSupportingPhases([group({ intensity: 'cooldown', actualSummary: { distanceKm: 0, time: '00:01:00', timeSeconds: 60, avgPace: '', avgHr: 0, lapCount: 1 } })]);
  assert.equal(timeOnly[0].distanceKm, null);
  assert.equal(timeOnly[0].timeSeconds, 60);
  assert.equal(timeOnly[0].avgPaceSeconds, null);
});

test('normalizes legacy active and main steps as Run', () => {
  assert.equal(normalizeWorkoutStepType('active'), 'Run');
  assert.equal(normalizeWorkoutStepType('main'), 'Run');
  assert.equal(normalizeWorkoutStepType('easy'), 'Run');
  assert.equal(normalizeWorkoutStepType('recovery'), 'Recovery');
});

test('easy steps are judged on one side: slower than the easy range is fine, only too fast counts', () => {
  const easyRange = { fastestSeconds: 296, slowestSeconds: 334 };
  // Slower than the range: on target, carrying how much slower (never "slow").
  assert.deepEqual(evaluateOneSidedPace(360, easyRange, 9), { status: 'on_target', deltaSeconds: 26 });
  assert.deepEqual(evaluateOneSidedPace(310, easyRange, 9), { status: 'on_target', deltaSeconds: 0 });
  // Faster within the tolerance is still fine; beyond it is too fast.
  assert.deepEqual(evaluateOneSidedPace(290, easyRange, 9), { status: 'on_target', deltaSeconds: 0 });
  assert.deepEqual(evaluateOneSidedPace(280, easyRange, 9), { status: 'fast', deltaSeconds: -16 });
  assert.deepEqual(evaluateOneSidedPace(290, easyRange, null), { status: 'fast', deltaSeconds: -6 });
  assert.equal(evaluateOneSidedPace(null, easyRange, 9), null);

  const slower = describeOneSidedPaceDelta(evaluateOneSidedPace(360, easyRange, 9));
  assert.equal(slower.status, 'on_target');
  assert.equal(slower.text, '✓');
  assert.equal(slower.word, 'easy');
  assert.match(slower.description, /0:26 per km slower than the easy range\. Slower is fine on easy running/);
  assert.equal(describeOneSidedPaceDelta(evaluateOneSidedPace(280, easyRange, 9)).word, 'too fast');
  assert.equal(EASY_SLOWER_IS_FINE, 'Slower is fine on easy running');
});

test('a main set of easy steps is summarised one-sided, a mixed one keeps the two-sided check', () => {
  const nbsp = String.fromCharCode(160);
  const enDash = String.fromCharCode(8211);
  const easyRun = group({
    stepIndex: 1,
    plannedDistanceKm: 8,
    plannedPace: 334,
    plannedPaceMin: 334,
    plannedPaceMax: 334,
    actualSummary: { distanceKm: 8, time: '00:48:00', timeSeconds: 2880, avgPace: '06:00', avgHr: 140, lapCount: 8 },
  });
  const oneSided = new Map([[1, { range: { fastestSeconds: 296, slowestSeconds: 334 }, tolerance: 9 }]]);

  const easy = summarizeMainSetPaces([easyRun], { oneSided });
  assert.equal(easy.oneSided, true);
  assert.equal(easy.plannedLabel, `4:56${enDash}5:34${nbsp}/km`);
  assert.equal(easy.delta.status, 'on_target');
  assert.equal(easy.deltaLabel, '✓');

  // Without the compliance info the same run reads as slow against the single planned pace.
  assert.equal(summarizeMainSetPaces([easyRun]).delta.status, 'slow');

  const rep = group({ stepIndex: 2, plannedPace: 255, plannedPaceMin: 250, plannedPaceMax: 260 });
  assert.equal(summarizeMainSetPaces([easyRun, rep], { oneSided }).oneSided, false);
});
