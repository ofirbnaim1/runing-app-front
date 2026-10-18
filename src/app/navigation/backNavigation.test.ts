import assert from 'node:assert/strict';
import test from 'node:test';
import { COACH_TODAY_ORIGIN, resolveBackNavigation, withBackNavigation } from './backNavigation.ts';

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

test('workout details opened from the coach Today day tab go back to it, not to the remembered athlete', () => {
  const athleteFallback = { to: '/planning/athlete-view', label: 'Athlete' };
  const state = withBackNavigation({ source: 'coach-day-report' }, { to: '/planning?tab=day&date=2026-10-17', label: 'Today' });

  const without = resolveBackNavigation(state, athleteFallback, [calendar]);
  assert.equal(without.to, athleteFallback.to);

  const resolved = resolveBackNavigation(state, athleteFallback, [calendar, COACH_TODAY_ORIGIN]);
  assert.equal(resolved.to, '/planning?tab=day&date=2026-10-17');
});
