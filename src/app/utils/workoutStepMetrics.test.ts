import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTUAL_STEP_METRICS,
  WORKOUT_COMPARISON_METRICS,
  formatWorkoutComparisonMetric,
  formatWorkoutStepActualMetric,
} from './workoutStepMetrics.ts';

test('workout comparison metric configuration exposes one distance row and one duration row', () => {
  assert.deepEqual(WORKOUT_COMPARISON_METRICS.map((metric) => metric.key), ['distance', 'time', 'pace', 'hr']);
  assert.equal(WORKOUT_COMPARISON_METRICS.filter((metric) => metric.label === 'Distance').length, 1);
  assert.equal(WORKOUT_COMPARISON_METRICS.filter((metric) => metric.label === 'Duration').length, 1);
  assert.equal(ACTUAL_STEP_METRICS.filter((metric) => metric.label === 'Distance').length, 1);
  assert.equal(ACTUAL_STEP_METRICS.filter((metric) => metric.label === 'Duration').length, 1);
});

test('workout comparison metric mapping formats all configured metrics', () => {
  const cell = {
    distanceKm: 10,
    timeSeconds: 3600,
    paceSeconds: 360,
    avgHr: 150,
  };

  assert.equal(formatWorkoutComparisonMetric('distance', cell, true), '10.00\u00a0km');
  assert.equal(formatWorkoutComparisonMetric('time', cell, true), '1:00:00');
  assert.equal(formatWorkoutComparisonMetric('time', { ...cell, timeSeconds: 182 }, false), '3:02');
  assert.equal(formatWorkoutComparisonMetric('pace', cell, true), '6:00\u00a0/km');
  assert.equal(formatWorkoutComparisonMetric('hr', cell, true), '150 bpm');
});

test('workout comparison metric mapping falls back safely for missing optional values', () => {
  const partialCell = {
    distanceKm: null,
    timeSeconds: null,
    paceSeconds: null,
    avgHr: null,
  };

  for (const metric of WORKOUT_COMPARISON_METRICS) {
    assert.equal(formatWorkoutComparisonMetric(metric.key, partialCell, false), '—');
    assert.equal(formatWorkoutComparisonMetric(metric.key, null, false), '—');
  }
});

test('formatWorkoutStepActualMetric keeps duration and distance independent from target type', () => {
  const row = {
    hasActualData: true,
    actualSummary: {
      lapCount: 1,
      distanceKm: 0.91,
      timeSeconds: 182,
      time: '00:03:02',
      avgPace: '03:20',
      avgHr: 168,
    },
  };

  assert.equal(formatWorkoutStepActualMetric(row, 'duration'), '3:02');
  assert.equal(formatWorkoutStepActualMetric(row, 'distance'), '0.91\u00a0km');
});

test('formatWorkoutStepActualMetric keeps duration visible when distance is missing', () => {
  const row = {
    hasActualData: true,
    actualSummary: {
      lapCount: 1,
      distanceKm: 0,
      timeSeconds: 200,
      time: '00:03:20',
      avgPace: '',
      avgHr: 0,
    },
  };

  assert.equal(formatWorkoutStepActualMetric(row, 'duration'), '3:20');
  assert.equal(formatWorkoutStepActualMetric(row, 'distance'), '—');
});
