import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts.ts';
import { formatPace } from './formatters.ts';
import {
  formatPaceDelta,
  formatWorkoutSplit,
  getActualPaceSecondsForDisplay,
  getPlannedPaceSeconds,
  getPlannedRestLabel,
  normalizeWorkoutStepType,
  summarizeMainSetPaces,
  summarizeSupportingActuals,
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
  assert.equal(formatPaceDelta(201, 200), '+0:01');
  assert.equal(formatPaceDelta(198, 200), '-0:02');
  assert.equal(formatPaceDelta(200, 200), '0:00');
  assert.equal(formatPaceDelta(null, 200), '—');
  assert.equal(formatPaceDelta(200, null), '—');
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

test('summarizes supporting groups and extra laps into distance, time, and pace', () => {
  const warmup = group({ intensity: 'warmup', actualSummary: { distanceKm: 2, time: '00:12:00', timeSeconds: 720, avgPace: '06:00', avgHr: 130, lapCount: 1 } });
  const cooldown = group({ intensity: 'cooldown', actualSummary: { distanceKm: 1, time: '00:06:00', timeSeconds: 360, avgPace: '06:00', avgHr: 125, lapCount: 1 } });
  const summary = summarizeSupportingActuals([warmup, cooldown], [lap()]);
  assert.equal(summary.distanceKm, 3.5);
  assert.equal(summary.timeSeconds, 1260);
  assert.equal(summary.avgPaceSeconds, 360);
});

test('supporting summary skips groups without actual data and degrades to nulls', () => {
  const unrecorded = group({ intensity: 'warmup', hasActualData: false });
  assert.deepEqual(summarizeSupportingActuals([unrecorded], []), { distanceKm: null, timeSeconds: null, avgPaceSeconds: null });
  const timeOnly = summarizeSupportingActuals([], [lap({ distanceKm: 0, timeSeconds: 60 })]);
  assert.equal(timeOnly.distanceKm, null);
  assert.equal(timeOnly.timeSeconds, 60);
  assert.equal(timeOnly.avgPaceSeconds, null);
});

test('normalizes legacy active and main steps as Run', () => {
  assert.equal(normalizeWorkoutStepType('active'), 'Run');
  assert.equal(normalizeWorkoutStepType('main'), 'Run');
  assert.equal(normalizeWorkoutStepType('easy'), 'Run');
  assert.equal(normalizeWorkoutStepType('recovery'), 'Recovery');
});
