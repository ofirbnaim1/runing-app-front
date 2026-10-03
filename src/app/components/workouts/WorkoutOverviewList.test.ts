import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActualRunMetrics } from './workout-overview-metrics.ts';
import { EMPTY_WORKOUT_METRIC, formatWorkoutOverviewRunPace, getWorkoutOverviewRunPaceSeconds } from './workout-overview-metrics.ts';

const row = (overrides: Partial<ActualRunMetrics & { avgPace: string }> = {}) => ({
  avgPace: '01:23', hasActualMetrics: true,
  actualRunDistanceKm: 8, actualRunDurationSeconds: 2400, ...overrides,
});

test('formats weighted actual Run totals as mm:ss/km without using whole-activity pace', () => {
  assert.equal(getWorkoutOverviewRunPaceSeconds(row()), 300);
  assert.equal(formatWorkoutOverviewRunPace(row()), '05:00/km');
  assert.equal(formatWorkoutOverviewRunPace(row({ avgPace: '99:59' })), '05:00/km');
  assert.equal(formatWorkoutOverviewRunPace(row({ actualRunDistanceKm: 3, actualRunDurationSeconds: 901 })), '05:00/km');
});

test('shows an em dash when authoritative actual Run totals are absent or invalid', () => {
  const invalidValues: Array<Partial<ActualRunMetrics>> = [
    { actualRunDistanceKm: null }, { actualRunDurationSeconds: null },
    { actualRunDistanceKm: 0 }, { actualRunDurationSeconds: 0 },
    { actualRunDistanceKm: Number.NaN }, { actualRunDurationSeconds: Number.POSITIVE_INFINITY },
    { hasActualMetrics: false },
  ];
  for (const overrides of invalidValues) {
    assert.equal(formatWorkoutOverviewRunPace(row(overrides)), EMPTY_WORKOUT_METRIC);
  }
});
