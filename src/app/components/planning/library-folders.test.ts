import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_FOLDERS_ID,
  UNFILED_FOLDER_ID,
  countByFolder,
  customFolderOptions,
  effectiveFolderId,
} from './library-folders.ts';
import { filterAndSortLibrary, matchesLibraryQuery } from './library-filters.ts';

const custom = new Set(['f-track', 'f-long']);

const items = [
  { id: 'a', name: 'Track 6 x 800', code: 'INT · 6×800 · 5K', description: 'Speed endurance', notes: '', folderId: 'f-track', workoutType: 'intervals', updatedAt: '2026-10-10T00:00:00Z' },
  { id: 'b', name: 'Sunday long', code: 'LR · 18K', description: '', notes: 'steady', folderId: 'f-long', workoutType: 'long', updatedAt: '2026-10-09T00:00:00Z' },
  { id: 'c', name: 'Old workout', code: '', description: '', notes: '', folderId: '', workoutType: '', updatedAt: '2026-01-01T00:00:00Z' },
  { id: 'd', name: 'Club favourite', code: 'TH · 3×10′', description: 'Threshold feel', notes: '', folderId: 'f-track', workoutType: 'threshold', updatedAt: '2026-10-11T00:00:00Z' },
  { id: 'e', name: 'Orphan', code: '', description: '', notes: '', folderId: 'f-deleted', workoutType: 'hills', updatedAt: '2026-10-08T00:00:00Z' },
  // Filed in a built-in type folder before those were removed: now unfiled, whatever its type.
  { id: 'f', name: 'Legacy', code: '', description: '', notes: '', folderId: 'sys:hills', workoutType: 'hills', updatedAt: '2026-10-07T00:00:00Z' },
];

test('a template is filed by its stored folder when it still exists, else unfiled', () => {
  assert.equal(effectiveFolderId(items[0], custom), 'f-track');
  assert.equal(effectiveFolderId(items[1], custom), 'f-long');
  assert.equal(effectiveFolderId(items[2], custom), UNFILED_FOLDER_ID);
  // The custom folder was deleted: the template is unfiled, its type does not file it.
  assert.equal(effectiveFolderId(items[4], custom), UNFILED_FOLDER_ID);
  assert.equal(effectiveFolderId(items[5], custom), UNFILED_FOLDER_ID);
});

test('counts per folder include the all bucket', () => {
  const counts = countByFolder(items, custom);
  assert.equal(counts[ALL_FOLDERS_ID], 6);
  assert.equal(counts['f-track'], 2);
  assert.equal(counts['f-long'], 1);
  assert.equal(counts[UNFILED_FOLDER_ID], 3);
  assert.equal(counts['sys:hills'], undefined);
  assert.equal(counts['f-deleted'], undefined);
});

test('filtering by folder narrows the list', () => {
  const ids = (folderId: string) => filterAndSortLibrary(items, '', 'recent', { folderId, customFolderIds: custom }).map((item) => item.id);
  assert.deepEqual(ids(ALL_FOLDERS_ID), ['d', 'a', 'b', 'e', 'f', 'c']);
  assert.deepEqual(ids('f-long'), ['b']);
  assert.deepEqual(ids('f-track'), ['d', 'a']);
  assert.deepEqual(ids(UNFILED_FOLDER_ID), ['e', 'f', 'c']);
  assert.deepEqual(ids('f-deleted'), []);
});

test('search also matches the code and the description, ignoring typographic marks', () => {
  assert.equal(matchesLibraryQuery(items[0], '6x800'), true);
  assert.equal(matchesLibraryQuery(items[0], 'int 5k'), true);
  assert.equal(matchesLibraryQuery(items[0], 'speed endurance'), true);
  assert.equal(matchesLibraryQuery(items[3], "3x10'"), true);
  assert.equal(matchesLibraryQuery(items[3], 'th'), true);
  assert.equal(matchesLibraryQuery(items[1], 'steady'), true);
  assert.equal(matchesLibraryQuery(items[1], 'hills'), false);
  const found = filterAndSortLibrary(items, 'threshold', 'recent', { folderId: ALL_FOLDERS_ID, customFolderIds: custom }).map((item) => item.id);
  assert.deepEqual(found, ['d']);
});

test('search and folder combine', () => {
  const hit = filterAndSortLibrary(items, 'track', 'az', { folderId: 'f-track', customFolderIds: custom }).map((item) => item.id);
  assert.deepEqual(hit, ['a']);
  const miss = filterAndSortLibrary(items, 'track', 'az', { folderId: 'f-long', customFolderIds: custom });
  assert.deepEqual(miss, []);
});

test('custom folders are listed by name', () => {
  const options = customFolderOptions([
    { folderId: 'z', name: 'Zeta' },
    { folderId: 'a', name: 'Alpha' },
  ]);
  assert.deepEqual(options.map((option) => option.label), ['Alpha', 'Zeta']);
  assert.deepEqual(options.map((option) => option.id), ['a', 'z']);
});
