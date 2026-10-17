// What the "Garmin connected" screen shows about the first data sync, kept pure so it can be tested.
//
// The backend has no explicit "initial backfill" field yet. The signal used is the connection status
// it already returns: `syncing`, or `connected` while `lastSyncAt` is still empty (nothing synced yet).

export const GARMIN_SYNC_POLL_INTERVAL_MS = 5000;
/** After this long the screen stops watching and tells the athlete the sync continues in the background. */
export const GARMIN_SYNC_WATCH_MAX_MS = 5 * 60_000;

export type GarminSyncPhase = 'syncing' | 'done' | 'background';

interface SyncStatusLike {
  status?: string | null;
  lastSyncAt?: string | null;
}

export function isGarminInitialSyncRunning(status: SyncStatusLike | null | undefined): boolean {
  if (!status) {
    return false;
  }

  const normalized = (status.status ?? '').trim().toLowerCase();
  if (normalized === 'syncing') {
    return true;
  }

  return normalized === 'connected' && !(status.lastSyncAt ?? '').trim();
}

export function resolveGarminSyncPhase(status: SyncStatusLike | null | undefined, elapsedMs: number): GarminSyncPhase {
  if (!isGarminInitialSyncRunning(status)) {
    return 'done';
  }

  return Number.isFinite(elapsedMs) && elapsedMs >= GARMIN_SYNC_WATCH_MAX_MS ? 'background' : 'syncing';
}
