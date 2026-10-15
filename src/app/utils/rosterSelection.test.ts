import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeAddToGroupPreview,
  describeAddToGroupResult,
  describeSelectedCount,
  planAddToGroup,
  pruneSelected,
  setVisibleSelected,
  toggleSelected,
  visibleSelectionState,
} from './rosterSelection.ts';

test('row checkboxes and the header checkbox', () => {
  let selected = toggleSelected(new Set(), 'a', true);
  selected = toggleSelected(selected, 'b', true);
  assert.deepEqual([...toggleSelected(selected, 'a', false)], ['b']);
  assert.equal(visibleSelectionState(selected, ['a', 'b', 'c']), 'some');
  assert.equal(visibleSelectionState(selected, ['a', 'b']), 'all');
  assert.equal(visibleSelectionState(new Set(), ['a']), 'none');
  assert.equal(visibleSelectionState(selected, []), 'none');
  // Select all visible keeps a hidden selection; clearing visible keeps it too.
  const hidden = new Set(['z']);
  assert.deepEqual([...setVisibleSelected(hidden, ['a', 'b'], true)].sort(), ['a', 'b', 'z']);
  assert.deepEqual([...setVisibleSelected(new Set(['a', 'z']), ['a', 'b'], false)], ['z']);
  assert.equal(describeSelectedCount(3), '3 selected');
});

test('a deleted athlete leaves the selection', () => {
  const selected = new Set(['a', 'b']);
  assert.deepEqual([...pruneSelected(selected, ['b', 'c'])], ['b']);
  assert.equal(pruneSelected(selected, ['a', 'b', 'c']), selected, 'unchanged keeps the same set');
});

const groups = [
  { groupId: 'g1', name: 'Tempo', notes: 'n1', memberAthleteIds: ['a'] },
  { groupId: 'g2', name: 'Easy', notes: '', memberAthleteIds: ['b', 'x'] },
  { groupId: 'g3', name: 'Old', notes: '', memberAthleteIds: ['c'], status: 'archived' },
];

test('adding to a group takes athletes out of their old active group first', () => {
  const plan = planAddToGroup(groups, 'g1', ['a', 'b', 'c', 'b']);
  assert.ok(plan);
  assert.deepEqual(plan.updates, [
    { groupId: 'g2', name: 'Easy', notes: '', memberAthleteIds: ['x'] },
    { groupId: 'g1', name: 'Tempo', notes: 'n1', memberAthleteIds: ['a', 'b', 'c'] },
  ]);
  assert.equal(plan.added, 2);
  assert.equal(plan.moved, 1);
  assert.equal(plan.alreadyIn, 1);
  assert.equal(describeAddToGroupResult(plan, 'Tempo'), 'Added 2 athletes to Tempo. 1 left their old group. 1 was already in it.');
  assert.equal(describeAddToGroupPreview(plan), '1 athlete is in another group and moves to this one. An athlete is in one group at a time.');
});

test('nothing to save when everyone is already in the group; an unknown group gives no plan', () => {
  const plan = planAddToGroup(groups, 'g1', ['a']);
  assert.deepEqual(plan?.updates, []);
  assert.equal(describeAddToGroupResult(plan!, 'Tempo'), 'They are already in Tempo.');
  assert.equal(describeAddToGroupPreview(plan!), 'Everyone selected is already in this group.');
  assert.equal(planAddToGroup(groups, 'nope', ['a']), null);
  const simple = planAddToGroup(groups, 'g2', ['d']);
  assert.equal(describeAddToGroupResult(simple!, 'Easy'), 'Added 1 athlete to Easy.');
  assert.equal(describeAddToGroupPreview(simple!), '');
});

test('the schedule dialog opens on the selected athletes: one request for several', async () => {
  const { createScheduleForm, buildScheduleRequest } = await import('../components/planning/schedule-dialog-state.ts');
  const several = createScheduleForm({ scheduledDate: '2026-10-15', athleteIds: ['a', 'b', 'a'] });
  assert.equal(several.mode, 'multiple');
  assert.deepEqual(several.athleteIds, ['a', 'b']);
  assert.deepEqual(buildScheduleRequest(several, { clubId: 'c', coachEmail: 'e' }).athleteIds, ['a', 'b']);
  const one = createScheduleForm({ athleteIds: ['a'] });
  assert.equal(one.mode, 'single');
  assert.equal(one.athleteId, 'a');
});
