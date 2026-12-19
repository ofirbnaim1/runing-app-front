import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCopyWeekRequest,
  canUndoCopyWeek,
  defaultCopyTarget,
  describeCopyTarget,
  describeCopyUndo,
  describeCopyWeekResult,
  resolveCopyWeekFilterScope,
  searchPicksMissing,
  withSearchPicks,
  validateCopyWeek,
} from './copy-week.ts';

const owner = { clubId: 'club-1', coachEmail: 'coach@example.com' };

test('the default target is next week, Sunday to Sunday', () => {
  assert.equal(defaultCopyTarget('2026-10-11'), '2026-10-18');
  assert.equal(defaultCopyTarget('2026-12-27'), '2027-01-03');
});

test('only two different Sundays can be copied', () => {
  assert.equal(validateCopyWeek('2026-10-11', '2026-10-18'), '');
  assert.equal(validateCopyWeek('2026-10-18', '2026-10-11'), '');
  assert.equal(validateCopyWeek('2026-10-11', '2026-10-11'), 'Pick a different week to copy to.');
  assert.equal(validateCopyWeek('2026-10-12', '2026-10-18'), 'Weeks start on Sunday. Pick the week again.');
  assert.equal(validateCopyWeek('2026-10-11', ''), 'Weeks start on Sunday. Pick the week again.');
});

test('the scope follows the board filter: one athlete, else a group, else nothing', () => {
  assert.deepEqual(resolveCopyWeekFilterScope({ athleteId: 'a1', groupId: 'g1' }), { kind: 'athlete', id: 'a1' });
  assert.deepEqual(resolveCopyWeekFilterScope({ athleteId: ' ', groupId: 'g1' }), { kind: 'group', id: 'g1' });
  assert.equal(resolveCopyWeekFilterScope({}), null);
});

// 2026-12-19: the coach typed one athlete's name in the board search, opened "Copy this week" and read
// "Everyone in the club" — the copy only knew the athlete/group filter, not the search.
test('the board name search scopes the copy: one name = that athlete, several = those athletes', () => {
  assert.deepEqual(resolveCopyWeekFilterScope({ searchAthleteIds: ['chen'] }), { kind: 'athlete', id: 'chen' });
  assert.deepEqual(resolveCopyWeekFilterScope({ groupId: 'g1', searchAthleteIds: ['a', 'b'] }), { kind: 'athletes', ids: ['a', 'b'] });
  // The athlete filter still wins; an empty search (null) or no match leaves the group / club.
  assert.deepEqual(resolveCopyWeekFilterScope({ athleteId: 'a1', searchAthleteIds: ['chen'] }), { kind: 'athlete', id: 'a1' });
  assert.deepEqual(resolveCopyWeekFilterScope({ groupId: 'g1', searchAthleteIds: null }), { kind: 'group', id: 'g1' });
  assert.equal(resolveCopyWeekFilterScope({ searchAthleteIds: [] }), null);
  const base = { owner, sourceWeekStart: '2026-10-11', targetWeekStart: '2026-10-18' };
  assert.deepEqual(buildCopyWeekRequest({ ...base, scope: 'filter', filter: { searchAthleteIds: ['chen'] } }).athleteIds, ['chen']);
  assert.deepEqual(buildCopyWeekRequest({ ...base, scope: 'filter', filter: { searchAthleteIds: ['a', 'b'] } }).athleteIds, ['a', 'b']);
  assert.equal(buildCopyWeekRequest({ ...base, scope: 'club', filter: { searchAthleteIds: ['chen'] } }).athleteIds, undefined);
});

// 2026-12-19: two athletes with the same name — the coach copies one of the two.
test('the search picks narrow the copy to the checked athletes, and none checked blocks it', () => {
  const twoChens = { searchAthleteIds: ['chen-1', 'chen-2'] };
  const base = { owner, sourceWeekStart: '2026-10-11', targetWeekStart: '2026-10-18' };
  assert.deepEqual(buildCopyWeekRequest({ ...base, scope: 'filter', filter: withSearchPicks(twoChens, ['chen-2']) }).athleteIds, ['chen-2']);
  assert.deepEqual(withSearchPicks(twoChens, ['chen-2', 'chen-1']).searchAthleteIds, ['chen-1', 'chen-2']);
  // One in the search or an athlete filter: nothing to pick.
  const one = { searchAthleteIds: ['chen'] };
  assert.equal(withSearchPicks(one, []), one);
  assert.equal(searchPicksMissing({ athleteId: 'a1', searchAthleteIds: ['x', 'y'] }, 'filter', []), false);
  // None checked never becomes the group or the club.
  assert.equal(searchPicksMissing({ groupId: 'g1', ...twoChens }, 'filter', []), true);
  assert.equal(searchPicksMissing(twoChens, 'club', []), false);
  assert.equal(searchPicksMissing(twoChens, 'filter', ['chen-1']), false);
});

test('the request carries the weeks and only the chosen scope', () => {
  const base = { owner, sourceWeekStart: '2026-10-11', targetWeekStart: '2026-10-18' };
  assert.deepEqual(buildCopyWeekRequest({ ...base, scope: 'club', filter: { athleteId: 'a1' } }), {
    clubId: 'club-1', coachEmail: 'coach@example.com', sourceWeekStart: '2026-10-11', targetWeekStart: '2026-10-18',
  });
  assert.deepEqual(buildCopyWeekRequest({ ...base, scope: 'filter', filter: { athleteId: 'a1', groupId: 'g1' } }).athleteIds, ['a1']);
  assert.equal(buildCopyWeekRequest({ ...base, scope: 'filter', filter: { athleteId: 'a1', groupId: 'g1' } }).groupId, undefined);
  const group = buildCopyWeekRequest({ ...base, scope: 'filter', filter: { groupId: 'g1' } });
  assert.deepEqual([group.groupId, group.athleteIds], ['g1', undefined]);
  // A filter scope with no filter set copies the whole club.
  const none = buildCopyWeekRequest({ ...base, scope: 'filter', filter: {} });
  assert.deepEqual([none.groupId, none.athleteIds], [undefined, undefined]);
  // Any day of the week is sent as its Sunday.
  const loose = buildCopyWeekRequest({ ...base, sourceWeekStart: '2026-10-15', targetWeekStart: '2026-10-21', scope: 'club', filter: {} });
  assert.deepEqual([loose.sourceWeekStart, loose.targetWeekStart], ['2026-10-11', '2026-10-18']);
});

test('the target reads relative to the visible week', () => {
  assert.equal(describeCopyTarget('2026-10-11', '2026-10-18'), 'Next week · Oct 18 – 24');
  assert.equal(describeCopyTarget('2026-10-11', '2026-11-01'), 'In 3 weeks · Nov 1 – 7');
  assert.equal(describeCopyTarget('2026-10-11', '2026-10-04'), 'Last week · Oct 4 – 10');
  assert.equal(describeCopyTarget('2026-10-11', '2026-09-27'), '2 weeks earlier · Sep 27 – Oct 3');
  assert.equal(describeCopyTarget('2026-10-11', '2026-10-11'), 'Same week · Oct 11 – 17');
});

test('the result line and Undo', () => {
  const copied = { assignmentBatchId: 'b1', createdCount: 12, skippedCount: 2 };
  assert.equal(describeCopyWeekResult(copied), 'Copied 12 workouts · 2 already there');
  assert.equal(describeCopyWeekResult({ assignmentBatchId: 'b1', createdCount: 1, skippedCount: 0 }), 'Copied 1 workout');
  assert.equal(describeCopyWeekResult({ assignmentBatchId: null, createdCount: 0, skippedCount: 3 }), 'Nothing new to copy · 3 already there');
  assert.equal(describeCopyWeekResult({ assignmentBatchId: null, createdCount: 0, skippedCount: 0 }), 'Nothing to copy from this week');

  assert.equal(canUndoCopyWeek(copied), true);
  assert.equal(canUndoCopyWeek({ assignmentBatchId: null, createdCount: 0, skippedCount: 3 }), false);
  assert.equal(canUndoCopyWeek({ assignmentBatchId: 'b1', createdCount: 0, skippedCount: 3 }), false);

  assert.equal(describeCopyUndo({ cancelledCount: 12, failedCount: 0 }), 'Removed the 12 copies.');
  assert.equal(describeCopyUndo({ cancelledCount: 1, failedCount: 0 }), 'Removed the copy.');
  assert.equal(describeCopyUndo({ cancelledCount: 10, failedCount: 2 }), 'Removed 10 copies; 2 could not be removed.');
});
