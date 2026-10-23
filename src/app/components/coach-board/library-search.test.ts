import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { editDistance, libraryTypeCounts, parseLibraryQuery, searchLibrary } from './library-search.ts';

let counter = 0;
function step(overrides: Partial<WorkoutStep>): WorkoutStep {
  counter += 1;
  return {
    stepKey: `s${counter}`, stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1,
    durationUnit: 'km', plannedNotes: '', repeatCount: null, children: [], ...overrides,
  };
}

const repeat = (count: number, work: Partial<WorkoutStep>) => step({
  stepType: 'repeat', repeatCount: count, durationKind: '', durationValue: null, durationUnit: '',
  children: [step(work), step({ stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds', plannedNotes: 'walk' })],
});

const library = [
  { name: 'Intervals 1500*5', workoutType: 'intervals', code: 'INT · 5×1.5K', steps: [repeat(5, { durationValue: 1500, durationUnit: 'meters', plannedNotes: 'vdot_threshold' })] },
  { name: 'אינטרוולים 6×800', steps: [repeat(6, { durationValue: 800, durationUnit: 'meters', plannedNotes: 'vdot_interval' })] },
  { name: 'ריצה ארוכה', workoutType: 'long', steps: [step({ durationValue: 18, plannedNotes: 'vdot_easy' })] },
  { name: 'קצב סף 3×10 דק', steps: [repeat(3, { durationKind: 'time', durationValue: 10, durationUnit: 'minutes', plannedNotes: 'vdot_threshold' })] },
  { name: 'Easy 40', workoutType: 'easy', steps: [step({ durationKind: 'time', durationValue: 40, durationUnit: 'minutes', plannedNotes: 'easy' })] },
];
const names = (query: string) => searchLibrary(library, query).map((item) => item.name);

test('the query is split into structure, distance, duration and text terms', () => {
  assert.deepEqual(parseLibraryQuery('5 x 1500 סף').map((term) => term.kind), ['structure', 'text']);
  assert.deepEqual(parseLibraryQuery('18 ק"מ 40 דק').map((term) => term.kind), ['distance', 'duration']);
  const [five] = parseLibraryQuery('5×1.5k');
  assert.equal(five.kind === 'structure' && five.structure.meters, 1500);
  const [minutes] = parseLibraryQuery("3x10'");
  assert.equal(minutes.kind === 'structure' && minutes.structure.seconds, 600);
});

test('structure finds the repeat block whatever the name says', () => {
  assert.deepEqual(names('5x1500'), ['Intervals 1500*5']);
  assert.deepEqual(names('5×1.5k'), ['Intervals 1500*5']);
  assert.deepEqual(names('6x800'), ['אינטרוולים 6×800']);
  assert.deepEqual(names("3x10'"), ['קצב סף 3×10 דק']);
});

test('type words in Hebrew and English, distance, duration and typos', () => {
  assert.deepEqual(names('אינטרוולים'), ['אינטרוולים 6×800', 'Intervals 1500*5']);
  assert.deepEqual(names('threshold'), ['קצב סף 3×10 דק']);
  assert.deepEqual(names('ארוכה 18k'), ['ריצה ארוכה']);
  assert.deepEqual(names('40 דק'), ['Easy 40']);
  assert.deepEqual(names('intrvals'), ['Intervals 1500*5', 'אינטרוולים 6×800']);
  assert.deepEqual(names('zzz'), []);
  assert.equal(names('').length, library.length);
  assert.equal(editDistance('intrval', 'interval'), 1);
});

test('the name match ranks above a type match', () => {
  assert.equal(names('int')[0], 'Intervals 1500*5');
  assert.equal(libraryTypeCounts(library).get('intervals'), 2);
});

test('race words find the workouts aimed at that race by their pace anchor', () => {
  const mp = { name: 'LONG·18K›6K@M·24.0KM', code: 'LONG·18K›6K@M·24.0KM', workoutType: 'long', steps: [] };
  const hm = { name: 'TMPO·2×(6K+3m)@HM', code: 'TMPO·2×(6K+3m)@HM', workoutType: 'tempo', steps: [] };
  const easy = { name: 'EASY·45m', code: 'EASY·45m', workoutType: 'easy', steps: [] };
  assert.deepEqual(searchLibrary([mp, hm, easy], 'מרתון').map((item) => item.code), ['LONG·18K›6K@M·24.0KM']);
  assert.deepEqual(searchLibrary([mp, hm, easy], 'חצי').map((item) => item.code), ['TMPO·2×(6K+3m)@HM']);
});
