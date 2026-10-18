import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_FOLDERS_ID,
  SYSTEM_FOLDERS,
  UNFILED_FOLDER_ID,
  countByFolder,
  customFolderOptions,
  effectiveFolderId,
  isSystemFolderId,
  systemFolderIdFor,
  typeForFolderChange,
  typeOfSystemFolder,
} from './library-folders.ts';
import { filterAndSortLibrary, matchesLibraryQuery } from './library-filters.ts';

const custom = new Set(['f-track']);

const items = [
  { id: 'a', name: 'Track 6 x 800', code: 'INT · 6×800 · 5K', description: 'Speed endurance', notes: '', folderId: 'sys:intervals', workoutType: 'intervals', updatedAt: '2026-10-10T00:00:00Z' },
  { id: 'b', name: 'Sunday long', code: 'LR · 18K', description: '', notes: 'steady', folderId: '', workoutType: 'long', updatedAt: '2026-10-09T00:00:00Z' },
  { id: 'c', name: 'Old workout', code: '', description: '', notes: '', folderId: '', workoutType: '', updatedAt: '2026-01-01T00:00:00Z' },
  { id: 'd', name: 'Club favourite', code: 'TH · 3×10′', description: 'Threshold feel', notes: '', folderId: 'f-track', workoutType: 'threshold', updatedAt: '2026-10-11T00:00:00Z' },
  { id: 'e', name: 'Orphan', code: '', description: '', notes: '', folderId: 'f-deleted', workoutType: 'hills', updatedAt: '2026-10-08T00:00:00Z' },
];

test('there is one system folder per workout type, with ids sys:<type>', () => {
  assert.deepEqual(SYSTEM_FOLDERS.map((folder) => folder.id), [
    'sys:easy', 'sys:recovery', 'sys:threshold', 'sys:intervals', 'sys:fartlek', 'sys:progression', 'sys:long', 'sys:tempo', 'sys:hills',
    'sys:strides', 'sys:test', 'sys:race', 'sys:other',
  ]);
  assert.equal(isSystemFolderId('sys:hills'), true);
  assert.equal(isSystemFolderId('f-track'), false);
  assert.equal(systemFolderIdFor('long'), 'sys:long');
  assert.equal(systemFolderIdFor(''), '');
  assert.equal(typeOfSystemFolder('sys:tempo'), 'tempo');
  assert.equal(typeOfSystemFolder('f-track'), '');
});

test('a template is filed by its stored folder, else by type, else unfiled', () => {
  assert.equal(effectiveFolderId(items[0], custom), 'sys:intervals');
  assert.equal(effectiveFolderId(items[1], custom), 'sys:long');
  assert.equal(effectiveFolderId(items[2], custom), UNFILED_FOLDER_ID);
  assert.equal(effectiveFolderId(items[3], custom), 'f-track');
  // The custom folder was deleted: the template falls back to its type.
  assert.equal(effectiveFolderId(items[4], custom), 'sys:hills');
});

test('counts per folder include the all bucket', () => {
  const counts = countByFolder(items, custom);
  assert.equal(counts[ALL_FOLDERS_ID], 5);
  assert.equal(counts['sys:intervals'], 1);
  assert.equal(counts['sys:long'], 1);
  assert.equal(counts[UNFILED_FOLDER_ID], 1);
  assert.equal(counts['f-track'], 1);
  assert.equal(counts['sys:hills'], 1);
  assert.equal(counts['sys:easy'], undefined);
});

test('filtering by folder narrows the list', () => {
  const ids = (folderId: string) => filterAndSortLibrary(items, '', 'recent', { folderId, customFolderIds: custom }).map((item) => item.id);
  assert.deepEqual(ids(ALL_FOLDERS_ID), ['d', 'a', 'b', 'e', 'c']);
  assert.deepEqual(ids('sys:long'), ['b']);
  assert.deepEqual(ids('f-track'), ['d']);
  assert.deepEqual(ids(UNFILED_FOLDER_ID), ['c']);
  assert.deepEqual(ids('sys:easy'), []);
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
  const hit = filterAndSortLibrary(items, 'track', 'az', { folderId: 'sys:intervals', customFolderIds: custom }).map((item) => item.id);
  assert.deepEqual(hit, ['a']);
  const miss = filterAndSortLibrary(items, 'track', 'az', { folderId: 'sys:long', customFolderIds: custom });
  assert.deepEqual(miss, []);
});

test('custom folders are listed by name', () => {
  const options = customFolderOptions([
    { folderId: 'z', name: 'Zeta' },
    { folderId: 'a', name: 'Alpha' },
  ]);
  assert.deepEqual(options.map((option) => option.label), ['Alpha', 'Zeta']);
  assert.ok(options.every((option) => option.kind === 'custom'));
});

test('choosing a system folder sets the type, a custom folder keeps it', () => {
  assert.equal(typeForFolderChange('sys:hills', 'easy'), 'hills');
  assert.equal(typeForFolderChange('f-track', 'easy'), 'easy');
  assert.equal(typeForFolderChange('', 'easy'), 'easy');
});
