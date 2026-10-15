import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCompareHref, parseIsoDayParam, withCurrentSearch, withSearch } from './urlState.ts';

test('day params accept real yyyy-MM-dd days only', () => {
  assert.equal(parseIsoDayParam('2026-10-15'), '2026-10-15');
  assert.equal(parseIsoDayParam(' 2024-02-29 '), '2024-02-29');
  assert.equal(parseIsoDayParam('2026-02-30'), '');
  assert.equal(parseIsoDayParam('2026-13-01'), '');
  assert.equal(parseIsoDayParam('15/10/2026'), '');
  assert.equal(parseIsoDayParam('2026-10-15T06:00:00Z'), '');
  assert.equal(parseIsoDayParam(null), '');
});

test('Back targets keep the screen query string', () => {
  assert.equal(withSearch('/workouts', '?status=done&q=tempo'), '/workouts?status=done&q=tempo');
  assert.equal(withSearch('/workouts', 'q=tempo'), '/workouts?q=tempo');
  assert.equal(withSearch('/workouts', ''), '/workouts');
  assert.equal(withSearch('/workouts', '?'), '/workouts');
  assert.deepEqual(
    withCurrentSearch({ to: '/calendar', label: 'Calendar' }, '?date=2026-10-20&view=month'),
    { to: '/calendar?date=2026-10-20&view=month', label: 'Calendar' },
  );
});

test('the Compare hand-off lists the picked runs in ?ids=', () => {
  assert.equal(buildCompareHref(['111', '222', '111', ' ']), '/compare?ids=111,222');
  assert.equal(buildCompareHref(['a b', 'c,d']), '/compare?ids=a%20b,c%2Cd');
  assert.equal(buildCompareHref([]), '/compare');
  assert.deepEqual(new URL(`https://x${buildCompareHref(['1', '2', '3'])}`).searchParams.get('ids')?.split(','), ['1', '2', '3']);
});
