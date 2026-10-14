import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getActivitySearchFilter,
  getRangePresetLabel,
  getRangeSummaryTitle,
  getWorkoutDayKey,
  getWorkoutsTabFilter,
  isWithinRange,
  parseWorkoutsTab,
  resolveRangePreset,
  summarizeWorkoutsRange,
} from './workoutsList.ts';

test('status tabs map to the backend executionStatus filter', () => {
  assert.equal(getWorkoutsTabFilter('all'), undefined);
  assert.equal(getWorkoutsTabFilter('done'), 'completed,partial');
  assert.equal(getWorkoutsTabFilter('planned'), 'planned');
  assert.equal(getWorkoutsTabFilter('missed'), 'missed');
});

test('activity search is skipped for tabs it cannot answer', () => {
  assert.deepEqual(getActivitySearchFilter('planned'), { skip: true });
  assert.deepEqual(getActivitySearchFilter('missed'), { skip: true });
  assert.deepEqual(getActivitySearchFilter('done'), { skip: false, executionStatus: 'completed,partial' });
  assert.deepEqual(getActivitySearchFilter('all'), { skip: false, executionStatus: undefined });
});

test('unknown tab query values fall back to all', () => {
  assert.equal(parseWorkoutsTab('Done'), 'done');
  assert.equal(parseWorkoutsTab(' missed '), 'missed');
  assert.equal(parseWorkoutsTab('cancelled'), 'all');
  assert.equal(parseWorkoutsTab(null), 'all');
});

test('range presets use Sunday weeks and calendar months', () => {
  const today = new Date(2026, 9, 15); // Thursday 15 Oct 2026
  assert.deepEqual(resolveRangePreset('week', today), { start: '2026-10-11', end: '2026-10-17' });
  assert.deepEqual(resolveRangePreset('month', today), { start: '2026-10-01', end: '2026-10-31' });
  assert.deepEqual(resolveRangePreset('last-month', today), { start: '2026-09-01', end: '2026-09-30' });
  assert.deepEqual(resolveRangePreset('90d', today), { start: '2026-07-18', end: '2026-10-15' });
  assert.equal(resolveRangePreset('all', today), null);
  assert.equal(resolveRangePreset('custom', today), null);
  assert.deepEqual(resolveRangePreset('last-month', new Date(2026, 0, 10)), { start: '2025-12-01', end: '2025-12-31' });
});

test('range labels name the months', () => {
  const today = new Date(2026, 9, 15);
  assert.equal(getRangePresetLabel('month', today), 'October');
  assert.equal(getRangePresetLabel('last-month', today), 'September');
  assert.equal(getRangePresetLabel('last-month', new Date(2026, 0, 3)), 'December');
  assert.equal(getRangeSummaryTitle('month', today), 'October so far');
  assert.equal(getRangeSummaryTitle('all', today), 'All time');
});

test('day key prefers the local date and filters inclusively', () => {
  assert.equal(getWorkoutDayKey({ localDate: '2026-10-14', date: '2026-10-13T22:30:00Z' }), '2026-10-14');
  assert.equal(getWorkoutDayKey({ localDate: null, date: '2026-10-13T22:30:00Z' }), '2026-10-13');
  assert.equal(isWithinRange('2026-10-01', '2026-10-01', '2026-10-31'), true);
  assert.equal(isWithinRange('2026-11-01', '2026-10-01', '2026-10-31'), false);
  assert.equal(isWithinRange('2026-11-01', '', ''), true);
  assert.equal(isWithinRange('', '2026-10-01', ''), false);
});

test('range summary counts each run once and plan done from executionStatus', () => {
  const summary = summarizeWorkoutsRange([
    { activityId: 'a1', assignedWorkoutId: 'w1', distanceMeters: 10000, durationSeconds: 3000, executionStatus: 'completed', hasActualMetrics: true },
    { activityId: 'a1', assignedWorkoutId: null, distanceMeters: 10000, durationSeconds: 3000, executionStatus: 'completed', hasActualMetrics: true },
    { activityId: 'a2', assignedWorkoutId: 'w2', distanceMeters: 5000, durationSeconds: 1500, executionStatus: 'partial', hasActualMetrics: true },
    { activityId: null, assignedWorkoutId: 'w3', distanceMeters: 8000, durationSeconds: null, executionStatus: 'missed', hasActualMetrics: false },
    { activityId: null, assignedWorkoutId: 'w4', distanceMeters: 8000, durationSeconds: null, executionStatus: 'planned', hasActualMetrics: false },
    { activityId: 'a3', assignedWorkoutId: null, distanceMeters: 2000, durationSeconds: 0, executionStatus: 'unplanned', hasActualMetrics: true },
  ]);
  assert.equal(summary.runs, 3);
  assert.equal(summary.distanceKm, 17);
  assert.equal(summary.durationSeconds, 4500);
  assert.equal(summary.avgPaceSecondsPerKm, 300);
  assert.equal(summary.planDonePercent, 67);
});

test('range summary without data stays empty', () => {
  const summary = summarizeWorkoutsRange([]);
  assert.equal(summary.runs, 0);
  assert.equal(summary.avgPaceSecondsPerKm, null);
  assert.equal(summary.planDonePercent, null);
});
