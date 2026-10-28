import assert from 'node:assert/strict';
import test from 'node:test';
import {
  pastRunsCompareIds,
  compareHref,
  compareSearchFor,
  MAX_COMPARE_IDS,
  parseCompareIds,
  parseCompareRef,
  resolveCompareIds,
  sameIds,
  suggestComparison,
  withoutLegacySelection,
} from './compareSelection.ts';

test('reads ?ids= in order, trimmed, de-duplicated and capped', () => {
  assert.deepEqual(parseCompareIds('?ids=a, b,a,,c'), ['a', 'b', 'c']);
  assert.deepEqual(parseCompareIds(''), []);
  const many = Array.from({ length: 12 }, (_, index) => `r${index}`).join(',');
  assert.equal(parseCompareIds(`?ids=${many}`).length, MAX_COMPARE_IDS);
});

test('the URL wins over the legacy navigation state, which stays a fallback', () => {
  assert.deepEqual(resolveCompareIds('?ids=x,y', { selectedWorkoutIds: ['a'] }), ['x', 'y']);
  assert.deepEqual(resolveCompareIds('', { selectedWorkoutIds: ['a', 7, 'b'] }), ['a', 'b']);
  assert.deepEqual(resolveCompareIds('', null), []);
  assert.deepEqual(resolveCompareIds('', { selectedWorkoutIds: 'a' }), []);
});

test('writes the selection with readable commas and keeps other parameters', () => {
  assert.equal(compareSearchFor(['a', 'b'], '?tab=x'), '?tab=x&ids=a,b');
  assert.equal(compareSearchFor([], '?ids=a,b'), '');
  assert.equal(compareHref(['a', 'b']), '/compare?ids=a,b');
  assert.equal(compareHref([]), '/compare');
});

test('drops only the legacy ids from navigation state', () => {
  const back = { to: '/workouts', label: 'Workouts' };
  assert.deepEqual(withoutLegacySelection({ selectedWorkoutIds: ['a'], backNavigation: back }), { backNavigation: back });
  assert.equal(withoutLegacySelection({ selectedWorkoutIds: ['a'] }), null);
  assert.equal(withoutLegacySelection(undefined), null);
});

test('sameIds compares order too', () => {
  assert.equal(sameIds(['a', 'b'], ['a', 'b']), true);
  assert.equal(sameIds(['a', 'b'], ['b', 'a']), false);
});

test('suggests the latest repeated session, else the two latest runs', () => {
  const runs = [
    { activityId: '1', workoutName: 'Tempo 5k', date: '2026-10-01' },
    { activityId: '2', workoutName: 'Easy run', date: '2026-10-10' },
    { activityId: '3', workoutName: 'tempo 5K ', date: '2026-10-08' },
    { activityId: '4', workoutName: 'Long run', date: '2026-10-12' },
  ];
  assert.deepEqual(suggestComparison(runs), { ids: ['3', '1'], sameSession: true });

  const unique = runs.filter((run) => run.activityId !== '1');
  assert.deepEqual(suggestComparison(unique), { ids: ['4', '2'], sameSession: false });

  assert.equal(suggestComparison(runs.slice(0, 1)), null);
});

test('the reference run lives in ?ref= and only while it is selected', () => {
  assert.equal(parseCompareRef('?ids=a,b&ref=b'), 'b');
  assert.equal(parseCompareRef('?ids=a,b'), null);
  assert.equal(parseCompareRef('?ref='), null);
  assert.equal(compareSearchFor(['a', 'b'], '?tab=x', 'b'), '?tab=x&ids=a,b&ref=b');
  // A reference that left the selection (or none) drops the parameter.
  assert.equal(compareSearchFor(['a', 'b'], '?ids=a,b&ref=c', 'c'), '?ids=a,b');
  assert.equal(compareSearchFor(['a', 'b'], '?ids=a,b&ref=b', null), '?ids=a,b');
  assert.equal(compareSearchFor([], '?ids=a,b&ref=b', 'b'), '');
  assert.equal(compareHref(['a', 'b']), '/compare?ids=a,b');
});

test('pastRunsCompareIds puts the run first, then its same-workout runs, else similar runs', () => {
  const run = (activityId: string) => ({ activityId });
  assert.deepEqual(pastRunsCompareIds('a', { sameWorkout: [run('b'), run('c')], similar: [run('x')] }), ['a', 'b', 'c']);
  assert.deepEqual(pastRunsCompareIds('a', { sameWorkout: [], similar: [run('x'), run('a')] }), ['a', 'x']);
  const many = ['1', '2', '3', '4', '5', '6', '7'].map(run);
  assert.equal(pastRunsCompareIds('a', { sameWorkout: many, similar: [] }).length, 6);
});
