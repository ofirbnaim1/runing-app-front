import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyKeySession,
  canToggleKeySession,
  describeKeySessionChange,
  getKeySessionMenuLabel,
  isKeySession,
} from './key-session.ts';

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
