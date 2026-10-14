import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActualRunMetrics } from './workout-overview-metrics.ts';
import { EMPTY_WORKOUT_METRIC, formatWorkoutOverviewRunPace, getWorkoutOverviewRunPaceSeconds } from './workout-overview-metrics.ts';

const row = (overrides: Partial<ActualRunMetrics & { avgPace: string }> = {}) => ({
  avgPace: '01:23', hasActualMetrics: true,
  actualRunAvgPaceSecondsPerKm: 300, ...overrides,
});

test('formats the canonical actual Run average pace as m:ss /km', () => {
  assert.equal(getWorkoutOverviewRunPaceSeconds(row()), 300);
  assert.equal(formatWorkoutOverviewRunPace(row()), '5:00\u00a0/km');
  assert.equal(formatWorkoutOverviewRunPace(row({ actualRunAvgPaceSecondsPerKm: 209.375 })), '3:29\u00a0/km');
  assert.equal(formatWorkoutOverviewRunPace(row({ avgPace: '99:59' })), '5:00\u00a0/km');
});

test('shows an em dash when the canonical actual Run average pace is absent or invalid', () => {
  const invalidValues: Array<Partial<ActualRunMetrics>> = [
    { actualRunAvgPaceSecondsPerKm: null }, { actualRunAvgPaceSecondsPerKm: undefined },
    { actualRunAvgPaceSecondsPerKm: 0 }, { actualRunAvgPaceSecondsPerKm: Number.NaN },
    { actualRunAvgPaceSecondsPerKm: Number.POSITIVE_INFINITY },
    { hasActualMetrics: false },
  ];
  for (const overrides of invalidValues) {
    assert.equal(formatWorkoutOverviewRunPace(row(overrides)), EMPTY_WORKOUT_METRIC);
  }
});
