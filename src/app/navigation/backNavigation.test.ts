import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBackNavigation, withBackNavigation } from './backNavigation.ts';

const workouts = { to: '/workouts', label: 'Workouts' };
const calendar = { to: '/calendar', label: 'Calendar' };

test('uses a retained valid application origin', () => {
  const state = withBackNavigation({ workoutTitle: 'Intervals' }, calendar);

  assert.deepEqual(resolveBackNavigation(state, workouts, [calendar]), calendar);
});

test('direct detail entry uses its deterministic fallback', () => {
  assert.deepEqual(resolveBackNavigation(null, workouts, [calendar]), workouts);
});

test('rejects unrelated and external navigation origins', () => {
  assert.deepEqual(
    resolveBackNavigation({ backNavigation: { to: '/settings', label: 'Settings' } }, workouts, [calendar]),
    workouts,
  );
  assert.deepEqual(
    resolveBackNavigation({ backNavigation: { to: 'https://example.com', label: 'Previous site' } }, workouts, [calendar]),
    workouts,
  );
  assert.deepEqual(
    resolveBackNavigation({ backNavigation: { to: '//example.com', label: 'Previous site' } }, workouts, [calendar]),
    workouts,
  );
});

test('retains a validated coach athlete query while using the trusted label', () => {
  const state = {
    backNavigation: {
      to: '/planning/athlete-view?athleteId=athlete-42',
      label: 'Untrusted label',
    },
  };

  assert.deepEqual(
    resolveBackNavigation(
      state,
      { to: '/planning/athlete-view', label: 'Athlete Workouts' },
    ),
    { to: '/planning/athlete-view?athleteId=athlete-42', label: 'Athlete Workouts' },
  );
});

test('invalid internal fallback configuration fails closed', () => {
  assert.throws(
    () => resolveBackNavigation(null, { to: 'https://example.com', label: 'Outside' }),
    /internal application route/,
  );
});
