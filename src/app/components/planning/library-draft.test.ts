import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { readLibraryDraft, writeLibraryDraft } from './library-draft.ts';
import { ASSIGN_PATH, assignPathFromLibrary, buildAssignWorkoutPath } from './assign-athlete-link.ts';

const g = globalThis as unknown as { window?: unknown };

function withStorage(run: (store: Map<string, string>) => void) {
  const store = new Map<string, string>();
  g.window = {
    sessionStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  };
  try { run(store); } finally { delete g.window; }
}

test('a Library draft is per coach, merges its parts, and is gone once both parts clear', () => {
  withStorage((store) => {
    const rail = { key: 't:abc', type: 'Intervals' as const, blocks: null };
    writeLibraryDraft('Coach@X.com', { rail });
    assert.deepEqual(readLibraryDraft('coach@x.com').rail, rail);
    assert.deepEqual(readLibraryDraft('other@x.com'), {});

    const editor = { templateId: null, form: { name: 'New' } as never };
    writeLibraryDraft('coach@x.com', { editor });
    assert.deepEqual(readLibraryDraft('coach@x.com'), { rail, editor });

    writeLibraryDraft('coach@x.com', { rail: null });
    assert.deepEqual(readLibraryDraft('coach@x.com').editor, editor);
    writeLibraryDraft('coach@x.com', { editor: null });
    assert.equal(store.size, 0);
  });
});

test('a Library draft without storage or a coach is a no-op', () => {
  assert.deepEqual(readLibraryDraft('coach@x.com'), {});
  assert.doesNotThrow(() => writeLibraryDraft('coach@x.com', { rail: null }));
  withStorage((store) => {
    writeLibraryDraft('', { rail: { key: 'f:x', type: 'Easy' as never, blocks: null } });
    assert.equal(store.size, 0);
  });
});

test('the board "+" opens the assign flow at "בחירה" for that athlete and day; a Library row carries them on too', () => {
  assert.equal(buildAssignWorkoutPath('a2', '2026-10-27', '2026-10-25'), `${ASSIGN_PATH}?athleteId=a2&date=2026-10-27&week=2026-10-25`);
  assert.equal(buildAssignWorkoutPath(null, null, '2026-10-25'), `${ASSIGN_PATH}?week=2026-10-25`);
  const flow = assignPathFromLibrary('?athleteId=a2&date=2026-10-27&week=2026-10-25', { templateId: 't1' });
  assert.ok(flow.startsWith(`${ASSIGN_PATH}?`));
  const params = new URLSearchParams(flow.split('?')[1]);
  assert.equal(params.get('template'), 't1');
  assert.equal(params.get('athleteId'), 'a2');
  assert.equal(params.get('date'), '2026-10-27');
  assert.equal(params.get('week'), '2026-10-25');
  assert.equal(params.get('from'), 'library');
  // A day without an athlete is not a board cell.
  assert.equal(new URLSearchParams(assignPathFromLibrary('?date=2026-10-27', { cellKey: 'k' }).split('?')[1]).get('date'), null);
});

test('the full editor keeps a workout left mid-edit; the rail only picks and the flow "עריכה" step edits', () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
  const rail = read('src/app/components/planning/LibraryRailBrowser.tsx');
  assert.doesNotMatch(rail, /readLibraryDraft|writeLibraryDraft/);
  const library = read('src/app/screens/PlanningTemplates.tsx');
  assert.match(library, /editor: formOpen \? \{ templateId: editing\?\.templateId \?\? null, form \} : null/);
  assert.match(library, /assignPathFromLibrary\(/);
});

test('the assign flow keeps its change when the coach leaves mid-edit; "שיבוץ" or leaving without assigning ends it', () => {
  withStorage((store) => {
    const flow = { key: 't:abc', blocks: [] as never[], notes: 'קל' };
    writeLibraryDraft('coach@x.com', { flow });
    assert.deepEqual(readLibraryDraft('coach@x.com').flow, flow);
    writeLibraryDraft('coach@x.com', { flow: null });
    assert.equal(store.size, 0);
  });
  const flow = readFileSync(resolve(process.cwd(), 'src/app/components/coach-board/AssignFlow.tsx'), 'utf8');
  // Restored only for the same workout (the link's key), on open and once the Library or the week's workouts load.
  assert.match(flow, /const draftFor = \(next: FlowWorkout \| null\) => \(next && draft\?\.key === next\.key \? draft : null\);/);
  assert.match(flow, /const \[edit, setEdit\] = useState\(\(\) => editFor\(initial\)\);/);
  assert.equal(flow.match(/setEdit\(editFor\(next\)\);\s+setNotes\(draftFor\(next\)\?\.notes \?\? null\);/g)?.length, 2);
  assert.match(flow, /if \(summary\) writeLibraryDraft\(owner\.coachEmail, \{ flow: null \}\);/);
  assert.match(flow, /flow: edited \? \{ key: workout\.key, blocks: edit\.blocks, notes, description \} : null/);
  assert.match(flow, /writeLibraryDraft\(owner\.coachEmail, \{ flow: null \}\); onClose\(\); \}\} data-testid="assign-flow-exit-leave"/);
});
