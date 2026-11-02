import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ASSIGN_PATH,
  LIBRARY_PATH,
  NEW_LIBRARY_WORKOUT_STATE,
  PLANNED_WORKOUTS_PATH,
  buildAssignFlowPath,
  buildAssignWorkoutPath,
  buildCardActionPath,
  findPreselectedAthlete,
  libraryActionState,
  readLibraryAction,
  readAssignAthleteId,
  readAssignFlowPreset,
  safeBackPath,
  wantsNewLibraryWorkout,
} from './assign-athlete-link.ts';

test('Schedule workout links open the assign flow and carry the athlete as ?athleteId=', () => {
  assert.equal(LIBRARY_PATH, '/planning/templates');
  assert.equal(ASSIGN_PATH, '/planning/assign');
  assert.equal(buildAssignWorkoutPath('a1'), '/planning/assign?athleteId=a1');
  assert.equal(buildAssignWorkoutPath(' a 1&x '), '/planning/assign?athleteId=a+1%26x');
  assert.equal(buildAssignWorkoutPath(''), ASSIGN_PATH);
  assert.equal(buildAssignWorkoutPath(null), ASSIGN_PATH);
  assert.equal(buildAssignWorkoutPath(undefined), ASSIGN_PATH);
  // Old links keep working on the Planned Workouts route.
  assert.equal(PLANNED_WORKOUTS_PATH, '/planning/planned-workouts');
  assert.equal(readAssignAthleteId(new URL(`https://app.local${PLANNED_WORKOUTS_PATH}?athleteId=a9`).search), 'a9');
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

test('"New workout" links open the Library builder through router state', () => {
  assert.equal(wantsNewLibraryWorkout(NEW_LIBRARY_WORKOUT_STATE), true);
  assert.equal(wantsNewLibraryWorkout({ createWorkout: 'yes' }), false);
  assert.equal(wantsNewLibraryWorkout(null), false);
  assert.equal(wantsNewLibraryWorkout(undefined), false);
  assert.equal(wantsNewLibraryWorkout('createWorkout'), false);
});

test('the card\'s החלפת אימון / שכפול open the assign flow with the workout, its athlete and day, from the card', () => {
  const assignment = { assignedWorkoutId: 'w 1', athleteId: 'a1', scheduledDate: '2026-11-03T00:00:00Z' };
  const replace = buildCardActionPath('replace', assignment, '2026-11-02');
  assert.equal(replace, '/planning/assign?week=2026-11-02&replace=w+1&athleteId=a1&date=2026-11-03&from=card');
  const preset = readAssignFlowPreset(replace.slice(replace.indexOf('?')));
  assert.equal(preset?.replace, 'w 1');
  assert.equal(preset?.duplicate, '');
  assert.equal(preset?.athleteId, 'a1');
  assert.equal(preset?.date, '2026-11-03');
  assert.equal(preset?.from, 'card');
  const copy = readAssignFlowPreset(buildCardActionPath('duplicate', assignment, '2026-11-02').split('?')[1]);
  assert.equal(copy?.duplicate, 'w 1');
  assert.equal(copy?.replace, '');
  // Only the workout is enough to open the flow.
  assert.equal(readAssignFlowPreset('?duplicate=w9')?.duplicate, 'w9');
});

test('"שיבוץ ל־N" on the board opens the flow with the marked athletes (and their day when it is one)', () => {
  const path = buildAssignFlowPath({ week: '2026-11-01', athleteIds: ['a1', 'a2', 'a1'], date: '2026-11-03' });
  assert.equal(path, '/planning/assign?week=2026-11-01&athletes=a1%2Ca2&date=2026-11-03');
  const preset = readAssignFlowPreset(path.slice(path.indexOf('?')));
  assert.deepEqual(preset?.athleteIds, ['a1', 'a2']);
  assert.equal(preset?.athleteId, '');
  assert.equal(preset?.date, '2026-11-03');
  // Only the athletes are enough; one athlete stays ?athleteId=.
  assert.deepEqual(readAssignFlowPreset('?athletes= a3 ,,a4')?.athleteIds, ['a3', 'a4']);
  assert.equal(buildAssignFlowPath({ athleteId: 'a1', athleteIds: ['a2'] }), '/planning/assign?athleteId=a1');
  assert.deepEqual(readAssignFlowPreset('?athleteId=a1')?.athleteIds, []);
});

test('library card actions travel as router state and read back safely', () => {
  assert.deepEqual(readLibraryAction(libraryActionState('edit', 't1')), { kind: 'edit', templateId: 't1' });
  assert.deepEqual(readLibraryAction(libraryActionState('duplicate', 't2')), { kind: 'duplicate', templateId: 't2' });
  assert.equal(readLibraryAction(null), null);
  assert.equal(readLibraryAction({ libraryAction: { kind: 'rename', templateId: 't1' } }), null);
  assert.equal(readLibraryAction({ libraryAction: { kind: 'edit', templateId: '' } }), null);
});

test('the flow carries the page it was opened from, and only an in-app path', () => {
  const path = buildAssignFlowPath({ athleteId: 'a1', from: 'athletes', back: '/planning/athletes?peek=a1' });
  assert.equal(readAssignFlowPreset(path.split('?')[1])?.back, '/planning/athletes?peek=a1');
  assert.equal(safeBackPath('https://evil.example'), '');
  assert.equal(safeBackPath('//evil.example'), '');
  assert.equal(safeBackPath('/' + String.fromCharCode(92) + 'evil.example'), '');
  assert.match(buildAssignWorkoutPath('a1', '2026-11-03', null, '/planning/athlete-view?athleteId=a1'), /back=%2Fplanning%2Fathlete-view%3FathleteId%3Da1/);
});
