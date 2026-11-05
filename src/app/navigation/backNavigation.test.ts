import assert from 'node:assert/strict';
import test from 'node:test';
import { COACH_CONVERSATIONS_ORIGIN, COACH_ROSTER_ORIGIN, COACH_TODAY_ORIGIN, coachWorkoutBackFallback, resolveBackNavigation, withBackNavigation, workoutBackOrigin } from './backNavigation.ts';

const workouts = { to: '/workouts', label: 'Workouts' };
const calendar = { to: '/calendar', label: 'Calendar' };

test('a coach workout with no known origin goes back to its own athlete, or the roster, never the bare athlete page', () => {
  assert.deepEqual(coachWorkoutBackFallback('a 1'), { to: '/planning/athlete-view?athleteId=a%201', label: 'Athlete' });
  assert.deepEqual(coachWorkoutBackFallback(''), COACH_ROSTER_ORIGIN);
  assert.deepEqual(coachWorkoutBackFallback(null), COACH_ROSTER_ORIGIN);
});

test('a coach workout opened from the conversations or the roster goes back to exactly that screen', () => {
  const origins = [COACH_ROSTER_ORIGIN, COACH_CONVERSATIONS_ORIGIN];
  const peek = { to: '/planning/athletes?peek=a1', label: 'Athletes' };
  const chats = { to: '/planning/conversations?filter=unread', label: 'Conversations' };

  assert.deepEqual(resolveBackNavigation(withBackNavigation({}, peek), coachWorkoutBackFallback('a1'), origins), peek);
  assert.deepEqual(resolveBackNavigation(withBackNavigation({}, chats), coachWorkoutBackFallback('a1'), origins), chats);
});

test('the athlete page goes back to the workout that opened it, and to nothing else that claims to be one', () => {
  const roster = COACH_ROSTER_ORIGIN;
  for (const to of ['/workout/990?athleteEmail=a%40b.c', '/workouts/scheduled/w1']) {
    const state = withBackNavigation({}, { to, label: 'x' });
    assert.deepEqual(resolveBackNavigation(state, roster, workoutBackOrigin(state)), { to, label: 'Workout' });
  }
  for (const to of ['/workouts', '/workout/1/edit', '//evil.example/workout/1', '/settings']) {
    const state = withBackNavigation({}, { to, label: 'x' });
    assert.deepEqual(workoutBackOrigin(state), []);
    assert.deepEqual(resolveBackNavigation(state, roster, workoutBackOrigin(state)), roster);
  }
  assert.deepEqual(workoutBackOrigin(null), []);
});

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
