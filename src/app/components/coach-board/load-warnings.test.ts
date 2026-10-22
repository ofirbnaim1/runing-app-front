import assert from 'node:assert/strict';
import test from 'node:test';
import { dropLoadWarnings } from './load-warnings.ts';

const assignment = (scheduledDate: string, workoutType: string, extra: Record<string, unknown> = {}) => ({
  assignedWorkoutId: `${scheduledDate}-${workoutType}`, scheduledDate, workoutType, status: 'assigned', ...extra,
});

test('a hard workout next to a hard day warns; easy runs, autofill runs and cancelled ones do not', () => {
  const base = { date: '2026-10-21', meters: 8000, afterKm: 40, previousWeekKm: null };
  const hard = [assignment('2026-10-20', 'intervals')];
  assert.deepEqual(dropLoadWarnings({ ...base, workoutType: 'threshold', assignments: hard }), ['hard_next_to_hard']);
  assert.deepEqual(dropLoadWarnings({ ...base, workoutType: 'easy', assignments: hard }), []);
  assert.deepEqual(dropLoadWarnings({ ...base, workoutType: 'tempo', assignments: [assignment('2026-10-22', 'long')] }), ['hard_next_to_hard']);
  assert.deepEqual(dropLoadWarnings({ ...base, workoutType: 'tempo', assignments: [assignment('2026-10-19', 'long')] }), []);
  assert.deepEqual(dropLoadWarnings({ ...base, workoutType: 'tempo', assignments: [assignment('2026-10-20', 'long', { origin: 'week_autofill' })] }), []);
  assert.deepEqual(dropLoadWarnings({ ...base, workoutType: 'tempo', assignments: [assignment('2026-10-20', 'intervals', { status: 'cancelled' })] }), []);
});

test('a week more than 10% over last week, and one run over 30% of the week', () => {
  const base = { date: '2026-10-21', workoutType: 'easy', assignments: [] };
  assert.deepEqual(dropLoadWarnings({ ...base, meters: 8000, afterKm: 45, previousWeekKm: 40 }), ['week_jump']);
  assert.deepEqual(dropLoadWarnings({ ...base, meters: 8000, afterKm: 44, previousWeekKm: 40 }), []);
  assert.deepEqual(dropLoadWarnings({ ...base, meters: 13000, afterKm: 40, previousWeekKm: null }), ['run_over_share']);
  // A small week: any run is a large share, so no warning.
  assert.deepEqual(dropLoadWarnings({ ...base, meters: 5000, afterKm: 8, previousWeekKm: null }), []);
});
