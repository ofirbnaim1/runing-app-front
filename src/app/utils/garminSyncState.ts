// What the "Garmin connected" screen shows about the first data sync, kept pure so it can be tested.
//
// Signal: GET garmin/connection-status returns status `syncing` while the connection is up but the
// initial backfill (InitialBackfillCompleted = false) has not finished. Any other status ends the wait.

export const GARMIN_SYNC_POLL_INTERVAL_MS = 5000;
/** After this long the screen stops watching and tells the athlete the sync continues in the background. */
export const GARMIN_SYNC_WATCH_MAX_MS = 10 * 60_000;

export type GarminSyncPhase = 'syncing' | 'done' | 'background';

interface SyncStatusLike {
  status?: string | null;
  lastSyncAt?: string | null;
}

export function isGarminInitialSyncRunning(status: SyncStatusLike | null | undefined): boolean {
  if (!status) {
    return false;
  }

  return (status.status ?? '').trim().toLowerCase() === 'syncing';
}

export function resolveGarminSyncPhase(status: SyncStatusLike | null | undefined, elapsedMs: number): GarminSyncPhase {
  if (!isGarminInitialSyncRunning(status)) {
    return 'done';
  }

  return Number.isFinite(elapsedMs) && elapsedMs >= GARMIN_SYNC_WATCH_MAX_MS ? 'background' : 'syncing';
}
