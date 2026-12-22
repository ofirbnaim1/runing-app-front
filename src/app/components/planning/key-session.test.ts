import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyKeySession,
  canToggleKeySession,
  describeKeySessionChange,
  getKeySessionMenuLabel,
  isKeyByDefault,
  isKeySession,
  isLongSession,
  keySessionLabel,
} from './key-session.ts';

test('the key tag names the session: a long run is "Long run", every other key session "Quality session"', () => {
  assert.equal(isLongSession({ workoutType: 'long' }), true);
  assert.equal(isLongSession({ workoutType: 'other', code: 'LONG·16K' }), true);
  assert.equal(isLongSession({ name: 'LONG·11×(9m@3:40+1m@3:30)' }), true);
  assert.equal(isLongSession({ workoutType: 'threshold', code: 'LONG·16K' }), false, 'the type wins over the code');
  assert.equal(isLongSession({ code: 'LONGER' }), false);
  assert.equal(isLongSession(null), false);
  assert.equal(keySessionLabel({ workoutType: 'long' }), 'Long run');
  assert.equal(keySessionLabel({ workoutType: 'intervals' }), 'Quality session');
  assert.equal(keySessionLabel(undefined), 'Quality session');
});

test('quality and long workouts are key by default, easy ones are not', () => {
  for (const type of ['threshold', 'tempo', 'intervals', 'fartlek', 'progression', 'hills', 'marathon_pace', 'half_marathon', 'test', 'race', 'long']) {
    assert.equal(isKeyByDefault(type), true, type);
  }
  for (const type of ['easy', 'recovery', 'strides', 'runwalk', 'other', '', null, undefined]) {
    assert.equal(isKeyByDefault(type), false, String(type));
  }
  assert.equal(isKeyByDefault('easy', 'INTV'), false);
});

test('an empty or legacy type falls back to the code prefix', () => {
  for (const code of ['THRS', 'TMPO', 'INTV', 'FRTK', 'PROG', 'HILL', 'MPCE', 'HALF', 'TEST', 'RACE', 'LONG', "INTV · 5×(1.5K+90')"]) {
    assert.equal(isKeyByDefault('', code), true, code);
    assert.equal(isKeyByDefault('other', code), true, code);
  }
  for (const code of ['EASY', 'RCVR', 'STRD', 'RNWK', 'LONGER', 'AB', '', null]) {
    assert.equal(isKeyByDefault('', code), false, String(code));
  }
});

test('only an explicit true is a key session', () => {
  assert.equal(isKeySession({ isKeySession: true }), true);
  assert.equal(isKeySession({ isKeySession: false }), false);
  assert.equal(isKeySession({}), false);
  assert.equal(isKeySession(null), false);
});

test('the row menu offers the opposite of the current state', () => {
  assert.equal(getKeySessionMenuLabel(false), 'Mark as key session');
  assert.equal(getKeySessionMenuLabel(true), 'Unmark key session');
});

test('cancelled workouts cannot be marked', () => {
  assert.equal(canToggleKeySession({ status: 'assigned' }), true);
  assert.equal(canToggleKeySession({ status: 'completed' }), true);
  assert.equal(canToggleKeySession({ status: ' Cancelled ' }), false);
  assert.equal(canToggleKeySession(null), false);
});

test('marking one workout leaves the others and their fields alone', () => {
  const list = [
    { assignedWorkoutId: 'w1', name: 'Tempo', isMultiAthleteBatch: true },
    { assignedWorkoutId: 'w2', name: 'Easy', isKeySession: true },
  ];
  const next = applyKeySession(list, 'w1', true);
  assert.deepEqual(next, [
    { assignedWorkoutId: 'w1', name: 'Tempo', isMultiAthleteBatch: true, isKeySession: true },
    { assignedWorkoutId: 'w2', name: 'Easy', isKeySession: true },
  ]);
  assert.equal(next[1], list[1]);
  assert.deepEqual(applyKeySession(list, 'w2', false)[1], { assignedWorkoutId: 'w2', name: 'Easy', isKeySession: false });
});

test('a plain confirmation after the change', () => {
  assert.equal(describeKeySessionChange('Tempo 8 km', true), 'Tempo 8 km is now a key session.');
  assert.equal(describeKeySessionChange('Tempo 8 km', false), 'Tempo 8 km is no longer a key session.');
  assert.equal(describeKeySessionChange(' ', true), 'This workout is now a key session.');
});
