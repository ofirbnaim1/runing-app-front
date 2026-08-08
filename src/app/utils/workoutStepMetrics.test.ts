import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTUAL_STEP_METRICS, WORKOUT_COMPARISON_METRICS, formatWorkoutStepActualMetric } from './workoutStepMetrics.ts';

test('workout comparison metric configuration exposes one distance row and one duration row', () => {
  assert.equal(WORKOUT_COMPARISON_METRICS.filter((metric) => metric.label === 'Distance').length, 1);
  assert.equal(WORKOUT_COMPARISON_METRICS.filter((metric) => metric.label === 'Duration').length, 1);
  assert.equal(ACTUAL_STEP_METRICS.filter((metric) => metric.label === 'Distance').length, 1);
  assert.equal(ACTUAL_STEP_METRICS.filter((metric) => metric.label === 'Duration').length, 1);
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

  assert.equal(formatWorkoutStepActualMetric(row, 'duration'), '03:02');
  assert.equal(formatWorkoutStepActualMetric(row, 'distance'), '0.91 km');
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

  assert.equal(formatWorkoutStepActualMetric(row, 'duration'), '03:20');
  assert.equal(formatWorkoutStepActualMetric(row, 'distance'), '—');
});
