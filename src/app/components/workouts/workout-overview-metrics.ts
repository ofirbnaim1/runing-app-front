export const EMPTY_WORKOUT_METRIC = '\u2014';

export type ActualRunMetrics = {
  hasActualMetrics: boolean;
  actualRunDistanceKm?: number | null;
  actualRunDurationSeconds?: number | null;
};

export function getWorkoutOverviewRunPaceSeconds(row: ActualRunMetrics) {
  const distanceKm = row.actualRunDistanceKm;
  const durationSeconds = row.actualRunDurationSeconds;
  if (
    !row.hasActualMetrics
    || typeof distanceKm !== 'number'
    || !Number.isFinite(distanceKm)
    || distanceKm <= 0
    || typeof durationSeconds !== 'number'
    || !Number.isFinite(durationSeconds)
    || durationSeconds <= 0
  ) {
    return null;
  }

  const paceSeconds = durationSeconds / distanceKm;
  return Number.isFinite(paceSeconds) && paceSeconds > 0 ? paceSeconds : null;
}

export function formatWorkoutOverviewRunPace(row: ActualRunMetrics) {
  const paceSeconds = getWorkoutOverviewRunPaceSeconds(row);
  if (paceSeconds === null) return EMPTY_WORKOUT_METRIC;

  const roundedSeconds = Math.round(paceSeconds);
  const minutes = Math.floor(roundedSeconds / 60);
  const seconds = roundedSeconds % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}/km`;
}
