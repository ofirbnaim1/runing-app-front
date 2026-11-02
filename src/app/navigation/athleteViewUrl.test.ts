import assert from 'node:assert/strict';
import test from 'node:test';
import { athleteViewSearch, athleteViewTabSearch, readAthleteViewParams, readAthleteViewTab } from './athleteViewUrl.ts';

test('reads the athlete; the old group view params are ignored', () => {
  assert.deepEqual(readAthleteViewParams('?athleteId= a1 '), { athleteId: 'a1' });
  assert.deepEqual(readAthleteViewParams('?view=group&groupId=g1'), { athleteId: '' });
});

test('writes the athlete and drops the old group params', () => {
  assert.equal(athleteViewSearch({ athleteId: 'a1' }), '?athleteId=a1');
  assert.equal(athleteViewSearch({ athleteId: 'a1' }, '?view=group&groupId=g1'), '?athleteId=a1');
  assert.equal(athleteViewSearch({ athleteId: '' }, '?athleteId=old&x=1'), '?x=1');
});

test('a written view reads back the same', () => {
  const state = { athleteId: 'a 1' };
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
