import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GARMIN_SYNC_WATCH_MAX_MS,
  isGarminInitialSyncRunning,
  resolveGarminSyncPhase,
} from './garminSyncState.ts';

test('the first sync is running while status is syncing, or connected with no last sync yet', () => {
  assert.equal(isGarminInitialSyncRunning({ status: 'syncing', lastSyncAt: null }), true);
  assert.equal(isGarminInitialSyncRunning({ status: 'connected', lastSyncAt: null }), true);
  assert.equal(isGarminInitialSyncRunning({ status: 'connected', lastSyncAt: '' }), true);
  assert.equal(isGarminInitialSyncRunning({ status: 'connected', lastSyncAt: '2026-10-17T08:00:00Z' }), false);
  assert.equal(isGarminInitialSyncRunning({ status: 'error', lastSyncAt: null }), false);
  assert.equal(isGarminInitialSyncRunning(null), false);
});

test('the sync phase is done once synced, and falls back to background after the watch limit', () => {
  const running = { status: 'syncing', lastSyncAt: null };
  assert.equal(resolveGarminSyncPhase(running, 0), 'syncing');
  assert.equal(resolveGarminSyncPhase(running, GARMIN_SYNC_WATCH_MAX_MS), 'background');
  assert.equal(resolveGarminSyncPhase({ status: 'connected', lastSyncAt: '2026-10-17T08:00:00Z' }, 0), 'done');
});
