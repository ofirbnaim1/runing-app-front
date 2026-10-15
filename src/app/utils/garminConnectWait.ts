// Timing and outcome rules for the "Connecting to Garmin" screen, kept pure so they can be tested.

export const GARMIN_POLL_INTERVAL_MS = 2500;
/** After this long the screen says it is still waiting and offers Try again / Back to Home. */
export const GARMIN_SLOW_AFTER_MS = 15_000;
/** After this long polling stops and the error screen explains the timeout. */
export const GARMIN_GIVE_UP_AFTER_MS = 60_000;
/** Reference code the error screen shows when the wait timed out (not a server code). */
export const GARMIN_CONNECT_TIMEOUT_CODE = 'GARMIN_CONNECT_TIMEOUT';

export type GarminWaitPhase = 'waiting' | 'slow' | 'timed_out';

export function resolveGarminWaitPhase(elapsedMs: number): GarminWaitPhase {
  if (!Number.isFinite(elapsedMs) || elapsedMs < GARMIN_SLOW_AFTER_MS) {
    return 'waiting';
  }

  return elapsedMs >= GARMIN_GIVE_UP_AFTER_MS ? 'timed_out' : 'slow';
}

export type GarminWaitOutcome = 'connected' | 'failed';

/**
 * Connected and syncing mean success. Every other status, known or not, is a failure the error
 * screen explains; an unexpected status must never keep the spinner going.
 */
export function classifyGarminConnectionStatus(status: string | null | undefined): GarminWaitOutcome {
  const normalized = (status ?? '').trim().toLowerCase();
  return normalized === 'connected' || normalized === 'syncing' ? 'connected' : 'failed';
}

export function garminErrorPath(errorCode?: string | null): string {
  const code = errorCode?.trim();
  return code ? `/garmin-error?errorCode=${encodeURIComponent(code)}` : '/garmin-error';
}
