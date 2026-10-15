import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PLANNED_WORKOUTS_PATH,
  buildAssignWorkoutPath,
  findPreselectedAthlete,
  readAssignAthleteId,
} from './assign-athlete-link.ts';

test('Assign workout links carry the athlete as ?athleteId=', () => {
  assert.equal(buildAssignWorkoutPath('a1'), '/planning/planned-workouts?athleteId=a1');
  assert.equal(buildAssignWorkoutPath(' a 1&x '), '/planning/planned-workouts?athleteId=a+1%26x');
  assert.equal(buildAssignWorkoutPath(''), PLANNED_WORKOUTS_PATH);
  assert.equal(buildAssignWorkoutPath(null), PLANNED_WORKOUTS_PATH);
  assert.equal(buildAssignWorkoutPath(undefined), PLANNED_WORKOUTS_PATH);
});

test('the athlete id reads back from the query string', () => {
  assert.equal(readAssignAthleteId('?athleteId=a1'), 'a1');
  assert.equal(readAssignAthleteId(new URL(`https://app.local${buildAssignWorkoutPath(' a 1&x ')}`).search), 'a 1&x');
  assert.equal(readAssignAthleteId(new URLSearchParams({ athleteId: '  ' })), '');
  assert.equal(readAssignAthleteId(''), '');
  assert.equal(readAssignAthleteId('?groupId=g1'), '');
});

test('only an athlete the dialog can offer is preselected', () => {
  const athletes = [{ athleteId: 'a1', displayName: 'Dana' }, { athleteId: 'a2', displayName: 'Noa' }];

  assert.equal(findPreselectedAthlete(athletes, 'a2')?.displayName, 'Noa');
  assert.equal(findPreselectedAthlete(athletes, 'missing'), null);
  assert.equal(findPreselectedAthlete(athletes, ''), null);
  assert.equal(findPreselectedAthlete([], 'a1'), null);
});
