import assert from 'node:assert/strict';
import test from 'node:test';
import { SCHEDULED_WORKOUTS_ORIGIN, resolveAssignmentRowLink } from './assignment-row-link.ts';
import { resolveBackNavigation } from '../../navigation/backNavigation.ts';

const base = {
  assignedWorkoutId: 'aw-1',
  athleteEmail: 'runner@example.com',
  name: 'Tempo 3 x 2 km',
  plannedWorkoutKey: 'pwk-1',
  garminActivityId: null as string | null,
};

test('a workout with a linked run opens the run detail with planned vs actual', () => {
  const link = resolveAssignmentRowLink({ ...base, garminActivityId: ' 9876 ' }, 'club-1');

  assert.ok(link);
  assert.equal(link.kind, 'result');
  assert.equal(link.to, '/workout/9876');
  assert.equal(link.label, 'Workout details');
  assert.deepEqual(link.state, {
    workoutTitle: 'Tempo 3 x 2 km',
    comparisonAvailable: true,
    plannedWorkoutKey: 'pwk-1',
    athleteEmail: 'runner@example.com',
    clubId: 'club-1',
    source: 'coach-scheduled-workouts',
    backNavigation: SCHEDULED_WORKOUTS_ORIGIN,
  });
});

test('a linked run without a planned key still opens, without promising a comparison', () => {
  const link = resolveAssignmentRowLink({ ...base, plannedWorkoutKey: '', garminActivityId: '9876' }, 'club-1');
  assert.equal(link?.state.comparisonAvailable, false);
  assert.equal(link?.state.plannedWorkoutKey, null);
});

test('an upcoming, missed or cancelled workout opens the planned workout for that athlete', () => {
  const link = resolveAssignmentRowLink(base, 'club-1');

  assert.ok(link);
  assert.equal(link.kind, 'planned');
  assert.equal(link.to, '/workouts/scheduled/aw-1');
  assert.equal(link.label, 'View workout');
  assert.deepEqual(link.state, {
    athleteEmail: 'runner@example.com',
    clubId: 'club-1',
    source: 'coach-scheduled-workouts',
    backNavigation: SCHEDULED_WORKOUTS_ORIGIN,
  });
});

test('ids are URL-encoded', () => {
  assert.equal(resolveAssignmentRowLink({ ...base, assignedWorkoutId: 'a/b c' }, 'club-1')?.to, '/workouts/scheduled/a%2Fb%20c');
  assert.equal(resolveAssignmentRowLink({ ...base, garminActivityId: 'x?y' }, 'club-1')?.to, '/workout/x%3Fy');
});

test('rows without an athlete or any id cannot open', () => {
  assert.equal(resolveAssignmentRowLink({ ...base, athleteEmail: ' ' }, 'club-1'), null);
  assert.equal(resolveAssignmentRowLink({ ...base, assignedWorkoutId: '', garminActivityId: null }, 'club-1'), null);
});

test('the destination screens accept Scheduled Workouts as their Back origin', () => {
  const link = resolveAssignmentRowLink(base, 'club-1');
  const fallback = { to: '/planning/athlete-view', label: 'Athlete Workouts' };
  assert.deepEqual(
    resolveBackNavigation(link?.state, fallback, [SCHEDULED_WORKOUTS_ORIGIN]),
    { to: '/planning/assignments', label: 'Scheduled workouts' },
  );
});
