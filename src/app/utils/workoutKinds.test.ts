import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_WORKOUT_SORT,
  classifyWorkoutKind,
  matchesWorkoutKinds,
  nextWorkoutSort,
  paceSecondsPerKm,
  parseWorkoutKinds,
  sortWorkoutRows,
} from './workoutKinds.ts';

test('workout kind is read from the name', () => {
  assert.equal(classifyWorkoutKind('אינטרוולים 5×1.5 ק"מ'), 'intervals');
  assert.equal(classifyWorkoutKind('סף 3×10 דק׳'), 'threshold');
  assert.equal(classifyWorkoutKind('Tempo 10K'), 'threshold');
  assert.equal(classifyWorkoutKind('ריצה ארוכה 17 ק"מ'), 'long');
  assert.equal(classifyWorkoutKind('ריצה קלה 8 ק"מ'), 'easy');
  assert.equal(classifyWorkoutKind('מירוץ 10 ק"מ'), 'race');
  assert.equal(classifyWorkoutKind('6x1000'), 'intervals');
  assert.equal(classifyWorkoutKind(''), 'other');
  assert.equal(classifyWorkoutKind('Morning jog'), 'other');
});

test('kinds parse from the URL and filter by name', () => {
  assert.deepEqual(parseWorkoutKinds('intervals, bogus,intervals,long'), ['intervals', 'long']);
  assert.deepEqual(parseWorkoutKinds(null), []);
  assert.equal(matchesWorkoutKinds('אינטרוולים', []), true);
  assert.equal(matchesWorkoutKinds('אינטרוולים', ['long']), false);
  assert.equal(matchesWorkoutKinds('אינטרוולים', ['long', 'intervals']), true);
});

test('pace needs both distance and time', () => {
  assert.equal(paceSecondsPerKm(10000, 3000), 300);
  assert.equal(paceSecondsPerKm(0, 3000), null);
  assert.equal(paceSecondsPerKm(null, 3000), null);
});

test('sorting flips on the same column, keeps empty values last and is stable', () => {
  assert.deepEqual(DEFAULT_WORKOUT_SORT, { key: 'date', dir: 'desc' });
  assert.deepEqual(nextWorkoutSort({ key: 'date', dir: 'desc' }, 'date'), { key: 'date', dir: 'asc' });
  assert.deepEqual(nextWorkoutSort({ key: 'date', dir: 'desc' }, 'pace'), { key: 'pace', dir: 'asc' });
  assert.deepEqual(nextWorkoutSort({ key: 'date', dir: 'desc' }, 'distance'), { key: 'distance', dir: 'desc' });
  const rows = [{ id: 'a', d: 5 }, { id: 'b', d: null }, { id: 'c', d: 9 }, { id: 'd', d: 5 }];
  const read = (row: { d: number | null }) => row.d;
  assert.deepEqual(sortWorkoutRows(rows, { key: 'distance', dir: 'desc' }, read).map((row) => row.id), ['c', 'a', 'd', 'b']);
  assert.deepEqual(sortWorkoutRows(rows, { key: 'distance', dir: 'asc' }, read).map((row) => row.id), ['a', 'd', 'c', 'b']);
});
