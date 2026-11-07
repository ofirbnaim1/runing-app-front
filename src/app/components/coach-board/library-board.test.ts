import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildLibrarySections,
  isSectionOpen,
  pushRecent,
  readIds,
  resolveTemplates,
  toggleId,
  writeIds,
} from './library-panel.ts';
import {
  assignmentContentPayload,
  availableBoardActions,
  duplicateSource,
  templateContentPayload,
} from './board-actions.ts';
import { setLang } from '../../i18n/i18n.ts';

setLang('he');

const tpl = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  templateId: id, name, notes: '', description: '', code: '', folderId: '', workoutType: 'other', steps: [], updatedAt: '2026-10-01', ...extra,
}) as never;

const library = [
  tpl('1', 'Intervals 1500*5', { workoutType: 'intervals', code: 'INT · 5×1.5K' }),
  tpl('2', 'Easy 45', { workoutType: 'easy' }),
  tpl('3', 'Mine', { folderId: 'f1', workoutType: 'easy' }),
  tpl('4', 'Loose'),
];
const folders = [{ folderId: 'f1', name: 'My folder' }] as never;

test('sections: own folders first, then no folder; empty folders are left out', () => {
  const sections = buildLibrarySections(library, folders, '');
  assert.deepEqual(sections.map((s) => s.id), ['f1', 'unfiled']);
  assert.equal(sections[0].label, 'My folder');
});

test('searching 1500 finds the workout and opens its closed folder', () => {
  const sections = buildLibrarySections(library, folders, '1500');
  assert.deepEqual(sections.map((s) => [s.id, s.items.length]), [['unfiled', 1]]);
  assert.equal(isSectionOpen('unfiled', '1500', new Set()), true);
  assert.equal(isSectionOpen('unfiled', '', new Set()), false);
  assert.equal(isSectionOpen('unfiled', '', new Set(['unfiled'])), true);
  assert.deepEqual(buildLibrarySections(library, folders, 'zzz'), []);
});

test('favorites toggle, recent keeps the newest 8 once each', () => {
  assert.deepEqual(toggleId(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(toggleId(['a', 'b'], 'a'), ['b']);
  let recent: string[] = [];
  for (let i = 0; i < 10; i += 1) recent = pushRecent(recent, `t${i}`);
  recent = pushRecent(recent, 't5');
  assert.equal(recent.length, 8);
  assert.equal(recent[0], 't5');
  assert.equal(new Set(recent).size, 8);
  assert.deepEqual(resolveTemplates(['2', 'gone', '1'], [{ templateId: '1' }, { templateId: '2' }]).map((x) => x.templateId), ['2', '1']);
});

test('the lists survive broken or missing storage', () => {
  assert.deepEqual(readIds('k', null), []);
  assert.deepEqual(readIds('k', { getItem: () => '{bad', setItem: () => {} }), []);
  assert.deepEqual(readIds('k', { getItem: () => '["a",1,"b"]', setItem: () => {} }), ['a', 'b']);
  assert.doesNotThrow(() => writeIds('k', ['a'], { getItem: () => null, setItem: () => { throw new Error('blocked'); } }));
});

test('menu: five actions for a scheduled workout, open + duplicate once finished or missed, none while saving', () => {
  assert.deepEqual(availableBoardActions({ status: 'assigned' }, false), ['open', 'replace', 'move', 'duplicate', 'remove']);
  // 2026-11-07: a done (or missed) workout can still be copied to another athlete, on another day, in another week.
  assert.deepEqual(availableBoardActions({ status: 'completed' }, false), ['open', 'duplicate']);
  assert.deepEqual(availableBoardActions({ status: 'missed' }, false), ['open', 'duplicate']);
  assert.deepEqual(availableBoardActions({ status: 'assigned' }, true), []);
  assert.deepEqual(
    availableBoardActions({ status: 'assigned', deliveryStatus: 'sent', scheduledDate: '2026-10-25' }, false, '2026-10-24'),
    ['open', 'replace', 'move', 'duplicate', 'draft', 'remove'],
  );
  assert.ok(!availableBoardActions({ status: 'assigned', deliveryStatus: 'sent', scheduledDate: '2026-10-23' }, false, '2026-10-24').includes('draft'));
  assert.ok(!availableBoardActions({ status: 'assigned', deliveryStatus: 'not_sent', scheduledDate: '2026-10-25' }, false, '2026-10-24').includes('draft'));
});

test('replace and undo use the content body; duplicate picks the right endpoint', () => {
  const owner = { clubId: 'c', coachEmail: 'x@y.com' };
  const body = templateContentPayload({ name: 'N', code: 'INT', workoutType: 'intervals', description: 'd', notes: 'n', steps: [] } as never, owner);
  assert.deepEqual([body.name, body.code, body.workoutType, body.clubId], ['N', 'INT', 'intervals', 'c']);
  const back = assignmentContentPayload({ name: 'Old', resolvedSteps: [{ stepKey: 's' }] } as never, owner);
  assert.deepEqual([back.name, back.steps.length, back.workoutType], ['Old', 1, 'other']);
  assert.deepEqual(duplicateSource({ sourceTemplateId: 't', plannedWorkoutId: 'p' }), { kind: 'template', id: 't' });
  assert.deepEqual(duplicateSource({ sourceTemplateId: null, plannedWorkoutId: 'p' }), { kind: 'planned', id: 'p' });
  assert.equal(duplicateSource({ sourceTemplateId: null, plannedWorkoutId: '' }), null);
});

test('the board wires the card, hover preview, panel and the cell menu into the assign flow', () => {
  const board = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  assert.match(board, /useLibraryLayout\(isDesktop\)/);
  assert.match(board, /cancelAssignment\(assignment\.assignedWorkoutId, owner\)/);
  assert.match(board, /<BoardWorkoutCard/);
  assert.match(board, /<HoverCard\.Root/);
  // A right-click on a cell: one "שיבוץ אימון" into the flow, and a rest day this week.
  assert.match(board, /onSelect=\{\(\) => navigate\(buildAssignWorkoutPath\(cellMenu\.athleteId, cellMenu\.date, weekStart\)\)\} data-testid="board-cell-assign"/);
  assert.doesNotMatch(board, /board-cell-assign-from-library|templateContentPayload/);
  const bottomSheet = readFileSync(new URL('../ui/bottom-sheet.tsx', import.meta.url), 'utf8');
  assert.match(bottomSheet, /85dvh/);
  assert.match(bottomSheet, /safe-area-inset-bottom/);
});
