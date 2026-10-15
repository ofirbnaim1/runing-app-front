import assert from 'node:assert/strict';
import test from 'node:test';
import {
  keepsScrollPosition,
  nextScrollSettleStep,
  parseTrail,
  previousEntryFor,
  readTrail,
  recordNavigation,
  resetTrailMemory,
  resolveBackAction,
  TRAIL_LIMIT,
  writeTrail,
  type HistoryTrail,
} from './historyTrail.ts';

const workouts = { to: '/workouts', label: 'Workouts' };
const loc = (key: string, pathname: string, search = '') => ({ key, pathname, search });

test('a push records the screen it came from, query string included', () => {
  const trail = recordNavigation({}, 'PUSH', loc('b', '/workout/1'), loc('a', '/workouts', '?type=run'));

  assert.deepEqual(previousEntryFor(trail, 'b'), { pathname: '/workouts', search: '?type=run' });
});

test('a replace inherits the predecessor of the entry it replaced', () => {
  const pushed = recordNavigation({}, 'PUSH', loc('b', '/compare'), loc('a', '/workouts'));
  const replaced = recordNavigation(pushed, 'REPLACE', loc('c', '/compare', '?ids=1,2'), loc('b', '/compare'));

  assert.deepEqual(previousEntryFor(replaced, 'c'), { pathname: '/workouts', search: '' });
});

test('a replace with no known predecessor and a pop leave the trail alone', () => {
  const trail: HistoryTrail = {};

  assert.equal(recordNavigation(trail, 'REPLACE', loc('c', '/compare'), loc('b', '/compare')), trail);
  assert.equal(recordNavigation(trail, 'POP', loc('a', '/workouts'), loc('b', '/workout/1')), trail);
  assert.equal(recordNavigation(trail, 'PUSH', loc('a', '/workouts'), null), trail);
});

test('the trail keeps only the most recent entries', () => {
  let trail: HistoryTrail = {};
  for (let index = 0; index < TRAIL_LIMIT + 10; index += 1) {
    trail = recordNavigation(trail, 'PUSH', loc(`k${index + 1}`, '/b'), loc(`k${index}`, '/a'));
  }

  assert.equal(Object.keys(trail).length, TRAIL_LIMIT);
  assert.equal(previousEntryFor(trail, 'k1'), null);
  assert.notEqual(previousEntryFor(trail, `k${TRAIL_LIMIT + 10}`), null);
});

test('Back steps through history only when the previous entry is the labelled screen', () => {
  assert.deepEqual(resolveBackAction(workouts, { pathname: '/workouts', search: '?page=2' }), { kind: 'history' });
  assert.deepEqual(resolveBackAction(workouts, { pathname: '/calendar', search: '' }), { kind: 'route', to: '/workouts' });
  assert.deepEqual(resolveBackAction(workouts, null), { kind: 'route', to: '/workouts' });
});

test('Back never steps back into sign-in or one-shot flows', () => {
  const login = { to: '/login', label: 'Sign in' };

  assert.deepEqual(resolveBackAction(login, { pathname: '/login', search: '' }), { kind: 'route', to: '/login' });
});

test('same-screen URL updates keep the scroll position, a hash or a new screen does not', () => {
  assert.equal(keepsScrollPosition('REPLACE', { pathname: '/compare' }, { pathname: '/compare' }), true);
  assert.equal(keepsScrollPosition('PUSH', { pathname: '/compare' }, { pathname: '/compare', hash: '#steps' }), false);
  assert.equal(keepsScrollPosition('PUSH', { pathname: '/workouts' }, { pathname: '/compare' }), false);
  assert.equal(keepsScrollPosition('POP', { pathname: '/compare' }, { pathname: '/compare' }), false);
});

test('late scroll restore waits for content, then stops on arrival, input or timeout', () => {
  const base = { targetY: 900, currentY: 0, maxY: 400, elapsedMs: 100, userInteracted: false };

  assert.equal(nextScrollSettleStep(base), 'wait');
  assert.equal(nextScrollSettleStep({ ...base, maxY: 1500 }), 'scroll');
  assert.equal(nextScrollSettleStep({ ...base, currentY: 899 }), 'done');
  assert.equal(nextScrollSettleStep({ ...base, userInteracted: true }), 'done');
  assert.equal(nextScrollSettleStep({ ...base, elapsedMs: 5000 }), 'done');
});

test('the stored trail survives bad data and blocked storage', () => {
  assert.deepEqual(parseTrail('not json'), {});
  assert.deepEqual(parseTrail('[1]'), {});
  assert.deepEqual(parseTrail('{"a":{"pathname":"/x","search":""},"b":{"pathname":1}}'), { a: { pathname: '/x', search: '' } });

  resetTrailMemory();
  const blocked = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  assert.deepEqual(readTrail(blocked), {});
  writeTrail({ a: { pathname: '/x', search: '' } }, blocked);
  assert.deepEqual(readTrail(blocked), { a: { pathname: '/x', search: '' } });
  resetTrailMemory();
});
