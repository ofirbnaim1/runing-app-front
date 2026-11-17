import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  GARMIN_CONNECT_PATH,
  GARMIN_RECONNECT_PATH,
  GARMIN_WORKOUT_PERMISSION_WARNING,
  isExplicitGarminReconnect,
  isGarminAppMoveNeeded,
  isGarminWorkoutImportBlocked,
  navigateToGarminConnection,
  navigateToGarminReconnect,
  resolveGarminConnectionUi,
} from './garminConnectionUi.ts';

function status(value: string, connected = false, needsReconnect = false) {
  return { status: value, connected, needsReconnect };
}

test('never-connected and disconnected athletes get a Connect Garmin action', () => {
  for (const value of ['never_connected', 'disconnected']) {
    const result = resolveGarminConnectionUi(status(value));

    assert.equal(result.kind, 'connect');
    assert.equal(result.actionLabel, 'Connect now');
    assert.equal(result.description.includes('reach your watch'), true);
  }
});

test('reconnect-required and error states get a Reconnect Garmin action', () => {
  for (const value of ['reconnect_required', 'error']) {
    const result = resolveGarminConnectionUi(status(value, false, value === 'reconnect_required'));

    assert.equal(result.kind, 'reconnect');
    assert.equal(result.actionLabel, 'Reconnect Garmin');
  }
});

test('needsReconnect takes precedence for other action-required states', () => {
  const result = resolveGarminConnectionUi(status('unknown', false, true));

  assert.equal(result.kind, 'reconnect');
  assert.equal(result.actionLabel, 'Reconnect Garmin');
});

test('connected and syncing athletes do not get a reconnect action', () => {
  for (const value of ['connected', 'syncing']) {
    const result = resolveGarminConnectionUi(status(value, value === 'connected'));

    assert.equal(result.kind, 'connected');
    assert.equal(result.actionLabel, null);
    assert.equal(result.settingsStatus, 'Garmin connected');
  }
});

test('dashboard connected fallback is used only when session status is unavailable', () => {
  assert.equal(resolveGarminConnectionUi(null, true).kind, 'connected');
  assert.equal(resolveGarminConnectionUi(status('disconnected'), true).kind, 'connect');
});

test('Garmin CTA navigation uses the existing connect route', () => {
  let destination = '';

  navigateToGarminConnection((path) => {
    destination = path;
  });

  assert.equal(destination, GARMIN_CONNECT_PATH);
  assert.equal(destination, '/connect-garmin');
});

test('an explicit reconnect keeps Connect Garmin open for an athlete who still reads as connected', () => {
  let destination = '';

  navigateToGarminReconnect((path) => {
    destination = path;
  });

  assert.equal(destination, GARMIN_RECONNECT_PATH);
  assert.equal(destination, '/connect-garmin?reconnect=1');
  assert.equal(isExplicitGarminReconnect('?reconnect=1'), true);
  assert.equal(isExplicitGarminReconnect('?reconnect=0'), false);
  assert.equal(isExplicitGarminReconnect(''), false);
  assert.equal(isExplicitGarminReconnect(undefined), false);
});

test('the workout-permission warning shows only for a connected athlete with Workout import off', () => {
  const garmin = (value: string, connected: boolean, workoutImportAllowed?: boolean | null) => ({ status: value, connected, workoutImportAllowed });

  assert.equal(isGarminWorkoutImportBlocked(garmin('connected', true, false)), true);
  assert.equal(isGarminWorkoutImportBlocked(garmin('syncing', false, false)), true);
  assert.equal(isGarminWorkoutImportBlocked(garmin('connected', true, true)), false);
  // null or a missing field (older server) is unknown: no warning.
  assert.equal(isGarminWorkoutImportBlocked(garmin('connected', true, null)), false);
  assert.equal(isGarminWorkoutImportBlocked(garmin('connected', true)), false);
  // Not connected: the Connect / Reconnect prompts cover it.
  assert.equal(isGarminWorkoutImportBlocked(garmin('disconnected', false, false)), false);
  assert.equal(isGarminWorkoutImportBlocked(garmin('reconnect_required', false, false)), false);
  assert.equal(isGarminWorkoutImportBlocked(null), false);
  assert.equal(isGarminWorkoutImportBlocked(undefined), false);
});

test('the move to the new Garmin connection is asked only of a connected athlete the server flagged', () => {
  const garmin = (value: string, connected: boolean, appMoveNeeded?: boolean) => ({ status: value, connected, appMoveNeeded });

  assert.equal(isGarminAppMoveNeeded(garmin('connected', true, true)), true);
  assert.equal(isGarminAppMoveNeeded(garmin('syncing', false, true)), true);
  // Already moved, or an older server that does not send the field.
  assert.equal(isGarminAppMoveNeeded(garmin('connected', true, false)), false);
  assert.equal(isGarminAppMoveNeeded(garmin('connected', true)), false);
  // Not connected: the Connect / Reconnect prompts cover it.
  assert.equal(isGarminAppMoveNeeded(garmin('disconnected', false, true)), false);
  assert.equal(isGarminAppMoveNeeded(garmin('reconnect_required', false, true)), false);
  assert.equal(isGarminAppMoveNeeded(null), false);
  assert.equal(isGarminAppMoveNeeded(undefined), false);
});

test('Home shows the move card and it opens the reconnect screen, which stays open for it', () => {
  const home = readFileSync(new URL('../screens/Home.tsx', import.meta.url), 'utf8');
  const connect = readFileSync(new URL('../screens/ConnectGarmin.tsx', import.meta.url), 'utf8');

  assert.match(home, /\{isGarminAppMoveNeeded\(garmin\) \? \(\s*<GarminAppMoveCard onReconnect=\{\(\) => navigateToGarminReconnect\(navigate\)\} \/>/);
  assert.match(connect, /const stayWhileConnected = workoutImportBlocked \|\| explicitReconnect \|\| appMoveNeeded;/);
});

test('the workout-permission warning text is the agreed copy', () => {
  assert.equal(
    GARMIN_WORKOUT_PERMISSION_WARNING,
    "Your coach's workouts can't reach your watch. Reconnect Garmin and keep 'Workout import' turned on.",
  );
});
