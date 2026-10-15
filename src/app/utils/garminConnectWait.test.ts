import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GARMIN_CONNECT_TIMEOUT_CODE,
  GARMIN_GIVE_UP_AFTER_MS,
  GARMIN_POLL_INTERVAL_MS,
  GARMIN_SLOW_AFTER_MS,
  classifyGarminConnectionStatus,
  garminErrorPath,
  resolveGarminWaitPhase,
} from './garminConnectWait.ts';

test('the wait is quiet for about 15 seconds, then slow, then gives up at about 60 seconds', () => {
  assert.equal(GARMIN_SLOW_AFTER_MS, 15_000);
  assert.equal(GARMIN_GIVE_UP_AFTER_MS, 60_000);
  assert.equal(GARMIN_POLL_INTERVAL_MS, 2500);

  assert.equal(resolveGarminWaitPhase(0), 'waiting');
  assert.equal(resolveGarminWaitPhase(14_999), 'waiting');
  assert.equal(resolveGarminWaitPhase(15_000), 'slow');
  assert.equal(resolveGarminWaitPhase(59_999), 'slow');
  assert.equal(resolveGarminWaitPhase(60_000), 'timed_out');
  assert.equal(resolveGarminWaitPhase(3_600_000), 'timed_out');
});

test('a broken clock never jumps straight to the error screen', () => {
  assert.equal(resolveGarminWaitPhase(Number.NaN), 'waiting');
  assert.equal(resolveGarminWaitPhase(-5), 'waiting');
});

test('polling ticks reach the slow and timeout points', () => {
  const phaseAtTick = (tick: number) => resolveGarminWaitPhase(tick * GARMIN_POLL_INTERVAL_MS);

  assert.equal(phaseAtTick(5), 'waiting');
  assert.equal(phaseAtTick(6), 'slow');
  assert.equal(phaseAtTick(23), 'slow');
  assert.equal(phaseAtTick(24), 'timed_out');
});

test('connected and syncing succeed; every other status fails instead of spinning', () => {
  assert.equal(classifyGarminConnectionStatus('connected'), 'connected');
  assert.equal(classifyGarminConnectionStatus(' Syncing '), 'connected');

  for (const status of ['never_connected', 'disconnected', 'reconnect_required', 'error', 'pending', '', null, undefined]) {
    assert.equal(classifyGarminConnectionStatus(status), 'failed', String(status));
  }
});

test('the error screen path carries the reference code', () => {
  assert.equal(garminErrorPath(GARMIN_CONNECT_TIMEOUT_CODE), '/garmin-error?errorCode=GARMIN_CONNECT_TIMEOUT');
  assert.equal(garminErrorPath(), '/garmin-error');
  assert.equal(garminErrorPath('  '), '/garmin-error');
  assert.equal(garminErrorPath('A&B'), '/garmin-error?errorCode=A%26B');
});
