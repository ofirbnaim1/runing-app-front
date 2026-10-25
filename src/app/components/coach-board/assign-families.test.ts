import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { cellKey, d, run as catalogRun } from '../planning/workout-catalog.ts';
import { catalogForm } from '../planning/workout-catalog-forms.ts';
import { boardCellTemplate, boardRunsByAthlete, catalogEntry, cellTemplate, fitsThisWeek, isCellTemplate, medianRemainingKm, templateUsage, typeFolderId } from './assign-families.ts';

const run = (meters: number): WorkoutStep[] => [catalogRun(d(meters))];

test('usage: the server history with its counts, the board week only when newer', () => {
  const usage = templateUsage(
    [{ templateId: 'a', scheduledDate: '2026-10-10T00:00:00Z', athleteCount: 3, useCount: 9, distinctAthletes: 6 }],
    new Map([['a', { date: '2026-10-20', athletes: 2 }], ['b', { date: '2026-10-21', athletes: 1 }]]),
  );
  assert.deepEqual(usage.get('a'), { date: '2026-10-20', athletes: 2, uses: 9, distinctAthletes: 6 });
  assert.deepEqual(usage.get('b'), { date: '2026-10-21', athletes: 1, uses: 1, distinctAthletes: 1 });
});

test('a catalog cell stands in for a workout until it is created; easy runs become one board run per athlete and day', () => {
  const stand = cellTemplate({ type: 'easy' }, { key: 'esy-dist?km=k8', code: 'EASY·8K', steps: run(8000) }, { clubId: 'c', coachEmail: 'x@y' });
  assert.equal(isCellTemplate(stand), true);
  assert.equal(isCellTemplate({ templateId: 'real' }), false);
  const runs = boardRunsByAthlete(stand, [
    { athleteId: 'a1', date: '2026-10-26' },
    { athleteId: 'a2', date: '2026-10-27', steps: run(10000), name: 'EASY·10K', code: 'EASY·10K' },
  ]);
  assert.deepEqual(runs.get('a1'), [{ date: '2026-10-26', distanceKm: 8, kind: 'easy', slot: 'single', name: 'EASY·8K', code: 'EASY·8K' }]);
  assert.equal(runs.get('a2')?.[0].distanceKm, 10);
});

test('a created workout is filed in the folder of its type', () => {
  const folders = [{ folderId: 'f1', name: 'Intervals' }, { folderId: 'f2', name: 'Tempo', parentFolderId: 'f1' }];
  assert.equal(typeFolderId(folders, 'intervals'), 'f1');
  assert.equal(typeFolderId(folders, 'tempo'), '');
});

test('fits this week: the median open km, quality workouts in range and not used in 14 days', () => {
  assert.equal(medianRemainingKm([{ targetKm: 50, plannedKm: 30 }, { targetKm: 40, plannedKm: 30 }, null, { targetKm: null, plannedKm: 5 }]), 15);
  assert.equal(medianRemainingKm([null]), null);
  const templates = [
    { templateId: 'fit', workoutType: 'intervals', steps: run(8000) },
    { templateId: 'used', workoutType: 'intervals', steps: run(8000) },
    { templateId: 'big', workoutType: 'tempo', steps: run(20000) },
    { templateId: 'easy', workoutType: 'easy', steps: run(8000) },
  ];
  const usage = new Map([['used', { date: '2026-10-20' }]]);
  assert.deepEqual([...fitsThisWeek(templates, 15, usage, '2026-10-25')], ['fit']);
  assert.equal(fitsThisWeek(templates, null, usage, '2026-10-25').size, 0);
});

test('a dragged cell key reads back as its form and cell; easy cells are Library workouts too, not board runs', () => {
  const easy = catalogForm('esy-dist');
  const intervals = catalogForm('int-d400');
  assert.ok(easy && intervals);
  const easyEntry = catalogEntry(cellKey(easy, {}));
  assert.equal(easyEntry?.form.id, 'esy-dist');
  assert.ok(easyEntry?.cell.code);
  assert.equal(catalogEntry(cellKey(intervals, {}))?.form.id, 'int-d400');
  assert.equal(catalogEntry('nonsense'), null);
  const owner = { clubId: 'c', coachEmail: 'x@y' };
  assert.equal(boardCellTemplate(cellKey(easy, {}), owner), null);
  assert.equal(boardCellTemplate(cellKey(intervals, {}), owner), null);
});
