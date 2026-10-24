import assert from 'node:assert/strict';
import test from 'node:test';
import { isPaletteShortcut, lastWeekTemplateIds, paletteSections, shiftCellKeys } from './command-palette.ts';

const templates = [
  { templateId: 'a', name: 'Intervals 5x1500', steps: [] },
  { templateId: 'b', name: 'Easy 10k', steps: [] },
  { templateId: 'c', name: 'Long 18k', steps: [] },
];

test('palette: last week, recent and favorites first, each workout once', () => {
  const sections = paletteSections({ templates, query: '', recent: ['b', 'a'], favorites: ['a', 'c'], lastWeek: ['a'] });
  assert.deepEqual(sections.map((section) => [section.id, section.items.map((item) => item.templateId)]), [
    ['lastWeek', ['a']],
    ['recent', ['b']],
    ['favorites', ['c']],
  ]);
});

test('palette: a query shows only the results', () => {
  const sections = paletteSections({ templates, query: 'long', recent: ['b'], favorites: [], lastWeek: [] });
  assert.deepEqual(sections.map((section) => section.id), ['results']);
  assert.equal(sections[0].items[0].templateId, 'c');
});

test('palette: the workouts the targets had a week before, the most common first', () => {
  const ids = lastWeekTemplateIds([
    { athleteId: 'x', scheduledDate: '2026-10-13T00:00:00', sourceTemplateId: 'b' },
    { athleteId: 'y', scheduledDate: '2026-10-13', sourceTemplateId: 'a' },
    { athleteId: 'z', scheduledDate: '2026-10-13', sourceTemplateId: 'a' },
    { athleteId: 'x', scheduledDate: '2026-10-14', sourceTemplateId: 'c' },
  ], [{ athleteId: 'x', date: '2026-10-20' }, { athleteId: 'y', date: '2026-10-20' }, { athleteId: 'z', date: '2026-10-20' }]);
  assert.deepEqual(ids, ['a', 'b']);
});

test('palette: Shift+Enter moves the targets a day on; / does not open while typing', () => {
  assert.deepEqual(shiftCellKeys(['p1|2026-10-31', 'p2|2026-10-20'], 1), ['p1|2026-11-01', 'p2|2026-10-21']);
  assert.equal(isPaletteShortcut({ key: '/', ctrlKey: false, metaKey: false, altKey: false }, false), true);
  assert.equal(isPaletteShortcut({ key: '/', ctrlKey: false, metaKey: false, altKey: false }, true), false);
  assert.equal(isPaletteShortcut({ key: 'K', ctrlKey: true, metaKey: false, altKey: false }, true), true);
});
