import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_COMPARE_SELECTION,
  matchesDistanceBand,
  readWorkoutsUrlState,
  toggleCompareSelection,
  writeWorkoutsUrlState,
} from './workoutsUrlState.ts';

const read = (search: string) => readWorkoutsUrlState(new URLSearchParams(search));
const write = (search: string, patch: Parameters<typeof writeWorkoutsUrlState>[1]) =>
  writeWorkoutsUrlState(new URLSearchParams(search), patch).toString();

test('a plain /workouts is the default view', () => {
  assert.deepEqual(read(''), { tab: 'all', query: '', kinds: [], range: 'all', from: '', to: '', distance: 'all', selection: null });
});

test('tab, search, preset and selection are read back from the URL', () => {
  assert.deepEqual(read('?status=done&q=tempo&type=intervals,bogus,threshold&range=90d&select=1,2,1'), {
    tab: 'done',
    query: 'tempo',
    kinds: ['intervals', 'threshold'],
    range: '90d',
    from: '',
    to: '',
    distance: 'all',
    selection: ['1', '2'],
  });
  assert.equal(read('?status=cancelled').tab, 'all');
  assert.equal(read('?range=forever').range, 'all');
  assert.deepEqual(read('?select=').selection, []);
});

test('from / to mean a custom range, swapped when reversed and ignored when invalid', () => {
  assert.deepEqual(read('?from=2026-09-01&to=2026-09-30'), { tab: 'all', query: '', kinds: [], range: 'custom', from: '2026-09-01', to: '2026-09-30', distance: 'all', selection: null });
  assert.equal(read('?from=2026-09-30&to=2026-09-01').from, '2026-09-01');
  assert.equal(read('?range=week&from=2026-09-01').range, 'custom');
  assert.equal(read('?from=2026-02-30').range, 'all');
  assert.equal(read('?range=custom').range, 'custom');
  assert.equal(read('?range=month&from=nope').from, '');
});

test('writing leaves defaults out and keeps unrelated params', () => {
  assert.equal(write('', { tab: 'missed' }), 'status=missed');
  assert.equal(write('status=missed', { tab: 'all' }), '');
  assert.equal(write('status=done', { query: '  ' }), 'status=done');
  assert.equal(write('', { query: 'long run' }), 'q=long+run');
  assert.equal(write('q=x', { range: 'month' }), 'q=x&range=month');
  assert.equal(write('range=month', { range: 'all' }), '');
  assert.equal(write('', { range: 'custom' }), 'range=custom');
  assert.equal(write('range=custom', { range: 'custom', from: '2026-09-01' }), 'from=2026-09-01');
  assert.equal(write('from=2026-09-01&to=2026-09-30', { range: 'week' }), 'range=week');
  assert.equal(write('utm=1', { tab: 'done' }), 'utm=1&status=done');
  assert.equal(write('', { distance: 'long' }), 'dist=long');
  assert.equal(write('dist=mid', { distance: 'all' }), '');
});

test('distance bands: up to 8 km, 8–15 km, 15 km and more; a bad value is any distance', () => {
  assert.equal(read('?dist=MID').distance, 'mid');
  assert.equal(read('?dist=marathon').distance, 'all');
  assert.equal(matchesDistanceBand(7990, 'short'), true);
  assert.equal(matchesDistanceBand(8000, 'short'), false);
  assert.equal(matchesDistanceBand(8000, 'mid'), true);
  assert.equal(matchesDistanceBand(15000, 'long'), true);
  assert.equal(matchesDistanceBand(null, 'long'), false);
  assert.equal(matchesDistanceBand(null, 'all'), true);
});

test('Select mode and its picks round-trip through ?select=', () => {
  assert.equal(write('', { selection: [] }), 'select=');
  assert.deepEqual(read(`?${write('', { selection: ['a', 'b'] })}`).selection, ['a', 'b']);
  assert.equal(write('select=a', { selection: null }), '');
  const many = Array.from({ length: 10 }, (_, index) => String(index));
  assert.equal(read(`?${write('', { selection: many })}`).selection?.length, MAX_COMPARE_SELECTION);
});

test('selection toggles in pick order and stops at eight', () => {
  assert.deepEqual(toggleCompareSelection([], 'a'), ['a']);
  assert.deepEqual(toggleCompareSelection(['a', 'b'], 'a'), ['b']);
  const full = ['1', '2', '3', '4', '5', '6', '7', '8'];
  assert.deepEqual(toggleCompareSelection(full, '9'), full);
  assert.deepEqual(toggleCompareSelection(full, '3'), ['1', '2', '4', '5', '6', '7', '8']);
});

test('workout kinds are written to ?type= and dropped when empty', () => {
  assert.equal(write('', { kinds: ['intervals', 'long'] }), 'type=intervals%2Clong');
  assert.equal(write('type=easy', { kinds: [] }), '');
});
