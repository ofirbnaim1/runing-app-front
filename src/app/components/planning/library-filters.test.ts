import assert from 'node:assert/strict';
import test from 'node:test';
import { filterAndSortLibrary, matchesLibraryQuery } from './library-filters.ts';

const items = [
  { id: 't1', name: 'Tempo 3 × 2 km', notes: 'Threshold reps', updatedAt: '2026-10-01T08:00:00Z' },
  { id: 't2', name: 'easy + strides', notes: '', updatedAt: '2026-10-10T08:00:00Z' },
  { id: 't3', name: 'Long run progressive', notes: null, updatedAt: '2026-09-20T08:00:00Z' },
];

test('query matches every term in name or notes, case-insensitively', () => {
  assert.equal(matchesLibraryQuery(items[0], ''), true);
  assert.equal(matchesLibraryQuery(items[0], '  tempo  '), true);
  assert.equal(matchesLibraryQuery(items[0], 'threshold 2 km'), true);
  assert.equal(matchesLibraryQuery(items[0], 'tempo hills'), false);
  assert.equal(matchesLibraryQuery(items[2], 'PROGRESSIVE'), true);
});

test('recent sorts by updatedAt descending, A–Z by name', () => {
  assert.deepEqual(filterAndSortLibrary(items, '', 'recent').map((item) => item.id), ['t2', 't1', 't3']);
  assert.deepEqual(filterAndSortLibrary(items, '', 'az').map((item) => item.id), ['t2', 't3', 't1']);
  assert.deepEqual(filterAndSortLibrary(items, 'run', 'az').map((item) => item.id), ['t3']);
});

test('the input array is not mutated', () => {
  const copy = [...items];
  filterAndSortLibrary(items, '', 'az');
  assert.deepEqual(items, copy);
});
