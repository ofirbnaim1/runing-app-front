import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GARMIN_CONNECT_PATH,
  navigateToGarminConnection,
  resolveGarminConnectionUi,
} from './garminConnectionUi.ts';

function status(value: string, connected = false, needsReconnect = false) {
  return { status: value, connected, needsReconnect };
}

test('never-connected and disconnected athletes get a Connect Garmin action', () => {
  for (const value of ['never_connected', 'disconnected']) {
    const result = resolveGarminConnectionUi(status(value));

    assert.equal(result.kind, 'connect');
    assert.equal(result.actionLabel, 'Connect Garmin');
    assert.equal(result.description.includes('sync completed workouts'), true);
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
