import assert from 'node:assert/strict';
import test from 'node:test';
import { clearAssignDraft, draftScope, readAssignDraft, storeAssignDraft, type AssignDraft } from './assign-flow-draft.ts';

function memoryStore(): Storage {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => { items.delete(key); },
    setItem: (key, value) => { items.set(key, value); },
  };
}

const draft = (scope: string): AssignDraft => ({
  scope,
  week: '2026-11-15',
  step: 3,
  checked: ['a1', 'a2'],
  adjustments: [['a1', { sets: [{ repeats: 4, rep: null, paceOffset: 0, rest: null, after: null }], warmup: null, cooldown: null }]],
  notes: 'QA coach note',
  dayForAll: '2026-11-17',
  overrides: [['a2', '2026-11-19']],
});

// 2026-10-31 QA: leaving the assign for a tab and coming Back started it again (step 2, edits and notes gone).
test('an assign the coach left comes back with its step and edits', () => {
  const store = memoryStore();
  const scope = draftScope({ templateId: 't1', cellKey: '', athleteId: '', date: '' });
  storeAssignDraft('Coach@Club.test ', draft(scope), store);
  assert.deepEqual(readAssignDraft('coach@club.test', scope, store), draft(scope));
});

test('a draft belongs to its own entry: another workout, athlete or day starts clean', () => {
  const store = memoryStore();
  storeAssignDraft('coach@club.test', draft(draftScope({ templateId: 't1' })), store);
  assert.equal(readAssignDraft('coach@club.test', draftScope({ templateId: 't2' }), store), null);
  assert.equal(readAssignDraft('coach@club.test', draftScope({ templateId: 't1', athleteId: 'a1', date: '2026-11-18' }), store), null);
  assert.equal(readAssignDraft('other@club.test', draftScope({ templateId: 't1' }), store), null);
});

test('a save or a close ends the draft, and a broken one is ignored', () => {
  const store = memoryStore();
  const scope = draftScope({ templateId: 't1' });
  storeAssignDraft('coach@club.test', draft(scope), store);
  clearAssignDraft('coach@club.test', store);
  assert.equal(readAssignDraft('coach@club.test', scope, store), null);
  store.setItem('rc.assign.draft.coach@club.test', '{"scope":"t1|||","checked":"x"}');
  assert.equal(readAssignDraft('coach@club.test', scope, store), null);
  store.setItem('rc.assign.draft.coach@club.test', 'not json');
  assert.equal(readAssignDraft('coach@club.test', scope, store), null);
});
