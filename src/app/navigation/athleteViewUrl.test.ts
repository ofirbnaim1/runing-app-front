import assert from 'node:assert/strict';
import test from 'node:test';
import { athleteViewSearch, athleteViewTabSearch, readAthleteViewParams, readAthleteViewTab } from './athleteViewUrl.ts';

test('reads the athlete, the group and the view mode, defaulting to the athlete view', () => {
  assert.deepEqual(readAthleteViewParams('?athleteId= a1 '), { view: 'athlete', athleteId: 'a1', groupId: '' });
  assert.deepEqual(readAthleteViewParams('?view=group&groupId=g1'), { view: 'group', athleteId: '', groupId: 'g1' });
  assert.deepEqual(readAthleteViewParams('?view=other'), { view: 'athlete', athleteId: '', groupId: '' });
});

test('writes the athlete always and the group only in the group view', () => {
  assert.equal(athleteViewSearch({ view: 'athlete', athleteId: 'a1', groupId: 'g1' }), '?athleteId=a1');
  assert.equal(athleteViewSearch({ view: 'group', athleteId: 'a1', groupId: 'g1' }), '?view=group&athleteId=a1&groupId=g1');
  assert.equal(athleteViewSearch({ view: 'athlete', athleteId: '', groupId: '' }, '?athleteId=old&x=1'), '?x=1');
});

test('a written view reads back the same', () => {
  const state = { view: 'group' as const, athleteId: 'a 1', groupId: 'g/2' };
  assert.deepEqual(readAthleteViewParams(athleteViewSearch(state)), state);
});

test('the tab is read with old aliases and defaults to the board', () => {
  assert.equal(readAthleteViewTab(''), 'board');
  assert.equal(readAthleteViewTab('?tab=profile'), 'profile');
  assert.equal(readAthleteViewTab('?tab=Messages'), 'conversations');
  assert.equal(readAthleteViewTab('?tab=calendar'), 'board');
  assert.equal(readAthleteViewTab('?tab=nonsense'), 'board');
});

test('the tab is written without touching other parameters and omitted for the board', () => {
  assert.equal(athleteViewTabSearch('performance', '?athleteId=a1'), '?athleteId=a1&tab=performance');
  assert.equal(athleteViewTabSearch('board', '?athleteId=a1&tab=profile'), '?athleteId=a1');
  assert.equal(readAthleteViewTab(athleteViewTabSearch('conversations')), 'conversations');
});
