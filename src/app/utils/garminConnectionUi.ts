import type { GarminConnectionStatusDto } from '../api/contracts';
import { appName } from '../brand.ts';
import { t, tk } from '../i18n/i18n.ts';

export const GARMIN_CONNECT_PATH = '/connect-garmin';
// An explicit reconnect: Connect Garmin stays open even when the stored status still reads "connected"
// (e.g. Garmin answered 401/403 to a workout push, or "Workout import" was turned off).
export const GARMIN_RECONNECT_PATH = `${GARMIN_CONNECT_PATH}?reconnect=1`;

export function isExplicitGarminReconnect(search: string | null | undefined): boolean {
  return new URLSearchParams(search ?? '').get('reconnect') === '1';
}

export type GarminConnectionUi = {
  kind: 'connect' | 'reconnect' | 'connected';
  actionLabel: string | null;
  homeTitle: string;
  settingsStatus: string;
  description: string;
};

type GarminStatusSource = Pick<GarminConnectionStatusDto, 'connected' | 'needsReconnect' | 'status'>;

export function resolveGarminConnectionUi(
  garmin: GarminStatusSource | null | undefined,
  connectedFallback = false,
): GarminConnectionUi {
  const status = garmin?.status?.trim().toLowerCase() || '';
  const connected = Boolean(
    garmin?.connected
    || status === 'connected'
    || status === 'syncing'
    || (!garmin && connectedFallback),
  );

  if (connected) {
    return {
      kind: 'connected',
      actionLabel: null,
      homeTitle: t('Garmin connected'),
      settingsStatus: t('Garmin connected'),
      description: status === 'syncing'
        ? t('Garmin is connected and workout sync is getting ready.')
        : t('Garmin is connected and completed workouts can sync to {app}.', { app: appName() }),
    };
  }

  const reconnectRequired = Boolean(
    garmin?.needsReconnect
    || status === 'reconnect_required'
    || status === 'error',
  );

  if (reconnectRequired) {
    return {
      kind: 'reconnect',
      actionLabel: t('Reconnect Garmin'),
      homeTitle: t('Garmin needs to be reconnected'),
      settingsStatus: t('Garmin connection needs attention'),
      description: t('Reconnect Garmin to resume syncing completed workouts.'),
    };
  }

  return {
    kind: 'connect',
    actionLabel: t('Connect now'),
    homeTitle: t('Connect Garmin'),
    settingsStatus: t('Garmin is not connected'),
    description: t("This is how your runs get here on their own, and your coach's workouts reach your watch."),
  };
}

// English source; render with t().
export const GARMIN_WORKOUT_PERMISSION_WARNING =
  tk("Your coach's workouts can't reach your watch. Reconnect Garmin and keep 'Workout import' turned on.");

export const GARMIN_HEALTH_PERMISSION_WARNING =
  tk("Garmin doesn't share your health data, so your resting HR and VO2max can't update your training values. Reconnect Garmin and keep 'Daily health stats' turned on.");

type WorkoutPermissionSource = Pick<GarminConnectionStatusDto, 'connected' | 'status' | 'workoutImportAllowed'>;
type HealthPermissionSource = Pick<GarminConnectionStatusDto, 'connected' | 'status' | 'healthExportAllowed'>;

function isGarminLinked(garmin: Pick<GarminConnectionStatusDto, 'connected' | 'status'>): boolean {
  const status = garmin.status?.trim().toLowerCase() || '';
  return Boolean(garmin.connected || status === 'connected' || status === 'syncing');
}

/** Connected, but Garmin's "Workout import" permission is off. null/undefined means unknown: no warning. */
export function isGarminWorkoutImportBlocked(garmin: WorkoutPermissionSource | null | undefined): boolean {
  if (!garmin || garmin.workoutImportAllowed !== false) {
    return false;
  }

  return isGarminLinked(garmin);
}

/** Connected, but Garmin does not share daily health data. null/undefined means unknown: no warning. */
export function isGarminHealthExportBlocked(garmin: HealthPermissionSource | null | undefined): boolean {
  if (!garmin || garmin.healthExportAllowed !== false) {
    return false;
  }

  return isGarminLinked(garmin);
}

/**
 * Connected, and the server asks the athlete to log in to Garmin once more so the connection moves to
 * the club's own Garmin app. Absent (older server) means no.
 */
export function isGarminAppMoveNeeded(
  garmin: Pick<GarminConnectionStatusDto, 'connected' | 'status' | 'appMoveNeeded'> | null | undefined,
): boolean {
  if (!garmin || garmin.appMoveNeeded !== true) {
    return false;
  }

  return isGarminLinked(garmin);
}

export function navigateToGarminConnection(navigate: (path: string) => void) {
  navigate(GARMIN_CONNECT_PATH);
}

export function navigateToGarminReconnect(navigate: (path: string) => void) {
  navigate(GARMIN_RECONNECT_PATH);
}
